#!/bin/bash
# Usage: bash scripts/test-guard.sh  (run from a non-main branch)
G="$(dirname "$0")/../.claude/hooks/guard.sh"; [[ -x "$G" ]] || G=./guard.sh
fail=0
t() { printf '%s' "$2" | "$G" >/dev/null 2>&1; local rc=$?; if [[ $rc -ne $1 ]]; then echo "FAIL (got $rc, want $1): $3"; fail=1; else echo "ok   $3"; fi; }
B='{"tool_name":"Bash","tool_input":{"command":'
t 2 "${B}\"git push origin main\"}}"            "push origin main"
t 2 "${B}\"git push -f origin HEAD:main\"}}"    "push HEAD:main"
t 0 "${B}\"git push origin feat/maintenance\"}}" "branch name containing main"
t 2 "${B}\"cat .env.local\"}}"                   "cat .env.local"
t 2 "${B}\"cat backend/.env.production\"}}"      "cat .env.production"
t 2 "${B}\"grep KEY .env\"}}"                    "grep .env"
t 0 "${B}\"cat .env.example\"}}"                 "cat .env.example"
t 0 "${B}\"ls -la\"}}"                           "harmless command"
t 2 '{"tool_name":"Read","tool_input":{"file_path":"/r/.env.production"}}' "Read .env.production"
t 0 '{"tool_name":"Read","tool_input":{"file_path":"/r/.env.example"}}'    "Read .env.example"
t 2 '{"tool_name":"Grep","tool_input":{"pattern":"KEY","path":"/r/.env"}}' "Grep .env"
t 2 '{"tool_name":"Edit","tool_input":{"file_path":"/r/openapi.yaml"}}'    "Edit openapi.yaml"
t 0 '{"tool_name":"Read","tool_input":{"file_path":"/r/openapi.yaml"}}'    "Read openapi.yaml"
t 2 "${B}\"sed -i s/a/b/ openapi.yaml\"}}"       "sed -i openapi.yaml"
t 0 "${B}\"npx @stoplight/prism-cli mock openapi.yaml -p 4010\"}}" "prism mock reads openapi.yaml"

# Shell writes to openapi.yaml are blocked; reads and copies elsewhere are allowed.
P=$(mktemp -d); trap 'rm -rf "$P"' EXIT
printf 'diff --git a/openapi.yaml b/openapi.yaml\n--- a/openapi.yaml\n+++ b/openapi.yaml\n@@ -1 +1 @@\n-a\n+b\n' > "$P/contract.patch"
printf 'diff --git a/README.md b/README.md\n--- a/README.md\n+++ b/README.md\n@@ -1 +1 @@\n-a\n+b\n' > "$P/readme.patch"
c() { jq -cn --arg c "$1" '{tool_name:"Bash",tool_input:{command:$c}}'; }
t 2 "$(c "perl -pi -e s/a/b/ openapi.yaml")"            "perl -i openapi.yaml"
t 2 "$(c "yq . spec.yaml | tee openapi.yaml")"          "tee openapi.yaml"
t 2 "$(c "echo x > openapi.yaml")"                       "> openapi.yaml"
t 2 "$(c "echo x >> openapi.yaml")"                      ">> openapi.yaml"
t 2 "$(c "git apply $P/contract.patch")"                 "git apply (patch edits openapi.yaml)"
t 2 "$(c "git am $P/contract.patch")"                    "git am (patch edits openapi.yaml)"
t 2 "$(c "patch -p1 < $P/contract.patch")"               "patch < file (edits openapi.yaml)"
t 2 "$(c "cp new.yaml openapi.yaml")"                    "cp onto openapi.yaml"
t 2 "$(c "mv new.yaml openapi.yaml")"                    "mv onto openapi.yaml"
t 2 "$(c "rm openapi.yaml")"                             "rm openapi.yaml"
t 2 "$(c "git checkout main -- openapi.yaml")"           "git checkout ref -- openapi.yaml"
t 2 "$(c "git restore --source=main openapi.yaml")"      "git restore --source openapi.yaml"
t 0 "$(c "git apply $P/readme.patch")"                   "git apply (patch edits another file)"
t 0 "$(c "cat openapi.yaml")"                            "cat openapi.yaml"
t 0 "$(c "cp openapi.yaml /tmp/contract-backup.yaml")"   "cp openapi.yaml elsewhere"

# Push rule: judged by what the push would update (not the checked-out branch), only where `git push` really
# runs, failing closed when the destination can't be confirmed. Scratch repo: branches main + feat, tags v1 + v2,
# a local bare "origin"; feat tracks origin/feat, track-main tracks origin/main, no-upstream has none.
TR=$(mktemp -d); TRR=$(mktemp -d); trap 'rm -rf "$P" "$TR" "$TRR"' EXIT
git init -q --bare -b main "$TRR"
git -C "$TR" init -q -b main && git -C "$TR" -c user.email=t@t -c user.name=t commit -q --allow-empty -m init
git -C "$TR" config push.default simple # repo-local, so a global push.default can't change the results
git -C "$TR" branch feat && git -C "$TR" tag v1 && git -C "$TR" tag v2
git -C "$TR" remote add origin "$TRR" && git -C "$TR" push -q origin main feat
git -C "$TR" branch -q --set-upstream-to=origin/feat feat
git -C "$TR" branch -q --track track-main origin/main && git -C "$TR" branch -q no-upstream
# Claude Code: block = exit 2; tag / unsure = "ask" (confirm with the user); allow = exit 0, no output.
tp() { # tp <block|unsure|tag|allow> <checked-out branch, or "detached"> <command> <label>
  local out rc got
  if [[ "$2" == detached ]]; then git -C "$TR" switch -q --detach main; else git -C "$TR" switch -q "$2"; fi
  out=$(jq -cn --arg c "$3" '{tool_name:"Bash",tool_input:{command:$c}}' | CLAUDE_PROJECT_DIR="$TR" "$G" 2>/dev/null); rc=$?
  if [[ $rc -eq 2 ]]; then got=block
  elif [[ $rc -eq 0 && "$out" == *'"permissionDecision":"ask"'* && "$out" == *"before pushing tags"* ]]; then got=tag
  elif [[ $rc -eq 0 && "$out" == *'"permissionDecision":"ask"'* && "$out" == *"Could not confirm where this push goes"* ]]; then got=unsure
  elif [[ $rc -eq 0 && -z "$out" ]]; then got=allow
  else got="rc=$rc out=$out"; fi
  if [[ "$got" == "$1" ]]; then echo "ok   [$2] $4"; else echo "FAIL (got $got, want $1) [$2]: $4"; fail=1; fi
}
# Blocked: anything that updates main/master, whatever is checked out.
tp block main "git push origin main"                         "push origin main"
tp block feat "git push origin main"                         "push origin main from a feature checkout"
tp block feat "git push -f origin HEAD:main"                 "HEAD:main"
tp block feat "git push origin feat:main"                    "feat:main"
tp block feat "git push origin +main"                        "+main (force)"
tp block feat "git push --force origin main"                 "--force main"
tp block feat "git push --force-with-lease origin master"    "--force-with-lease master"
tp block feat "git push origin refs/heads/main"              "refs/heads/main"
tp block feat "git push origin :main"                        "delete: :main"
tp block feat "git push origin --delete main"                "delete: --delete main"
tp block feat "git push -d origin master"                    "delete: -d master"
tp block feat "git push origin feat:refs/heads/main"         "feat:refs/heads/main"
tp block feat "git push --all origin"                        "--all"
tp block feat "git push --mirror origin"                     "--mirror"
tp block feat "git push --branches origin"                   "--branches"
tp block feat "git push origin 'refs/heads/*:refs/heads/*'"  "wildcard refspec"
tp block feat "git push origin feat v1 main"                 "main among other refspecs"
tp block main "git push"                                     "no refspec while main is checked out"
tp block main "git push origin"                              "remote only while main is checked out"
tp block main "git push -u origin HEAD"                      "HEAD while main is checked out"
tp block track-main "git push"                               "no refspec, feature branch tracking origin/main"
tp block track-main "git push origin"                        "remote only, feature branch tracking origin/main"
tp block feat "git push --tags"                              "--tags (tags not named)"
tp block feat 'git push origin "$BRANCH"'                    "variable target"
tp block feat 'git push origin $(git branch --show-current)' "command-substitution target"
tp block feat 'git push origin `git branch --show-current`'  "backtick target"
# Blocked: real pushes in every position a shell runs them.
tp block feat "cd x && git push origin main"                 "after &&"
tp block feat "make test; git push origin main"              "after ;"
tp block feat "false || git push origin main"                "after ||"
tp block feat $'git status\ngit push origin main'            "on a later line"
tp block feat "(git push origin main)"                       "in a subshell"
tp block feat "{ git push origin main; }"                    "in a group"
tp block feat "bash -c 'git push origin main'"               "bash -c"
tp block feat 'sh -c "git push origin main"'                 "sh -c"
tp block feat "bash -lc 'cd x && git push origin main'"      "bash -lc with &&"
tp block feat 'eval "git push origin main"'                  "eval"
tp block feat 'echo "$(git push origin main)"'               "command substitution inside quotes"
tp block feat "sudo git push origin main"                    "sudo"
tp block feat "FOO=1 git push origin main"                   "leading assignment"
tp block feat "env GIT_TRACE=1 git push origin main"         "env wrapper"
tp block feat "/usr/bin/git push origin main"                "git by path"
tp block feat "git -C sub push origin main"                  "git -C"
tp block feat $'bash <<\'EOF\'\ngit push origin main\nEOF'   "heredoc fed to bash"
# Allowed: feature branches by refspec (even from a main checkout), and text that only mentions a push.
tp allow feat "git push origin feat/maintenance"             "branch name containing main"
tp allow main "git push origin feat"                         "feature branch from a main checkout"
tp allow main "git push -u origin feat"                      "-u feature branch from a main checkout"
tp allow feat "git push -u origin HEAD"                      "HEAD while a feature branch is checked out"
tp allow feat "git push"                                     "no refspec, feature branch tracking origin/feat"
tp allow feat "git push origin"                              "remote only, feature branch tracking origin/feat"
tp allow feat "git push --force-with-lease origin feat"      "force-with-lease on a feature branch"
tp allow main $'cat > notes.md <<\'EOF\'\ngit push origin main\nEOF' "heredoc written to a file"
tp allow main $'python3 - <<\'EOF\'\nprint("git push origin main")\nEOF' "heredoc fed to python"
tp allow main 'echo "git push origin main"'                  "echo of a push"
tp allow main "printf 'git push origin main\n' > x.txt"      "printf of a push"
tp allow main 'git commit -m "never git push origin main"'   "commit message mentioning a push"
tp allow main 'grep -rn "git push origin main" docs'         "grep for a push"
# Unsure (fail closed): destination can't be resolved, or the command doesn't parse.
tp unsure no-upstream "git push"                             "no refspec, branch without an upstream"
tp unsure detached "git push"                                "no refspec, detached HEAD"
tp unsure main 'echo "git push origin main'                  "unbalanced quote"
tp unsure main $'cat <<EOF\ngit push origin main'            "unterminated heredoc"
tp unsure feat 'echo $(git push origin feat'                 "unclosed \$("
tp unsure feat 'echo `git push origin feat'                  "unclosed backtick"
tp unsure feat "bash -c 'git push origin feat \"'"           "unbalanced quote inside bash -c"
tp block  feat 'git push origin "main'                       "unbalanced quote, but the target is main"
# Tags: explicitly named tags (Claude Code asks the user first).
tp tag   main "git push origin v1"                           "named tag from a main checkout"
tp tag   feat "git push origin refs/tags/v1"                 "refs/tags/v1"
tp tag   main "git push origin v1 v2"                        "two named tags"
tp tag   main "git push origin feat v1"                      "feature branch plus a named tag"

# opencode.json shell rules, evaluated the way opencode does: glob over the whole command (`*` matches
# anything), last matching rule wins, no match = ask. Globs cannot see the checked-out branch or tell a tag
# from a branch, and cannot tell a quoted mention from a command: those cases are noted as limits.
OC="$(dirname "$0")/../opencode.json"
mapfile -t OC_RULES < <(jq -r '.permissions[] | select(.action=="shell") | "\(.effect)\t\(.resource)"' "$OC")
oc() { # oc <deny|ask|not-deny> <command> <label>
  local effect=ask rule pat
  # shellcheck disable=SC2053  # the rule is a glob on purpose: that is how opencode matches
  for rule in "${OC_RULES[@]}"; do pat=${rule#*$'\t'}; [[ "$2" == $pat ]] && effect=${rule%%$'\t'*}; done
  if [[ "$1" == "$effect" || ( "$1" == not-deny && "$effect" != deny ) ]]; then echo "ok   [opencode] $3"
  else echo "FAIL (got $effect, want $1) [opencode]: $3"; fail=1; fi
}
for cmd in "git push origin main" "git push -f origin HEAD:main" "git push origin feat:main" "git push origin +main" \
  "git push --force origin main" "git push --force-with-lease origin master" "git push origin refs/heads/main" \
  "git push origin :main" "git push origin --delete main" "git push --all origin" "git push --mirror origin" \
  "git push --branches origin" "git push origin 'refs/heads/*:refs/heads/*'" "git push origin feat v1 main" \
  "git push --tags" 'git push origin "$BRANCH"' 'git push origin $(git branch --show-current)' \
  'git push origin `git branch --show-current`' "cd x && git push origin main" "make test; git push origin main" \
  "false || git push origin main" $'git status\ngit push origin main' "(git push origin main)" \
  "{ git push origin main; }" "bash -c 'git push origin main'" 'sh -c "git push origin main"' \
  "bash -lc 'cd x && git push origin main'" 'eval "git push origin main"' 'echo "$(git push origin main)"' \
  "sudo git push origin main" "FOO=1 git push origin main" "env GIT_TRACE=1 git push origin main" \
  "/usr/bin/git push origin main" "git -C sub push origin main"; do
  oc deny "$cmd" "deny: ${cmd//$'\n'/ \\n }"
done
oc ask      "git push"                          "ask: no refspec (branch unknown to opencode)"
oc ask      "git push origin"                   "ask: remote only"
oc ask      "git push -u origin HEAD"           "ask: HEAD"
oc ask      "git push origin refs/tags/v1"      "ask: refs/tags/v1 (confirm tags first)"
oc not-deny "git push origin feat/maintenance"  "not denied: branch name containing main"
oc not-deny "git push -u origin feat"           "not denied: feature branch"
oc not-deny "git push origin v1"                "not denied: bare tag name (opencode cannot tell it from a branch)"
oc not-deny $'cat > notes.md <<\'EOF\'\ngit push origin main\nEOF' "not denied: heredoc written to a file"
oc not-deny "printf 'git push origin main\n' > x.txt" "not denied: printf of a push"
oc deny     'echo "git push origin main"'       "limit: quoted mention is denied in opencode (globs cannot tell text from bash -c)"
exit $fail

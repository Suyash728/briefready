#!/bin/bash
# Tests .agents/hooks/guard.sh (Antigravity) with the same cases as scripts/test-guard.sh (Claude Code).
# Usage: bash scripts/test-agy-guard.sh  (AGY_GUARD_REPO defaults to a throwaway repo on branch ci-test)
G="$(dirname "$0")/../.agents/hooks/guard.sh"
if [[ -z "${AGY_GUARD_REPO:-}" ]]; then
  AGY_GUARD_REPO=$(mktemp -d); own_repo=1; trap 'rm -rf "$AGY_GUARD_REPO"' EXIT
  git init -q -b ci-test "$AGY_GUARD_REPO"
fi
export AGY_GUARD_REPO
fail=0
t() {
  local got; got=$(printf '%s' "$2" | "$G" 2>/dev/null | jq -r '.decision // "invalid"' 2>/dev/null)
  if [[ "$got" != "$1" ]]; then echo "FAIL (got ${got:-no output}, want $1): $3"; fail=1; else echo "ok   $3"; fi
}
R='{"toolCall":{"name":"run_command","args":{"CommandLine":'
t deny  "${R}\"git push origin main\"}}}"            "push origin main"
t deny  "${R}\"git push -f origin HEAD:main\"}}}"    "push HEAD:main"
t allow "${R}\"git push origin feat/maintenance\"}}}" "branch name containing main"
t deny  "${R}\"cat .env.local\"}}}"                   "cat .env.local"
t deny  "${R}\"cat backend/.env.production\"}}}"      "cat .env.production"
t deny  "${R}\"grep KEY .env\"}}}"                    "grep .env"
t deny  "${R}\"cat .env.example .env.local\"}}}"      "env file next to .env.example"
t allow "${R}\"cat .env.example\"}}}"                 "cat .env.example"
t allow "${R}\"ls -la\"}}}"                           "harmless command"
t deny  '{"toolCall":{"name":"view_file","args":{"AbsolutePath":"/r/.env.production"}}}'   "view_file .env.production"
t allow '{"toolCall":{"name":"view_file","args":{"AbsolutePath":"/r/.env.example"}}}'      "view_file .env.example"
t deny  '{"toolCall":{"name":"grep_search","args":{"SearchPath":"/r/.env","Query":"KEY"}}}' "grep_search .env"
t deny  '{"toolCall":{"name":"write_to_file","args":{"TargetFile":"/r/.env.local"}}}'      "write_to_file .env.local"
t deny  '{"toolCall":{"name":"replace_file_content","args":{"TargetFile":"/r/openapi.yaml"}}}'       "replace openapi.yaml"
t deny  '{"toolCall":{"name":"multi_replace_file_content","args":{"TargetFile":"/r/openapi.yaml"}}}' "multi-replace openapi.yaml"
t allow '{"toolCall":{"name":"view_file","args":{"AbsolutePath":"/r/openapi.yaml"}}}'      "view_file openapi.yaml"
t deny  "${R}\"sed -i s/a/b/ openapi.yaml\"}}}"       "sed -i openapi.yaml"
t allow "${R}\"npx @stoplight/prism-cli mock openapi.yaml -p 4010\"}}}" "prism mock reads openapi.yaml"

# Shell writes to openapi.yaml are denied; reads and copies elsewhere are allowed.
P=$(mktemp -d); trap 'rm -rf "$P"; [[ -n "${own_repo:-}" ]] && rm -rf "$AGY_GUARD_REPO"' EXIT
printf 'diff --git a/openapi.yaml b/openapi.yaml\n--- a/openapi.yaml\n+++ b/openapi.yaml\n@@ -1 +1 @@\n-a\n+b\n' > "$P/contract.patch"
printf 'diff --git a/README.md b/README.md\n--- a/README.md\n+++ b/README.md\n@@ -1 +1 @@\n-a\n+b\n' > "$P/readme.patch"
a() { jq -cn --arg c "$1" '{toolCall:{name:"run_command",args:{CommandLine:$c}}}'; }
t deny  "$(a "perl -pi -e s/a/b/ openapi.yaml")"          "perl -i openapi.yaml"
t deny  "$(a "yq . spec.yaml | tee openapi.yaml")"        "tee openapi.yaml"
t deny  "$(a "echo x > openapi.yaml")"                     "> openapi.yaml"
t deny  "$(a "echo x >> openapi.yaml")"                    ">> openapi.yaml"
t deny  "$(a "git apply $P/contract.patch")"               "git apply (patch edits openapi.yaml)"
t deny  "$(a "git am $P/contract.patch")"                  "git am (patch edits openapi.yaml)"
t deny  "$(a "patch -p1 < $P/contract.patch")"             "patch < file (edits openapi.yaml)"
t deny  "$(a "cp new.yaml openapi.yaml")"                  "cp onto openapi.yaml"
t deny  "$(a "mv new.yaml openapi.yaml")"                  "mv onto openapi.yaml"
t deny  "$(a "rm openapi.yaml")"                           "rm openapi.yaml"
t deny  "$(a "git checkout main -- openapi.yaml")"         "git checkout ref -- openapi.yaml"
t deny  "$(a "git restore --source=main openapi.yaml")"    "git restore --source openapi.yaml"
t allow "$(a "git apply $P/readme.patch")"                 "git apply (patch edits another file)"
t allow "$(a "cat openapi.yaml")"                          "cat openapi.yaml"
t allow "$(a "cp openapi.yaml /tmp/contract-backup.yaml")" "cp openapi.yaml elsewhere"

# Push rule: same cases as scripts/test-guard.sh. Antigravity has allow/deny only: named tags and pushes
# whose destination can't be confirmed are denied, each with its own reason (tag / unsure below).
TR=$(mktemp -d); TRR=$(mktemp -d)
trap 'rm -rf "$P" "$TR" "$TRR"; [[ -n "${own_repo:-}" ]] && rm -rf "$AGY_GUARD_REPO"' EXIT
git init -q --bare -b main "$TRR"
git -C "$TR" init -q -b main && git -C "$TR" -c user.email=t@t -c user.name=t commit -q --allow-empty -m init
git -C "$TR" config push.default simple # repo-local, so a global push.default can't change the results
git -C "$TR" branch feat && git -C "$TR" tag v1 && git -C "$TR" tag v2
git -C "$TR" remote add origin "$TRR" && git -C "$TR" push -q origin main feat
git -C "$TR" branch -q --set-upstream-to=origin/feat feat
git -C "$TR" branch -q --track track-main origin/main && git -C "$TR" branch -q no-upstream
TAG_REASON="Tag push: ask the user to confirm, then they run it or approve it."
tp() { # tp <block|unsure|tag|allow> <checked-out branch, or "detached"> <command> <label>
  local out d r got
  if [[ "$2" == detached ]]; then git -C "$TR" switch -q --detach main; else git -C "$TR" switch -q "$2"; fi
  out=$(jq -cn --arg c "$3" '{toolCall:{name:"run_command",args:{CommandLine:$c}}}' | AGY_GUARD_REPO="$TR" "$G" 2>/dev/null)
  d=$(jq -r '.decision // "invalid"' <<<"$out" 2>/dev/null); r=$(jq -r '.reason // ""' <<<"$out" 2>/dev/null)
  if [[ "$d" == deny && "$r" == "$TAG_REASON" ]]; then got=tag
  elif [[ "$d" == deny && "$r" == *"could not confirm where this push goes"* ]]; then got=unsure
  elif [[ "$d" == deny ]]; then got=block
  elif [[ "$d" == allow && -z "$r" ]]; then got=allow
  else got="decision=$d reason=$r"; fi
  if [[ "$got" == "$1" ]]; then echo "ok   [$2] $4"; else echo "FAIL (got $got, want $1) [$2]: $4"; fail=1; fi
}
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
tp unsure no-upstream "git push"                             "no refspec, branch without an upstream"
tp unsure detached "git push"                                "no refspec, detached HEAD"
tp unsure main 'echo "git push origin main'                  "unbalanced quote"
tp unsure main $'cat <<EOF\ngit push origin main'            "unterminated heredoc"
tp unsure feat 'echo $(git push origin feat'                 "unclosed \$("
tp unsure feat 'echo `git push origin feat'                  "unclosed backtick"
tp unsure feat "bash -c 'git push origin feat \"'"           "unbalanced quote inside bash -c"
tp block  feat 'git push origin "main'                       "unbalanced quote, but the target is main"
tp tag   main "git push origin v1"                           "named tag from a main checkout"
tp tag   feat "git push origin refs/tags/v1"                 "refs/tags/v1"
tp tag   main "git push origin v1 v2"                        "two named tags"
tp tag   main "git push origin feat v1"                      "feature branch plus a named tag"
exit $fail

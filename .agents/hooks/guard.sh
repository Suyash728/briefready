#!/bin/bash
# Antigravity CLI PreToolUse guard (registered in .agents/hooks.json). Same rules as .claude/hooks/guard.sh.
# Contract (https://antigravity.google/docs/hooks?tab=cli): stdin JSON has toolCall.name + toolCall.args;
# reply on stdout with {"decision":"allow"|"deny","reason":...} and exit 0. Needs jq + git.
input=$(cat)
tool=$(jq -r '.toolCall.name // ""' <<<"$input")
cmd=$(jq -r '.toolCall.args.CommandLine // ""' <<<"$input")
path=$(jq -r '.toolCall.args | (.AbsolutePath // .TargetFile // .SearchPath // "")' <<<"$input")
base=$(jq -r '.toolCall.args.Cwd // .workspacePaths[0] // "."' <<<"$input")
repo=${AGY_GUARD_REPO:-$base}

decide() { jq -cn --arg d "$1" --arg r "$2" 'if $r == "" then {decision: $d} else {decision: $d, reason: $r} end'; exit 0; }
block() { decide deny "Blocked: $1"; }
is_env() { local b; b=$(basename -- "$1"); [[ "$b" == .env* && "$b" != ".env.example" ]]; }

# True if a shell command writes to openapi.yaml (checked per ; && || | segment). Same logic as the Claude guard.
patch_edits_contract() { # any existing file named in the command is a patch that edits openapi.yaml
  local t f
  for t in $1; do
    t=${t#<}; [[ -z "$t" || "$t" == -* ]] && continue
    f=$t; [[ "$f" == /* ]] || f="$base/$f"
    [[ -f "$f" ]] && grep -qE '^(diff --git a/|\+\+\+ b/|--- a/)(.*/)?openapi\.yaml' "$f" 2>/dev/null && return 0
  done
  return 1
}
writes_openapi() {
  local whole=$1 seg toks t c0 last
  while IFS= read -r seg; do
    read -ra toks <<<"$seg"; [[ ${#toks[@]} -eq 0 ]] && continue
    [[ "${toks[0]}" =~ ^(sudo|command|env|nohup|time)$ ]] && toks=("${toks[@]:1}")
    c0=$(basename -- "${toks[0]:-}")
    if [[ "$c0" == patch || ( "$c0" == git && "${toks[1]:-}" =~ ^(apply|am)$ ) ]]; then
      [[ "$seg" == *openapi.yaml* ]] && return 0
      patch_edits_contract "$whole" && return 0
    fi
    [[ "$seg" == *openapi.yaml* ]] || continue
    [[ "$seg" =~ \>[[:space:]]*[^[:space:]]*openapi\.yaml ]] && return 0
    case "$c0" in
      sed|perl) for t in "${toks[@]:1}"; do [[ "$t" == --in-place* || "$t" =~ ^-[a-zA-Z]*i ]] && return 0; done ;;
      tee|rm|truncate|dd) return 0 ;;
      cp|mv|install|ln) last=${toks[-1]}; [[ "$(basename -- "$last")" == openapi.yaml ]] && return 0 ;;
      git) [[ "${toks[1]:-}" =~ ^(checkout|restore)$ ]] && return 0 ;;
    esac
  done < <(sed -E 's/(\|\||&&|;|\|)/\n/g' <<<"$whole")
  return 1
}

# ---------- push rule (same code in .claude/hooks/guard.sh) ----------
# A push is judged by the refs it would update (its refspecs), not by the checked-out branch, and only
# where `git push` really runs: at the start of a command or after ; && || | newline ( { $( or a
# backtick, after wrappers such as sudo/env/VAR=1, and inside bash -c / sh -c / eval strings. Text in
# heredocs (unless fed to a shell), quotes and echo/printf/cat arguments is data, not a push.
US=$'\x1f'
strip_heredocs() { # the command with heredoc bodies removed (kept when the heredoc feeds a shell)
  local line delim="" tabs=0 keep=0 cmp out="" re='<<(-?)[[:space:]]*["'"'"']?([A-Za-z_][A-Za-z0-9_]*)["'"'"']?'
  while IFS= read -r line || [[ -n "$line" ]]; do
    if [[ -n "$delim" ]]; then
      cmp=$line; ((tabs)) && cmp=${line#"${line%%[!$'\t']*}"}
      if [[ "$cmp" == "$delim" ]]; then delim=""; out+=$'\n'; elif ((keep)); then out+="$line"$'\n'; fi
      continue
    fi
    out+="$line"$'\n'
    if [[ "$line" =~ $re ]]; then
      delim=${BASH_REMATCH[2]}; tabs=0; keep=0; [[ "${BASH_REMATCH[1]}" == - ]] && tabs=1
      [[ "$line" =~ (^|[;\&|[:space:]])(bash|sh|zsh|dash|ksh)([[:space:]]|$) ]] && keep=1
    fi
  done <<<"$1"
  printf '%s' "$out"
  [[ -z "$delim" ]] # status 1: a heredoc was never terminated
}
PARSE_ERR=$'\x01parse-error'
split_commands() { # simple commands, NUL-terminated, words joined by $US; quotes removed, words kept whole
  local s=$1 n=${#1} i=0 c q="" word="" inword=0 line="" bt=0
  local -a stack=()
  _word() { ((inword)) && line+="${line:+$US}$word"; word=""; inword=0; }
  _cmd() { _word; [[ -n "$line" ]] && printf '%s\0' "$line"; line=""; }
  while ((i < n)); do
    c=${s:i:1}
    if [[ "$q" == "'" ]]; then [[ "$c" == "'" ]] && q="" || word+=$c; ((i++)); continue; fi
    if [[ "$c" == '\' ]]; then word+=${s:i+1:1}; inword=1; ((i += 2)); continue; fi
    if [[ "$c" == '$' && "${s:i+1:1}" == '(' ]]; then  # $( ... ): the outer word becomes dynamic
      word+='$('; inword=1; _cmd; stack+=("$q"); q=""; ((i += 2)); continue
    fi
    if [[ "$c" == '`' ]]; then
      if ((bt)); then _cmd; bt=0; q=${stack[-1]}; unset 'stack[-1]'
      else word+='$('; inword=1; _cmd; stack+=("$q"); q=""; bt=1; fi
      ((i++)); continue
    fi
    if [[ "$q" == '"' ]]; then [[ "$c" == '"' ]] && q="" || word+=$c; ((i++)); continue; fi
    case "$c" in
      "'" | '"') q=$c; inword=1 ;;
      ' ' | $'\t') _word ;;
      $'\n' | ';' | '&' | '|' | '(' | '{' | '}') _cmd ;;
      ')') _cmd; if ((${#stack[@]})); then q=${stack[-1]}; unset 'stack[-1]'; fi ;;
      *) word+=$c; inword=1 ;;
    esac
    ((i++))
  done
  _cmd
  # Unclosed quote, $( or backtick: report it, so the caller fails closed.
  [[ -z "$q" && $bt -eq 0 && ${#stack[@]} -eq 0 ]] || printf '%s\0' "$PARSE_ERR"
}
check_commands() { # $1 = shell text; sets PUSH_BLOCK, PUSH_UNSURE (could not tell) or adds to PUSH_TAGS
  local one text
  text=$(strip_heredocs "$1") || PUSH_UNSURE=${PUSH_UNSURE:-"a heredoc is never terminated"}
  while IFS= read -r -d '' one; do
    if [[ "$one" == "$PARSE_ERR" ]]; then
      PUSH_UNSURE=${PUSH_UNSURE:-"unbalanced quotes or an unclosed \$( or backtick"}; continue
    fi
    check_command "$one"
    [[ -n "$PUSH_BLOCK" ]] && return
  done < <(split_commands "$text")
}
check_command() { # one simple command (words joined by $US)
  local -a w pos
  local i=0 j t target name cur dir=$PUSH_REPO tagsflag=0
  IFS=$US read -r -d '' -a w < <(printf '%s' "$1")
  while ((i < ${#w[@]})); do # wrappers and assignments before the real command
    case "${w[i]}" in
      [A-Za-z_]*=*) ((i++)) ;;
      sudo | command | builtin | exec | nohup | time | xargs) ((i++)); while [[ "${w[i]:-}" == -* ]]; do ((i++)); done ;;
      env) ((i++)); while [[ "${w[i]:-}" == -* || "${w[i]:-}" == *=* ]]; do ((i++)); done ;;
      *) break ;;
    esac
  done
  case "$(basename -- "${w[i]:-}")" in
    bash | sh | zsh | dash | ksh)
      for ((j = i + 1; j < ${#w[@]}; j++)); do
        [[ "${w[j]}" =~ ^-[a-zA-Z]*c[a-zA-Z]*$ ]] && { check_commands "${w[j + 1]:-}"; return; }
      done
      return ;;
    eval) check_commands "$(printf '%s ' "${w[@]:i+1}")"; return ;;
    git) ;;
    *) return ;;
  esac
  for ((i++; i < ${#w[@]}; i++)); do # git's own options before the subcommand
    case "${w[i]}" in
      -C) ((i++)); [[ "${w[i]:-}" == /* ]] && dir=${w[i]} || dir="$PUSH_REPO/${w[i]:-}" ;;
      -c | --git-dir | --work-tree | --namespace | --exec-path) ((i++)) ;;
      -*) ;;
      *) break ;;
    esac
  done
  [[ "${w[i]:-}" == push ]] || return
  for ((i++; i < ${#w[@]}; i++)); do
    t=${w[i]}
    case "$t" in
      --all | --branches | --mirror) PUSH_BLOCK="git push $t updates every branch, main included."; return ;;
      --tags) tagsflag=1 ;;
      -o | --push-option | --repo | --receive-pack | --exec) ((i++)) ;;
      -*) ;;
      *) pos+=("$t") ;;
    esac
  done
  for t in "${pos[@]}"; do
    [[ "$t" == *'$'* ]] && { PUSH_BLOCK="git push target '$t' is computed at run time; name the branch or tag."; return; }
  done
  if ((tagsflag && ${#pos[@]} <= 1)); then
    PUSH_BLOCK="git push --tags pushes every tag; name the tags instead (git push origin <tag>...)."; return
  fi
  if ((${#pos[@]} <= 1)); then # no refspec: resolve where git would really push the checked-out branch
    cur=$(git -C "$dir" branch --show-current 2>/dev/null)
    [[ -n "$cur" ]] || { PUSH_UNSURE="git push without a refspec from a detached HEAD"; return; }
    [[ "$cur" == main || "$cur" == master ]] &&
      { PUSH_BLOCK="git push without a refspec pushes $cur; name the branch to push."; return; }
    target=$(git -C "$dir" rev-parse --symbolic-full-name '@{push}' 2>/dev/null) ||
      target=$(git -C "$dir" rev-parse --symbolic-full-name '@{upstream}' 2>/dev/null) || target=""
    if [[ -z "$target" ]]; then
      [[ "$(git -C "$dir" config push.default 2>/dev/null)" == current ]] && target=refs/heads/$cur
    fi
    [[ -n "$target" ]] || { PUSH_UNSURE="git push without a refspec: '$cur' has no upstream to resolve"; return; }
    name=${target#refs/remotes/*/}; name=${name#refs/heads/}
    [[ "$name" == main || "$name" == master ]] &&
      PUSH_BLOCK="git push without a refspec updates $name ('$cur' pushes to $target); name the destination branch."
    return
  fi
  for t in "${pos[@]:1}"; do
    t=${t#+}
    if [[ "$t" == *:* ]]; then target=${t#*:}; [[ -n "$target" ]] || target=${t%%:*}; else target=$t; fi
    [[ "$target" == HEAD ]] && target=$(git -C "$dir" branch --show-current 2>/dev/null)
    [[ -n "$target" ]] || { PUSH_BLOCK="git push of HEAD from a detached HEAD; name the branch."; return; }
    if [[ "$target" == refs/tags/* ]] ||
      { [[ "$target" != refs/* ]] && git -C "$dir" show-ref --verify --quiet "refs/tags/$target" &&
        ! git -C "$dir" show-ref --verify --quiet "refs/heads/$target"; }; then
      PUSH_TAGS+=("${target#refs/tags/}"); continue
    fi
    name=${target#refs/heads/}
    [[ "$name" == *'*'* ]] && { PUSH_BLOCK="git push with a wildcard refspec ($t) can update main."; return; }
    [[ "$name" == main || "$name" == master ]] &&
      { PUSH_BLOCK="no push may update $name (refspec '$t'). Push a branch and open a PR."; return; }
  done
}
push_verdict() { # $1 = command, $2 = repo; prints "block|unsure <reason>", "tags <names>" or "ok"
  PUSH_REPO=$2; PUSH_BLOCK=""; PUSH_UNSURE=""; PUSH_TAGS=()
  check_commands "$1"
  if [[ -n "$PUSH_BLOCK" ]]; then echo "block $PUSH_BLOCK"
  elif [[ -n "$PUSH_UNSURE" ]]; then echo "unsure $PUSH_UNSURE"
  elif ((${#PUSH_TAGS[@]})); then echo "tags ${PUSH_TAGS[*]}"
  else echo ok; fi
}

# 1) No push may update main/master. Antigravity has allow/deny only, so pushes whose destination can't be
#    confirmed (including commands that don't parse) and named tags are denied: the user runs or approves them.
if [[ "$tool" == "run_command" && "$cmd" == *push* ]]; then
  verdict=$(push_verdict "$cmd" "$repo")
  case "$verdict" in
    "block "*) block "${verdict#block }" ;;
    "unsure "*) block "could not confirm where this push goes (${verdict#unsure }). Ask the user." ;;
    "tags "*) decide deny "Tag push: ask the user to confirm, then they run it or approve it." ;;
  esac
fi

# 2) No .env* access (only .env.example), via file tools or shell.
[[ -n "$path" ]] && is_env "$path" && block ".env files are off-limits. Use .env.example."
if [[ "$tool" == "run_command" ]]; then
  while read -r tok; do
    [[ -n "$tok" ]] && is_env "$tok" && block ".env files are off-limits (ask the human to run env setup)."
  done < <(grep -oE "[^[:space:]\"'=<>|;&()]*\.env[[:alnum:]_.-]*" <<<"$cmd")
fi

# 3) openapi.yaml is the frozen contract: no file-tool edits, no shell writes.
if [[ "$tool" =~ ^(write_to_file|replace_file_content|multi_replace_file_content)$ && "$(basename -- "$path")" == "openapi.yaml" ]]; then
  block "openapi.yaml is the frozen contract. Ask the human."
fi
if [[ "$tool" == "run_command" ]] && writes_openapi "$cmd"; then
  block "openapi.yaml is the frozen contract (shell write). Ask the human."
fi
decide allow ""

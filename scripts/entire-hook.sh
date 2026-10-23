#!/bin/sh
# Capture is opt-in: ENTIRE_CAPTURE must be exactly 1 and entire must be installed.
# Fail closed by swallowing hook input and output on every failure, while always exiting 0.

if [ "${ENTIRE_CAPTURE:-}" != "1" ]; then
  cat >/dev/null
  exit 0
fi

if ! command -v entire >/dev/null 2>&1; then
  cat >/dev/null
  exit 0
fi

event=${1-}
case "$event" in
  session-start|session-end|stop|user-prompt-submit|post-tool-use|subagent-start|subagent-stop)
    ;;
  *)
    cat >/dev/null
    exit 0
    ;;
esac

in=$(mktemp "${TMPDIR:-/tmp}/entire-hook.XXXXXX" 2>/dev/null) || {
  cat >/dev/null
  exit 0
}
out=$(mktemp "${TMPDIR:-/tmp}/entire-hook.XXXXXX" 2>/dev/null) || {
  rm -f "$in" 2>/dev/null
  cat >/dev/null
  exit 0
}
trap 'rm -f "$in" "$out" 2>/dev/null' 0
trap 'exit 0' HUP INT TERM

if ! cat >"$in"; then
  exit 0
fi

if ENTIRE_TELEMETRY_OPTOUT=1 entire hooks codex "$event" <"$in" >"$out" 2>/dev/null; then
  cat "$out"
fi
exit 0

#!/bin/sh
# Capture is opt-in: ENTIRE_CAPTURE must be exactly 1 and entire must be installed.
# `.entire/settings.json` must be readable and keep push_sessions false; the
# shared `.entire/redactors/family-story-secrets.yaml` must be readable. If
# `.entire/settings.local.json` exists, it must be readable and set none of
# strategy_options, redaction, or checkpoints. Fail closed by swallowing hook
# input and output on every failure, while always exiting 0.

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

if ! root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." 2>/dev/null && pwd -P); then
  cat >/dev/null
  exit 0
fi
if [ -z "$root" ]; then
  cat >/dev/null
  exit 0
fi

settings="$root/.entire/settings.json"
if [ ! -f "$settings" ] || [ ! -r "$settings" ] || ! grep -Eq '"push_sessions"[[:space:]]*:[[:space:]]*false' "$settings" 2>/dev/null; then
  cat >/dev/null
  exit 0
fi

rules="$root/.entire/redactors/family-story-secrets.yaml"
if [ ! -f "$rules" ] || [ ! -r "$rules" ]; then
  cat >/dev/null
  exit 0
fi

local_settings="$root/.entire/settings.local.json"
if [ -e "$local_settings" ]; then
  if [ ! -r "$local_settings" ]; then
    cat >/dev/null
    exit 0
  fi
  grep -Eq '"(strategy_options|redaction|checkpoints)"' "$local_settings" 2>/dev/null
  grep_status=$?
  if [ "$grep_status" -eq 0 ] || [ "$grep_status" -gt 1 ]; then
    cat >/dev/null
    exit 0
  fi
fi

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

#!/bin/sh
# Capture is opt-in: ENTIRE_CAPTURE must be exactly 1 and entire must be installed.
# Node is required to validate readable project settings and optional local
# settings. Local top-level keys are limited to commit_linking, log_level,
# telemetry, sign_checkpoint_commits, absolute_git_hook_path, and external_agents.
# Effective settings must set strategy_options.push_sessions to false and
# redaction.pii.enabled to true. The global ~/.config/entire/settings.json layer
# is not read; per Entire's docs it applies only to keys unset by project and
# local files, and the project file sets both required keys. The shared
# `.entire/redactors/family-story-secrets.yaml` must be readable. Fail closed by
# swallowing hook input and output on every failure, while always exiting 0.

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
if ! command -v node >/dev/null 2>&1; then
  cat >/dev/null
  exit 0
fi

if [ ! -f "$settings" ] || [ ! -r "$settings" ]; then
  cat >/dev/null
  exit 0
fi

local_settings="$root/.entire/settings.local.json"
if [ -e "$local_settings" ]; then
  if [ ! -f "$local_settings" ] || [ ! -r "$local_settings" ]; then
    cat >/dev/null
    exit 0
  fi
else
  local_settings=
fi

if ! node -e '
"use strict";
const fs = require("fs");
const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const isPlainObject = (value) => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};
const define = (object, key, value) => {
  Object.defineProperty(object, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true
  });
};
const clone = (value) => {
  if (Array.isArray(value)) {
    const result = [];
    for (let index = 0; index < value.length; index += 1) result[index] = clone(value[index]);
    return result;
  }
  if (isPlainObject(value)) {
    const result = Object.create(null);
    for (const key of Object.keys(value)) define(result, key, clone(value[key]));
    return result;
  }
  return value;
};
const merge = (base, override) => {
  if (!isPlainObject(base) || !isPlainObject(override)) return clone(override);
  const result = Object.create(null);
  for (const key of Object.keys(base)) {
    define(result, key, hasOwn(override, key) ? merge(base[key], override[key]) : clone(base[key]));
  }
  for (const key of Object.keys(override)) {
    if (!hasOwn(base, key)) define(result, key, clone(override[key]));
  }
  return result;
};
const project = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
const local = process.argv[2] === "" ? JSON.parse("{}") : JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (!isPlainObject(project) || !isPlainObject(local)) throw new Error("settings must be plain objects");
const allowed = new Set([
  "commit_linking",
  "log_level",
  "telemetry",
  "sign_checkpoint_commits",
  "absolute_git_hook_path",
  "external_agents"
]);
for (const key of Object.keys(local)) {
  if (!allowed.has(key)) throw new Error("unsupported local setting");
}
const effective = merge(project, local);
if (!hasOwn(effective, "strategy_options") || !isPlainObject(effective.strategy_options) ||
    !hasOwn(effective.strategy_options, "push_sessions") || effective.strategy_options.push_sessions !== false) {
  throw new Error("push_sessions must be disabled");
}
if (!hasOwn(effective, "redaction") || !isPlainObject(effective.redaction) ||
    !hasOwn(effective.redaction, "pii") || !isPlainObject(effective.redaction.pii) ||
    !hasOwn(effective.redaction.pii, "enabled") || effective.redaction.pii.enabled !== true) {
  throw new Error("PII redaction must be enabled");
}
' "$settings" "$local_settings" </dev/null >/dev/null 2>&1; then
  cat >/dev/null
  exit 0
fi

rules="$root/.entire/redactors/family-story-secrets.yaml"
if [ ! -f "$rules" ] || [ ! -r "$rules" ]; then
  cat >/dev/null
  exit 0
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

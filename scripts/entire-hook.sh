#!/bin/sh
# Capture is opt-in: ENTIRE_CAPTURE must be exactly 1 and entire must be installed.
# Node is required to validate readable project settings and optional local
# settings. Local top-level keys are limited to commit_linking, log_level,
# telemetry, sign_checkpoint_commits, and absolute_git_hook_path.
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

validation_status=0
node -e '
"use strict";
const fs = require("fs");
const { TextDecoder } = require("util");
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
const allowed = [
  "commit_linking",
  "log_level",
  "telemetry",
  "sign_checkpoint_commits",
  "absolute_git_hook_path"
];
const protectedKeys = [
  "enabled", "strategy_options", "push_sessions", "redaction", "pii", ...allowed
];
const foldKey = (key) => key.toLowerCase().replace(/\u212a/g, "k").replace(/\u017f/g, "s");
const protectedByFold = new Map(protectedKeys.map((key) => [foldKey(key), key]));

class StrictJSONParser {
  constructor(source) {
    this.source = source;
    this.index = 0;
  }

  fail() {
    throw new Error("invalid or unsafe JSON");
  }

  whitespace() {
    while (/[ \t\r\n]/.test(this.source[this.index] || "")) this.index += 1;
  }

  string() {
    const start = this.index;
    this.index += 1;
    while (this.index < this.source.length) {
      const code = this.source.charCodeAt(this.index);
      if (code === 0x22) {
        this.index += 1;
        return JSON.parse(this.source.slice(start, this.index));
      }
      if (code < 0x20) this.fail();
      if (code === 0x5c) {
        this.index += 1;
        const escape = this.source[this.index];
        if (!escape) this.fail();
        if (escape === "u") {
          if (!/^[0-9a-fA-F]{4}$/.test(this.source.slice(this.index + 1, this.index + 5))) this.fail();
          this.index += 5;
          continue;
        }
        if (!("\"\\/bfnrt").includes(escape)) this.fail();
      }
      this.index += 1;
    }
    this.fail();
  }

  value() {
    this.whitespace();
    const next = this.source[this.index];
    if (next === String.fromCharCode(34)) return this.string();
    if (next === "{") return this.object();
    if (next === "[") return this.array();
    for (const [word, value] of [["true", true], ["false", false], ["null", null]]) {
      if (this.source.slice(this.index, this.index + word.length) === word) {
        this.index += word.length;
        return value;
      }
    }
    const number = this.source.slice(this.index).match(/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/);
    if (number) {
      this.index += number[0].length;
      const parsed = Number(number[0]);
      if (!Number.isFinite(parsed)) this.fail();
      return parsed;
    }
    this.fail();
  }

  object() {
    const result = Object.create(null);
    const exactKeys = new Set();
    const foldedKeys = new Set();
    this.index += 1;
    this.whitespace();
    if (this.source[this.index] === "}") {
      this.index += 1;
      return result;
    }
    while (true) {
      this.whitespace();
      if (this.source[this.index] !== String.fromCharCode(34)) this.fail();
      const key = this.string();
      const folded = foldKey(key);
      if (exactKeys.has(key) || foldedKeys.has(folded)) this.fail();
      const protectedKey = protectedByFold.get(folded);
      if (protectedKey && protectedKey !== key) this.fail();
      exactKeys.add(key);
      foldedKeys.add(folded);
      this.whitespace();
      if (this.source[this.index] !== ":") this.fail();
      this.index += 1;
      define(result, key, this.value());
      this.whitespace();
      if (this.source[this.index] === "}") {
        this.index += 1;
        return result;
      }
      if (this.source[this.index] !== ",") this.fail();
      this.index += 1;
    }
  }

  array() {
    const result = [];
    this.index += 1;
    this.whitespace();
    if (this.source[this.index] === "]") {
      this.index += 1;
      return result;
    }
    while (true) {
      result.push(this.value());
      this.whitespace();
      if (this.source[this.index] === "]") {
        this.index += 1;
        return result;
      }
      if (this.source[this.index] !== ",") this.fail();
      this.index += 1;
    }
  }

  parse() {
    const result = this.value();
    this.whitespace();
    if (this.index !== this.source.length) this.fail();
    return result;
  }
}

const parseFile = (file) => {
  const bytes = fs.readFileSync(file);
  return new StrictJSONParser(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)).parse();
};

function main() {
  let project;
  let local;
  try {
    project = parseFile(process.argv[1]);
    local = process.argv[2] === "" ? Object.create(null) : parseFile(process.argv[2]);
    if (!isPlainObject(project) || !isPlainObject(local)) throw new Error("settings must be plain objects");
  } catch (_) {
    process.exitCode = 1;
    return;
  }

  if (hasOwn(local, "enabled") && local.enabled === false) {
    process.stderr.write("entire-hook: capture skipped: .entire/settings.local.json sets enabled=false; Entire capture stays off.\n");
    process.exitCode = 3;
    return;
  }

  try {
    const allowedSet = new Set(allowed);
    for (const key of Object.keys(local)) {
      if (!allowedSet.has(key)) throw new Error("unsupported local setting");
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
  } catch (_) {
    process.exitCode = 1;
  }
}

main();
' "$settings" "$local_settings" </dev/null >/dev/null || validation_status=$?
if [ "$validation_status" -ne 0 ]; then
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

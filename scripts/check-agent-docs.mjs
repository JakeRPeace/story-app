#!/usr/bin/env node
/**
 * Executable checks replacing mechanically enforceable agent-doc prose.
 *
 * Checks:
 *   1. codex-config                (.codex/config.toml model, permissions, env filters)
 *   2. codex-agents                (.codex/agents/*.toml naming, schema, no sandbox_mode, read-only rules)
 *   3. entire-lockdown             (.entire/settings.json, redactors, .codex/hooks.json pins, git-hooks)
 *   4. expo-routes-and-cng         (apps/app/src/app/ routes only; no tracked/unignored ios/ or android/)
 *   5. client-secrets-and-defaults (no server secret env names in app client/config; eas.json defaults)
 *   6. supabase-function-jwt       (supabase/config.toml verify_jwt coverage for every Edge Function)
 *   7. doc-links                   (relative Markdown links, GitHub slugs, and plain-text file.md#anchor refs)
 *
 * Strictly never reads any .env* file.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* -------------------------------------------------------------------------- */
/* Strict TOML parser (tables, [[arrays]], dotted keys, arrays, inline tables) */
/* -------------------------------------------------------------------------- */

function stripTomlComment(str) {
  let inQuote = null;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (!inQuote && ch === '#') return str.slice(0, i);
    if (ch === '"' && inQuote !== "'") {
      if (inQuote === '"') {
        let bs = 0;
        for (let k = i - 1; k >= 0 && str[k] === '\\'; k -= 1) bs += 1;
        if (bs % 2 === 0) inQuote = null;
      } else {
        inQuote = '"';
      }
    } else if (ch === "'" && inQuote !== '"') {
      inQuote = inQuote === "'" ? null : "'";
    }
  }
  return str;
}

function parseTomlKeyPath(raw, lineNum) {
  const parts = [];
  let i = 0;
  const s = raw.trim();
  if (!s) throw new Error(`unsupported TOML construct at line ${lineNum}: empty key`);

  while (i < s.length) {
    while (i < s.length && /\s/.test(s[i])) i += 1;
    if (i >= s.length) break;

    if (s[i] === '"') {
      let j = i + 1;
      while (j < s.length) {
        if (s[j] === '\\') {
          j += 2;
          continue;
        }
        if (s[j] === '"') break;
        j += 1;
      }
      if (j >= s.length) {
        throw new Error(`unsupported TOML construct at line ${lineNum}: unclosed quoted key`);
      }
      try {
        parts.push(JSON.parse(s.slice(i, j + 1)));
      } catch {
        throw new Error(`unsupported TOML construct at line ${lineNum}: invalid quoted key ${s.slice(i, j + 1)}`);
      }
      i = j + 1;
    } else if (s[i] === "'") {
      const j = s.indexOf("'", i + 1);
      if (j === -1) {
        throw new Error(`unsupported TOML construct at line ${lineNum}: unclosed literal key`);
      }
      parts.push(s.slice(i + 1, j));
      i = j + 1;
    } else {
      let j = i;
      while (j < s.length && /[A-Za-z0-9_-]/.test(s[j])) j += 1;
      if (j === i) {
        throw new Error(`unsupported TOML construct at line ${lineNum}: invalid key syntax near "${s.slice(i)}"`);
      }
      parts.push(s.slice(i, j));
      i = j;
    }

    while (i < s.length && /\s/.test(s[i])) i += 1;
    if (i < s.length) {
      if (s[i] !== '.') {
        throw new Error(`unsupported TOML construct at line ${lineNum}: expected "." in key path near "${s.slice(i)}"`);
      }
      i += 1;
      while (i < s.length && /\s/.test(s[i])) i += 1;
      if (i >= s.length) {
        throw new Error(`unsupported TOML construct at line ${lineNum}: trailing "." in key path`);
      }
    }
  }
  return parts;
}

function splitTopLevel(raw, sep, lineNum) {
  const items = [];
  let start = 0;
  let inQuote = null;
  let bracketDepth = 0;
  let braceDepth = 0;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inQuote === '"') {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === '"') inQuote = null;
      continue;
    }
    if (inQuote === "'") {
      if (ch === "'") inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth -= 1;
    } else if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth -= 1;
    } else if (ch === sep && bracketDepth === 0 && braceDepth === 0) {
      items.push(raw.slice(start, i));
      start = i + 1;
    }
  }
  if (inQuote || bracketDepth !== 0 || braceDepth !== 0) {
    throw new Error(`unsupported TOML construct at line ${lineNum}: unbalanced quotes or brackets in "${raw.slice(0, 40)}"`);
  }
  items.push(raw.slice(start));
  return items;
}

function findTopLevelEquals(line) {
  let inQuote = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuote === '"') {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === '"') inQuote = null;
      continue;
    }
    if (inQuote === "'") {
      if (ch === "'") inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
    } else if (ch === '=') {
      return i;
    }
  }
  return -1;
}

function setDottedKey(target, keyParts, value, lineNum) {
  let obj = target;
  for (let k = 0; k < keyParts.length - 1; k += 1) {
    const part = keyParts[k];
    if (obj[part] === undefined) {
      obj[part] = {};
    } else if (typeof obj[part] !== 'object' || obj[part] === null || Array.isArray(obj[part])) {
      throw new Error(`unsupported TOML construct at line ${lineNum}: key conflict at "${part}"`);
    }
    obj = obj[part];
  }
  obj[keyParts[keyParts.length - 1]] = value;
}

function parseTomlValue(raw, lineNum) {
  const s = raw.trim();
  if (!s) {
    throw new Error(`unsupported TOML construct at line ${lineNum}: missing value`);
  }
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    try {
      return JSON.parse(s);
    } catch {
      throw new Error(`unsupported TOML construct at line ${lineNum}: invalid basic string ${s}`);
    }
  }
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2 && !s.slice(1, -1).includes("'")) {
    return s.slice(1, -1);
  }
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (/^[+-]?\d(?:_?\d)*$/.test(s)) {
    return Number(s.replace(/_/g, ''));
  }
  if (/^[+-]?\d(?:_?\d)*(?:\.\d(?:_?\d)*)?(?:[eE][+-]?\d(?:_?\d)*)?$/.test(s)) {
    return Number(s.replace(/_/g, ''));
  }
  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return [];
    const parts = splitTopLevel(inner, ',', lineNum);
    const arr = [];
    for (let idx = 0; idx < parts.length; idx += 1) {
      const part = parts[idx].trim();
      if (!part) {
        if (idx === parts.length - 1) continue; // trailing comma allowed in TOML arrays
        throw new Error(`unsupported TOML construct at line ${lineNum}: empty array element`);
      }
      arr.push(parseTomlValue(part, lineNum));
    }
    return arr;
  }
  if (s.startsWith('{') && s.endsWith('}')) {
    const inner = s.slice(1, -1).trim();
    const table = {};
    if (!inner) return table;
    const entries = splitTopLevel(inner, ',', lineNum);
    for (const entry of entries) {
      const trimmed = entry.trim();
      if (!trimmed) {
        throw new Error(`unsupported TOML construct at line ${lineNum}: empty inline table entry`);
      }
      const eqIdx = findTopLevelEquals(trimmed);
      if (eqIdx === -1) {
        throw new Error(`unsupported TOML construct at line ${lineNum}: invalid inline table entry "${trimmed}"`);
      }
      const keyParts = parseTomlKeyPath(trimmed.slice(0, eqIdx), lineNum);
      const val = parseTomlValue(trimmed.slice(eqIdx + 1), lineNum);
      setDottedKey(table, keyParts, val, lineNum);
    }
    return table;
  }
  throw new Error(`unsupported TOML construct at line ${lineNum}: cannot parse value "${s.slice(0, 60)}"`);
}

function bracketBalance(str) {
  let inQuote = null;
  let depth = 0;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (inQuote === '"') {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === '"') inQuote = null;
      continue;
    }
    if (inQuote === "'") {
      if (ch === "'") inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") inQuote = ch;
    else if (ch === '[') depth += 1;
    else if (ch === ']') depth -= 1;
  }
  return depth;
}

function parseSimpleToml(source) {
  const result = {};
  let current = result;
  const lines = source.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    // Array of tables: [[a.b]]
    if (trimmed.startsWith('[[')) {
      const clean = stripTomlComment(trimmed).trim();
      if (!clean.endsWith(']]')) {
        throw new Error(`unsupported TOML construct at line ${lineNum}: malformed array-of-tables header "${trimmed}"`);
      }
      const parts = parseTomlKeyPath(clean.slice(2, -2), lineNum);
      let node = result;
      for (let k = 0; k < parts.length - 1; k += 1) {
        const part = parts[k];
        if (node[part] === undefined) {
          node[part] = {};
        } else if (Array.isArray(node[part])) {
          node = node[part][node[part].length - 1];
          continue;
        } else if (typeof node[part] !== 'object' || node[part] === null) {
          throw new Error(`unsupported TOML construct at line ${lineNum}: table path conflict at "${part}"`);
        }
        node = node[part];
      }
      const leaf = parts[parts.length - 1];
      if (node[leaf] === undefined) {
        node[leaf] = [];
      } else if (!Array.isArray(node[leaf])) {
        throw new Error(`unsupported TOML construct at line ${lineNum}: "${leaf}" is already a table, not an array of tables`);
      }
      const item = {};
      node[leaf].push(item);
      current = item;
      continue;
    }

    // Table header: [a.b."c"]
    if (trimmed.startsWith('[')) {
      const clean = stripTomlComment(trimmed).trim();
      if (!clean.endsWith(']')) {
        throw new Error(`unsupported TOML construct at line ${lineNum}: malformed table header "${trimmed}"`);
      }
      const parts = parseTomlKeyPath(clean.slice(1, -1), lineNum);
      let node = result;
      for (const part of parts) {
        if (node[part] === undefined) {
          node[part] = {};
        } else if (Array.isArray(node[part])) {
          node = node[part][node[part].length - 1];
          continue;
        } else if (typeof node[part] !== 'object' || node[part] === null) {
          throw new Error(`unsupported TOML construct at line ${lineNum}: table path conflict at "${part}"`);
        }
        node = node[part];
      }
      current = node;
      continue;
    }

    // Key = Value (supports dotted keys)
    const eqIdx = findTopLevelEquals(trimmed);
    if (eqIdx === -1) {
      throw new Error(`unsupported TOML construct at line ${lineNum}: unexpected line "${trimmed.slice(0, 60)}"`);
    }
    const keyParts = parseTomlKeyPath(trimmed.slice(0, eqIdx), lineNum);
    let rawVal = trimmed.slice(eqIdx + 1).trim();

    // Multiline """ or ''' string
    if (rawVal.startsWith('"""') || rawVal.startsWith("'''")) {
      const delim = rawVal.slice(0, 3);
      let body = rawVal.slice(3);
      const endIdx = body.indexOf(delim);
      if (endIdx !== -1) {
        const trailing = stripTomlComment(body.slice(endIdx + 3)).trim();
        if (trailing) {
          throw new Error(`unsupported TOML construct at line ${lineNum}: unexpected trailing tokens after ${delim}`);
        }
        setDottedKey(current, keyParts, body.slice(0, endIdx), lineNum);
      } else {
        const chunks = body.length > 0 ? [body] : [];
        let closed = false;
        while (i + 1 < lines.length) {
          i += 1;
          const next = lines[i];
          const closeAt = next.indexOf(delim);
          if (closeAt !== -1) {
            chunks.push(next.slice(0, closeAt));
            const trailing = stripTomlComment(next.slice(closeAt + 3)).trim();
            if (trailing) {
              throw new Error(`unsupported TOML construct at line ${i + 1}: unexpected trailing tokens after ${delim}`);
            }
            closed = true;
            break;
          }
          chunks.push(next);
        }
        if (!closed) {
          throw new Error(`unsupported TOML construct at line ${lineNum}: unclosed multiline ${delim} string`);
        }
        setDottedKey(current, keyParts, chunks.join('\n'), lineNum);
      }
      continue;
    }

    // Multiline array support
    rawVal = stripTomlComment(rawVal).trim();
    if (rawVal.startsWith('[')) {
      let depth = bracketBalance(rawVal);
      while (depth > 0 && i + 1 < lines.length) {
        i += 1;
        const nextClean = stripTomlComment(lines[i]).trim();
        if (nextClean) {
          rawVal += ` ${nextClean}`;
          depth = bracketBalance(rawVal);
        }
      }
      if (depth !== 0) {
        throw new Error(`unsupported TOML construct at line ${lineNum}: unclosed array`);
      }
    }

    const parsedVal = parseTomlValue(rawVal, lineNum);
    setDottedKey(current, keyParts, parsedVal, lineNum);
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function hasKeyRecursive(obj, targetKey) {
  if (!obj || typeof obj !== 'object') return false;
  if (Array.isArray(obj)) {
    return obj.some((item) => hasKeyRecursive(item, targetKey));
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k === targetKey) return true;
    if (typeof v === 'object' && v !== null && hasKeyRecursive(v, targetKey)) return true;
  }
  return false;
}

function walkFiles(dir, { skipDirs = new Set(['node_modules', '.git', '.expo', 'dist']) } = {}) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.env')) continue; // Never touch .env* files.
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      out.push(...walkFiles(full, { skipDirs }));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function isGitWorktree(root) {
  try {
    const out = execFileSync('git', ['rev-parse', '--is-inside-work-tree'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out === 'true';
  } catch {
    return false;
  }
}

function gitHasTrackedFiles(root, relPath) {
  try {
    const out = execFileSync('git', ['ls-files', '--', relPath], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out.length > 0;
  } catch {
    return false;
  }
}

function gitIsIgnored(root, relPath) {
  try {
    execFileSync('git', ['check-ignore', '-q', '--', relPath], {
      cwd: root,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Strip JS/TS comments and string/template literal contents so export detection
 * does not match comments or string literals.
 */
function stripJsCommentsAndStrings(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < src.length && src[i] !== '\n') i += 1;
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
      i += 2;
      out += ' ';
      continue;
    }
    // Single or double quoted string
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      while (i < src.length) {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (src[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      out += '""';
      continue;
    }
    // Template literal
    if (ch === '`') {
      i += 1;
      while (i < src.length) {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (src[i] === '`') {
          i += 1;
          break;
        }
        i += 1;
      }
      out += '""';
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Return Markdown lines outside fenced code blocks (``` or ~~~).
 */
function stripMarkdownCodeFences(content) {
  const lines = content.split(/\r?\n/);
  const out = [];
  let fenceChar = null;
  let fenceLen = 0;

  for (const line of lines) {
    const trimmed = line.trimStart();
    if (!fenceChar) {
      const open = trimmed.match(/^(`{3,}|~{3,})/);
      if (open) {
        fenceChar = open[1][0];
        fenceLen = open[1].length;
        continue;
      }
      out.push(line);
    } else {
      const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`);
      if (closeRe.test(trimmed)) {
        fenceChar = null;
        fenceLen = 0;
      }
    }
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Check 1: codex-config                                                      */
/* -------------------------------------------------------------------------- */

function checkCodexConfig(root) {
  const errors = [];
  const file = path.join(root, '.codex/config.toml');
  if (!fs.existsSync(file)) {
    return ['Missing .codex/config.toml. Restore it with Codex model, permissions, and shell_environment_policy settings.'];
  }
  let cfg;
  try {
    cfg = parseSimpleToml(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return [`.codex/config.toml: ${err.message}`];
  }

  if (cfg.model !== 'gpt-6.1-terra') {
    errors.push(`.codex/config.toml: expected model = "gpt-6.1-terra" (got ${JSON.stringify(cfg.model)}). Set model = "gpt-6.1-terra".`);
  }
  if (cfg.model_reasoning_effort !== 'medium') {
    errors.push(`.codex/config.toml: expected model_reasoning_effort = "medium" (got ${JSON.stringify(cfg.model_reasoning_effort)}). Set model_reasoning_effort = "medium".`);
  }
  if (cfg.agents?.default_subagent_model !== 'gpt-6.1-terra') {
    errors.push(`.codex/config.toml: expected [agents].default_subagent_model = "gpt-6.1-terra" (got ${JSON.stringify(cfg.agents?.default_subagent_model)}). Set default_subagent_model = "gpt-6.1-terra" under [agents].`);
  }
  if (hasKeyRecursive(cfg, 'sandbox_mode')) {
    errors.push('.codex/config.toml: sandbox_mode must not be set because it disables permission profiles. Remove sandbox_mode and keep default_permissions = "family-story".');
  }
  if (cfg.default_permissions !== 'family-story') {
    errors.push(`.codex/config.toml: expected default_permissions = "family-story" (got ${JSON.stringify(cfg.default_permissions)}). Set default_permissions = "family-story".`);
  }

  const profile = cfg.permissions?.['family-story'];
  if (!profile || profile.extends !== ':workspace') {
    errors.push('.codex/config.toml: [permissions.family-story] must set extends = ":workspace".');
  }
  if (profile?.filesystem?.glob_scan_max_depth !== 6) {
    errors.push('.codex/config.toml: [permissions.family-story.filesystem] must set glob_scan_max_depth = 6.');
  }
  const wsRoots = profile?.filesystem?.[':workspace_roots'];
  if (wsRoots?.['**/.env'] !== 'deny' || wsRoots?.['**/.env.*'] !== 'deny') {
    errors.push('.codex/config.toml: [permissions.family-story.filesystem.":workspace_roots"] must deny both "**/.env" and "**/.env.*".');
  }

  const envPolicy = cfg.shell_environment_policy;
  if (!envPolicy || envPolicy.ignore_default_excludes !== false) {
    errors.push('.codex/config.toml: [shell_environment_policy] must set ignore_default_excludes = false so built-in KEY/SECRET/TOKEN exclusions apply.');
  }
  if (envPolicy && Object.prototype.hasOwnProperty.call(envPolicy, 'exclude')) {
    errors.push('.codex/config.toml: remove legacy [shell_environment_policy].exclude array and use keyed [shell_environment_policy.filters] instead.');
  }
  const requiredFilters = [
    'GITHUB_TOKEN',
    'GH_TOKEN',
    'MUX_*',
    'RESEND_*',
    'EXPO_TOKEN',
    'PGPASSWORD',
    'POSTGRES_PASSWORD',
    '*SUPABASE*',
    'DATABASE_URL',
    'DIRECT_URL',
    '*SECRET*',
    '*TOKEN*',
    '*PASSWORD*',
    '*KEY*',
  ];
  const filters = envPolicy?.filters ?? {};
  for (const key of requiredFilters) {
    if (filters[key] !== 'exclude') {
      errors.push(`.codex/config.toml: missing [shell_environment_policy.filters] "${key}" = "exclude". Add it to keep secrets out of Codex shells.`);
    }
  }
  return errors;
}

/* -------------------------------------------------------------------------- */
/* Check 2: codex-agents                                                      */
/* -------------------------------------------------------------------------- */

function checkCodexAgents(root) {
  const errors = [];
  const dir = path.join(root, '.codex/agents');
  if (!fs.existsSync(dir)) {
    return ['Missing .codex/agents directory. Restore FFIX specialist TOML definitions.'];
  }
  const entries = fs.readdirSync(dir).filter((f) => f.endsWith('.toml')).sort();
  const seen = new Set();
  const readOnlyRoles = new Set(['beatrix', 'eiko', 'freya', 'moguo']);
  const nonModifyRe = /(?:never\s+modify\s+code|do\s+not\s+(?:[^.\n]*?\b)?(?:edit\s+(?:product\s+)?code|change\s+files))/i;

  for (const filename of entries) {
    const base = filename.slice(0, -'.toml'.length);
    seen.add(base);
    const rel = `.codex/agents/${filename}`;
    if (!/^[a-z]+$/.test(base)) {
      errors.push(`${rel}: subagent filename must be a lowercase single-word identifier (^[a-z]+\\.toml$, per FFIX naming rule). Rename ${filename}.`);
    }
    let cfg;
    try {
      cfg = parseSimpleToml(fs.readFileSync(path.join(dir, filename), 'utf8'));
    } catch (err) {
      errors.push(`${rel}: ${err.message}`);
      continue;
    }
    if (cfg.name !== base) {
      errors.push(`${rel}: expected name = "${base}" to match filename (got ${JSON.stringify(cfg.name)}). Set name = "${base}".`);
    }
    if (typeof cfg.description !== 'string' || !cfg.description.trim()) {
      errors.push(`${rel}: missing non-empty description. Add a concise role description.`);
    }
    if (typeof cfg.developer_instructions !== 'string' || !cfg.developer_instructions.trim()) {
      errors.push(`${rel}: missing non-empty developer_instructions. Add role instructions.`);
    } else if (readOnlyRoles.has(base) && !nonModifyRe.test(cfg.developer_instructions)) {
      errors.push(`${rel}: read-only role must explicitly forbid modifying/editing code or files in developer_instructions.`);
    }
    if (hasKeyRecursive(cfg, 'sandbox_mode')) {
      errors.push(`${rel}: remove unsupported sandbox_mode key (subagents inherit parent permissions; read-only boundaries belong in instructions and codex exec -s read-only).`);
    }
  }

  for (const required of ['beatrix', 'eiko', 'freya', 'garnet', 'moguo', 'vivi', 'zidane']) {
    if (!seen.has(required)) {
      errors.push(`.codex/agents: missing established specialist "${required}.toml". Restore .codex/agents/${required}.toml.`);
    }
  }
  return errors;
}

/* -------------------------------------------------------------------------- */
/* Check 3: entire-lockdown                                                   */
/* -------------------------------------------------------------------------- */

function checkEntireLockdown(root) {
  const errors = [];

  // 1. .entire/settings.json
  const settingsPath = path.join(root, '.entire/settings.json');
  if (!fs.existsSync(settingsPath)) {
    errors.push('Missing .entire/settings.json. Restore it with push_sessions=false and redaction.pii.enabled=true.');
  } else {
    let settings;
    try {
      settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    } catch (err) {
      errors.push(`.entire/settings.json: invalid JSON (${err.message}). Fix syntax.`);
    }
    if (settings) {
      if (settings.strategy_options?.push_sessions !== false) {
        errors.push('.entire/settings.json: set strategy_options.push_sessions to false so Entire never pushes sessions.');
      }
      if (settings.redaction?.pii?.enabled !== true) {
        errors.push('.entire/settings.json: set redaction.pii.enabled to true.');
      }
      for (const field of ['email', 'phone', 'address']) {
        if (settings.redaction?.pii?.[field] !== true) {
          errors.push(`.entire/settings.json: set redaction.pii.${field} to true.`);
        }
      }
      if (settings.redaction?.externalize_images !== false) {
        errors.push('.entire/settings.json: set redaction.externalize_images to false.');
      }
      if (settings.telemetry !== false) {
        errors.push('.entire/settings.json: set telemetry to false.');
      }
    }
  }

  // 2. Shared secret redactor pack
  const redactorPath = path.join(root, '.entire/redactors/family-story-secrets.yaml');
  if (!fs.existsSync(redactorPath) || fs.statSync(redactorPath).size === 0) {
    errors.push('Missing or empty .entire/redactors/family-story-secrets.yaml. Restore the shared secret redactor pack.');
  }

  // 3. .codex/hooks.json pins scripts/entire-hook.sh blob SHA across EVERY event and hook entry
  const hookScriptPath = path.join(root, 'scripts/entire-hook.sh');
  const hooksJsonPath = path.join(root, '.codex/hooks.json');
  if (!fs.existsSync(hookScriptPath)) {
    errors.push('Missing scripts/entire-hook.sh. Restore the opt-in Entire hook wrapper.');
  } else if (!fs.existsSync(hooksJsonPath)) {
    errors.push('Missing .codex/hooks.json. Restore the 7 pinned opt-in hook commands.');
  } else {
    const wantSha = execFileSync('git', ['hash-object', hookScriptPath], { encoding: 'utf8' }).trim();
    const shaPinRe = new RegExp(`=\\s*["']?${wantSha}["']?(?:\\s|\\]|$)`);
    const optInRe = /\[\s*"?\$\{ENTIRE_CAPTURE(?::-)?\}"?\s*=\s*["']?1["']?\s*\]\s*\|\|/;

    let hooksConfig;
    try {
      hooksConfig = JSON.parse(fs.readFileSync(hooksJsonPath, 'utf8'));
    } catch (err) {
      errors.push(`.codex/hooks.json: invalid JSON (${err.message}). Fix syntax.`);
    }
    if (hooksConfig) {
      const hooksMap = hooksConfig.hooks;
      if (!hooksMap || typeof hooksMap !== 'object' || Array.isArray(hooksMap)) {
        errors.push('.codex/hooks.json: missing top-level "hooks" object.');
      } else {
        const expectedEvents = [
          'SessionStart',
          'UserPromptSubmit',
          'Stop',
          'SessionEnd',
          'SubagentStart',
          'SubagentStop',
          'PostToolUse',
        ];
        for (const event of expectedEvents) {
          if (!Object.prototype.hasOwnProperty.call(hooksMap, event)) {
            errors.push(`.codex/hooks.json: missing required hook event "${event}".`);
          }
        }
        // Inspect EVERY event, EVERY group, and EVERY hook entry (including any extra events/hooks)
        for (const [event, groups] of Object.entries(hooksMap)) {
          if (!Array.isArray(groups) || groups.length === 0) {
            errors.push(`.codex/hooks.json (${event}): expected a non-empty array of hook groups.`);
            continue;
          }
          for (let gi = 0; gi < groups.length; gi += 1) {
            const innerHooks = groups[gi]?.hooks;
            if (!Array.isArray(innerHooks) || innerHooks.length === 0) {
              errors.push(`.codex/hooks.json (${event}[${gi}]): expected a non-empty "hooks" array.`);
              continue;
            }
            for (let hi = 0; hi < innerHooks.length; hi += 1) {
              const cmd = innerHooks[hi]?.command;
              const loc = `.codex/hooks.json (${event}[${gi}].hooks[${hi}])`;
              if (typeof cmd !== 'string' || !cmd.trim()) {
                errors.push(`${loc}: missing hook command string.`);
                continue;
              }
              if (!optInRe.test(cmd)) {
                errors.push(`${loc}: hook must explicitly gate on ENTIRE_CAPTURE=1 opt-in (e.g. [ "\${ENTIRE_CAPTURE:-}" = 1 ] || ...).`);
              }
              if (!cmd.includes('scripts/entire-hook.sh') || !shaPinRe.test(cmd)) {
                errors.push(`${loc}: scripts/entire-hook.sh pin mismatch; pin every hook command to ${wantSha}.`);
              }
            }
          }
        }
      }
    }
  }

  // 4. Git hook wrappers
  const prePushPath = path.join(root, 'scripts/git-hooks/pre-push');
  if (!fs.existsSync(prePushPath)) {
    errors.push('Missing scripts/git-hooks/pre-push. Restore the Entire ref push guard.');
  } else if ((fs.statSync(prePushPath).mode & 0o111) === 0) {
    errors.push('scripts/git-hooks/pre-push is not executable. Run chmod +x scripts/git-hooks/pre-push.');
  }
  const pushToCheckout = path.join(root, 'scripts/git-hooks/push-to-checkout');
  if (fs.existsSync(pushToCheckout)) {
    errors.push('scripts/git-hooks/push-to-checkout must not exist because it replaces Git\'s built-in updateInstead behavior. Delete scripts/git-hooks/push-to-checkout.');
  }

  return errors;
}

/* -------------------------------------------------------------------------- */
/* Check 4: expo-routes-and-cng                                               */
/* -------------------------------------------------------------------------- */

function checkExpoRoutesAndCng(root) {
  const errors = [];
  const inGit = isGitWorktree(root);

  for (const nativeDir of ['ios', 'android']) {
    const relDir = `apps/app/${nativeDir}`;
    const full = path.join(root, relDir);
    if (inGit && gitHasTrackedFiles(root, relDir)) {
      errors.push(`${relDir}/ has tracked files (CNG generates native folders). Untrack and delete ${relDir}/, and configure native behavior in apps/app/app.json, apps/app/app.config.ts, or config plugins.`);
      continue;
    }
    if (fs.existsSync(full)) {
      // Allow untracked local `expo prebuild` output only when git-ignored.
      if (!inGit || !gitIsIgnored(root, relDir)) {
        errors.push(`${relDir}/ exists and is not git-ignored (CNG generates native folders). Delete ${relDir}/ or ensure it stays git-ignored and untracked.`);
      }
    }
  }

  const appDir = path.join(root, 'apps/app/src/app');
  if (!fs.existsSync(appDir)) {
    errors.push('Missing apps/app/src/app/ directory.');
    return errors;
  }

  for (const file of walkFiles(appDir)) {
    const rel = path.relative(root, file);
    if (/\.(test|spec)\.[jt]sx?$/.test(file)) {
      errors.push(`${rel}: test file inside apps/app/src/app/ becomes an Expo Router route. Move it outside src/app/.`);
      continue;
    }
    if (file.endsWith('.d.ts')) {
      continue; // TypeScript declaration files are not routes.
    }
    if (/\+api\.[jt]sx?$/.test(file)) {
      const stripped = stripJsCommentsAndStrings(fs.readFileSync(file, 'utf8'));
      const hasHttpHandler = /\bexport\s+(?:async\s+)?(?:function|const|let|var)\s+(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/.test(stripped)
        || /\bexport\s*\{[^}]*\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/.test(stripped);
      if (!hasHttpHandler) {
        errors.push(`${rel}: Expo Router API route (+api) must export an HTTP method handler (GET/POST/PUT/PATCH/DELETE/HEAD/OPTIONS).`);
      }
      continue;
    }
    if (!file.endsWith('.tsx')) {
      errors.push(`${rel}: non-route file inside apps/app/src/app/. Move non-route modules (components, hooks, utils, tests) outside src/app/.`);
      continue;
    }
    const stripped = stripJsCommentsAndStrings(fs.readFileSync(file, 'utf8'));
    const hasDefaultExport =
      /\bexport\s+default\b/.test(stripped) ||
      /\bexport\s*\{[^}]*\bas\s+default\b/.test(stripped);
    if (!hasDefaultExport) {
      errors.push(`${rel}: file inside apps/app/src/app/ has no default export. Every screen/layout in src/app/ must default-export a component; move helpers outside src/app/.`);
    }
  }
  return errors;
}

/* -------------------------------------------------------------------------- */
/* Check 5: client-secrets-and-defaults                                       */
/* -------------------------------------------------------------------------- */

function checkClientSecretsAndDefaults(root) {
  const errors = [];
  const forbiddenSecretRe = new RegExp(
    [
      '\\bSUPABASE_SERVICE_ROLE(?:_KEY)?\\b',
      '\\bMUX_TOKEN_(?:ID|SECRET)\\b',
      '\\bMUX_WEBHOOK_SIGNING_SECRET\\b',
      '\\bMUX_SIGNING_(?:KEY_ID|PRIVATE_KEY)\\b',
      '\\bSTORY_CLEANUP_CRON_SECRET\\b',
      '\\bREADER_INVITATION_(?:RESEND_API_KEY|TOKEN_ENCRYPTION_KEY|RECIPIENT_HMAC_KEY)\\b',
      '\\bEXPO_PUBLIC_[A-Z0-9_]*(?:SERVICE_ROLE|SECRET|PRIVATE_KEY|RESEND_API_KEY|HMAC_KEY|ENCRYPTION_KEY|CRON_SECRET|PASSWORD)[A-Z0-9_]*\\b',
    ].join('|'),
  );

  const srcDir = path.join(root, 'apps/app/src');
  if (!fs.existsSync(srcDir)) {
    errors.push('Missing apps/app/src directory.');
  }

  const requiredConfigFiles = [
    'apps/app/app.config.ts',
    'apps/app/app.json',
    'apps/app/eas.json',
  ];
  const configPaths = [];
  for (const relCfg of requiredConfigFiles) {
    const full = path.join(root, relCfg);
    if (!fs.existsSync(full)) {
      errors.push(`Missing required app config file "${relCfg}". Restore it or update check-agent-docs.mjs if intentionally renamed.`);
    } else {
      configPaths.push(full);
    }
  }

  const srcFiles = fs.existsSync(srcDir)
    ? walkFiles(srcDir, { skipDirs: new Set(['node_modules', '.git', '.expo', 'dist', '__tests__']) })
      .filter((f) => !/\.(test|spec)\.[jt]sx?$/.test(f))
    : [];

  for (const file of [...srcFiles, ...configPaths]) {
    const text = fs.readFileSync(file, 'utf8');
    const match = text.match(forbiddenSecretRe);
    if (match) {
      const rel = path.relative(root, file);
      errors.push(`${rel}: references forbidden server-only credential name "${match[0]}". Keep service-role, Mux, Resend, and cron secrets server-side in Supabase Edge Functions only.`);
    }
  }

  const easPath = path.join(root, 'apps/app/eas.json');
  if (fs.existsSync(easPath)) {
    let eas;
    try {
      eas = JSON.parse(fs.readFileSync(easPath, 'utf8'));
    } catch (err) {
      errors.push(`apps/app/eas.json: invalid JSON (${err.message}). Fix syntax.`);
    }
    if (eas) {
      if (eas.build?.preview?.env?.EXPO_PUBLIC_MUX_UPLOAD !== 'off') {
        errors.push('apps/app/eas.json: build.preview.env.EXPO_PUBLIC_MUX_UPLOAD must default to "off". Set it to "off".');
      }
      if (eas.build?.testflight?.env?.EXPO_PUBLIC_MUX_UPLOAD !== 'on') {
        errors.push('apps/app/eas.json: build.testflight.env.EXPO_PUBLIC_MUX_UPLOAD must be "on". Set it to "on".');
      }
      if (eas.build?.production?.env?.FAMILY_STORY_HOSTED_GATE !== 'closed') {
        errors.push('apps/app/eas.json: build.production.env.FAMILY_STORY_HOSTED_GATE must remain "closed" until all hosted readiness gates are cleared.');
      }
      const prodEnv = eas.build?.production?.env ?? {};
      if (prodEnv.EXPO_PUBLIC_MUX_UPLOAD === 'on' || prodEnv.EXPO_PUBLIC_CAMERA_UPLOAD === 'on') {
        errors.push('apps/app/eas.json: build.production.env must not enable Mux or camera upload while hosted readiness gates are open.');
      }
    }
  }
  return errors;
}

/* -------------------------------------------------------------------------- */
/* Check 6: supabase-function-jwt                                             */
/* -------------------------------------------------------------------------- */

function checkSupabaseFunctionJwt(root) {
  const errors = [];
  const configPath = path.join(root, 'supabase/config.toml');
  const functionsDir = path.join(root, 'supabase/functions');
  if (!fs.existsSync(configPath) || !fs.existsSync(functionsDir)) {
    return ['Missing supabase/config.toml or supabase/functions/.'];
  }
  let cfg;
  try {
    cfg = parseSimpleToml(fs.readFileSync(configPath, 'utf8'));
  } catch (err) {
    return [`supabase/config.toml: ${err.message}`];
  }
  const configured = cfg.functions ?? {};
  const allowedNoJwt = new Set(['mux-webhook', 'story-cleanup', 'reader-invitation-preview']);

  const dirs = fs.readdirSync(functionsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(functionsDir, d.name, 'index.ts')))
    .map((d) => d.name)
    .sort();

  for (const fn of dirs) {
    const entry = configured[fn];
    if (!entry || typeof entry.verify_jwt !== 'boolean') {
      errors.push(`supabase/config.toml: missing explicit [functions.${fn}] verify_jwt setting. Add [functions.${fn}] with verify_jwt = ${allowedNoJwt.has(fn) ? 'false' : 'true'}.`);
      continue;
    }
    if (entry.verify_jwt === false && !allowedNoJwt.has(fn)) {
      errors.push(`supabase/config.toml: [functions.${fn}] sets verify_jwt = false, which is only permitted for self-authenticating functions (${[...allowedNoJwt].join(', ')}). Set verify_jwt = true.`);
    }
  }
  return errors;
}

/* -------------------------------------------------------------------------- */
/* Check 7: doc-links                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Matches GitHub's heading slug algorithm (github-slugger):
 * - Strips inline formatting and HTML tags
 * - Lowercases
 * - Removes punctuation/symbols except letters, marks, numbers, spaces, hyphens, underscores
 * - Replaces each space with '-' (preserving consecutive hyphens, e.g. "Commands & workflow" -> "commands--workflow")
 */
function slugifyHeading(text) {
  return text
    .replace(/\s+#+\s*$/, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/(\*\*|__|~~|\*)/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{M}\p{N} _-]/gu, '')
    .replace(/ /g, '-');
}

function checkDocLinks(root) {
  const errors = [];
  const requiredDocs = [
    'AGENTS.md',
    'README.md',
    'apps/app/AGENTS.md',
    'apps/app/README.md',
    'apps/app/assets/brand/README.md',
    'apps/app/e2e/README.md',
    'docs/README.md',
    'docs/design/README.md',
    'docs/implementation-tracking.md',
    'docs/product-requirements.md',
    'scripts/git-hooks/README.md',
    'supabase/README.md',
    'supabase/tests/README.md',
    'web/links/README.md',
  ];
  const docCandidates = [...requiredDocs];
  for (const subdir of ['docs/development', 'docs/architecture', 'docs/operations', 'docs/plan']) {
    const fullDir = path.join(root, subdir);
    if (!fs.existsSync(fullDir)) {
      errors.push(`Missing expected documentation directory "${subdir}".`);
      continue;
    }
    for (const entry of fs.readdirSync(fullDir)) {
      if (entry.endsWith('.md')) docCandidates.push(path.join(subdir, entry));
    }
  }

  const linkRe = /\[[^\]]*\]\(([^)]+)\)/g;
  const plainRefRe = /(?<![A-Za-z0-9_./:-])([A-Za-z0-9_./-]+\.md)#([A-Za-z0-9_-]+)/g;
  const anchorCache = new Map();

  function getAnchors(filePath) {
    if (anchorCache.has(filePath)) return anchorCache.get(filePath);
    const lines = stripMarkdownCodeFences(fs.readFileSync(filePath, 'utf8'));
    const anchors = new Set();
    const seenCounts = new Map();

    for (const line of lines) {
      const heading = line.match(/^#{1,6}\s+(.+)$/);
      if (heading) {
        const base = slugifyHeading(heading[1]);
        if (base) {
          let candidate = base;
          if (seenCounts.has(base) || anchors.has(candidate)) {
            let n = (seenCounts.get(base) ?? 0) + 1;
            while (anchors.has(`${base}-${n}`)) n += 1;
            seenCounts.set(base, n);
            candidate = `${base}-${n}`;
          } else {
            seenCounts.set(base, 0);
          }
          anchors.add(candidate);
        }
      }
      for (const m of line.matchAll(/<a\s+[^>]*id="([^"]+)"/g)) {
        anchors.add(m[1]);
      }
    }
    anchorCache.set(filePath, anchors);
    return anchors;
  }

  function validateTargetAndAnchor(sourceRel, rawRef, targetPath, anchor) {
    if (!fs.existsSync(targetPath)) {
      errors.push(`${sourceRel}: broken reference "${rawRef}" (target does not exist). Fix or remove the reference.`);
      return;
    }
    if (anchor && fs.statSync(targetPath).isFile() && targetPath.endsWith('.md')) {
      const anchors = getAnchors(targetPath);
      if (!anchors.has(anchor)) {
        errors.push(`${sourceRel}: broken heading anchor "${rawRef}" in ${path.relative(root, targetPath)}. Update the anchor to an existing heading or <a id>.`);
      }
    }
  }

  // 1. Validate Markdown links and plain-text file.md#anchor references in Markdown docs (skipping code fences)
  for (const relDoc of [...new Set(docCandidates)].sort()) {
    const fullDoc = path.join(root, relDoc);
    if (!fs.existsSync(fullDoc)) {
      errors.push(`Missing referenced documentation file "${relDoc}". Restore it or update check-agent-docs.mjs.`);
      continue;
    }
    const unfenced = stripMarkdownCodeFences(fs.readFileSync(fullDoc, 'utf8')).join('\n');

    let m;
    while ((m = linkRe.exec(unfenced)) !== null) {
      const raw = m[1].trim();
      if (/^(https?:|mailto:)/.test(raw)) continue;
      const [relTarget, anchor] = raw.split('#');
      const targetPath = relTarget
        ? path.resolve(path.dirname(fullDoc), relTarget)
        : fullDoc;
      validateTargetAndAnchor(relDoc, raw, targetPath, anchor);
    }

    // Strip URLs and already-checked markdown link targets before checking plain-text file.md#anchor refs
    const forPlainRefs = unfenced
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/\[[^\]]*\]\([^)]+\)/g, ' ');
    while ((m = plainRefRe.exec(forPlainRefs)) !== null) {
      const [, relTarget, anchor] = m;
      const raw = `${relTarget}#${anchor}`;
      const fromDir = path.resolve(path.dirname(fullDoc), relTarget);
      const fromRoot = path.resolve(root, relTarget);
      const targetPath = fs.existsSync(fromDir) ? fromDir : fromRoot;
      validateTargetAndAnchor(relDoc, raw, targetPath, anchor);
    }
  }

  // 2. Validate plain-text file.md#anchor references in .codex/agents/*.toml
  const agentsDir = path.join(root, '.codex/agents');
  if (fs.existsSync(agentsDir)) {
    for (const filename of fs.readdirSync(agentsDir).filter((f) => f.endsWith('.toml')).sort()) {
      const relToml = `.codex/agents/${filename}`;
      const content = fs.readFileSync(path.join(agentsDir, filename), 'utf8').replace(/https?:\/\/\S+/g, ' ');
      let m;
      while ((m = plainRefRe.exec(content)) !== null) {
        const [, relTarget, anchor] = m;
        const raw = `${relTarget}#${anchor}`;
        const targetPath = path.resolve(root, relTarget);
        validateTargetAndAnchor(relToml, raw, targetPath, anchor);
      }
    }
  }

  return errors;
}

/* -------------------------------------------------------------------------- */
/* Runner                                                                     */
/* -------------------------------------------------------------------------- */

const ALL_CHECKS = {
  'codex-config': checkCodexConfig,
  'codex-agents': checkCodexAgents,
  'entire-lockdown': checkEntireLockdown,
  'expo-routes-and-cng': checkExpoRoutesAndCng,
  'client-secrets-and-defaults': checkClientSecretsAndDefaults,
  'supabase-function-jwt': checkSupabaseFunctionJwt,
  'doc-links': checkDocLinks,
};

function parseArgs(argv) {
  let root = defaultRoot;
  let onlyCheck = null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--root' && argv[i + 1]) {
      root = path.resolve(argv[i + 1]);
      i += 1;
    } else if (argv[i] === '--check' && argv[i + 1]) {
      onlyCheck = argv[i + 1];
      i += 1;
    }
  }
  return { root, onlyCheck };
}

const { root, onlyCheck } = parseArgs(process.argv.slice(2));
const selected = onlyCheck ? [onlyCheck] : Object.keys(ALL_CHECKS);
for (const name of selected) {
  if (!ALL_CHECKS[name]) {
    console.error(`Unknown check "${name}". Available: ${Object.keys(ALL_CHECKS).join(', ')}`);
    process.exit(2);
  }
}

const allErrors = [];
for (const name of selected) {
  for (const err of ALL_CHECKS[name](root)) {
    allErrors.push(`[${name}] ${err}`);
  }
}

if (allErrors.length > 0) {
  console.error(`Agent-doc checks failed (${allErrors.length}):`);
  for (const err of allErrors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(`Agent-doc checks passed (${selected.join(', ')}).`);

import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MIGRATIONS_DIR = resolve(SCRIPT_DIR, '../supabase/migrations');

// Roles permitted to receive explicit GRANT EXECUTE on SECURITY DEFINER functions.
// Keep this allowlist minimal: every new role widens the definer attack surface.
export const ALLOWED_EXECUTE_ROLES = new Set(['authenticated', 'service_role']);

// Explicit, documented allowlists for SECURITY DEFINER functions intentionally
// callable by anon or PUBLIC (keyed by normalized signature "schema.name(types)").
export const INTENTIONAL_ANON_GRANTS = new Map([
  [
    'public.report_client_failure(text, text, text, integer, text, text, text, uuid)',
    'Migration 0026: pre-auth and startup failure reporting inserts ids-only rows rate-limited to 60/hour per install_id; clients cannot select rows.',
  ],
]);
export const INTENTIONAL_PUBLIC_GRANTS = new Map();

const TYPE_ALIASES = new Map([
  ['int', 'integer'],
  ['int4', 'integer'],
  ['integer', 'integer'],
  ['int2', 'smallint'],
  ['smallint', 'smallint'],
  ['int8', 'bigint'],
  ['bigint', 'bigint'],
  ['bool', 'boolean'],
  ['boolean', 'boolean'],
  ['float4', 'real'],
  ['real', 'real'],
  ['float8', 'double precision'],
  ['double precision', 'double precision'],
  ['decimal', 'numeric'],
  ['numeric', 'numeric'],
  ['varchar', 'character varying'],
  ['character varying', 'character varying'],
  ['char', 'character'],
  ['character', 'character'],
  ['timestamptz', 'timestamp with time zone'],
  ['timestamp with time zone', 'timestamp with time zone'],
  ['timestamp', 'timestamp without time zone'],
  ['timestamp without time zone', 'timestamp without time zone'],
  ['timetz', 'time with time zone'],
  ['time with time zone', 'time with time zone'],
  ['time', 'time without time zone'],
  ['time without time zone', 'time without time zone'],
  ['varbit', 'bit varying'],
  ['bit varying', 'bit varying'],
]);

const FUNCTION_OPTION_KEYWORDS = new Set([
  'as',
  'begin',
  'called',
  'cost',
  'external',
  'immutable',
  'language',
  'leakproof',
  'not',
  'parallel',
  'returns',
  'rows',
  'security',
  'set',
  'stable',
  'strict',
  'support',
  'transform',
  'volatile',
  'window',
]);

function isIdentStart(ch) {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isIdentPart(ch) {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9') || ch === '$';
}

function isDollarTagChar(ch, isFirst) {
  if (isFirst) return isIdentStart(ch);
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

export function tokenizeSql(sql) {
  const tokens = [];
  let i = 0;
  let line = 1;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];

    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\f') {
      i += 1;
      continue;
    }

    if (ch === '-' && sql[i + 1] === '-') {
      i += 2;
      while (i < len && sql[i] !== '\n') i += 1;
      continue;
    }

    // PostgreSQL supports nested /* /* ... */ */ block comments.
    if (ch === '/' && sql[i + 1] === '*') {
      let depth = 1;
      i += 2;
      while (i < len && depth > 0) {
        if (sql[i] === '\n') {
          line += 1;
          i += 1;
        } else if (sql[i] === '/' && sql[i + 1] === '*') {
          depth += 1;
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      continue;
    }

    if (ch === '$') {
      let j = i + 1;
      if (j < len && sql[j] === '$') {
        j += 1;
      } else if (j < len && isDollarTagChar(sql[j], true)) {
        j += 1;
        while (j < len && isDollarTagChar(sql[j], false)) j += 1;
        if (j < len && sql[j] === '$') j += 1;
        else j = -1;
      } else {
        j = -1;
      }
      if (j !== -1) {
        const tag = sql.slice(i, j);
        const startLine = line;
        const bodyStart = j;
        const endIdx = sql.indexOf(tag, bodyStart);
        const endPos = endIdx === -1 ? len : endIdx + tag.length;
        for (let k = i; k < endPos; k += 1) {
          if (sql[k] === '\n') line += 1;
        }
        tokens.push({
          type: 'dollar_string',
          value: sql.slice(bodyStart, endIdx === -1 ? len : endIdx),
          lower: '',
          line: startLine,
        });
        i = endPos;
        continue;
      }
    }

    if (ch === "'" || ((ch === 'e' || ch === 'E') && sql[i + 1] === "'")) {
      const isEscape = ch !== "'";
      const startLine = line;
      i += isEscape ? 2 : 1;
      let val = '';
      while (i < len) {
        const c = sql[i];
        if (c === '\n') line += 1;
        if (isEscape && c === '\\' && i + 1 < len) {
          if (sql[i + 1] === '\n') line += 1;
          val += sql[i + 1];
          i += 2;
          continue;
        }
        if (c === "'") {
          if (sql[i + 1] === "'") {
            val += "'";
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        val += c;
        i += 1;
      }
      tokens.push({ type: 'string', value: val, lower: val.toLowerCase(), line: startLine });
      continue;
    }

    if (ch === '"') {
      const startLine = line;
      i += 1;
      let val = '';
      while (i < len) {
        const c = sql[i];
        if (c === '\n') line += 1;
        if (c === '"') {
          if (sql[i + 1] === '"') {
            val += '"';
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        val += c;
        i += 1;
      }
      tokens.push({ type: 'quoted_ident', value: val, lower: val, line: startLine });
      continue;
    }

    if (isIdentStart(ch)) {
      const startLine = line;
      let j = i + 1;
      while (j < len && isIdentPart(sql[j])) j += 1;
      const raw = sql.slice(i, j);
      tokens.push({ type: 'word', value: raw, lower: raw.toLowerCase(), line: startLine });
      i = j;
      continue;
    }

    if (ch >= '0' && ch <= '9') {
      const startLine = line;
      let j = i + 1;
      while (j < len && ((sql[j] >= '0' && sql[j] <= '9') || sql[j] === '.')) j += 1;
      const raw = sql.slice(i, j);
      tokens.push({ type: 'number', value: raw, lower: raw, line: startLine });
      i = j;
      continue;
    }

    tokens.push({ type: 'punct', value: ch, lower: ch, line });
    i += 1;
  }

  return tokens;
}

function splitStatements(tokens) {
  const statements = [];
  let current = [];
  let depth = 0;

  for (const tok of tokens) {
    if (tok.type === 'punct' && tok.value === '(') {
      depth += 1;
      current.push(tok);
    } else if (tok.type === 'punct' && tok.value === ')') {
      depth = Math.max(0, depth - 1);
      current.push(tok);
    } else if (tok.type === 'punct' && tok.value === ';' && depth === 0) {
      if (current.length > 0) statements.push(current);
      current = [];
    } else {
      current.push(tok);
    }
  }
  if (current.length > 0) statements.push(current);
  return statements;
}

function isWord(tok, word) {
  return tok && tok.type === 'word' && tok.lower === word;
}

function isIdent(tok) {
  return tok && (tok.type === 'word' || tok.type === 'quoted_ident');
}

function identName(tok) {
  return tok.type === 'quoted_ident' ? tok.value : tok.lower;
}

function isPunct(tok, ch) {
  return tok && tok.type === 'punct' && tok.value === ch;
}

function parseQualifiedName(tokens, idx) {
  if (!isIdent(tokens[idx])) return null;
  const first = identName(tokens[idx]);
  if (isPunct(tokens[idx + 1], '.') && isIdent(tokens[idx + 2])) {
    return { schema: first, name: identName(tokens[idx + 2]), nextIdx: idx + 3 };
  }
  return { schema: 'public', name: first, nextIdx: idx + 1 };
}

function findMatchingParen(tokens, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < tokens.length; i += 1) {
    if (isPunct(tokens[i], '(')) depth += 1;
    else if (isPunct(tokens[i], ')')) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function canonicalTypeName(raw) {
  return TYPE_ALIASES.get(raw) ?? raw;
}

function parseParamType(paramTokens) {
  if (paramTokens.length === 0) return null;

  let start = 0;
  if (
    isWord(paramTokens[start], 'in') ||
    isWord(paramTokens[start], 'out') ||
    isWord(paramTokens[start], 'inout') ||
    isWord(paramTokens[start], 'variadic')
  ) {
    if (isWord(paramTokens[start], 'out')) return null;
    start += 1;
  }

  // Strip DEFAULT expr or = expr at paren depth 0.
  let end = paramTokens.length;
  let depth = 0;
  for (let i = start; i < paramTokens.length; i += 1) {
    if (isPunct(paramTokens[i], '(')) depth += 1;
    else if (isPunct(paramTokens[i], ')')) depth = Math.max(0, depth - 1);
    else if (depth === 0 && (isWord(paramTokens[i], 'default') || isPunct(paramTokens[i], '='))) {
      end = i;
      break;
    }
  }

  let slice = paramTokens.slice(start, end);
  if (slice.length === 0) return null;

  // Strip trailing [] pairs or ARRAY keyword.
  let arrayDims = 0;
  while (slice.length > 0) {
    if (
      slice.length >= 2 &&
      isPunct(slice[slice.length - 2], '[') &&
      isPunct(slice[slice.length - 1], ']')
    ) {
      arrayDims += 1;
      slice = slice.slice(0, -2);
    } else if (isWord(slice[slice.length - 1], 'array')) {
      arrayDims += 1;
      slice = slice.slice(0, -1);
    } else {
      break;
    }
  }

  // Strip trailing type modifier (...) like numeric(10, 2) or varchar(64).
  if (slice.length > 0 && isPunct(slice[slice.length - 1], ')')) {
    let d = 0;
    let openAt = -1;
    for (let i = slice.length - 1; i >= 0; i -= 1) {
      if (isPunct(slice[i], ')')) d += 1;
      else if (isPunct(slice[i], '(')) {
        d -= 1;
        if (d === 0) {
          openAt = i;
          break;
        }
      }
    }
    if (openAt > 0) slice = slice.slice(0, openAt);
  }

  // Also collapse any inline precision modifier before WITH/WITHOUT TIME ZONE, e.g. timestamp(6) with time zone.
  const collapsed = [];
  for (let i = 0; i < slice.length; i += 1) {
    if (isPunct(slice[i], '(')) {
      const closeIdx = findMatchingParen(slice, i);
      if (closeIdx !== -1) {
        i = closeIdx;
        continue;
      }
    }
    collapsed.push(slice[i]);
  }
  slice = collapsed;
  if (slice.length === 0) return null;

  const tailWords = (n) =>
    slice.length >= n && slice.slice(-n).every((t) => t.type === 'word')
      ? slice
          .slice(-n)
          .map((t) => t.lower)
          .join(' ')
      : null;

  let baseType = null;
  const last4 = tailWords(4);
  if (
    last4 === 'timestamp with time zone' ||
    last4 === 'timestamp without time zone' ||
    last4 === 'time with time zone' ||
    last4 === 'time without time zone'
  ) {
    baseType = canonicalTypeName(last4);
  } else {
    const last2 = tailWords(2);
    if (
      last2 === 'double precision' ||
      last2 === 'character varying' ||
      last2 === 'bit varying'
    ) {
      baseType = canonicalTypeName(last2);
    } else if (
      slice.length >= 3 &&
      isIdent(slice[slice.length - 3]) &&
      isPunct(slice[slice.length - 2], '.') &&
      isIdent(slice[slice.length - 1])
    ) {
      const typeSchema = identName(slice[slice.length - 3]);
      const typeName = identName(slice[slice.length - 1]);
      baseType =
        typeSchema === 'pg_catalog'
          ? canonicalTypeName(typeName)
          : `${typeSchema}.${typeName}`;
    } else if (isIdent(slice[slice.length - 1])) {
      baseType = canonicalTypeName(identName(slice[slice.length - 1]));
    }
  }

  if (!baseType) return null;
  return `${baseType}${'[]'.repeat(arrayDims)}`;
}

function parseParamListTypes(tokens, openParenIdx) {
  const closeParenIdx = findMatchingParen(tokens, openParenIdx);
  if (closeParenIdx === -1) return null;
  const inner = tokens.slice(openParenIdx + 1, closeParenIdx);
  const parts = [];
  let current = [];
  let depth = 0;

  for (const tok of inner) {
    if (isPunct(tok, '(')) {
      depth += 1;
      current.push(tok);
    } else if (isPunct(tok, ')')) {
      depth = Math.max(0, depth - 1);
      current.push(tok);
    } else if (isPunct(tok, ',') && depth === 0) {
      parts.push(current);
      current = [];
    } else {
      current.push(tok);
    }
  }
  if (current.length > 0) parts.push(current);

  const argTypes = [];
  for (const part of parts) {
    const parsed = parseParamType(part);
    if (parsed !== null) argTypes.push(parsed);
  }
  return { argTypes, closeParenIdx };
}

function formatSignature(schema, name, argTypes) {
  return `${schema}.${name}(${argTypes.join(', ')})`;
}

function parseSearchPathClause(tokens, startIdx) {
  let i = startIdx + 2;
  if (isWord(tokens[i], 'from') && isWord(tokens[i + 1], 'current')) {
    return { searchPath: { valid: false, raw: 'FROM CURRENT' }, nextIdx: i + 2 };
  }
  if (isPunct(tokens[i], '=') || isWord(tokens[i], 'to')) {
    i += 1;
  } else {
    return null;
  }

  if (isWord(tokens[i], 'default')) {
    return { searchPath: { valid: false, raw: 'DEFAULT' }, nextIdx: i + 1 };
  }

  const values = [];
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok.type === 'string') {
      values.push({ kind: 'string', value: tok.value });
      i += 1;
    } else if (isIdent(tok)) {
      if (values.length > 0 && FUNCTION_OPTION_KEYWORDS.has(tok.lower)) break;
      values.push({ kind: 'ident', value: identName(tok) });
      i += 1;
    } else {
      break;
    }

    if (isPunct(tokens[i], ',')) {
      i += 1;
    } else {
      break;
    }
  }

  if (values.length === 0) {
    return { searchPath: { valid: false, raw: '' }, nextIdx: i };
  }

  // Empty search_path: SET search_path = ''
  if (values.length === 1 && values[0].kind === 'string' && values[0].value.trim() === '') {
    return { searchPath: { valid: true, raw: "''" }, nextIdx: i };
  }

  // Explicit schemas: split comma-separated values inside quoted strings too (e.g. 'pg_catalog, public').
  const schemas = [];
  for (const item of values) {
    if (item.kind === 'string') {
      for (const piece of item.value.split(',')) {
        const trimmed = piece.trim();
        if (trimmed) schemas.push(trimmed);
      }
    } else {
      schemas.push(item.value);
    }
  }

  const raw = schemas.join(', ');
  const hasUnsafe =
    schemas.length === 0 ||
    schemas.some((s, idx) => {
      const lower = s.toLowerCase();
      if (lower === '$user' || lower === 'default') return true;
      // PostgreSQL requires pg_temp last (if present at all) so temp objects cannot shadow schemas.
      if (lower === 'pg_temp' && (schemas.length === 1 || idx !== schemas.length - 1)) return true;
      return false;
    });

  return { searchPath: { valid: !hasUnsafe, raw }, nextIdx: i };
}

function parseFunctionTargets(tokens, startIdx, stopWords) {
  const targets = [];
  let i = startIdx;

  while (i < tokens.length) {
    if (tokens[i].type === 'word' && stopWords.has(tokens[i].lower)) break;
    const qname = parseQualifiedName(tokens, i);
    if (!qname) break;
    i = qname.nextIdx;

    if (isPunct(tokens[i], '(')) {
      const params = parseParamListTypes(tokens, i);
      if (!params) break;
      targets.push({
        schema: qname.schema,
        name: qname.name,
        argTypes: params.argTypes,
        sig: formatSignature(qname.schema, qname.name, params.argTypes),
      });
      i = params.closeParenIdx + 1;
    } else {
      targets.push({ schema: qname.schema, name: qname.name, argTypes: null, sig: null });
    }

    if (isPunct(tokens[i], ',')) {
      i += 1;
    } else {
      break;
    }
  }

  return { targets, nextIdx: i };
}

function parseRoleList(tokens, startIdx) {
  const roles = [];
  let i = startIdx;
  const stopWords = new Set(['cascade', 'restrict', 'with', 'granted']);

  while (i < tokens.length) {
    if (tokens[i].type === 'word' && stopWords.has(tokens[i].lower)) break;
    if (isWord(tokens[i], 'group')) {
      i += 1;
      continue;
    }
    if (isIdent(tokens[i])) {
      roles.push(identName(tokens[i]));
      i += 1;
    } else {
      break;
    }
    if (isPunct(tokens[i], ',')) {
      i += 1;
    } else {
      break;
    }
  }

  return roles;
}

function resolveTargets(functions, targets) {
  const matched = [];
  for (const target of targets) {
    if (target.sig) {
      const fn = functions.get(target.sig);
      if (fn) matched.push(fn);
    } else {
      const prefix = `${target.schema}.${target.name}(`;
      const candidates = [...functions.values()].filter((fn) => fn.sig.startsWith(prefix));
      if (candidates.length === 1) matched.push(candidates[0]);
    }
  }
  return matched;
}

function handleCreateFunction(stmt, file, functions) {
  let i = 1;
  let isReplace = false;
  if (isWord(stmt[i], 'or') && isWord(stmt[i + 1], 'replace')) {
    isReplace = true;
    i += 2;
  }
  if (!isWord(stmt[i], 'function')) return;
  i += 1;

  const qname = parseQualifiedName(stmt, i);
  if (!qname) return;
  i = qname.nextIdx;
  if (!isPunct(stmt[i], '(')) return;
  const params = parseParamListTypes(stmt, i);
  if (!params) return;
  i = params.closeParenIdx + 1;

  const sig = formatSignature(qname.schema, qname.name, params.argTypes);
  const loc = { file, line: stmt[0].line };

  let securityDefiner = false;
  let searchPath = null;
  let depth = 0;

  while (i < stmt.length) {
    const tok = stmt[i];
    if (isPunct(tok, '(')) {
      depth += 1;
      i += 1;
      continue;
    }
    if (isPunct(tok, ')')) {
      depth = Math.max(0, depth - 1);
      i += 1;
      continue;
    }
    if (depth > 0) {
      i += 1;
      continue;
    }

    // Skip function body after AS (dollar-quoted or single-quoted string).
    if (isWord(tok, 'as') && (stmt[i + 1]?.type === 'dollar_string' || stmt[i + 1]?.type === 'string')) {
      i += 2;
      if (isPunct(stmt[i], ',') && stmt[i + 1]?.type === 'string') i += 2;
      continue;
    }

    // Skip SQL-standard BEGIN ATOMIC ... END body.
    if (isWord(tok, 'begin') && isWord(stmt[i + 1], 'atomic')) {
      break;
    }

    if (isWord(tok, 'security')) {
      if (isWord(stmt[i + 1], 'definer')) {
        securityDefiner = true;
        i += 2;
        continue;
      }
      if (isWord(stmt[i + 1], 'invoker')) {
        securityDefiner = false;
        i += 2;
        continue;
      }
    }

    if (isWord(tok, 'set') && isWord(stmt[i + 1], 'search_path')) {
      const parsed = parseSearchPathClause(stmt, i);
      if (parsed) {
        searchPath = parsed.searchPath;
        i = parsed.nextIdx;
        continue;
      }
    }

    i += 1;
  }

  const existing = functions.get(sig);
  if (isReplace && existing) {
    // PostgreSQL preserves existing ACLs on CREATE OR REPLACE FUNCTION,
    // while replacing security mode and configuration parameters (search_path).
    existing.securityDefiner = securityDefiner;
    existing.searchPath = searchPath;
    existing.lastDefinedIn = loc;
  } else {
    functions.set(sig, {
      sig,
      schema: qname.schema,
      name: qname.name,
      argTypes: params.argTypes,
      securityDefiner,
      searchPath,
      createdIn: loc,
      lastDefinedIn: loc,
      revokedPublic: false,
      revokedAnon: false,
      grantedRoles: new Map(),
    });
  }
}

function handleDropFunction(stmt, functions) {
  let i = 2;
  if (isWord(stmt[i], 'if') && isWord(stmt[i + 1], 'exists')) i += 2;
  const { targets } = parseFunctionTargets(stmt, i, new Set(['cascade', 'restrict']));
  for (const fn of resolveTargets(functions, targets)) {
    functions.delete(fn.sig);
  }
}

function handleAlterFunction(stmt, file, functions) {
  let i = 2;
  const qname = parseQualifiedName(stmt, i);
  if (!qname) return;
  i = qname.nextIdx;

  let target = null;
  if (isPunct(stmt[i], '(')) {
    const params = parseParamListTypes(stmt, i);
    if (!params) return;
    target = {
      schema: qname.schema,
      name: qname.name,
      argTypes: params.argTypes,
      sig: formatSignature(qname.schema, qname.name, params.argTypes),
    };
    i = params.closeParenIdx + 1;
  } else {
    target = { schema: qname.schema, name: qname.name, argTypes: null, sig: null };
  }

  const [fn] = resolveTargets(functions, [target]);
  if (!fn) return;

  const loc = { file, line: stmt[0].line };

  while (i < stmt.length) {
    if (isWord(stmt[i], 'security') && isWord(stmt[i + 1], 'definer')) {
      fn.securityDefiner = true;
      fn.lastDefinedIn = loc;
      i += 2;
      continue;
    }
    if (isWord(stmt[i], 'security') && isWord(stmt[i + 1], 'invoker')) {
      fn.securityDefiner = false;
      fn.lastDefinedIn = loc;
      i += 2;
      continue;
    }
    if (isWord(stmt[i], 'set') && isWord(stmt[i + 1], 'search_path')) {
      const parsed = parseSearchPathClause(stmt, i);
      if (parsed) {
        fn.searchPath = parsed.searchPath;
        fn.lastDefinedIn = loc;
        i = parsed.nextIdx;
        continue;
      }
    }
    if (isWord(stmt[i], 'reset') && (isWord(stmt[i + 1], 'search_path') || isWord(stmt[i + 1], 'all'))) {
      fn.searchPath = null;
      fn.lastDefinedIn = loc;
      i += 2;
      continue;
    }
    if (isWord(stmt[i], 'rename') && isWord(stmt[i + 1], 'to') && isIdent(stmt[i + 2])) {
      functions.delete(fn.sig);
      fn.name = identName(stmt[i + 2]);
      fn.sig = formatSignature(fn.schema, fn.name, fn.argTypes);
      functions.set(fn.sig, fn);
      i += 3;
      continue;
    }
    if (isWord(stmt[i], 'set') && isWord(stmt[i + 1], 'schema') && isIdent(stmt[i + 2])) {
      functions.delete(fn.sig);
      fn.schema = identName(stmt[i + 2]);
      fn.sig = formatSignature(fn.schema, fn.name, fn.argTypes);
      functions.set(fn.sig, fn);
      i += 3;
      continue;
    }
    i += 1;
  }
}

function handlePrivilegeStmt(stmt, file, functions, kind) {
  let i = 1;
  if (
    kind === 'revoke' &&
    isWord(stmt[i], 'grant') &&
    isWord(stmt[i + 1], 'option') &&
    isWord(stmt[i + 2], 'for')
  ) {
    // Revoking GRANT OPTION does not revoke EXECUTE itself.
    return;
  }

  let affectsExecute = false;
  while (i < stmt.length && !isWord(stmt[i], 'on')) {
    if (isWord(stmt[i], 'all') || isWord(stmt[i], 'execute')) {
      affectsExecute = true;
    }
    i += 1;
  }
  if (!affectsExecute || !isWord(stmt[i], 'on')) return;
  i += 1;

  const roleKeyword = kind === 'grant' ? 'to' : 'from';
  let matchedFunctions = [];

  if (
    isWord(stmt[i], 'all') &&
    (isWord(stmt[i + 1], 'functions') || isWord(stmt[i + 1], 'routines')) &&
    isWord(stmt[i + 2], 'in') &&
    isWord(stmt[i + 3], 'schema')
  ) {
    i += 4;
    const schemas = new Set();
    while (i < stmt.length && !isWord(stmt[i], roleKeyword)) {
      if (isIdent(stmt[i])) {
        schemas.add(identName(stmt[i]));
        i += 1;
      } else {
        break;
      }
      if (isPunct(stmt[i], ',')) i += 1;
    }
    matchedFunctions = [...functions.values()].filter((fn) => schemas.has(fn.schema));
  } else if (isWord(stmt[i], 'function') || isWord(stmt[i], 'routine')) {
    i += 1;
    const parsed = parseFunctionTargets(stmt, i, new Set([roleKeyword]));
    i = parsed.nextIdx;
    matchedFunctions = resolveTargets(functions, parsed.targets);
  } else {
    return;
  }

  if (!isWord(stmt[i], roleKeyword)) return;
  const roles = parseRoleList(stmt, i + 1);
  const loc = { file, line: stmt[0].line };

  for (const fn of matchedFunctions) {
    for (const role of roles) {
      if (kind === 'revoke') {
        if (role === 'public') fn.revokedPublic = true;
        if (role === 'anon') fn.revokedAnon = true;
        fn.grantedRoles.delete(role);
      } else {
        fn.grantedRoles.set(role, loc);
        if (role === 'public') fn.revokedPublic = false;
        if (role === 'anon') fn.revokedAnon = false;
      }
    }
  }
}

export function auditMigrations(migrations, options = {}) {
  const allowedRoles = options.allowedExecuteRoles ?? ALLOWED_EXECUTE_ROLES;
  const intentionalAnon = options.intentionalAnonGrants ?? INTENTIONAL_ANON_GRANTS;
  const intentionalPublic = options.intentionalPublicGrants ?? INTENTIONAL_PUBLIC_GRANTS;

  const functions = new Map();

  for (const migration of migrations) {
    const tokens = tokenizeSql(migration.sql);
    const statements = splitStatements(tokens);

    for (const stmt of statements) {
      if (stmt.length === 0) continue;
      if (isWord(stmt[0], 'create')) {
        handleCreateFunction(stmt, migration.name, functions);
      } else if (isWord(stmt[0], 'drop') && isWord(stmt[1], 'function')) {
        handleDropFunction(stmt, functions);
      } else if (isWord(stmt[0], 'alter') && isWord(stmt[1], 'function')) {
        handleAlterFunction(stmt, migration.name, functions);
      } else if (isWord(stmt[0], 'revoke')) {
        handlePrivilegeStmt(stmt, migration.name, functions, 'revoke');
      } else if (isWord(stmt[0], 'grant')) {
        handlePrivilegeStmt(stmt, migration.name, functions, 'grant');
      }
    }
  }

  const definerFunctions = [...functions.values()].filter((fn) => fn.securityDefiner);
  const violations = [];

  for (const fn of definerFunctions) {
    if (!fn.searchPath || !fn.searchPath.valid) {
      const detail = fn.searchPath
        ? `uses unsafe search_path (${fn.searchPath.raw})`
        : 'is missing SET search_path';
      violations.push({
        rule: 'search-path',
        sig: fn.sig,
        file: fn.lastDefinedIn.file,
        line: fn.lastDefinedIn.line,
        message:
          `${fn.sig} (${fn.lastDefinedIn.file}:${fn.lastDefinedIn.line}) ${detail}. ` +
          `Fix: add "SET search_path = ''" to the function definition or run ` +
          `"ALTER FUNCTION ${fn.sig} SET search_path = '';" in a new migration.`,
      });
    }

    if (!intentionalPublic.has(fn.sig)) {
      const publicGrant = fn.grantedRoles.get('public');
      if (publicGrant) {
        violations.push({
          rule: 'public-execute',
          sig: fn.sig,
          file: publicGrant.file,
          line: publicGrant.line,
          message:
            `${fn.sig} grants EXECUTE to PUBLIC (${publicGrant.file}:${publicGrant.line}). ` +
            `Fix: remove PUBLIC from the GRANT or add "REVOKE ALL ON FUNCTION ${fn.sig} FROM PUBLIC;" in a new migration.`,
        });
      } else if (!fn.revokedPublic) {
        violations.push({
          rule: 'public-revoke-missing',
          sig: fn.sig,
          file: fn.createdIn.file,
          line: fn.createdIn.line,
          message:
            `${fn.sig} (${fn.createdIn.file}:${fn.createdIn.line}) has no REVOKE FROM PUBLIC after creation ` +
            `(PostgreSQL grants EXECUTE to PUBLIC by default). ` +
            `Fix: add "REVOKE ALL ON FUNCTION ${fn.sig} FROM PUBLIC, anon;" in a new migration.`,
        });
      }
    }

    if (!intentionalAnon.has(fn.sig)) {
      const anonGrant = fn.grantedRoles.get('anon');
      if (anonGrant) {
        violations.push({
          rule: 'anon-execute',
          sig: fn.sig,
          file: anonGrant.file,
          line: anonGrant.line,
          message:
            `${fn.sig} grants EXECUTE to anon (${anonGrant.file}:${anonGrant.line}). ` +
            `Fix: remove anon from the GRANT or add "REVOKE ALL ON FUNCTION ${fn.sig} FROM anon;" in a new migration ` +
            `(or add ${fn.sig} to INTENTIONAL_ANON_GRANTS if anon access is required).`,
        });
      } else if (!fn.revokedAnon) {
        violations.push({
          rule: 'anon-revoke-missing',
          sig: fn.sig,
          file: fn.createdIn.file,
          line: fn.createdIn.line,
          message:
            `${fn.sig} (${fn.createdIn.file}:${fn.createdIn.line}) has no REVOKE FROM anon after creation. ` +
            `Fix: add "REVOKE ALL ON FUNCTION ${fn.sig} FROM anon;" in a new migration.`,
        });
      }
    }

    for (const [role, loc] of fn.grantedRoles.entries()) {
      if (role === 'public' || role === 'anon') continue;
      if (!allowedRoles.has(role)) {
        violations.push({
          rule: 'role-allowlist',
          sig: fn.sig,
          file: loc.file,
          line: loc.line,
          message:
            `${fn.sig} grants EXECUTE to non-allowlisted role "${role}" (${loc.file}:${loc.line}). ` +
            `Fix: run "REVOKE ALL ON FUNCTION ${fn.sig} FROM ${role};" in a new migration or allowlist "${role}" in ALLOWED_EXECUTE_ROLES.`,
        });
      }
    }
  }

  return {
    migrationsCount: migrations.length,
    definerFunctions,
    violations,
  };
}

export function auditMigrationsDir(dirPath = DEFAULT_MIGRATIONS_DIR, options = {}) {
  const files = readdirSync(dirPath)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const migrations = files.map((name) => ({
    name,
    sql: readFileSync(join(dirPath, name), 'utf8'),
  }));
  return auditMigrations(migrations, options);
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return import.meta.url === pathToFileURL(process.argv[1]).href;
  }
}

if (isMainModule()) {
  const targetDir = process.argv[2] ? resolve(process.argv[2]) : DEFAULT_MIGRATIONS_DIR;
  const result = auditMigrationsDir(targetDir);

  if (result.violations.length > 0) {
    console.error(
      `SECURITY DEFINER privilege audit failed (${result.violations.length} violation${result.violations.length === 1 ? '' : 's'} across ${result.definerFunctions.length} active SECURITY DEFINER functions in ${result.migrationsCount} migrations):`
    );
    for (const v of result.violations) {
      console.error(`- [${v.rule}] ${v.message}`);
    }
    process.exit(1);
  }

  console.log(
    `SECURITY DEFINER privilege audit passed: ${result.definerFunctions.length} active SECURITY DEFINER functions across ${result.migrationsCount} migrations.`
  );
}

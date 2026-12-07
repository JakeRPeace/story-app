import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tokenizeSql } from './check-definer-privileges.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REPO_ROOT = resolve(SCRIPT_DIR, '..');
const MIGRATIONS_REL_PATH = 'supabase/migrations';
const RLS_SQL_REL_PATH = 'supabase/tests/rls.sql';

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
  return Boolean(tok && tok.type === 'word' && tok.lower === word);
}

function isWords(tokens, startIdx, words) {
  for (let i = 0; i < words.length; i += 1) {
    if (!isWord(tokens[startIdx + i], words[i])) return false;
  }
  return true;
}

function isIdent(tok) {
  return Boolean(tok && (tok.type === 'word' || tok.type === 'quoted_ident'));
}

function identName(tok) {
  return tok.type === 'quoted_ident' ? tok.value : tok.lower;
}

function isPunct(tok, ch) {
  return Boolean(tok && tok.type === 'punct' && tok.value === ch);
}

function parseQualifiedName(tokens, idx) {
  if (!isIdent(tokens[idx])) return null;
  const first = identName(tokens[idx]);
  if (isPunct(tokens[idx + 1], '.') && isIdent(tokens[idx + 2])) {
    return { schema: first, name: identName(tokens[idx + 2]), nextIdx: idx + 3 };
  }
  return { schema: 'public', name: first, nextIdx: idx + 1 };
}

function findMatchingDelim(tokens, openIdx, openCh, closeCh) {
  let depth = 0;
  for (let i = openIdx; i < tokens.length; i += 1) {
    if (isPunct(tokens[i], openCh)) depth += 1;
    else if (isPunct(tokens[i], closeCh)) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTopLevelCommas(tokens) {
  const parts = [];
  let current = [];
  let depth = 0;

  for (const tok of tokens) {
    if (isPunct(tok, '(')) {
      depth += 1;
      current.push(tok);
    } else if (isPunct(tok, ')')) {
      depth = Math.max(0, depth - 1);
      current.push(tok);
    } else if (isPunct(tok, ',') && depth === 0) {
      if (current.length > 0) parts.push(current);
      current = [];
    } else {
      current.push(tok);
    }
  }
  if (current.length > 0) parts.push(current);
  return parts;
}

function tableKey(schema, name) {
  return `${schema}\0${name}`;
}

function formatPublicTable(name) {
  if (/^[a-z_][a-z0-9_$]*$/.test(name)) return `public.${name}`;
  return `public."${name.replace(/"/g, '""')}"`;
}

function handleCreateTable(stmt, file, tables) {
  let i = 1;
  let isTemp = false;

  while (i < stmt.length) {
    if (isWord(stmt[i], 'global') || isWord(stmt[i], 'local') || isWord(stmt[i], 'unlogged')) {
      i += 1;
    } else if (isWord(stmt[i], 'temp') || isWord(stmt[i], 'temporary')) {
      isTemp = true;
      i += 1;
    } else {
      break;
    }
  }

  if (!isWord(stmt[i], 'table')) return;
  if (isTemp) return;
  i += 1;

  let ifNotExists = false;
  if (isWords(stmt, i, ['if', 'not', 'exists'])) {
    ifNotExists = true;
    i += 3;
  }

  const qname = parseQualifiedName(stmt, i);
  if (!qname || qname.schema === 'pg_temp') return;

  const key = tableKey(qname.schema, qname.name);
  if (ifNotExists && tables.has(key)) return;

  tables.set(key, {
    schema: qname.schema,
    name: qname.name,
    createdIn: { file, line: stmt[0].line },
    rlsEnabled: false,
    rlsForced: false,
  });
}

function handleDropTable(stmt, tables) {
  let i = 2;
  if (isWords(stmt, i, ['if', 'exists'])) i += 2;

  while (i < stmt.length) {
    if (isWord(stmt[i], 'cascade') || isWord(stmt[i], 'restrict')) break;
    const qname = parseQualifiedName(stmt, i);
    if (!qname) break;
    tables.delete(tableKey(qname.schema, qname.name));
    i = qname.nextIdx;
    if (isPunct(stmt[i], ',')) i += 1;
    else break;
  }
}

function handleAlterTable(stmt, tables) {
  let i = 2;
  if (isWords(stmt, i, ['if', 'exists'])) i += 2;
  if (isWord(stmt[i], 'only')) i += 1;

  const qname = parseQualifiedName(stmt, i);
  if (!qname) return;
  i = qname.nextIdx;
  if (isPunct(stmt[i], '*')) i += 1;

  const entry = tables.get(tableKey(qname.schema, qname.name));
  if (!entry) return;

  const clauses = splitTopLevelCommas(stmt.slice(i));
  for (const clause of clauses) {
    if (isWords(clause, 0, ['rename', 'to']) && isIdent(clause[2])) {
      tables.delete(tableKey(entry.schema, entry.name));
      entry.name = identName(clause[2]);
      tables.set(tableKey(entry.schema, entry.name), entry);
    } else if (isWords(clause, 0, ['set', 'schema']) && isIdent(clause[2])) {
      tables.delete(tableKey(entry.schema, entry.name));
      entry.schema = identName(clause[2]);
      if (entry.schema !== 'pg_temp') {
        tables.set(tableKey(entry.schema, entry.name), entry);
      }
    } else if (isWords(clause, 0, ['enable', 'row', 'level', 'security'])) {
      entry.rlsEnabled = true;
    } else if (isWords(clause, 0, ['disable', 'row', 'level', 'security'])) {
      entry.rlsEnabled = false;
    } else if (isWords(clause, 0, ['force', 'row', 'level', 'security'])) {
      entry.rlsForced = true;
    } else if (isWords(clause, 0, ['no', 'force', 'row', 'level', 'security'])) {
      entry.rlsForced = false;
    }
  }
}

export function parseMigrationsTables(migrations) {
  const tables = new Map();

  for (const migration of migrations) {
    const tokens = tokenizeSql(migration.sql);
    const statements = splitStatements(tokens);

    for (const stmt of statements) {
      if (stmt.length === 0) continue;
      if (isWord(stmt[0], 'create')) {
        handleCreateTable(stmt, migration.name, tables);
      } else if (isWord(stmt[0], 'drop') && isWord(stmt[1], 'table')) {
        handleDropTable(stmt, tables);
      } else if (isWord(stmt[0], 'alter') && isWord(stmt[1], 'table')) {
        handleAlterTable(stmt, tables);
      }
    }
  }

  const publicTables = new Map();
  for (const entry of tables.values()) {
    if (entry.schema === 'public') {
      publicTables.set(entry.name, entry);
    }
  }
  return publicTables;
}

function parsePrivilegeTarget(rawTableString) {
  const tokens = tokenizeSql(rawTableString);
  const qname = parseQualifiedName(tokens, 0);
  if (!qname || qname.nextIdx !== tokens.length) return null;
  return qname;
}

function parseAnonSelectChainCondition(condTokens) {
  const entries = [];
  let i = 0;

  while (i < condTokens.length) {
    if (isPunct(condTokens[i], '(') || isPunct(condTokens[i], ')')) {
      i += 1;
      continue;
    }
    if (entries.length > 0) {
      if (!isWord(condTokens[i], 'or')) return null;
      i += 1;
      while (isPunct(condTokens[i], '(')) i += 1;
    }

    let fnIdx = i;
    if (
      isWord(condTokens[fnIdx], 'pg_catalog') &&
      isPunct(condTokens[fnIdx + 1], '.') &&
      isWord(condTokens[fnIdx + 2], 'has_table_privilege')
    ) {
      fnIdx += 2;
    }
    if (!isWord(condTokens[fnIdx], 'has_table_privilege') || !isPunct(condTokens[fnIdx + 1], '(')) {
      return null;
    }

    const closeIdx = findMatchingDelim(condTokens, fnIdx + 1, '(', ')');
    if (closeIdx === -1) return null;

    const args = splitTopLevelCommas(condTokens.slice(fnIdx + 2, closeIdx));
    if (args.length !== 3 || args.some((a) => a.length !== 1 || a[0].type !== 'string')) {
      return null;
    }

    const role = args[0][0].value.toLowerCase();
    const target = parsePrivilegeTarget(args[1][0].value);
    const privilege = args[2][0].value.toLowerCase();
    if (role !== 'anon' || privilege !== 'select' || !target) return null;

    entries.push({
      schema: target.schema,
      name: target.name,
      line: condTokens[fnIdx].line,
    });
    i = closeIdx + 1;
    while (isPunct(condTokens[i], ')')) i += 1;
  }

  return entries.length > 0 ? entries : null;
}

function collectTokenBlocks(sql, lineOffset = 0) {
  const tokens = tokenizeSql(sql).map((tok) => ({
    ...tok,
    line: tok.line + lineOffset,
  }));
  const blocks = [tokens];

  for (const tok of tokens) {
    if (tok.type === 'dollar_string') {
      blocks.push(...collectTokenBlocks(tok.value, tok.line - 1));
    }
  }
  return blocks;
}

export function parseRlsInventory(rlsSql) {
  const blocks = collectTokenBlocks(rlsSql);

  let expectedTablesFound = false;
  const expectedTables = new Map();
  let anonSelectChainFound = false;
  const anonSelectTables = new Map();

  for (const tokens of blocks) {
    for (let i = 0; i < tokens.length; i += 1) {
      if (!expectedTablesFound && isWord(tokens[i], 'expected_tables')) {
        let j = i + 1;
        let sawAssign = false;
        while (j < tokens.length && !isPunct(tokens[j], ';')) {
          if (
            (isPunct(tokens[j], ':') && isPunct(tokens[j + 1], '=')) ||
            isPunct(tokens[j], '=') ||
            isWord(tokens[j], 'default')
          ) {
            sawAssign = true;
          }
          if (sawAssign && isWord(tokens[j], 'array') && isPunct(tokens[j + 1], '[')) {
            const closeBracket = findMatchingDelim(tokens, j + 1, '[', ']');
            if (closeBracket !== -1) {
              expectedTablesFound = true;
              for (let k = j + 2; k < closeBracket; k += 1) {
                if (tokens[k].type === 'string') {
                  expectedTables.set(tokens[k].value, {
                    name: tokens[k].value,
                    line: tokens[k].line,
                  });
                }
              }
            }
            break;
          }
          j += 1;
        }
      }

      if (isWord(tokens[i], 'if') && !isWord(tokens[i - 1], 'end')) {
        let depth = 0;
        let thenIdx = -1;
        for (let j = i + 1; j < tokens.length; j += 1) {
          if (isPunct(tokens[j], '(')) depth += 1;
          else if (isPunct(tokens[j], ')')) depth = Math.max(0, depth - 1);
          else if (depth === 0 && isPunct(tokens[j], ';')) break;
          else if (depth === 0 && isWord(tokens[j], 'then')) {
            thenIdx = j;
            break;
          }
        }
        if (thenIdx !== -1) {
          const parsedChain = parseAnonSelectChainCondition(tokens.slice(i + 1, thenIdx));
          if (parsedChain) {
            anonSelectChainFound = true;
            for (const entry of parsedChain) {
              if (entry.schema === 'public') {
                anonSelectTables.set(entry.name, { name: entry.name, line: entry.line });
              }
            }
          }
        }
      }
    }
  }

  return {
    expectedTablesFound,
    expectedTables,
    anonSelectChainFound,
    anonSelectTables,
  };
}

export function auditRlsInventory(migrations, rlsSql, options = {}) {
  const rlsPathLabel = options.rlsPathLabel ?? RLS_SQL_REL_PATH;
  const publicTables = parseMigrationsTables(migrations);
  const inventory = parseRlsInventory(rlsSql);
  const violations = [];

  if (!inventory.expectedTablesFound) {
    violations.push({
      rule: 'expected-tables-not-found',
      table: null,
      file: rlsPathLabel,
      line: 1,
      message:
        `Could not find expected_tables text[] := ARRAY[...] in ${rlsPathLabel}. ` +
        `Fix: restore the expected_tables inventory array in ${rlsPathLabel}.`,
    });
  }

  if (!inventory.anonSelectChainFound) {
    violations.push({
      rule: 'anon-select-chain-not-found',
      table: null,
      file: rlsPathLabel,
      line: 1,
      message:
        `Could not find the anon SELECT has_table_privilege chain in ${rlsPathLabel}. ` +
        `Fix: restore the IF has_table_privilege('anon', 'public.<table>', 'SELECT') ... check in ${rlsPathLabel}.`,
    });
  }

  for (const table of publicTables.values()) {
    const qualified = formatPublicTable(table.name);
    const createdAt = `${table.createdIn.file}:${table.createdIn.line}`;

    if (!table.rlsEnabled) {
      violations.push({
        rule: 'missing-enable-rls',
        table: table.name,
        file: table.createdIn.file,
        line: table.createdIn.line,
        message:
          `${qualified} is created in ${createdAt} without ENABLE ROW LEVEL SECURITY; ` +
          `add "ALTER TABLE ${qualified} ENABLE ROW LEVEL SECURITY;" in a migration.`,
      });
    }

    if (!table.rlsForced) {
      violations.push({
        rule: 'missing-force-rls',
        table: table.name,
        file: table.createdIn.file,
        line: table.createdIn.line,
        message:
          `${qualified} is created in ${createdAt} without FORCE ROW LEVEL SECURITY; ` +
          `add "ALTER TABLE ${qualified} FORCE ROW LEVEL SECURITY;" in a migration.`,
      });
    }

    if (inventory.expectedTablesFound && !inventory.expectedTables.has(table.name)) {
      violations.push({
        rule: 'missing-expected-table',
        table: table.name,
        file: table.createdIn.file,
        line: table.createdIn.line,
        message:
          `${qualified} is created in ${createdAt} but missing from ${rlsPathLabel} expected_tables; ` +
          `add '${table.name}' there and to the anon SELECT check, plus a row-level privilege assertion.`,
      });
    }

    if (inventory.anonSelectChainFound && !inventory.anonSelectTables.has(table.name)) {
      violations.push({
        rule: 'missing-anon-select-check',
        table: table.name,
        file: table.createdIn.file,
        line: table.createdIn.line,
        message:
          `${qualified} is created in ${createdAt} but missing from the ${rlsPathLabel} anon SELECT check; ` +
          `add "OR has_table_privilege('anon', '${qualified}', 'SELECT')" to the anon SELECT chain in ${rlsPathLabel}.`,
      });
    }
  }

  for (const entry of inventory.expectedTables.values()) {
    if (!publicTables.has(entry.name)) {
      const qualified = formatPublicTable(entry.name);
      violations.push({
        rule: 'stale-expected-table',
        table: entry.name,
        file: rlsPathLabel,
        line: entry.line,
        message:
          `${qualified} is listed in ${rlsPathLabel} expected_tables (${rlsPathLabel}:${entry.line}) ` +
          `but no longer exists in schema public after running all migrations; remove '${entry.name}' from expected_tables.`,
      });
    }
  }

  for (const entry of inventory.anonSelectTables.values()) {
    if (!publicTables.has(entry.name)) {
      const qualified = formatPublicTable(entry.name);
      violations.push({
        rule: 'stale-anon-select-check',
        table: entry.name,
        file: rlsPathLabel,
        line: entry.line,
        message:
          `${qualified} is checked in the ${rlsPathLabel} anon SELECT chain (${rlsPathLabel}:${entry.line}) ` +
          `but no longer exists in schema public after running all migrations; remove its has_table_privilege('anon', '${qualified}', 'SELECT') check.`,
      });
    }
  }

  return {
    migrationsCount: migrations.length,
    publicTables: [...publicTables.values()],
    expectedTables: [...inventory.expectedTables.values()],
    anonSelectTables: [...inventory.anonSelectTables.values()],
    violations,
  };
}

export function auditRepoRoot(repoRoot = DEFAULT_REPO_ROOT) {
  const root = resolve(repoRoot);
  const migrationsDir = join(root, MIGRATIONS_REL_PATH);
  const rlsSqlPath = join(root, RLS_SQL_REL_PATH);

  if (!existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }
  if (!existsSync(rlsSqlPath)) {
    throw new Error(`RLS test file not found: ${rlsSqlPath}`);
  }

  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const migrations = files.map((name) => ({
    name,
    sql: readFileSync(join(migrationsDir, name), 'utf8'),
  }));
  const rlsSql = readFileSync(rlsSqlPath, 'utf8');

  return auditRlsInventory(migrations, rlsSql, { rlsPathLabel: RLS_SQL_REL_PATH });
}

function parseCliArgs(argv) {
  let root = DEFAULT_REPO_ROOT;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--root') {
      if (!argv[i + 1]) {
        throw new Error('Missing value for --root. Usage: node scripts/check-rls-inventory.mjs [--root <dir>]');
      }
      root = resolve(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith('--root=')) {
      const value = arg.slice('--root='.length);
      if (!value) {
        throw new Error('Missing value for --root=. Usage: node scripts/check-rls-inventory.mjs [--root <dir>]');
      }
      root = resolve(value);
    } else {
      throw new Error(`Unknown argument "${arg}". Usage: node scripts/check-rls-inventory.mjs [--root <dir>]`);
    }
  }

  return { root };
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
  let root;
  try {
    ({ root } = parseCliArgs(process.argv.slice(2)));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  const result = auditRepoRoot(root);

  if (result.violations.length > 0) {
    console.error(
      `RLS inventory check failed (${result.violations.length} violation${result.violations.length === 1 ? '' : 's'} across ${result.publicTables.length} public tables in ${result.migrationsCount} migrations):`
    );
    for (const v of result.violations) {
      console.error(`- [${v.rule}] ${v.message}`);
    }
    process.exit(1);
  }

  console.log(
    `RLS inventory check passed: ${result.publicTables.length} public tables across ${result.migrationsCount} migrations all enforce RLS and match ${RLS_SQL_REL_PATH}.`
  );
}

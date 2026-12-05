import { readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const DEFAULT_SCRIPTS_DIR = fileURLToPath(new URL('.', import.meta.url));
const DEFAULT_ALLOWLIST_PATH = join(DEFAULT_SCRIPTS_DIR, 'ts-test-harness-allowlist.json');
const LOADER_FILENAME = 'ts-test-loader.mjs';

/**
 * Inspect a single `.mjs` file's AST for direct `ts.transpileModule` calls and `Module._load` hooks.
 * @param {string} filePath
 * @returns {{ transpileLines: number[], moduleLoadLines: number[] }}
 */
function scanScriptFile(filePath) {
  const source = readFileSync(filePath, 'utf8');
  const sourceFile = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  /** @type {number[]} */
  const transpileLines = [];
  /** @type {number[]} */
  const moduleLoadLines = [];

  /** @param {ts.Node} node */
  function visit(node) {
    if (ts.isCallExpression(node)) {
      const expr = node.expression;
      const isDirectTranspile =
        (ts.isIdentifier(expr) && expr.text === 'transpileModule') ||
        (ts.isPropertyAccessExpression(expr) && expr.name.text === 'transpileModule') ||
        (ts.isElementAccessExpression(expr) &&
          ts.isStringLiteral(expr.argumentExpression) &&
          expr.argumentExpression.text === 'transpileModule');
      if (isDirectTranspile) {
        transpileLines.push(sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1);
      }
    } else if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === '_load' &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'Module'
    ) {
      moduleLoadLines.push(sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1);
    } else if (
      ts.isElementAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'Module' &&
      ts.isStringLiteral(node.argumentExpression) &&
      node.argumentExpression.text === '_load'
    ) {
      moduleLoadLines.push(sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1);
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return { transpileLines, moduleLoadLines };
}

/**
 * Validate that `.mjs` scripts outside `ts-test-loader.mjs` do not add direct `ts.transpileModule`
 * calls or `Module._load` hooks, and that the legacy allowlist only shrinks.
 * @param {{ scriptsDir?: string, allowlistPath?: string, allowlist?: string[] }} [options]
 * @returns {{ ok: boolean, errors: string[], allowlistedCount: number }}
 */
export function checkTestHarness(options = {}) {
  const scriptsDir = options.scriptsDir ? resolve(options.scriptsDir) : DEFAULT_SCRIPTS_DIR;
  const allowlistPath = options.allowlistPath ? resolve(options.allowlistPath) : DEFAULT_ALLOWLIST_PATH;
  const allowlistLabel = basename(allowlistPath);
  /** @type {string[]} */
  const rawAllowlist =
    options.allowlist ?? JSON.parse(readFileSync(allowlistPath, 'utf8'));

  if (!Array.isArray(rawAllowlist) || !rawAllowlist.every((entry) => typeof entry === 'string')) {
    return {
      ok: false,
      errors: [`Invalid allowlist in ${allowlistLabel}: expected a JSON array of script filenames.`],
      allowlistedCount: 0,
    };
  }

  /** @type {string[]} */
  const errors = [];
  const allowlistSet = new Set();
  for (const entry of rawAllowlist) {
    if (entry === LOADER_FILENAME) {
      errors.push(`Remove "${LOADER_FILENAME}" from ${allowlistLabel}; the shared loader is exempt automatically.`);
    } else if (allowlistSet.has(entry)) {
      errors.push(`Duplicate allowlist entry "${entry}" in ${allowlistLabel}. Remove the duplicate.`);
    }
    allowlistSet.add(entry);
  }

  const mjsFiles = readdirSync(scriptsDir)
    .filter((name) => name.endsWith('.mjs'))
    .sort();
  const seenFiles = new Set(mjsFiles);
  const filesCallingTranspile = new Set();

  for (const fileName of mjsFiles) {
    if (fileName === LOADER_FILENAME) continue;
    const { transpileLines, moduleLoadLines } = scanScriptFile(join(scriptsDir, fileName));

    if (moduleLoadLines.length > 0) {
      errors.push(
        `Direct Module._load hook in ${fileName} (line ${moduleLoadLines.join(', ')}). ` +
          `Use loadTsModule from ts-test-loader.mjs (or createTsTestLoader) with a stubs map instead of patching Module._load.`,
      );
    }

    if (transpileLines.length > 0) {
      filesCallingTranspile.add(fileName);
      if (!allowlistSet.has(fileName)) {
        errors.push(
          `Direct ts.transpileModule call in ${fileName} (line ${transpileLines.join(', ')}). ` +
            `Use loadTsModule from ts-test-loader.mjs instead of adding a new hand-rolled TypeScript harness.`,
        );
      }
    }
  }

  for (const entry of allowlistSet) {
    if (entry === LOADER_FILENAME) continue;
    if (!seenFiles.has(entry)) {
      errors.push(
        `Stale allowlist entry "${entry}" in ${allowlistLabel} (file no longer exists). ` +
          `Remove "${entry}" from ${allowlistLabel} so the allowlist only shrinks.`,
      );
    } else if (!filesCallingTranspile.has(entry)) {
      errors.push(
        `Stale allowlist entry "${entry}" in ${allowlistLabel} (script has been migrated off ts.transpileModule). ` +
          `Remove "${entry}" from ${allowlistLabel} so the allowlist only shrinks.`,
      );
    }
  }

  return { ok: errors.length === 0, errors, allowlistedCount: allowlistSet.size };
}

/** @param {string[]} argv */
function parseArgs(argv) {
  /** @type {{ scriptsDir?: string, allowlistPath?: string }} */
  const parsed = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--scripts-dir' && argv[i + 1]) {
      parsed.scriptsDir = argv[++i];
    } else if (arg === '--allowlist' && argv[i + 1]) {
      parsed.allowlistPath = argv[++i];
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return parsed;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkTestHarness(parseArgs(process.argv.slice(2)));
  if (!result.ok) {
    for (const error of result.errors) console.error(`ERROR: ${error}`);
    process.exit(1);
  }
  console.log(
    `Test harness ratchet check passed (${result.allowlistedCount} legacy scripts allowlisted; 0 violations).`,
  );
}

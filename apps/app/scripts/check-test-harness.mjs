import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const DEFAULT_SCRIPTS_DIR = fileURLToPath(new URL('.', import.meta.url));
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
 * Validate that `.mjs` scripts outside `ts-test-loader.mjs` contain no direct
 * `ts.transpileModule` calls or `Module._load` hooks.
 * @param {{ scriptsDir?: string }} [options]
 * @returns {{ ok: boolean, errors: string[], checkedCount: number }}
 */
export function checkTestHarness(options = {}) {
  const scriptsDir = options.scriptsDir ? resolve(options.scriptsDir) : DEFAULT_SCRIPTS_DIR;
  /** @type {string[]} */
  const errors = [];

  const mjsFiles = readdirSync(scriptsDir)
    .filter((name) => name.endsWith('.mjs'))
    .sort();
  let checkedCount = 0;

  for (const fileName of mjsFiles) {
    if (fileName === LOADER_FILENAME) continue;
    checkedCount += 1;
    const { transpileLines, moduleLoadLines } = scanScriptFile(join(scriptsDir, fileName));

    if (moduleLoadLines.length > 0) {
      errors.push(
        `Direct Module._load hook in ${fileName} (line ${moduleLoadLines.join(', ')}). ` +
          `Use loadTsModule from ts-test-loader.mjs (or createTsTestLoader) with a stubs map instead of patching Module._load.`,
      );
    }

    if (transpileLines.length > 0) {
      errors.push(
        `Direct ts.transpileModule call in ${fileName} (line ${transpileLines.join(', ')}). ` +
          `Use loadTsModule from ts-test-loader.mjs (or createTsTestLoader) instead of a hand-rolled TypeScript harness.`,
      );
    }
  }

  return { ok: errors.length === 0, errors, checkedCount };
}

/** @param {string[]} argv */
function parseArgs(argv) {
  /** @type {{ scriptsDir?: string }} */
  const parsed = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--scripts-dir' && argv[i + 1]) {
      parsed.scriptsDir = argv[++i];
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
    `Test harness check passed (${result.checkedCount} scripts checked; 0 violations).`,
  );
}

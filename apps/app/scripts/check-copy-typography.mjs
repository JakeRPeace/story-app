import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const DEFAULT_TARGETS = [
  join(REPO_ROOT, 'apps/app/src'),
  join(REPO_ROOT, 'supabase/functions'),
];

const IGNORED_DIRS = new Set(['node_modules', '.expo', 'dist']);
const TEST_OR_DECLARATION_RE = /(?:\.d\.ts|(?:\.|_)(?:test|spec)\.[jt]sx?)$/;

const TECHNICAL_METHODS = new Set([
  'rpc', 'from', 'select', 'or', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte',
  'like', 'ilike', 'is', 'in', 'contains', 'filter', 'match', 'order',
  'query', 'execute', 'includes', 'startsWith', 'endsWith', 'indexOf',
  'lastIndexOf', 'split', 'test', 'exec', 'getAttribute', 'setAttribute',
  'querySelector', 'querySelectorAll',
]);

const NON_COPY_JSX_ATTRS = new Set([
  'testID', 'id', 'nativeID', 'key', 'href', 'pathname', 'name', 'style',
  'type', 'role', 'accessibilityRole', 'autoComplete', 'autoCapitalize',
  'textContentType', 'keyboardType', 'returnKeyType', 'inputMode', 'src',
  'uri', 'className', 'contentFit', 'resizeMode', 'themeColor', 'color',
  'fill', 'stroke', 'd', 'viewBox',
]);

const COMPARISON_OPS = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
]);

const SQL_STATEMENT_RE =
  /^\s*(?:SELECT\b[\s\S]*\bFROM|INSERT\s+INTO|UPDATE\b[\s\S]*\bSET|DELETE\s+FROM|CREATE\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW|FUNCTION|INDEX|POLICY|TRIGGER)|ALTER\s+TABLE|DROP\s+TABLE)\b/i;

const JSX_ENTITY_RE = /&apos;|&#39;|&#x27;/i;
const WORD_APOSTROPHE_RE = /[A-Za-z]'[A-Za-z]|[A-Za-z]s'(?=\s|[.,!?;:]|$)/;
const WORD_ENTITY_RE = /[A-Za-z](?:&apos;|&#39;|&#x27;)[A-Za-z]/i;
const AFTER_EXPR_APOSTROPHE_RE = /^\s*'(?:s|re|ve|ll|d|m|t)\b/i;
const TEMPLATE_CONTINUATION_RE = /^(?:'|&apos;|&#39;|&#x27;)(?:s|re|ve|ll|d|m|t)\b/i;

function isExcludedContext(node) {
  let child = node;
  let parent = node.parent;
  while (parent) {
    if (
      ts.isImportDeclaration(parent) ||
      ts.isExportDeclaration(parent) ||
      ts.isExternalModuleReference(parent) ||
      ts.isImportTypeNode(parent) ||
      ts.isTypeNode(parent) ||
      ts.isComputedPropertyName(parent)
    ) {
      return true;
    }
    if (
      (ts.isPropertyAssignment(parent) ||
        ts.isMethodDeclaration(parent) ||
        ts.isPropertySignature(parent) ||
        ts.isEnumMember(parent)) &&
      parent.name === child
    ) {
      return true;
    }
    if (ts.isElementAccessExpression(parent) && parent.argumentExpression === child) {
      return true;
    }
    if (ts.isCaseClause(parent) && parent.expression === child) {
      return true;
    }
    if (ts.isBinaryExpression(parent) && COMPARISON_OPS.has(parent.operatorToken.kind)) {
      return true;
    }
    if (ts.isJsxAttribute(parent) && NON_COPY_JSX_ATTRS.has(parent.name.getText())) {
      return true;
    }
    if (
      (ts.isNewExpression(parent) || ts.isCallExpression(parent)) &&
      ts.isIdentifier(parent.expression) &&
      parent.expression.text === 'RegExp'
    ) {
      return true;
    }
    if (ts.isCallExpression(parent) && ts.isPropertyAccessExpression(parent.expression)) {
      const receiver = parent.expression.expression;
      const method = parent.expression.name.text;
      if (ts.isIdentifier(receiver) && receiver.text === 'console') {
        return true;
      }
      if (TECHNICAL_METHODS.has(method) && parent.arguments.includes(child)) {
        return true;
      }
    }
    child = parent;
    parent = parent.parent;
  }
  return false;
}

function findRawOffset(raw, matchedText) {
  const exact = raw.indexOf(matchedText);
  if (exact >= 0) return exact;
  const escaped = raw.indexOf(matchedText.replaceAll("'", "\\'"));
  return escaped >= 0 ? escaped : 0;
}

function findMatchInNode(node, sourceFile) {
  if (ts.isJsxText(node)) {
    const raw = node.getText(sourceFile);
    const match =
      JSX_ENTITY_RE.exec(raw) ||
      WORD_APOSTROPHE_RE.exec(raw) ||
      AFTER_EXPR_APOSTROPHE_RE.exec(raw);
    if (!match) return null;
    return {
      offset: node.getStart(sourceFile) + match.index,
      snippet: raw.trim().replace(/\s+/g, ' '),
    };
  }

  const isString = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
  const isTemplatePart =
    ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node);
  if (!isString && !isTemplatePart) return null;
  if (isExcludedContext(node)) return null;

  const text = node.text;
  if (SQL_STATEMENT_RE.test(text)) return null;

  const match =
    WORD_APOSTROPHE_RE.exec(text) ||
    WORD_ENTITY_RE.exec(text) ||
    ((ts.isTemplateMiddle(node) || ts.isTemplateTail(node))
      ? TEMPLATE_CONTINUATION_RE.exec(text)
      : null);
  if (!match) return null;

  const raw = node.getText(sourceFile);
  return {
    offset: node.getStart(sourceFile) + findRawOffset(raw, match[0]),
    snippet: text.trim().replace(/\s+/g, ' '),
  };
}

export function checkSource(filePath, sourceText) {
  const scriptKind = extname(filePath) === '.tsx' ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true, scriptKind);
  const violations = [];

  function visit(node) {
    const found = findMatchInNode(node, sourceFile);
    if (found) {
      const { line, character } = sourceFile.getLineAndCharacterOfPosition(found.offset);
      violations.push({
        filePath,
        line: line + 1,
        column: character + 1,
        snippet: found.snippet,
        message:
          'Straight apostrophe in user-facing copy; use the typographic apostrophe ’ (U+2019) instead of ASCII \' (or &apos; / &#39;).',
      });
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return violations;
}

export function collectFiles(targetPath, out = []) {
  const stats = statSync(targetPath);
  if (stats.isFile()) {
    const ext = extname(targetPath);
    if ((ext === '.ts' || ext === '.tsx') && !TEST_OR_DECLARATION_RE.test(targetPath)) {
      out.push(targetPath);
    }
    return out;
  }
  for (const name of readdirSync(targetPath)) {
    if (IGNORED_DIRS.has(name)) continue;
    const fullPath = join(targetPath, name);
    const entryStats = statSync(fullPath);
    if (entryStats.isDirectory()) {
      collectFiles(fullPath, out);
    } else if (entryStats.isFile()) {
      const ext = extname(name);
      if ((ext === '.ts' || ext === '.tsx') && !TEST_OR_DECLARATION_RE.test(name)) {
        out.push(fullPath);
      }
    }
  }
  return out;
}

export function checkPaths(paths = DEFAULT_TARGETS) {
  const files = [];
  for (const target of paths) {
    collectFiles(resolve(target), files);
  }
  files.sort();
  const violations = [];
  for (const file of files) {
    const sourceText = readFileSync(file, 'utf8');
    violations.push(...checkSource(file, sourceText));
  }
  return { files, violations };
}

function formatPath(filePath) {
  const rel = relative(REPO_ROOT, filePath);
  return rel && !rel.startsWith('..') ? rel : filePath;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cliTargets = process.argv.slice(2);
  const targets = cliTargets.length > 0 ? cliTargets : DEFAULT_TARGETS;
  const { files, violations } = checkPaths(targets);

  if (violations.length > 0) {
    for (const v of violations) {
      console.error(`${formatPath(v.filePath)}:${v.line}:${v.column}: ${v.message}`);
      console.error(`  ${v.snippet}`);
    }
    console.error(
      `\nFound ${violations.length} straight apostrophe violation(s) across ${files.length} file(s). Use typographic apostrophe ’ (U+2019).`,
    );
    process.exit(1);
  }

  console.info(`Copy typography check passed (${files.length} files scanned, 0 violations).`);
}

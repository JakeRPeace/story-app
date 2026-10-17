import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const screenFiles = [
  'src/components/bookshelf/bookshelf-screen.tsx',
  'src/components/bookshelf/library-screen.tsx',
  'src/app/story/[id].tsx',
  'src/components/player/story-player.tsx',
  'src/app/record.tsx',
  'src/components/record/draft-review.tsx',
  'src/components/record/permission-gate.tsx',
  'src/components/bookshelf/empty-bookshelf.tsx',
];

const paddingSource = await readFile(new URL('../src/lib/safe-area-content.ts', import.meta.url), 'utf8');
const { outputText: paddingHelper } = ts.transpileModule(paddingSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { addSafeAreaInset } = await import(`data:text/javascript;base64,${Buffer.from(paddingHelper).toString('base64')}`);
assert.equal(addSafeAreaInset(24, 16), 40, 'the inset extends the existing content padding');
assert.equal(addSafeAreaInset(24, 0), 24, 'zero insets preserve the existing content padding');
assert.equal(addSafeAreaInset(24, -1), 24, 'invalid negative insets do not remove content padding');

function nameOf(node) {
  if (!node) return '';
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  return node.getText();
}

function propertyName(property) {
  const name = property.name;
  if (!name) return '';
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return name.getText();
}

function styleObjects(expression, styleDefinitions, found = []) {
  if (!expression) return found;
  if (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression) || ts.isSatisfiesExpression(expression)) {
    return styleObjects(expression.expression, styleDefinitions, found);
  }
  if (ts.isArrayLiteralExpression(expression)) {
    for (const item of expression.elements) styleObjects(item, styleDefinitions, found);
  } else if (ts.isObjectLiteralExpression(expression)) {
    found.push(expression);
  } else if (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.expression)) {
    const entries = styleDefinitions.get(expression.expression.text);
    if (entries) styleObjects(entries.get(expression.name.text), styleDefinitions, found);
  } else if (ts.isElementAccessExpression(expression) && ts.isIdentifier(expression.expression) && expression.argumentExpression) {
    const key = ts.isStringLiteral(expression.argumentExpression) ? expression.argumentExpression.text : '';
    const entries = styleDefinitions.get(expression.expression.text);
    if (key && entries) styleObjects(entries.get(key), styleDefinitions, found);
  }
  return found;
}

function jsxAttribute(element, name) {
  const opening = ts.isJsxElement(element) ? element.openingElement : element;
  return opening.attributes.properties.find((attribute) =>
    ts.isJsxAttribute(attribute) && attribute.name.getText() === name);
}

function expressionFor(attribute) {
  return attribute?.initializer && ts.isJsxExpression(attribute.initializer)
    ? attribute.initializer.expression
    : undefined;
}

function assertNoOuterSpacing(objects, file, line) {
  for (const object of objects) {
    for (const member of object.properties) {
      const key = propertyName(member).toLowerCase();
      if (/^(padding|margin)(?:$|[a-z])/.test(key)) {
        assert.fail(`${file}:${line}: outer ScrollView container sets ${propertyName(member)}; put scroll spacing in contentContainerStyle`);
      }
    }
  }
}

for (const relativePath of screenFiles) {
  const source = await readFile(new URL(`../${relativePath}`, import.meta.url), 'utf8');
  const file = ts.createSourceFile(relativePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const styles = new Map();
  const scrolls = [];

  function inspect(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer &&
      ts.isCallExpression(node.initializer) && nameOf(node.initializer.expression) === 'create' &&
      node.initializer.arguments[0] && ts.isObjectLiteralExpression(node.initializer.arguments[0])) {
      const entries = new Map();
      for (const member of node.initializer.arguments[0].properties) {
        if (ts.isPropertyAssignment(member)) entries.set(propertyName(member), member.initializer);
      }
      styles.set(node.name.text, entries);
    }
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node;
      const component = nameOf(opening.tagName).split('.').at(-1);
      if (component === 'ScrollView' || component === 'FlatList') scrolls.push({ node, opening, component });
    }
    ts.forEachChild(node, inspect);
  }
  inspect(file);

  for (const scroll of scrolls) {
    const line = file.getLineAndCharacterOfPosition(scroll.opening.getStart(file)).line + 1;
    const scrollStyle = expressionFor(jsxAttribute(scroll.node, 'style'));
    const resolvedScrollStyles = styleObjects(scrollStyle, styles);
    assert.ok(resolvedScrollStyles.some((object) => object.properties.some((member) =>
      propertyName(member) === 'flex' && member.initializer?.getText(file) === '1')),
    `${relativePath}:${line}: ${scroll.component} must fill its viewport with flex: 1`);
    assertNoOuterSpacing(resolvedScrollStyles, relativePath, line);

    let ancestor = scroll.node.parent;
    while (ancestor) {
      if (ts.isJsxElement(ancestor) || ts.isJsxSelfClosingElement(ancestor)) {
        const opening = ts.isJsxElement(ancestor) ? ancestor.openingElement : ancestor;
        const component = nameOf(opening.tagName).split('.').at(-1);
        const ancestorLine = file.getLineAndCharacterOfPosition(opening.getStart(file)).line + 1;
        const style = expressionFor(jsxAttribute(ancestor, 'style'));
        assertNoOuterSpacing(styleObjects(style, styles), relativePath, ancestorLine);

        if (component === 'SafeAreaView') {
          const edges = expressionFor(jsxAttribute(ancestor, 'edges'));
          assert.ok(edges && ts.isArrayLiteralExpression(edges),
            `${relativePath}:${ancestorLine}: scroll screen SafeAreaView must declare edges explicitly`);
          const appliedEdges = edges.elements.map((edge) => ts.isStringLiteral(edge) ? edge.text : '');
          assert.ok(!appliedEdges.includes('top') && !appliedEdges.includes('bottom'),
            `${relativePath}:${ancestorLine}: SafeAreaView top/bottom insets belong in scroll content`);
        }
      }
      ancestor = ancestor.parent;
    }
  }
}

console.log('Scroll layout regression checks passed.');

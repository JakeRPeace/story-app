'use strict';

const LAYOUT_CONTAINERS = new Set(['View', 'ThemedView', 'ScrollView', 'SafeAreaView']);
const PRESSABLE_TAGS = new Set([
  'Pressable',
  'TouchableOpacity',
  'TouchableHighlight',
  'TouchableWithoutFeedback',
  'Button',
]);
const READER_ROW_PROMPT_IDS = new Set([
  'readers-row-active-keep',
  'readers-row-active-confirm-remove',
  'readers-row-pending-keep',
  'readers-row-pending-confirm-cancel',
]);
const SAFE_TESTID_SEGMENT = /^[A-Za-z0-9_-]*$/;
const SAFE_TESTID_FULL = /^[A-Za-z0-9_-]+$/;
const CONTROL_TESTID_PATTERN =
  /(^|-)(action|button|btn|keep|confirm|cancel|remove|resend|invite|retry|discard|finish)(-|$)/;

function getJsxTagName(nameNode) {
  if (!nameNode) return '';
  if (nameNode.type === 'JSXIdentifier') return nameNode.name;
  if (nameNode.type === 'JSXMemberExpression') {
    return `${getJsxTagName(nameNode.object)}.${getJsxTagName(nameNode.property)}`;
  }
  return '';
}

function isPressableTag(tagName) {
  return PRESSABLE_TAGS.has(tagName) || tagName.endsWith('Button');
}

function isFunctionNode(node) {
  return (
    node.type === 'ArrowFunctionExpression' ||
    node.type === 'FunctionExpression' ||
    node.type === 'FunctionDeclaration'
  );
}

function getEnclosingMapCallback(ancestors) {
  for (let i = ancestors.length - 1; i >= 1; i--) {
    const fn = ancestors[i];
    if (!isFunctionNode(fn)) continue;
    const call = ancestors[i - 1];
    if (
      call &&
      call.type === 'CallExpression' &&
      call.arguments[0] === fn &&
      call.callee.type === 'MemberExpression' &&
      !call.callee.computed &&
      call.callee.property.type === 'Identifier' &&
      call.callee.property.name === 'map'
    ) {
      return { fnIndex: i, fn };
    }
    return null;
  }
  return null;
}

function containsEqualityCheck(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.type === 'BinaryExpression' && (node.operator === '===' || node.operator === '==')) {
    return true;
  }
  if (node.type === 'LogicalExpression') {
    return containsEqualityCheck(node.left) || containsEqualityCheck(node.right);
  }
  return false;
}

function isGuardedToSingleRow(ancestors, mapFnIndex) {
  for (let i = mapFnIndex + 1; i < ancestors.length; i++) {
    const node = ancestors[i];
    if (node.type === 'LogicalExpression' && node.operator === '&&' && containsEqualityCheck(node.left)) {
      return true;
    }
    if (node.type === 'ConditionalExpression' && containsEqualityCheck(node.test)) {
      return true;
    }
  }
  return false;
}

function inspectContainerChildren(jsxElement) {
  let hasPressable = false;
  let hasNonPressableContent = false;

  function walk(node) {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    switch (node.type) {
      case 'JSXElement': {
        const tag = getJsxTagName(node.openingElement.name);
        if (isPressableTag(tag)) {
          hasPressable = true;
        } else if (LAYOUT_CONTAINERS.has(tag)) {
          walk(node.children);
        } else {
          hasNonPressableContent = true;
        }
        return;
      }
      case 'JSXFragment':
        walk(node.children);
        return;
      case 'JSXExpressionContainer':
        walk(node.expression);
        return;
      case 'LogicalExpression':
        walk(node.right);
        return;
      case 'ConditionalExpression':
        walk(node.consequent);
        walk(node.alternate);
        return;
      case 'JSXText':
        if (node.value.trim().length > 0) hasNonPressableContent = true;
        return;
      default:
        return;
    }
  }

  walk(jsxElement.children);
  return { hasPressable, hasNonPressableContent };
}

function unwrapExpression(expr) {
  let current = expr;
  while (
    current &&
    (current.type === 'TSAsExpression' ||
      current.type === 'TSNonNullExpression' ||
      current.type === 'ChainExpression')
  ) {
    current = current.expression;
  }
  return current;
}

function isRawIdExpression(expr) {
  const unwrapped = unwrapExpression(expr);
  if (!unwrapped) return false;
  if (unwrapped.type === 'Identifier' && unwrapped.name === 'id') return true;
  if (
    unwrapped.type === 'MemberExpression' &&
    !unwrapped.computed &&
    unwrapped.property.type === 'Identifier' &&
    unwrapped.property.name === 'id'
  ) {
    return true;
  }
  return false;
}

function getStaticTestId(attr) {
  if (!attr || !attr.value) return null;
  if (attr.value.type === 'Literal' && typeof attr.value.value === 'string') {
    return attr.value.value;
  }
  if (
    attr.value.type === 'JSXExpressionContainer' &&
    attr.value.expression.type === 'Literal' &&
    typeof attr.value.expression.value === 'string'
  ) {
    return attr.value.expression.value;
  }
  return null;
}

function getTestIdPreview(attr) {
  const staticVal = getStaticTestId(attr);
  if (staticVal !== null) return staticVal;
  if (attr.value && attr.value.type === 'JSXExpressionContainer') {
    const expr = attr.value.expression;
    if (expr.type === 'TemplateLiteral') {
      return expr.quasis.map((q) => q.value.cooked ?? q.value.raw).join('*');
    }
  }
  return null;
}

function checkTestIdValue(context, attr, valueNode) {
  if (!valueNode) return;
  if (valueNode.type === 'Literal' && typeof valueNode.value === 'string') {
    if (!SAFE_TESTID_FULL.test(valueNode.value)) {
      context.report({
        node: valueNode,
        message:
          `testID "${valueNode.value}" contains characters requiring selector quoting; ` +
          "use only [A-Za-z0-9_-] (replace other characters with '-').",
      });
    }
    return;
  }
  if (valueNode.type === 'JSXExpressionContainer') {
    checkTestIdValue(context, attr, valueNode.expression);
    return;
  }
  if (valueNode.type === 'ConditionalExpression') {
    checkTestIdValue(context, attr, valueNode.consequent);
    checkTestIdValue(context, attr, valueNode.alternate);
    return;
  }
  if (valueNode.type === 'TemplateLiteral') {
    for (const quasi of valueNode.quasis) {
      const cooked = quasi.value.cooked ?? quasi.value.raw;
      if (!SAFE_TESTID_SEGMENT.test(cooked)) {
        context.report({
          node: quasi,
          message:
            `testID template segment "${cooked}" contains characters requiring selector quoting; ` +
            "use only [A-Za-z0-9_-] (replace other characters with '-').",
        });
      }
    }
    const sourceCode = context.sourceCode;
    for (const expr of valueNode.expressions) {
      if (isRawIdExpression(expr)) {
        const exprText = sourceCode.getText(expr);
        context.report({
          node: expr,
          message:
            `Sanitize dynamic ID "${exprText}" before interpolating into testID ` +
            "(replace [^A-Za-z0-9_-] with '-' and append a stable hash on collision, e.g. rowTestId(item)).",
        });
      }
    }
  }
}

const testidConventionsRule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Enforce pressable-only control testIDs, selector-safe sanitized IDs, and unique per-row testIDs.',
    },
    schema: [],
  },
  create(context) {
    function checkDuplicateSiblingTestIds(children) {
      const seen = new Map();
      for (const child of children) {
        if (child.type !== 'JSXElement') continue;
        const testIdAttr = child.openingElement.attributes.find(
          (attr) =>
            attr.type === 'JSXAttribute' &&
            attr.name &&
            attr.name.type === 'JSXIdentifier' &&
            attr.name.name === 'testID',
        );
        const val = getStaticTestId(testIdAttr);
        if (!val) continue;
        if (seen.has(val)) {
          context.report({
            node: testIdAttr,
            message: `Duplicate testID "${val}" among sibling elements; give each control a unique testID.`,
          });
        } else {
          seen.set(val, testIdAttr);
        }
      }
    }

    return {
      JSXElement(node) {
        checkDuplicateSiblingTestIds(node.children);
      },
      JSXFragment(node) {
        checkDuplicateSiblingTestIds(node.children);
      },
      JSXAttribute(attr) {
        if (!attr.name || attr.name.type !== 'JSXIdentifier' || attr.name.name !== 'testID') {
          return;
        }

        const openingElement = attr.parent;
        if (!openingElement || openingElement.type !== 'JSXOpeningElement') return;

        const tagName = getJsxTagName(openingElement.name);
        const ancestors = context.sourceCode.getAncestors(attr);
        const mapCtx = getEnclosingMapCallback(ancestors);
        const preview = getTestIdPreview(attr);
        const staticVal = getStaticTestId(attr);

        // 1. Keep control/row testIDs off non-pressable layout containers.
        if (LAYOUT_CONTAINERS.has(tagName)) {
          const jsxElement = openingElement.parent;
          const isLiteralOrTemplate =
            staticVal !== null ||
            (attr.value?.type === 'JSXExpressionContainer' &&
              attr.value.expression.type === 'TemplateLiteral');
          const { hasPressable, hasNonPressableContent } =
            jsxElement && jsxElement.type === 'JSXElement'
              ? inspectContainerChildren(jsxElement)
              : { hasPressable: false, hasNonPressableContent: false };
          const hasControlName =
            preview !== null &&
            (preview.startsWith('readers-row-') || CONTROL_TESTID_PATTERN.test(preview));
          const isPurePressableWrapper = isLiteralOrTemplate && hasPressable && !hasNonPressableContent;

          if (mapCtx || hasControlName || isPurePressableWrapper) {
            context.report({
              node: attr,
              message:
                `Move testID off container <${tagName}> onto each pressable control ` +
                '(e.g. Pressable or Button) with a unique per-row ID instead of the wrapping container.',
            });
          }
        }

        // 2. Enforce selector-safe characters and sanitized dynamic IDs.
        checkTestIdValue(context, attr, attr.value);

        // 3. Enforce unique per-row testIDs inside .map() loops.
        if (mapCtx && staticVal !== null && !isGuardedToSingleRow(ancestors, mapCtx.fnIndex)) {
          context.report({
            node: attr,
            message:
              `Static testID "${staticVal}" inside .map() duplicates across rows; ` +
              `append a sanitized per-row ID (e.g. \`${staticVal}-\${rowTestId(item)}\`) or guard it to a single active row.`,
          });
        }

        // 4. Enforce readers-row-<status>-<role>-<sanitizedRowId> naming (except the 4 prompt IDs).
        if (preview && preview.startsWith('readers-row-')) {
          if (staticVal !== null) {
            if (!READER_ROW_PROMPT_IDS.has(staticVal)) {
              context.report({
                node: attr,
                message:
                  `Reader row testID "${staticVal}" must use readers-row-<status>-<role>-<sanitizedRowId> ` +
                  '(or one of the four prompt IDs: keep / confirm-remove / confirm-cancel).',
              });
            }
          } else if (
            attr.value?.type === 'JSXExpressionContainer' &&
            attr.value.expression.type === 'TemplateLiteral'
          ) {
            const tpl = attr.value.expression;
            const lastQuasi = tpl.quasis[tpl.quasis.length - 1];
            const prevQuasi = tpl.quasis[tpl.quasis.length - 2];
            const endsWithIdSlot =
              tpl.expressions.length >= 1 &&
              (lastQuasi.value.cooked ?? lastQuasi.value.raw) === '' &&
              prevQuasi &&
              (prevQuasi.value.cooked ?? prevQuasi.value.raw).endsWith('-');
            if (!endsWithIdSlot) {
              context.report({
                node: attr,
                message:
                  'Reader row testID must end with a sanitized per-row ID ' +
                  '(readers-row-<status>-<role>-<sanitizedRowId>), not a shared status/action name.',
              });
            }
          }
        }
      },
    };
  },
};

module.exports = {
  rules: {
    'testid-conventions': testidConventionsRule,
  },
};

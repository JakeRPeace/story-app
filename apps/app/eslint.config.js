// https://docs.expo.dev/guides/using-eslint/
const path = require('node:path');
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");
const testidPlugin = require("./scripts/eslint-testid-plugin.cjs");

const AUTH_CALLBACK_PATH_MESSAGE =
  'Use isAuthCallbackPath() from @/auth/auth-redirect instead of raw "/auth/callback" path comparisons so trailing slashes are normalized consistently.';

const OUTSIDE_APP_IMPORT_MESSAGE =
  "Metro can't bundle files outside apps/app. Move shared code into apps/app/src/shared/ and import it from there (Deno functions import it via ../../../apps/app/src/shared/...).";

const GUARDED_SUPPRESSIONS = {
  '@typescript-eslint/no-require-imports':
    "Do not suppress @typescript-eslint/no-require-imports in src/. For DevLoginPanel gated by __DEV__ || AUTH_PROVIDER === 'local', import { DevLoginPanel } from '@/components/dev/optional-dev-login' (stripped from hosted production builds by check:dev-login).",
  'react-hooks/set-state-in-effect':
    "Do not suppress react-hooks/set-state-in-effect in src/. For async data loads, use useAsyncLoad from '@/hooks/use-async-load' (which derives loading/error state and guards stale requests) or update state only in async callbacks.",
  'family-story/no-imports-outside-app': OUTSIDE_APP_IMPORT_MESSAGE,
};

function getStaticStringValue(node) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value?.cooked ?? null;
  }
  return null;
}

function resolvesOutsideApp(specifier, filename) {
  const normalized = specifier.replace(/\\/g, '/');
  if (normalized === 'supabase' || normalized.startsWith('supabase/')) return true;
  if (!normalized.startsWith('.') && !normalized.startsWith('/')) return false;
  if (!filename || filename === '<input>') return normalized.startsWith('..');

  const filePath = path.isAbsolute(filename) ? filename : path.resolve(__dirname, filename);
  const resolved = path.resolve(path.dirname(filePath), normalized);
  const relativeToApp = path.relative(__dirname, resolved);
  return (
    relativeToApp === '..' ||
    relativeToApp.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativeToApp)
  );
}

// Keep empty unless a reviewed exception cannot use the shared helpers above.
const ALLOWED_SUPPRESSION_FILES = new Set([]);

const familyStoryPlugin = {
  rules: {
    'no-guarded-rule-suppressions': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Disallow eslint-disable directives for rules solved by shared helpers in src/.',
        },
        schema: [],
      },
      create(context) {
        const relativePath = path.isAbsolute(context.filename)
          ? path.relative(__dirname, context.filename).replace(/\\/g, '/')
          : context.filename.replace(/\\/g, '/');
        if (ALLOWED_SUPPRESSION_FILES.has(relativePath)) return {};

        return {
          Program() {
            for (const comment of context.sourceCode.getAllComments()) {
              const trimmed = comment.value.trim();
              const match = trimmed.match(/^eslint-disable(?:-next-line|-line)?(?:\s+([\s\S]*))?$/);
              if (!match) continue;
              const rulesPart = (match[1] ?? '').split(/\s+--\s+/)[0].trim();
              if (!rulesPart) {
                context.report({
                  loc: comment.loc,
                  message:
                    "Do not use blanket eslint-disable directives in src/. Use '@/components/dev/optional-dev-login' or '@/hooks/use-async-load' instead of suppressing lint rules.",
                });
                continue;
              }
              for (const ruleName of rulesPart.split(/[\s,]+/).filter(Boolean)) {
                const message = GUARDED_SUPPRESSIONS[ruleName];
                if (message) context.report({ loc: comment.loc, message });
              }
            }
          },
        };
      },
    },
    'no-imports-outside-app': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Disallow app imports/requires that resolve outside apps/app (for example supabase/functions).',
        },
        schema: [],
      },
      create(context) {
        const checkSpecifierNode = (specifierNode) => {
          const specifier = getStaticStringValue(specifierNode);
          if (specifier && resolvesOutsideApp(specifier, context.filename)) {
            context.report({
              node: specifierNode,
              message: OUTSIDE_APP_IMPORT_MESSAGE,
            });
          }
        };

        return {
          ImportDeclaration(node) {
            checkSpecifierNode(node.source);
          },
          ExportNamedDeclaration(node) {
            checkSpecifierNode(node.source);
          },
          ExportAllDeclaration(node) {
            checkSpecifierNode(node.source);
          },
          ImportExpression(node) {
            checkSpecifierNode(node.source);
          },
          TSExternalModuleReference(node) {
            checkSpecifierNode(node.expression);
          },
          TSImportType(node) {
            checkSpecifierNode(node.source ?? node.argument?.literal ?? node.argument);
          },
          CallExpression(node) {
            if (
              node.callee.type === 'Identifier' &&
              node.callee.name === 'require' &&
              node.arguments.length > 0
            ) {
              checkSpecifierNode(node.arguments[0]);
            }
          },
        };
      },
    },
  },
};

module.exports = defineConfig([
  expoConfig,
  {
    files: ["src/**/*.{ts,tsx,js,jsx}"],
    plugins: {
      local: testidPlugin,
    },
    rules: {
      "local/testid-conventions": "error",
    },
  },
  {
    ignores: ["dist/*", ".expo/*"],
  },
  {
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
  },
  {
    files: ["src/**/*.{js,jsx,ts,tsx}"],
    ignores: ["src/auth/auth-redirect.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "BinaryExpression[operator=/^[!=]==?$/]:matches([left.value=/^\\/auth\\/callback\\/*$/], [right.value=/^\\/auth\\/callback\\/*$/], [left.name='AUTH_CALLBACK_PATH'], [right.name='AUTH_CALLBACK_PATH'])",
          message: AUTH_CALLBACK_PATH_MESSAGE,
        },
        {
          selector:
            "BinaryExpression[operator=/^[!=]==?$/]:matches([left.type='TemplateLiteral'][left.expressions.length=0][left.quasis.0.value.cooked=/^\\/auth\\/callback\\/*$/], [right.type='TemplateLiteral'][right.expressions.length=0][right.quasis.0.value.cooked=/^\\/auth\\/callback\\/*$/])",
          message: AUTH_CALLBACK_PATH_MESSAGE,
        },
        {
          selector:
            "SwitchCase:matches([test.value=/^\\/auth\\/callback\\/*$/], [test.name='AUTH_CALLBACK_PATH'])",
          message: AUTH_CALLBACK_PATH_MESSAGE,
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx,js,jsx}'],
    plugins: {
      'family-story': familyStoryPlugin,
    },
    rules: {
      'family-story/no-guarded-rule-suppressions': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,tsx,js,jsx}', 'index.js', 'modules/**/*.{ts,tsx,js,jsx}'],
    plugins: {
      'family-story': familyStoryPlugin,
    },
    rules: {
      'family-story/no-imports-outside-app': 'error',
    },
  },
  {
    files: ['src/components/dev/optional-dev-login.ts'],
    rules: {
      // Metro folds the __DEV__/AUTH_PROVIDER gate and strips this require() from hosted production
      // exports (verified by check:dev-login).
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
]);

// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");
const testidPlugin = require("./scripts/eslint-testid-plugin.cjs");

const AUTH_CALLBACK_PATH_MESSAGE =
  'Use isAuthCallbackPath() from @/auth/auth-redirect instead of raw "/auth/callback" path comparisons so trailing slashes are normalized consistently.';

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
]);

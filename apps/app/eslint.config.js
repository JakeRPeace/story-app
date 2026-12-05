// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");
const testidPlugin = require("./scripts/eslint-testid-plugin.cjs");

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
  }
]);

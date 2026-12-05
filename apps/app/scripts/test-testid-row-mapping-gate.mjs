import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd: appRoot });

async function lintSnippet(code, relativePath = 'src/components/readers/readers-screen.tsx') {
  const [result] = await eslint.lintText(code, { filePath: path.resolve(appRoot, relativePath) });
  return result.messages.filter((msg) => msg.ruleId === 'local/testid-conventions');
}

// Reconstructed pre-fix snippet from 52c3888^ (PR #77): action testID on container <View> inside .map()
// without per-row ID, plus raw unsanitized invitation.id on buttons.
const pre52c3888Snippet = `
import { View } from 'react-native';
export function Example({ invitations, ReaderActionButton }: any) {
  return invitations.map((invitation: any) => (
    <View key={invitation.id} testID={\`readers-row-\${invitation.status}-action\`}>
      <ReaderActionButton label="Cancel" onPress={() => {}} testID={\`cancel-invitation-\${invitation.id}\`} />
    </View>
  ));
}
`;
const pre52c3888Errors = await lintSnippet(pre52c3888Snippet);
assert.ok(
  pre52c3888Errors.some((m) => /Move testID off container <View> onto each pressable control/.test(m.message)),
  `Expected container testID error for 52c3888^ snippet, got: ${JSON.stringify(pre52c3888Errors)}`,
);
assert.ok(
  pre52c3888Errors.some((m) => /Reader row testID must end with a sanitized per-row ID/.test(m.message)),
  `Expected missing per-row ID suffix error for 52c3888^ snippet, got: ${JSON.stringify(pre52c3888Errors)}`,
);
assert.ok(
  pre52c3888Errors.some((m) => /Sanitize dynamic ID "invitation\.id"/.test(m.message)),
  `Expected unsanitized dynamic ID error for 52c3888^ snippet, got: ${JSON.stringify(pre52c3888Errors)}`,
);

// Reconstructed pre-fix snippet from ec650e5^ (PR #79): raw reader.id interpolated into testID.
const preEc650e5Snippet = `
export function Example({ active, ReaderActionButton }: any) {
  return active.map((reader: any) => (
    <ReaderActionButton
      key={reader.id}
      label="Remove Reader"
      onPress={() => {}}
      testID={\`readers-row-active-action-\${reader.id}\`}
    />
  ));
}
`;
const preEc650e5Errors = await lintSnippet(preEc650e5Snippet);
assert.ok(
  preEc650e5Errors.some((m) => /Sanitize dynamic ID "reader\.id"/.test(m.message)),
  `Expected unsanitized reader.id error for ec650e5^ snippet, got: ${JSON.stringify(preEc650e5Errors)}`,
);

// Static testIDs inside .map(), unsafe selector chars, and duplicate siblings.
const edgeCaseSnippet = `
import { Pressable, View } from 'react-native';
export function EdgeCases({ rows }: any) {
  return (
    <View>
      <Pressable testID="bad:id with space" onPress={() => {}} />
      <Pressable testID="dup-btn" onPress={() => {}} />
      <Pressable testID="dup-btn" onPress={() => {}} />
      {rows.map((row: any) => (
        <Pressable key={row.id} testID="row-action" onPress={() => {}} />
      ))}
    </View>
  );
}
`;
const edgeErrors = await lintSnippet(edgeCaseSnippet, 'src/components/example.tsx');
assert.ok(
  edgeErrors.some((m) => /characters requiring selector quoting/.test(m.message)),
  `Expected selector-quoting error, got: ${JSON.stringify(edgeErrors)}`,
);
assert.ok(
  edgeErrors.some((m) => /Duplicate testID "dup-btn"/.test(m.message)),
  `Expected duplicate sibling testID error, got: ${JSON.stringify(edgeErrors)}`,
);
assert.ok(
  edgeErrors.some((m) => /Static testID "row-action" inside \.map\(\) duplicates across rows/.test(m.message)),
  `Expected static .map() testID error, got: ${JSON.stringify(edgeErrors)}`,
);

// Current fixed readers-screen.tsx must pass with zero local/testid-conventions errors.
const fixedReadersScreen = await readFile(
  path.resolve(appRoot, 'src/components/readers/readers-screen.tsx'),
  'utf8',
);
const fixedErrors = await lintSnippet(fixedReadersScreen);
assert.equal(fixedErrors.length, 0, `Expected fixed readers-screen.tsx to pass, got: ${JSON.stringify(fixedErrors)}`);

// Verify check-row-mapping.mjs passes on the current tree.
const rowMappingOut = execFileSync('node', ['e2e/scripts/check-row-mapping.mjs'], {
  cwd: appRoot,
  encoding: 'utf8',
});
assert.match(rowMappingOut, /ROW-MAPPING check passed:/);

console.log('testID and row-mapping gate tests passed.');

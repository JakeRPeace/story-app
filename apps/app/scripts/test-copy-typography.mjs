import assert from 'node:assert/strict';
import { checkPaths, checkSource } from './check-copy-typography.mjs';

// Regression fixtures reconstructed from d35e9c7^ (PR #79):
const notFoundBeforeFix = `
export default function NotFoundScreen() {
  return <ThemedText type="subtitle">We couldn&apos;t find this page.</ThemedText>;
}
`;
const notFoundViolations = checkSource('apps/app/src/app/+not-found.tsx', notFoundBeforeFix);
assert.equal(notFoundViolations.length, 1);
assert.match(notFoundViolations[0].message, /’ \(U\+2019\)/);
assert.match(notFoundViolations[0].snippet, /couldn&apos;t/);

const storySummaryBeforeFix = `
/** "Bitsy's Bookshelf", or "Your Bookshelf" when the child's name is missing. */
export function bookshelfName(childName?: string): string {
  return childName ? \`\${childName}'s Bookshelf\` : 'Your Bookshelf';
}
`;
const summaryViolations = checkSource('apps/app/src/data/story-summary.ts', storySummaryBeforeFix);
assert.equal(summaryViolations.length, 1);
assert.equal(summaryViolations[0].line, 4);
assert.match(summaryViolations[0].message, /’ \(U\+2019\)/);

const storySelectionBeforeFix = `
export function StorySelection() {
  return (
    <View>
      <ThemedText>Can&apos;t find your public-domain book?</ThemedText>
      <PromptChoice prompt="No prompt — I'll tell my own story." />
    </View>
  );
}
`;
const selectionViolations = checkSource('apps/app/src/components/record/story-selection.tsx', storySelectionBeforeFix);
assert.equal(selectionViolations.length, 2);

const confirmBeforeFix = `
export function confirmDismiss() {
  Alert.alert('Dismiss this check?', "This can't be undone.");
}
`;
assert.equal(checkSource('apps/app/src/components/confirm.ts', confirmBeforeFix).length, 1);

const handlerBeforeFix = `
export function resendError(reason: string) {
  const first = 'Couldn\\'t resend the email.';
  return \`Couldn't resend. \${reason}, so its link can't be used.\`;
}
`;
assert.equal(checkSource('supabase/functions/reader-invitations/handler.ts', handlerBeforeFix).length, 3);

// Curly apostrophes pass:
const cleanCopy = `
export function CleanScreen({ childName }: { childName: string }) {
  const notice = "Part of this Story couldn’t be recovered.";
  return (
    <View>
      <ThemedText>We couldn’t find this page.</ThemedText>
      <ThemedText>{\`\${childName}’s Bookshelf\`}</ThemedText>
      <PromptChoice prompt="No prompt — I’ll tell my own story." />
      <ThemedText>{notice}</ThemedText>
    </View>
  );
}
`;
assert.deepEqual(checkSource('apps/app/src/components/clean.tsx', cleanCopy), []);

// Non-copy contexts do not trigger false positives:
const nonCopyCode = `
import { something } from "./don't-lint-imports";

// Comments can't trigger copy lint.
/* Neither can block comments with don't or child's. */
type InternalKey = "can't";

export function technicalHelpers(client: any, detail: string, value: string) {
  const re1 = /[&<>"']/g;
  const re2 = /can't/;
  const re3 = new RegExp("don't");
  const escaped = value.replace(re1, (c) => ({ "'": '&#39;' })[c] ?? c);
  const sql = "SELECT * FROM stories WHERE status = 'can''t'";
  if (detail === "can't" || detail.includes("couldn't")) {
    console.warn("Couldn't match developer detail", re2, re3, escaped, sql);
  }
  client.from('stories').eq('note', "can't");
  return <View testID="child's-card" href="/can't" />;
}
`;
assert.deepEqual(checkSource('apps/app/src/data/technical.tsx', nonCopyCode), []);

// Live repository check must pass with zero violations:
const { files, violations } = checkPaths();
assert(files.length > 0, 'Expected checkPaths() to scan repository source files');
assert.deepEqual(violations, [], `Expected 0 typography violations, found ${violations.length}`);

console.info(`Copy typography tests passed (${files.length} repo files clean)`);

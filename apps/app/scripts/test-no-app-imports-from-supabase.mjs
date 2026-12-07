import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd: appRoot });

const EXPECTED_MESSAGE =
  "Metro can't bundle files outside apps/app. Move shared code into apps/app/src/shared/ and import it from there (Deno functions import it via ../../../apps/app/src/shared/...).";

async function lintRule(code, relativePath = 'src/data/story-prompts.ts') {
  const [result] = await eslint.lintText(code, { filePath: relativePath });
  return result.messages.filter((m) => m.ruleId === 'family-story/no-imports-outside-app');
}

// Reconstructed pre-fix import from 4b2c4a4:apps/app/src/data/story-prompts.ts (fixed in b1a6a60).
const preFix4b2c4a4Snippet = `
import {
  containsDisallowedStoryPromptText,
  parseStoryPromptIdeas,
  sanitizeStoryPromptLine,
  storyPromptTopicIssue,
  stripStoryPromptControls,
  STORY_PROMPT_LINE_MAX_LENGTH,
  STORY_PROMPT_TOPIC_MAX_LENGTH,
} from '../../../../supabase/functions/story-prompts/sanitize';

export {
  containsDisallowedStoryPromptText,
  parseStoryPromptIdeas,
  sanitizeStoryPromptLine,
  storyPromptTopicIssue,
  stripStoryPromptControls,
  STORY_PROMPT_LINE_MAX_LENGTH,
  STORY_PROMPT_TOPIC_MAX_LENGTH,
};
`;

const preFixErrors = await lintRule(preFix4b2c4a4Snippet, 'src/data/story-prompts.ts');
assert.equal(preFixErrors.length, 1, `Expected 1 error for 4b2c4a4 import, got: ${JSON.stringify(preFixErrors)}`);
assert.equal(preFixErrors[0].message, EXPECTED_MESSAGE);

// Dynamic import, require(), re-export, and root entry imports into supabase/ must also fail.
const otherFormsSnippet = `
export * from '../../../../supabase/functions/story-prompts/sanitize';
export const loadSanitizer = () => import('../../../../supabase/functions/story-prompts/sanitize');
export const requiredSanitizer = require('../../../../supabase/functions/story-prompts/sanitize');
`;
const otherFormsErrors = await lintRule(otherFormsSnippet, 'src/data/story-prompts.ts');
assert.equal(
  otherFormsErrors.length,
  3,
  `Expected 3 errors for export/import()/require() outside apps/app, got: ${JSON.stringify(otherFormsErrors)}`,
);
for (const error of otherFormsErrors) {
  assert.equal(error.message, EXPECTED_MESSAGE);
}

const entryOutsideErrors = await lintRule(
  "import '../../supabase/functions/story-prompts/sanitize';\n",
  'index.js',
);
assert.equal(
  entryOutsideErrors.length,
  1,
  `Expected 1 error for index.js import outside apps/app, got: ${JSON.stringify(entryOutsideErrors)}`,
);

// npm @supabase/* packages and internal apps/app imports (including HEAD story-prompts.ts) must pass.
const allowedImportsSnippet = `
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/data/supabase-client';
import { sanitizeStoryPromptLine } from '../shared/story-prompt-sanitize';

export async function loadClient(): Promise<SupabaseClient | null> {
  const { createClient } = await import('@supabase/supabase-js');
  void createClient;
  void getSupabaseClient;
  void sanitizeStoryPromptLine;
  return null;
}
`;
const allowedErrors = await lintRule(allowedImportsSnippet, 'src/data/story-prompts.ts');
assert.equal(allowedErrors.length, 0, `Expected allowed imports to pass, got: ${JSON.stringify(allowedErrors)}`);

// Current HEAD src/data/story-prompts.ts must pass full ESLint with zero errors and warnings.
const headStoryPrompts = await readFile(path.resolve(appRoot, 'src/data/story-prompts.ts'), 'utf8');
const [headResult] = await eslint.lintText(headStoryPrompts, {
  filePath: path.resolve(appRoot, 'src/data/story-prompts.ts'),
});
assert.equal(
  headResult.errorCount,
  0,
  `Expected HEAD src/data/story-prompts.ts to pass lint, got: ${JSON.stringify(headResult.messages)}`,
);
assert.equal(
  headResult.warningCount,
  0,
  `Expected HEAD src/data/story-prompts.ts to have no warnings, got: ${JSON.stringify(headResult.messages)}`,
);

console.log('No-app-imports-from-supabase lint rule tests passed.');

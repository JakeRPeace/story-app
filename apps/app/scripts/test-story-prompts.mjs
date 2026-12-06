import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTsTestLoader, loadTsModule } from './ts-test-loader.mjs';

// 1. Test the Supabase Edge Function handler (Gemini Interactions API + privacy + rate limits).
const {
  createStoryPromptsHandler,
  GEMINI_API_REVISION,
  GEMINI_INTERACTIONS_URL,
  GEMINI_STORY_PROMPTS_MODEL,
} = loadTsModule(new URL('../../../supabase/functions/story-prompts/handler.ts', import.meta.url));
const { readStoryPromptsEnv } = loadTsModule(
  new URL('../../../supabase/functions/story-prompts/env.ts', import.meta.url),
);

const supabaseUrl = 'https://synthetic-project.supabase.co';
const userId = '00000000-0000-4000-8000-000000000501';
const baseEnv = {
  STORY_PROMPTS_ENABLED: 'on',
  GEMINI_API_KEY: 'synthetic-gemini-key',
  STORY_PROMPTS_ALLOWED_ORIGIN: 'https://story.peaces.lol',
  SUPABASE_URL: supabaseUrl,
  SUPABASE_PUBLISHABLE_KEY: 'synthetic-publishable-key',
};

const makeRequest = (body = { theme: 'memories' }, headers = {}, method = 'POST') => new Request(
  'https://edge.example.test/story-prompts',
  {
    method,
    headers: {
      authorization: 'Bearer synthetic-user-jwt',
      'content-type': 'application/json',
      ...headers,
    },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  },
);

const neverFetch = () => {
  throw new Error('Unexpected network request');
};

for (const env of [
  {},
  { ...baseEnv, STORY_PROMPTS_ENABLED: 'off' },
  { ...baseEnv, STORY_PROMPTS_ENABLED: undefined },
  { ...baseEnv, GEMINI_API_KEY: undefined },
  { ...baseEnv, SUPABASE_URL: undefined },
  { ...baseEnv, SUPABASE_PUBLISHABLE_KEY: undefined },
]) {
  assert.equal((await createStoryPromptsHandler(env, neverFetch)(makeRequest())).status, 501);
}

const strictHandler = createStoryPromptsHandler(baseEnv, neverFetch);
assert.equal((await strictHandler(makeRequest({ theme: 'memories' }, { origin: 'https://evil.example.com' }))).status, 403);
const preflight = await strictHandler(makeRequest(undefined, { origin: 'https://story.peaces.lol' }, 'OPTIONS'));
assert.equal(preflight.status, 204);
assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://story.peaces.lol');
assert.equal((await strictHandler(makeRequest(undefined, {}, 'GET'))).status, 405);
assert.equal((await strictHandler(makeRequest({ theme: 'memories' }, { authorization: '' }))).status, 401);

for (const badBody of [
  null,
  [],
  {},
  { theme: 'unknown' },
  { theme: 'memories', childName: 'Synthetic Child' },
  { theme: 'memories', topic: 123 },
  { theme: 'memories', topic: 'a'.repeat(81) },
  { theme: 'memories', topic: 'reader@example.com' },
  { theme: 'memories', topic: '555-0199' },
  { theme: 'memories', topic: 'https://example.com' },
]) {
  assert.equal((await strictHandler(makeRequest(badBody))).status, 400);
}

let capturedGeminiBody;
let capturedGeminiHeaders;
const okFetcher = async (input, init = {}) => {
  const url = String(input);
  if (url === `${supabaseUrl}/auth/v1/user`) {
    return Response.json({ id: userId });
  }
  if (url === GEMINI_INTERACTIONS_URL) {
    capturedGeminiHeaders = new Headers(init.headers);
    capturedGeminiBody = JSON.parse(String(init.body));
    return Response.json({
      id: 'inter_synthetic_001',
      status: 'completed',
      steps: [
        { type: 'thought', signature: 'sig-1', summary: 'Selecting warm prompts' },
        {
          type: 'model_output',
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                ideas: [
                  {
                    prompt: 'A rainy afternoon baking in the kitchen',
                    talkingPoints: ['What smelled best in the oven', 'Who helped stir the bowl'],
                  },
                  {
                    prompt: 'A rainy afternoon baking in the kitchen',
                    talkingPoints: ['Duplicate prompt should be deduped'],
                  },
                  {
                    prompt: 'A favorite backyard adventure from childhood',
                    talkingPoints: ['Where you loved to explore', 'A small surprise you found'],
                  },
                ],
              }),
            },
          ],
        },
      ],
    });
  }
  throw new Error(`Unexpected URL: ${url}`);
};

const okResponse = await createStoryPromptsHandler(baseEnv, okFetcher)(
  makeRequest({ theme: 'memories', topic: 'baking' }),
);
assert.equal(okResponse.status, 200);
assert.equal(capturedGeminiHeaders.get('x-goog-api-key'), 'synthetic-gemini-key');
assert.equal(capturedGeminiHeaders.get('api-revision'), GEMINI_API_REVISION);
assert.equal(capturedGeminiBody.model, GEMINI_STORY_PROMPTS_MODEL);
assert.equal(capturedGeminiBody.store, false, 'Interactions API must opt out of retention with store: false');
assert.equal(capturedGeminiBody.generation_config.thinking_level, 'low');
assert.equal(capturedGeminiBody.generation_config.max_output_tokens, 32768);
assert.equal('temperature' in capturedGeminiBody.generation_config, false);
assert.equal(capturedGeminiBody.response_format.type, 'text');
assert.equal(capturedGeminiBody.response_format.mime_type, 'application/json');

const okJson = await okResponse.json();
assert.equal(okJson.ideas.length, 2, 'Duplicate prompts are deduplicated');
assert.equal(okJson.ideas[0].prompt, 'A rainy afternoon baking in the kitchen');
assert.deepEqual(okJson.ideas[0].talkingPoints, ['What smelled best in the oven', 'Who helped stir the bowl']);

// Rate limit enforcement (10 req / 60s per user)
let clock = 1_000_000;
const rateLimitedHandler = createStoryPromptsHandler(baseEnv, okFetcher, () => clock);
for (let i = 0; i < 10; i += 1) {
  assert.equal((await rateLimitedHandler(makeRequest({ theme: 'bedtime' }))).status, 200);
}
assert.equal((await rateLimitedHandler(makeRequest({ theme: 'bedtime' }))).status, 429);
clock += 61_000;
assert.equal((await rateLimitedHandler(makeRequest({ theme: 'bedtime' }))).status, 200);

// Env passthrough verification between handler.ts, env.ts, and index.ts
const handlerSource = readFileSync(new URL('../../../supabase/functions/story-prompts/handler.ts', import.meta.url), 'utf8');
const envKeys = [...new Set([...handlerSource.matchAll(/\benv\.((?:GEMINI|STORY_PROMPTS|MUX_UPLOAD|SUPABASE)_\w+)/g)].map((m) => m[1]))].sort();
const wiredEnv = readStoryPromptsEnv((name) => `synthetic-${name}`);
assert.ok(envKeys.length > 0);
assert.deepEqual(envKeys.filter((key) => wiredEnv[key] !== `synthetic-${key}`), []);
const indexSource = readFileSync(new URL('../../../supabase/functions/story-prompts/index.ts', import.meta.url), 'utf8');
assert.match(indexSource, /Deno\.serve\(createStoryPromptsHandler\(readStoryPromptsEnv\(\(n\)\s*=>\s*Deno\.env\.get\(n\)\)\)\)\s*;/);

// 2. Test the Expo client service (flag off/on, topic validation, local preview, hosted invoke).
const clientLoader = createTsTestLoader({
  env: { EXPO_PUBLIC_STORY_PROMPTS: 'off' },
  stubs: {
    './hosted-preview': { supabaseStoriesSelected: false },
    './supabase-client': {
      getSupabaseClient: async () => {
        throw new Error('Unexpected Supabase client call');
      },
    },
  },
});
const storyPromptsClient = clientLoader.load('@/data/story-prompts');

assert.equal(storyPromptsClient.isStoryPromptsEnabled('off'), false);
assert.equal(storyPromptsClient.isStoryPromptsEnabled(undefined), false);
assert.equal(storyPromptsClient.isStoryPromptsEnabled('on'), true);

assert.deepEqual(storyPromptsClient.validateStoryPromptTopic('  gardening \n '), { ok: true, topic: 'gardening' });
assert.equal(storyPromptsClient.validateStoryPromptTopic('grandma@example.com').ok, false);
assert.equal(storyPromptsClient.validateStoryPromptTopic('555-0142').ok, false);
assert.equal(storyPromptsClient.validateStoryPromptTopic('https://example.com').ok, false);

await assert.rejects(
  () => storyPromptsClient.fetchStoryPromptIdeas({ theme: 'memories' }, { enabled: false }),
  /turned off/i,
);

const localResult = await storyPromptsClient.fetchStoryPromptIdeas(
  { theme: 'traditions', topic: 'pancakes' },
  { enabled: true, hosted: false },
);
assert.equal(localResult.source, 'local-preview');
assert.equal(localResult.ideas.length, 3);
assert.match(localResult.ideas[0].prompt, /pancakes/i);

let invokedPayload;
const hostedResult = await storyPromptsClient.fetchStoryPromptIdeas(
  { theme: 'playful', topic: 'kites' },
  {
    enabled: true,
    hosted: true,
    invoke: async (body) => {
      invokedPayload = body;
      return {
        data: {
          ideas: [
            {
              prompt: 'The day a kite flew higher than the treetops',
              talkingPoints: ['How windy the afternoon was', 'Who held the string'],
            },
          ],
        },
        error: null,
      };
    },
  },
);
assert.deepEqual(invokedPayload, { theme: 'playful', topic: 'kites' });
assert.equal(hostedResult.source, 'gemini');
assert.equal(hostedResult.ideas.length, 1);

// 3. Test both states of the EXPO_PUBLIC_STORY_PROMPTS flag in StorySelection.
const uiLoader = createTsTestLoader({
  stubs: {
    'expo-image': { Image: 'Image' },
    '@/components/garden/garden-artwork': { GardenArtwork: 'GardenArtwork' },
    '@/components/player/player-buttons': { PlayerButton: 'PlayerButton' },
    '@/components/record/story-prompt-spark': { StoryPromptSpark: 'StoryPromptSpark' },
    '@/data/story-prompts': { isStoryPromptsEnabled: () => false },
    '@/fixtures/family': { books: [] },
  },
});
const { StorySelection } = uiLoader.load('@/components/record/story-selection');

function findElements(node, predicate, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) findElements(item, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  if (node.props && 'children' in node.props) findElements(node.props.children, predicate, out);
  return out;
}

const treeFlagOff = StorySelection({
  initialType: 'personal',
  childName: 'Synthetic Child',
  storyPromptsEnabled: false,
  onContinue: () => {},
});
assert.equal(
  findElements(treeFlagOff, (el) => el.type === 'StoryPromptSpark').length,
  0,
  'StoryPromptSpark stays hidden when EXPO_PUBLIC_STORY_PROMPTS is off',
);

const treeFlagOn = StorySelection({
  initialType: 'personal',
  childName: 'Synthetic Child',
  storyPromptsEnabled: true,
  onContinue: () => {},
});
const sparkNodes = findElements(treeFlagOn, (el) => el.type === 'StoryPromptSpark');
assert.equal(sparkNodes.length, 1, 'StoryPromptSpark renders on Tell a Story when flag is on');
assert.equal('childName' in sparkNodes[0].props, false, 'childName is never passed into StoryPromptSpark');

console.log('Personal Story Prompt Spark (Gemini Interactions API + UI gating) tests passed.');

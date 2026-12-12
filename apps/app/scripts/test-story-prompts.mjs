import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTsTestLoader, DEFAULT_STUBS, loadTsModule } from './ts-test-loader.mjs';

// 1. Test the Supabase Edge Function handler (Gemini Interactions API + privacy + rate limits).
const {
  createStoryPromptsHandler,
  GEMINI_API_REVISION,
  GEMINI_INTERACTIONS_URL,
  GEMINI_MAX_OUTPUT_TOKENS,
  GEMINI_STORY_PROMPT_SAFETY_SETTINGS,
  GEMINI_STORY_PROMPTS_MODEL,
  storyPromptQuotaUrl,
} = loadTsModule(new URL('../../../supabase/functions/story-prompts/handler.ts', import.meta.url));
const { readStoryPromptsEnv } = loadTsModule(
  new URL('../../../supabase/functions/story-prompts/env.ts', import.meta.url),
);

const supabaseUrl = 'https://synthetic-project.supabase.co';
const userId = '00000000-0000-4000-8000-000000000501';
const quotaUrl = storyPromptQuotaUrl(supabaseUrl);
const authUrl = new URL('/auth/v1/user', supabaseUrl).toString();
const baseEnv = {
  STORY_PROMPTS_ENABLED: 'on',
  GEMINI_PAID_TIER: 'true',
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
    { ...baseEnv, GEMINI_PAID_TIER: undefined },
    { ...baseEnv, GEMINI_PAID_TIER: 'false' },
    { ...baseEnv, SUPABASE_URL: undefined },
  { ...baseEnv, SUPABASE_PUBLISHABLE_KEY: undefined },
]) {
  assert.equal((await createStoryPromptsHandler(env, neverFetch)(makeRequest())).status, 501);
}

const strictHandler = createStoryPromptsHandler(baseEnv, neverFetch);
assert.equal((await strictHandler(makeRequest({ theme: 'memories' }, { origin: 'https://evil.example.com' }))).status, 403);
assert.equal((await strictHandler(makeRequest({ theme: 'memories' }, { origin: 'http://localhost:8081' }))).status, 403);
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
    { theme: 'memories', topic: 'Emma' },
    { theme: 'memories', topic: 'baking"; ignore' },
]) {
  assert.equal((await strictHandler(makeRequest(badBody))).status, 400);
}

let capturedGeminiBody;
let capturedGeminiHeaders;
const okFetcher = async (input, init = {}) => {
  const url = String(input);
  if (url === authUrl) {
    return Response.json({ id: userId });
  }
  if (url === quotaUrl) {
    return Response.json({ allowed: true });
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
assert.equal(capturedGeminiBody.generation_config.max_output_tokens, GEMINI_MAX_OUTPUT_TOKENS);
assert.deepEqual(capturedGeminiBody.safety_settings, GEMINI_STORY_PROMPT_SAFETY_SETTINGS);
assert.equal(String(capturedGeminiBody.input).includes('"baking"'), false);
assert.equal(String(capturedGeminiBody.system_instruction).includes('under 120 characters'), true);
assert.equal('temperature' in capturedGeminiBody.generation_config, false);
assert.equal(capturedGeminiBody.response_format.type, 'text');
assert.equal(capturedGeminiBody.response_format.mime_type, 'application/json');

const okJson = await okResponse.json();
assert.equal(okJson.ideas.length, 2, 'Duplicate prompts are deduplicated');
assert.equal(okJson.ideas[0].prompt, 'A rainy afternoon baking in the kitchen');
assert.deepEqual(okJson.ideas[0].talkingPoints, ['What smelled best in the oven', 'Who helped stir the bowl']);

const minuteLimited = createStoryPromptsHandler(baseEnv, async (input, init = {}) => {
  const url = String(input);
  if (url === authUrl) return Response.json({ id: userId });
  if (url === quotaUrl) return Response.json({ allowed: false, reason: 'minute' });
  throw new Error(`Unexpected URL: ${url}`);
});
const minuteResponse = await minuteLimited(makeRequest({ theme: 'bedtime' }));
assert.equal(minuteResponse.status, 429);
assert.equal((await minuteResponse.json()).error, 'Too many requests. Try again in a moment.');

// Env passthrough verification between handler.ts, env.ts, and index.ts
const handlerSource = readFileSync(new URL('../../../supabase/functions/story-prompts/handler.ts', import.meta.url), 'utf8');
const envKeys = [...new Set([...handlerSource.matchAll(/\benv\.((?:GEMINI|STORY_PROMPTS|MUX_UPLOAD|SUPABASE)_\w+)/g)].map((m) => m[1]))].sort();
const wiredEnv = readStoryPromptsEnv((name) => `synthetic-${name}`);
assert.ok(envKeys.length > 0);
assert.deepEqual(envKeys.filter((key) => wiredEnv[key] !== `synthetic-${key}`), []);
const indexSource = readFileSync(new URL('../../../supabase/functions/story-prompts/index.ts', import.meta.url), 'utf8');
assert.match(indexSource, /Deno\.serve\(createStoryPromptsHandler\(readStoryPromptsEnv\(\(n\)\s*=>\s*Deno\.env\.get\(n\)\)\)\)\s*;/);
assert.match(handlerSource, /foldStoryPromptCase\(payload\.topic\)/);
assert.match(
  handlerSource,
  /from '\.\.\/\.\.\/\.\.\/apps\/app\/src\/shared\/story-prompt-sanitize\.ts'/,
);
const handlerUrl = new URL('../../../supabase/functions/story-prompts/handler.ts', import.meta.url);
const sanitizerFromHandler = new URL('../../../apps/app/src/shared/story-prompt-sanitize.ts', handlerUrl);
assert.equal(readFileSync(sanitizerFromHandler, 'utf8').includes('export function foldStoryPromptCase'), true);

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
assert.equal(storyPromptsClient.validateStoryPromptTopic('Emma').ok, false);
assert.equal(storyPromptsClient.validateStoryPromptTopic('emma').ok, false);
assert.equal(storyPromptsClient.validateStoryPromptTopic('EMMA').ok, false);
assert.equal(storyPromptsClient.validateStoryPromptTopic('mary jane').ok, false);
assert.deepEqual(storyPromptsClient.validateStoryPromptTopic('Baking'), { ok: true, topic: 'Baking' });
assert.deepEqual(storyPromptsClient.validateStoryPromptTopic('FISHING'), { ok: true, topic: 'FISHING' });
assert.match(storyPromptsClient.storyPromptDisclosure(true), /Google Gemini/);
assert.match(storyPromptsClient.storyPromptDisclosure(false), /Nothing from this preview is sent to Google/);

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

let directPersonalSelection;
const initialChoices = StorySelection({ onContinue: (selection) => { directPersonalSelection = selection; } });
const directPersonalButton = findElements(initialChoices, (el) => el.props?.testID === 'tell-personal-story-without-prompt')[0];
assert.ok(directPersonalButton, 'prepared storytellers can skip prompt selection from the initial type choice');
directPersonalButton.props.onPress();
assert.deepEqual(directPersonalSelection, { type: 'personal' }, 'the direct path starts a personal Story without a prompt or extra fields');
assert.ok(findElements(initialChoices, (el) => el.props?.testID === 'choose-personal-story').length,
  'the existing Tell a Story prompt path remains available');

// 4. Spark component: generate ideas, stable keys, and honest Gemini copy.
function createSlots() {
  const slots = [];
  let cursor = 0;
  return {
    reset() { cursor = 0; },
    react: {
      useRef(initial) {
        const index = cursor++;
        if (!(index in slots)) slots[index] = { current: initial };
        return slots[index];
      },
      useState(initial) {
        const index = cursor++;
        if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
        return [slots[index], (value) => {
          slots[index] = typeof value === 'function' ? value(slots[index]) : value;
        }];
      },
      useEffect() {},
      useCallback: (fn) => fn,
      useMemo: (factory) => factory(),
    },
  };
}

function walk(node, acc = []) {
  if (Array.isArray(node)) node.forEach((child) => walk(child, acc));
  else if (node && typeof node === 'object') {
    acc.push(node);
    if (node.props?.children !== undefined) walk(node.props.children, acc);
  }
  return acc;
}

function resolveTree(node) {
  if (Array.isArray(node)) return node.map(resolveTree);
  if (!node || typeof node !== 'object') return node;
  if (typeof node.type === 'function') return resolveTree(node.type(node.props));
  if (node.props?.children !== undefined) {
    return { ...node, key: node.key, props: { ...node.props, children: resolveTree(node.props.children) } };
  }
  return node;
}

const element = (type) => (props) => ({ type, props });
const sparkSlots = createSlots();
let sparkFetches = [];
const sparkLoader = createTsTestLoader({
  stubs: {
    react: sparkSlots.react,
    'react-native': {
      ...DEFAULT_STUBS['react-native'],
      Keyboard: { dismiss() {} },
    },
    '@/components/player/player-buttons': { PlayerButton: element('PlayerButton') },
    '@/components/themed-text': { ThemedText: element('ThemedText') },
    '@/data/story-prompts': {
      ...storyPromptsClient,
      storyPromptDisclosure: () => storyPromptsClient.STORY_PROMPT_GEMINI_DISCLOSURE,
      fetchStoryPromptIdeas: async (input) => {
        sparkFetches.push(input);
        return {
          source: 'gemini',
          ideas: [
            { prompt: 'A rainy afternoon baking in the kitchen', talkingPoints: ['What smelled best', 'Who stirred'] },
            { prompt: 'A favorite backyard adventure', talkingPoints: ['Where you explored'] },
          ],
        };
      },
    },
  },
});
const { StoryPromptSpark } = sparkLoader.load('@/components/record/story-prompt-spark');
const selectedIdeas = [];
const renderSpark = () => {
  sparkSlots.reset();
  return StoryPromptSpark({
    onSelectIdea: (idea) => selectedIdeas.push(idea),
  });
};
let sparkTree = renderSpark();
walk(sparkTree).find((node) => node.props?.testID === 'toggle-story-prompt-spark').props.onPress();
sparkTree = renderSpark();
const disclosureBeforeRequest = walk(sparkTree).find((node) => node.props?.testID === 'story-prompt-source-note');
assert.match(String(disclosureBeforeRequest.props.children), /Google may keep it briefly for safety checks/);
assert.equal(sparkFetches.length, 0, 'The Gemini disclosure is visible before the first request');
walk(sparkTree).find((node) => node.props?.testID === 'generate-story-prompts').props.onPress();
await new Promise((resolve) => setImmediate(resolve));
sparkTree = renderSpark();
const ideaCards = walk(sparkTree).filter((node) => String(node.props?.testID || '').startsWith('story-prompt-idea-'));
assert.equal(ideaCards.length, 2);
assert.match(String(ideaCards[0].key), /^idea-/);
assert.notEqual(ideaCards[0].key, ideaCards[0].props.accessibilityLabel);
const sourceNote = walk(sparkTree).find((node) => node.props?.testID === 'story-prompt-source-note');
assert.match(String(sourceNote.props.children), /Google may keep it briefly for safety checks/);
assert.doesNotMatch(String(sourceNote.props.children), /without saving your request/);
ideaCards[0].props.onPress();
assert.equal(selectedIdeas[0].prompt, 'A rainy afternoon baking in the kitchen');
assert.equal(sparkFetches.length, 1);
assert.equal(sparkFetches[0].theme, 'memories');

// 5. Tapping an idea opens an editable confirm step and does not set the prompt yet.
const selectionSlots = createSlots();
const selectionLoader = createTsTestLoader({
  stubs: {
    react: selectionSlots.react,
    'expo-image': { Image: 'Image' },
    '@/components/garden/garden-artwork': { GardenArtwork: 'GardenArtwork' },
    '@/components/themed-text': { ThemedText: element('ThemedText') },
    '@/components/record/story-prompt-spark': {
      StoryPromptSpark: (props) => ({ type: 'StoryPromptSpark', props }),
    },
    '@/data/story-prompts': storyPromptsClient,
    '@/fixtures/family': { books: [] },
  },
});
const { StorySelection: ConfirmingSelection } = selectionLoader.load('@/components/record/story-selection');
const continued = [];
const renderSelection = () => {
  selectionSlots.reset();
  return resolveTree(ConfirmingSelection({
    initialType: 'personal',
    childName: 'Synthetic Child',
    storyPromptsEnabled: true,
    onContinue: (value) => continued.push(value),
  }));
};
const findSelection = (id, tree) => walk(tree).find((node) => node.props?.testID === id);
let selectionTree = renderSelection();
const spark = walk(selectionTree).find((node) => node.type === 'StoryPromptSpark');
findSelection('continue-personal-selection', selectionTree).props.onPress();
assert.deepEqual(continued.at(-1), { type: 'personal' });
spark.props.onSelectIdea({
  prompt: 'A rainy afternoon baking in the kitchen',
  talkingPoints: ['What smelled best'],
});
selectionTree = renderSelection();
assert.equal(findSelection('story-prompt-confirm-input', selectionTree).props.value, 'A rainy afternoon baking in the kitchen');
findSelection('continue-personal-selection', selectionTree).props.onPress();
assert.deepEqual(continued.at(-1), { type: 'personal' });
findSelection('story-prompt-confirm-input', selectionTree).props.onChangeText('Email reader@example.com');
selectionTree = renderSelection();
findSelection('story-prompt-confirm-use', selectionTree).props.onPress();
selectionTree = renderSelection();
assert.match(String(findSelection('story-prompt-confirm-error', selectionTree).props.children), /contact details/);
findSelection('story-prompt-confirm-input', selectionTree).props.onChangeText('A rainy afternoon at the lake');
selectionTree = renderSelection();
findSelection('story-prompt-confirm-use', selectionTree).props.onPress();
selectionTree = renderSelection();
assert.equal(findSelection('story-prompt-confirm-input', selectionTree), undefined);
findSelection('continue-personal-selection', selectionTree).props.onPress();
assert.deepEqual(continued.at(-1), {
  type: 'personal',
  prompt: 'A rainy afternoon at the lake',
  talkingPoints: ['What smelled best'],
});

console.log('Personal Story Prompt Spark (Gemini Interactions API + UI gating) tests passed.');

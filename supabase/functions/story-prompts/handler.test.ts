import { readStoryPromptsEnv, type StoryPromptsEnv } from './env.ts';
import {
  createStoryPromptsHandler,
  GEMINI_API_REVISION,
  GEMINI_INTERACTIONS_URL,
  GEMINI_STORY_PROMPTS_MODEL,
} from './handler.ts';

function assert(condition: unknown, message = 'Assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEquals(actual: unknown, expected: unknown, message = '') {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(message || `Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
  }
}

const supabaseUrl = 'https://synthetic-project.supabase.co';
const userId = '00000000-0000-4000-8000-000000000501';

const baseEnv: StoryPromptsEnv = {
  STORY_PROMPTS_ENABLED: 'on',
  GEMINI_API_KEY: 'synthetic-gemini-key',
  STORY_PROMPTS_ALLOWED_ORIGIN: 'https://story.peaces.lol',
  SUPABASE_URL: supabaseUrl,
  SUPABASE_PUBLISHABLE_KEY: 'synthetic-publishable-key',
};

function makeRequest(body: unknown = { theme: 'memories' }, headers: Record<string, string> = {}, method = 'POST') {
  return new Request('https://edge.example.test/story-prompts', {
    method,
    headers: {
      authorization: 'Bearer synthetic-user-jwt',
      'content-type': 'application/json',
      ...headers,
    },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });
}

Deno.test('story-prompts fails closed when disabled or missing env', async () => {
  const neverFetch: typeof fetch = () => {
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
    const response = await createStoryPromptsHandler(env, neverFetch)(makeRequest());
    assertEquals(response.status, 501);
  }
});

Deno.test('story-prompts validates CORS, method, auth, and payload', async () => {
  const neverFetch: typeof fetch = () => {
    throw new Error('Unexpected network request');
  };
  const handler = createStoryPromptsHandler(baseEnv, neverFetch);

  assertEquals((await handler(makeRequest({ theme: 'memories' }, { origin: 'https://evil.example.com' }))).status, 403);
  const preflight = await handler(makeRequest(undefined, { origin: 'https://story.peaces.lol' }, 'OPTIONS'));
  assertEquals(preflight.status, 204);
  assertEquals(preflight.headers.get('access-control-allow-origin'), 'https://story.peaces.lol');
  assertEquals((await handler(makeRequest(undefined, {}, 'GET'))).status, 405);
  assertEquals((await handler(makeRequest({ theme: 'memories' }, { authorization: '' }))).status, 401);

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
    assertEquals((await handler(makeRequest(badBody))).status, 400);
  }
});

Deno.test('story-prompts calls Gemini Interactions API with gemini-4-hydrogen and store: false', async () => {
  let capturedGeminiBody: Record<string, unknown> | undefined;
  let capturedGeminiHeaders: Headers | undefined;
  const fetcher: typeof fetch = async (input, init = {}) => {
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
          { type: 'thought', signature: 'sig-1', summary: 'Choosing warm story prompts' },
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

  const response = await createStoryPromptsHandler(baseEnv, fetcher)(
    makeRequest({ theme: 'memories', topic: 'baking' }),
  );
  assertEquals(response.status, 200);
  assertEquals(capturedGeminiHeaders?.get('x-goog-api-key'), 'synthetic-gemini-key');
  assertEquals(capturedGeminiHeaders?.get('api-revision'), GEMINI_API_REVISION);
  assertEquals(capturedGeminiBody?.model, GEMINI_STORY_PROMPTS_MODEL);
  assertEquals(capturedGeminiBody?.store, false);
  assertEquals((capturedGeminiBody?.generation_config as Record<string, unknown>)?.thinking_level, 'low');
  assert(!('temperature' in ((capturedGeminiBody?.generation_config as Record<string, unknown>) ?? {})));

  const body = await response.json();
  assertEquals(body.ideas.length, 2);
  assertEquals(body.ideas[0].prompt, 'A rainy afternoon baking in the kitchen');
  assertEquals(body.ideas[0].talkingPoints.length, 2);
});

Deno.test('story-prompts enforces per-user rate limit', async () => {
  let clock = 1_000_000;
  const fetcher: typeof fetch = async (input) => {
    const url = String(input);
    if (url === `${supabaseUrl}/auth/v1/user`) return Response.json({ id: userId });
    if (url === GEMINI_INTERACTIONS_URL) {
      return Response.json({
        status: 'completed',
        steps: [
          {
            type: 'model_output',
            content: [{ type: 'text', text: JSON.stringify({ ideas: [{ prompt: 'A cozy story', talkingPoints: ['How it began'] }] }) }],
          },
        ],
      });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };
  const handler = createStoryPromptsHandler(baseEnv, fetcher, () => clock);
  for (let i = 0; i < 10; i += 1) {
    assertEquals((await handler(makeRequest({ theme: 'bedtime' }))).status, 200);
  }
  assertEquals((await handler(makeRequest({ theme: 'bedtime' }))).status, 429);
  clock += 61_000;
  assertEquals((await handler(makeRequest({ theme: 'bedtime' }))).status, 200);
});

Deno.test('story-prompts env reader passes every setting accessed by the handler', async () => {
  const handlerSource = await Deno.readTextFile(new URL('./handler.ts', import.meta.url));
  const keys = [...handlerSource.matchAll(/\benv\.((?:GEMINI|STORY_PROMPTS|MUX_UPLOAD|SUPABASE)_\w+)/g)]
    .map((match) => match[1]);
  const uniqueKeys = [...new Set(keys)].sort();
  const env = readStoryPromptsEnv((name) => `synthetic-${name}`);
  assert(uniqueKeys.length > 0, 'Expected handler environment reads to be discovered');
  assertEquals(uniqueKeys.filter((key) => env[key as keyof typeof env] !== `synthetic-${key}`), []);
});

Deno.test('story-prompts index wires its handler through readStoryPromptsEnv', async () => {
  const indexSource = await Deno.readTextFile(new URL('./index.ts', import.meta.url));
  assert(/Deno\.serve\(createStoryPromptsHandler\(readStoryPromptsEnv\(\(n\)\s*=>\s*Deno\.env\.get\(n\)\)\)\)\s*;/.test(indexSource));
});

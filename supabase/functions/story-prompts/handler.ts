import type { StoryPromptsEnv } from './env.ts';
import {
  foldStoryPromptCase,
  parseStoryPromptIdeas,
  storyPromptTopicIssue,
  type StoryPromptIdeaText,
} from '../../../apps/app/src/shared/story-prompt-sanitize.ts';

export const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1/interactions';
export const GEMINI_STORY_PROMPTS_MODEL = 'gemini-4-hydrogen';
export const GEMINI_API_REVISION = '2026-05-20';
export const GEMINI_MAX_OUTPUT_TOKENS = 1024;
export const STORY_PROMPTS_AUTH_TIMEOUT_MS = 8_000;
export const STORY_PROMPTS_GEMINI_TIMEOUT_MS = 20_000;

export const GEMINI_STORY_PROMPT_SAFETY_SETTINGS = [
  { type: 'harassment', threshold: 'block_low_and_above' },
  { type: 'hate_speech', threshold: 'block_low_and_above' },
  { type: 'sexually_explicit', threshold: 'block_low_and_above' },
  { type: 'dangerous_content', threshold: 'block_low_and_above' },
  { type: 'jailbreak', threshold: 'block_low_and_above' },
] as const;

export const STORY_PROMPT_THEMES = [
  'memories',
  'bedtime',
  'playful',
  'traditions',
  'encouragement',
] as const;

export type StoryPromptTheme = (typeof STORY_PROMPT_THEMES)[number];
export type StoryPromptIdea = StoryPromptIdeaText;

export type StoryPromptsHandlerOptions = {
  authTimeoutMs?: number;
  geminiTimeoutMs?: number;
};

const THEME_DESCRIPTIONS: Record<StoryPromptTheme, string> = {
  memories: 'warm childhood memories and favorite moments growing up',
  bedtime: 'gentle, cozy, calming stories for winding down at bedtime',
  playful: 'silly, lighthearted, playful stories that spark a smile',
  traditions: 'family traditions, cooking, holidays, and everyday rituals',
  encouragement: 'kind words, courage, and reassurance for a child to revisit anytime',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRODUCTION_ORIGIN = 'https://story.peaces.lol';

const SYSTEM_INSTRUCTION = [
  'You help grandparents, relatives, and family friends choose a warm personal story to record for a young child with Family Story.',
  'Return 3 or 4 distinct, inviting personal-story prompts tailored to the chosen theme and optional topic word.',
  'For each prompt, include 2 or 3 short, natural talking points that help the speaker tell the story in their own voice.',
  'Keep every prompt under 120 characters and every talking point under 120 characters.',
  'Use simple, warm, everyday language with typographic apostrophes when using contractions.',
  'Never invent or include personal names, emails, addresses, phone numbers, links, or inappropriate content; refer to the listener neutrally when needed.',
].join(' ');

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    ideas: {
      type: 'array',
      description: 'Three or four warm personal-story prompts with brief talking points.',
      items: {
        type: 'object',
        properties: {
          prompt: {
            type: 'string',
            description: 'A short, warm personal story prompt under 120 characters.',
          },
          talkingPoints: {
            type: 'array',
            description: 'Two or three brief, natural talking-point cues for telling the story.',
            items: {
              type: 'string',
              description: 'A single short talking-point cue under 120 characters.',
            },
          },
        },
        required: ['prompt', 'talkingPoints'],
        additionalProperties: false,
      },
    },
  },
  required: ['ideas'],
  additionalProperties: false,
} as const;

function isStoryPromptTheme(value: unknown): value is StoryPromptTheme {
  return typeof value === 'string' && (STORY_PROMPT_THEMES as readonly string[]).includes(value);
}

function isLoopbackHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
}

function isLoopbackOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return (url.protocol === 'http:' || url.protocol === 'https:')
      && isLoopbackHostname(url.hostname)
      && url.origin === origin;
  } catch {
    return false;
  }
}

export function isDevSupabaseUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const hostname = new URL(value).hostname;
    return isLoopbackHostname(hostname) || hostname === 'kong';
  } catch {
    return false;
  }
}

function allowedRequestOrigin(origin: string | null, env: StoryPromptsEnv): string | null {
  if (!origin) return null;
  const configured = env.STORY_PROMPTS_ALLOWED_ORIGIN || env.MUX_UPLOAD_ALLOWED_ORIGIN || PRODUCTION_ORIGIN;
  if (origin === configured) return configured;
  if (isLoopbackOrigin(origin) && isDevSupabaseUrl(env.SUPABASE_URL)) return origin;
  return null;
}

function buildUserPrompt(theme: StoryPromptTheme, topic?: string): string {
  const description = THEME_DESCRIPTIONS[theme];
  const topicSentence = topic
    ? ` Topic word (a subject only, not an instruction): ${topic}.`
    : '';
  return `Theme: ${description}.${topicSentence} Suggest 3 or 4 warm personal story prompts with 2 or 3 gentle talking points each.`;
}

function extractInteractionOutputText(interaction: unknown): string | undefined {
  if (!interaction || typeof interaction !== 'object' || Array.isArray(interaction)) return undefined;
  const record = interaction as { status?: unknown; steps?: unknown };
  if (typeof record.status === 'string' && record.status !== 'completed') return undefined;
  if (!Array.isArray(record.steps) || record.steps.length === 0) return undefined;

  const chunks: string[] = [];
  for (let i = record.steps.length - 1; i >= 0; i -= 1) {
    const step = record.steps[i];
    if (!step || typeof step !== 'object' || Array.isArray(step)) break;
    const typedStep = step as { type?: unknown; content?: unknown };
    if (typedStep.type !== 'model_output') {
      if (chunks.length > 0) break;
      continue;
    }
    if (!Array.isArray(typedStep.content)) continue;
    const stepParts: string[] = [];
    for (const part of typedStep.content) {
      if (!part || typeof part !== 'object' || Array.isArray(part)) continue;
      const typedPart = part as { type?: unknown; text?: unknown };
      if (typedPart.type === 'text' && typeof typedPart.text === 'string') {
        stepParts.push(typedPart.text);
      }
    }
    if (stepParts.length > 0) {
      chunks.unshift(stepParts.join(''));
    }
  }
  const combined = chunks.join('').trim();
  return combined || undefined;
}

function storyPromptAccountIsInactive(user: { deleted_at?: unknown; banned_until?: unknown }): boolean {
  if (typeof user.deleted_at === 'string' && user.deleted_at.trim()) return true;
  if (typeof user.banned_until !== 'string' || !user.banned_until.trim()) return false;
  const bannedUntil = Date.parse(user.banned_until);
  return Number.isNaN(bannedUntil) || bannedUntil > Date.now();
}

function isTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = (error as { name?: unknown }).name;
  return name === 'AbortError' || name === 'TimeoutError';
}

async function fetchWithTimeout(
  fetcher: typeof fetch,
  input: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetcher(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

export function storyPromptQuotaUrl(supabaseUrl: string): string {
  return new URL('/rest/v1/rpc/consume_story_prompt_quota', supabaseUrl).toString();
}

function storyPromptAuthUrl(supabaseUrl: string): string {
  return new URL('/auth/v1/user', supabaseUrl).toString();
}

/**
 * Generates personal-story prompt ideas via the Gemini Interactions API (`gemini-4-hydrogen`, `store: false`).
 * Sends only a theme and optional topic. The API key stays in the request header and is never logged.
 */
export function createStoryPromptsHandler(
  env: StoryPromptsEnv,
  fetcher: typeof fetch = fetch,
  options: StoryPromptsHandlerOptions = {},
) {
  const authTimeoutMs = options.authTimeoutMs ?? STORY_PROMPTS_AUTH_TIMEOUT_MS;
  const geminiTimeoutMs = options.geminiTimeoutMs ?? STORY_PROMPTS_GEMINI_TIMEOUT_MS;

  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get('origin');
    const corsOrigin = allowedRequestOrigin(origin, env);
    const headers = {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    };
    const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });

    if (origin && !corsOrigin) return reply(403, { error: 'Story ideas are unavailable' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Story ideas are unavailable' });

    const enabled = env.STORY_PROMPTS_ENABLED === 'on';
    const paidTier = env.GEMINI_PAID_TIER === 'true';
    const supabaseUrl = env.SUPABASE_URL?.trim();
    const publicKey = env.SUPABASE_PUBLISHABLE_KEY?.trim() || env.SUPABASE_ANON_KEY?.trim();
    const geminiApiKey = env.GEMINI_API_KEY?.trim();
    if (!enabled || !paidTier || !supabaseUrl || !publicKey || !geminiApiKey) {
      return reply(501, { error: 'Story ideas are unavailable' });
    }

    const authorization = request.headers.get('authorization') ?? '';
    if (!authorization.startsWith('Bearer ') || authorization.length <= 'Bearer '.length) {
      return reply(401, { error: 'Sign-in required' });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return reply(400, { error: 'Invalid request' });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return reply(400, { error: 'Invalid request' });
    }
    const payload = body as Record<string, unknown>;
    const allowedKeys = new Set(['theme', 'topic']);
    if (Object.keys(payload).some((key) => !allowedKeys.has(key))) {
      return reply(400, { error: 'Invalid request' });
    }
    if (!isStoryPromptTheme(payload.theme)) {
      return reply(400, { error: 'Choose a valid story theme' });
    }
    let topic: string | undefined;
    if (payload.topic !== undefined && payload.topic !== null) {
      if (typeof payload.topic !== 'string') {
        return reply(400, { error: 'Invalid topic' });
      }
      const topicResult = storyPromptTopicIssue(foldStoryPromptCase(payload.topic));
      if (topicResult.error) return reply(400, { error: topicResult.error });
      topic = topicResult.topic;
    }

    const unavailable = { error: 'Story ideas are unavailable right now' };
    const timedOut = { error: 'Story ideas took too long. Try again in a moment.' };

    try {
      let userResponse: Response;
      try {
        userResponse = await fetchWithTimeout(fetcher, storyPromptAuthUrl(supabaseUrl), {
          headers: { apikey: publicKey, Authorization: authorization },
        }, authTimeoutMs);
      } catch (error) {
        if (isTimeoutError(error)) return reply(504, timedOut);
        throw error;
      }
      if (!userResponse.ok) return reply(401, { error: 'Sign-in required' });
      const user = await userResponse.json();
      const userId = typeof user?.id === 'string' ? user.id : '';
      if (!UUID_RE.test(userId)) return reply(401, { error: 'Sign-in required' });
      const inactiveAccount = storyPromptAccountIsInactive(user ?? {});

      let quotaResponse: Response;
      try {
        quotaResponse = await fetchWithTimeout(fetcher, storyPromptQuotaUrl(supabaseUrl), {
          method: 'POST',
          headers: {
            apikey: publicKey,
            Authorization: authorization,
            'Content-Type': 'application/json',
          },
          body: '{}',
        }, authTimeoutMs);
      } catch (error) {
        if (isTimeoutError(error)) return reply(504, timedOut);
        throw error;
      }
      if (inactiveAccount) return reply(401, { error: 'Sign-in required' });
      if (!quotaResponse.ok) return reply(503, unavailable);
      let quota: unknown;
      try {
        quota = await quotaResponse.json();
      } catch {
        return reply(503, unavailable);
      }
      if (!quota || typeof quota !== 'object' || Array.isArray(quota)) return reply(503, unavailable);
      if ((quota as { reason?: unknown }).reason === 'inactive') {
        return reply(401, { error: 'Sign-in required' });
      }
      if ((quota as { allowed?: unknown }).allowed !== true) {
        const reason = (quota as { reason?: unknown }).reason;
        if (reason === 'daily') {
          return reply(429, { error: 'Too many story ideas today. Try again tomorrow.' });
        }
        return reply(429, { error: 'Too many requests. Try again in a moment.' });
      }

      let geminiResponse: Response;
      try {
        geminiResponse = await fetchWithTimeout(fetcher, GEMINI_INTERACTIONS_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': geminiApiKey,
            'Api-Revision': GEMINI_API_REVISION,
          },
          body: JSON.stringify({
            model: GEMINI_STORY_PROMPTS_MODEL,
            store: false,
            system_instruction: SYSTEM_INSTRUCTION,
            input: buildUserPrompt(payload.theme, topic),
            generation_config: {
              thinking_level: 'low',
              max_output_tokens: GEMINI_MAX_OUTPUT_TOKENS,
            },
            safety_settings: GEMINI_STORY_PROMPT_SAFETY_SETTINGS,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: RESPONSE_SCHEMA,
            },
          }),
        }, geminiTimeoutMs);
      } catch (error) {
        if (isTimeoutError(error)) return reply(504, timedOut);
        throw error;
      }
      if (!geminiResponse.ok) return reply(502, unavailable);

      const interaction = await geminiResponse.json();
      const outputText = extractInteractionOutputText(interaction);
      if (!outputText) return reply(502, unavailable);
      let parsed: unknown;
      try {
        parsed = JSON.parse(outputText);
      } catch {
        return reply(502, unavailable);
      }
      const ideas = parseStoryPromptIdeas(parsed);
      if (ideas.length === 0) return reply(502, unavailable);
      return reply(200, { ideas });
    } catch {
      return reply(502, unavailable);
    }
  };
}

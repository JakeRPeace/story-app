import { readStoryPromptsEnv } from './env.ts';
import { createStoryPromptsHandler } from './handler.ts';

Deno.serve(createStoryPromptsHandler(readStoryPromptsEnv((n) => Deno.env.get(n))));

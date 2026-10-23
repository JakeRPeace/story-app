import { createReaderInvitationsHandler } from './handler.ts';
import { readReaderInvitationEnv } from './env.ts';

Deno.serve(createReaderInvitationsHandler(readReaderInvitationEnv((n) => Deno.env.get(n))));

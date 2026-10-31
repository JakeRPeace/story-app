import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'story-viewer-'));

try {
  const source = await readFile(new URL('../src/auth/story-viewer.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const modulePath = join(directory, 'story-viewer.mjs');
  await writeFile(modulePath, outputText);
  const { resolveStoryViewer } = await import(pathToFileURL(modulePath));

  assert.equal(resolveStoryViewer(null), null, 'signed-out state has no viewer for every provider');

  const readerSession = {
    identity: { id: 'person-grandma', role: 'reader', displayName: 'Grandma' },
  };
  assert.deepEqual(resolveStoryViewer(readerSession), {
    id: 'person-grandma',
    role: 'reader',
  });
  assert.deepEqual(resolveStoryViewer(readerSession), {
    id: 'person-grandma',
    role: 'reader',
  });

  const rolelessSession = {
    identity: { id: 'supabase-user', displayName: 'Signed-in account' },
  };
  assert.equal(
    resolveStoryViewer(rolelessSession),
    null,
    'Supabase sessions without a role must not become Parent',
  );
  assert.equal(
    resolveStoryViewer(rolelessSession),
    null,
    'signed-in without role fails closed even in local mode',
  );

  const parentSession = {
    identity: { id: 'person-parent', role: 'parent', displayName: 'Sample Parent' },
  };
  assert.deepEqual(resolveStoryViewer(parentSession), {
    id: 'person-parent',
    role: 'parent',
  }, 'an explicit local demo Parent session grants the Parent viewer');

  const mixedSession = { identity: {
    id: 'test-cloud-account', displayName: 'Signed-in account',
    bookshelfRoles: { 'test-parent-shelf': 'parent', 'test-reader-shelf': 'reader' },
  } };
  assert.deepEqual(resolveStoryViewer(mixedSession), { id: 'test-cloud-account', role: 'reader' });
  assert.deepEqual(resolveStoryViewer(mixedSession, 'test-parent-shelf'), { id: 'test-cloud-account', role: 'parent' });
  assert.deepEqual(resolveStoryViewer(mixedSession, 'test-reader-shelf'), { id: 'test-cloud-account', role: 'reader' });
  assert.equal(resolveStoryViewer(mixedSession, 'other-shelf'), null, 'membership never grants access to another Bookshelf');
  assert.equal(resolveStoryViewer({ identity: { ...mixedSession.identity, role: 'parent', bookshelfRoles: {} } }), null,
    'empty hosted membership must not fall back to a local/global role');

  const bookshelfScreen = await readFile(new URL('../src/components/bookshelf/bookshelf-screen.tsx', import.meta.url), 'utf8');
  assert.match(bookshelfScreen, /Sign in to see this Bookshelf\.[\s\S]*?Your Stories will appear here after you sign in\./,
    'signed-out Bookshelf has a sign-in prompt');
  assert.match(bookshelfScreen, /We couldn’t find this Bookshelf\./,
    'signed-in user without access sees the not-found state');
  const storyPlayer = await readFile(new URL('../src/components/player/story-player.tsx', import.meta.url), 'utf8');
  assert.match(storyPlayer, /testID="story-player-no-clip-retry"[\s\S]*?onPress=\{onRetryLoad\}/,
    'no-clip retry button calls its reload callback');
  assert.match(storyPlayer, /onRetryLoad && <PlayerButton[\s\S]*?testID="story-player-no-clip-retry"/,
    'no-clip retry button is hidden without a handler');
  const storyRoute = await readFile(new URL('../src/app/story/[id].tsx', import.meta.url), 'utf8');
  assert.match(storyRoute, /const \{ repository, hydrated, loadError, retryLoad, hosted \} = useAppStories\(id\)[\s\S]*?onRetryLoad=\{\(\) => void retryLoad\(\)\}/,
    'story route wires the no-clip retry button to a load retry');

  console.log('Signed-out Story viewer resolution passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}

import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'readers-ui-'));
try {
  const source = await readFile(new URL('../src/components/readers/readers-helpers.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const modulePath = join(directory, 'readers-helpers.mjs');
  await writeFile(modulePath, outputText);
  const {
    getInitialSelectedBookshelfIds,
    invitationFlowMode,
    isReaderActionErrorForCard,
    isReadersFeatureEnabled,
    shouldShowReaderEmptyState,
  } = await import(pathToFileURL(modulePath));

  assert.equal(isReadersFeatureEnabled(undefined), false, 'unset Readers flag is off');
  assert.equal(isReadersFeatureEnabled('off'), false, 'off Readers flag is off');
  assert.equal(isReadersFeatureEnabled('ON '), false, 'Readers flag parsing is case and whitespace sensitive');
  assert.equal(isReadersFeatureEnabled('on'), true, 'exact on Readers flag is enabled');
  assert.equal(invitationFlowMode('on', true), 'enabled', 'invitation flow is enabled when the flag is on');
  assert.equal(invitationFlowMode('off', true), 'unavailable', 'invitation flow is unavailable when the flag is off');
  assert.equal(invitationFlowMode(undefined, false), 'none', 'no invitation token means no invitation flow');

  assert.equal(shouldShowReaderEmptyState(false, false), true, 'shows an empty state after a successful empty load');
  assert.equal(shouldShowReaderEmptyState(false, true), false, 'hides an empty state when the list failed to load');
  assert.equal(isReaderActionErrorForCard('reader-a', 'reader-a', false), true, 'shows an action error on its affected card');
  assert.equal(isReaderActionErrorForCard('reader-b', 'reader-a', false), false, 'does not show an action error on another card');
  assert.equal(isReaderActionErrorForCard('reader-a', 'reader-a', true), false, 'leaves list-load errors at the top of the list');

  assert.deepEqual(getInitialSelectedBookshelfIds('owned-shelf', ['owned-shelf', 'another-shelf']), ['owned-shelf']);
  assert.deepEqual(getInitialSelectedBookshelfIds('not-owned', ['owned-shelf']), [], 'drops an initial Bookshelf the Parent does not own');
  assert.deepEqual(getInitialSelectedBookshelfIds('', ['owned-shelf']), [], 'does not select when no initial Bookshelf is provided');

  const prefillSource = await readFile(new URL('../src/data/invite-prefill.ts', import.meta.url), 'utf8');
  const prefillPath = join(directory, 'prefill.mjs');
  await writeFile(prefillPath, ts.transpileModule(prefillSource, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText);
  const { setInvitePrefill, peekInvitePrefill, consumeInvitePrefill, clearInvitePrefills } = await import(pathToFileURL(prefillPath));
  const entry = { bookshelfId: 'shelf-a', email: 'reader@example.com', displayName: 'Reader A' };
  setInvitePrefill(entry, 1000);
  assert.equal(peekInvitePrefill('shelf-b', 1001), undefined);
  assert.deepEqual(peekInvitePrefill('shelf-a', 1001), entry);
  assert.deepEqual(peekInvitePrefill('shelf-a', 1001), entry, 'StrictMode repeated initializers see the same value');
  assert.deepEqual(consumeInvitePrefill('shelf-a', 1001), entry);
  assert.equal(consumeInvitePrefill('shelf-a', 1001), undefined);
  setInvitePrefill(entry, 1000);
  assert.equal(consumeInvitePrefill('shelf-a', 61000), undefined);
  setInvitePrefill(entry, 1000);
  setInvitePrefill({ bookshelfId: 'shelf-b', email: 'other@example.com' }, 1000);
  clearInvitePrefills();
  assert.equal(peekInvitePrefill('shelf-a', 1001), undefined);
  assert.equal(peekInvitePrefill('shelf-b', 1001), undefined, 'sign-out clears every shelf');
  const screen = await readFile(new URL('../src/components/readers/readers-screen.tsx', import.meta.url), 'utf8');
  const route = await readFile(new URL('../src/app/bookshelf/[id]/readers.tsx', import.meta.url), 'utf8');
  const inviteRoute = await readFile(new URL('../src/app/bookshelf/[id]/readers/invite.tsx', import.meta.url), 'utf8');
  assert.match(screen, /label="Resend invitation"[\s\S]*?onPress=\{\(\) => runReaderAction\(invitation, onResend\)\}/);
  assert.match(screen, /invitation.status === 'expired' \|\| invitation.status === 'declined' \|\| invitation.status === 'removed'[\s\S]*?Invite again[\s\S]*?Send a new invitation[\s\S]*?accessibilityHint="Opens Invite a Reader for this Bookshelf\."[\s\S]*?onPress=\{\(\) => onInviteAgain\(invitation\)\}[\s\S]*?invite-again-/);
  assert.match(route, /onInviteAgain=\{\(invitation\) => \{[\s\S]*?setInvitePrefill\([\s\S]*?router.push\(\{ pathname: '\/bookshelf\/\[id\]\/readers\/invite', params: \{ id: bookshelfId \} \}\)/);
  assert.match(inviteRoute, /available \? peekInvitePrefill\(bookshelfId\) : undefined/);
  assert.match(inviteRoute, /useEffect\(\(\) => \{\s*if \(available\) consumeInvitePrefill\(bookshelfId\)/);
  assert.match(inviteRoute, /<InviteReaderForBookshelf key=\{JSON\.stringify\(\[bookshelfId, session\?\.identity\.id\]\)\}/, 'changing shelf or account resets the form and prefill');
  assert.match(route, /if \(!available \|\| access !== 'parent' \|\| loading\) return;\s*setInvitePrefill/);
  const inviteScreen = await readFile(new URL('../src/components/readers/invite-reader-screen.tsx', import.meta.url), 'utf8');
  assert.match(screen, /childName \? `The people who can add Stories to \$\{childName\}’s Bookshelf\.` : 'The people who can add Stories to this Bookshelf\.'/);
  assert.match(screen, /childName \? `Who’s reading to \$\{childName\}\?` : 'No Readers yet'/);
  assert.match(screen, /childName \? 'Invite family and friends to add their own Stories\.' : 'Invite someone special to add their own Stories\.'/);
  assert.match(inviteScreen, /const childName = initialShelf\?\.childName;/);
  assert.match(inviteScreen, /childName \? `Invite a loved one to read a Story to \$\{childName\}` : 'Invite a Reader'/);
  assert.match(inviteScreen, /childName \? `Add someone special to \$\{childName\}’s Bookshelf\.` : 'Add someone special to this Bookshelf\.'/);
  for (const id of ['readers-invite', 'view-reader-stories-', 'remove-reader-', 'cancel-invitation-', 'resend-invitation-', 'invite-again-', 'readers-row-active-keep', 'readers-row-active-confirm-remove', 'readers-row-pending-keep', 'readers-row-pending-confirm-cancel', 'testID={`readers-row-${invitation.status}-action`}']) assert.ok(screen.includes(id), `Readers control has ${id}`);
  for (const id of ['reader-name', 'reader-email', 'send-reader-invitation', 'invite-back']) assert.ok(inviteScreen.includes(`testID="${id}"`), `Invite control has ${id}`);
  assert.match(route, /storyRepository\.getBookshelf\(bookshelfId, \{ id: viewerId, role: viewerRole \}\)\)[\s\S]*?if \(!cancelled\) setChildContext\(\{ bookshelfId, viewerId, name: shelf\?\.childName \}\)/);
  assert.match(route, /return \(\) => \{ cancelled = true; \}/);
  assert.match(route, /childContext\?\.bookshelfId === bookshelfId && childContext\.viewerId === viewerId \? childContext\.name : undefined/);
  const selection = await readFile(new URL('../src/components/record/story-selection.tsx', import.meta.url), 'utf8');
  const recordRoute = await readFile(new URL('../src/app/record.tsx', import.meta.url), 'utf8');
  assert.match(selection, /childName \? `A favorite memory with \$\{childName\}` : 'A favorite memory together'/);
  assert.match(recordRoute, /childName=\{requestedId \|\| bookshelfOptions\.length === 1 \? selectedBookshelf\.childName : undefined\}/);
  for (const path of ['../src/components/record/draft-review.tsx', '../src/app/story/[id].tsx']) {
    const titleScreen = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.match(titleScreen, /placeholder="Give your Story a name"/);
    assert.match(titleScreen, /testID="story-title-(?:edit-)?input"/);
  }
  console.log('Readers UI helper passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}

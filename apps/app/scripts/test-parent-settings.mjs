import assert from 'node:assert/strict';
import { loadTsModule } from './ts-test-loader.mjs';

const image = loadTsModule('@/lib/image-metadata');
const prepare = loadTsModule('@/lib/prepare-child-photo', {
  stubs: {
    'expo-image-manipulator': { SaveFormat: { JPEG: 'jpeg' } },
    'expo-image-picker': {},
  },
});
const share = loadTsModule('@/lib/present-invite-link');
const links = loadTsModule('@/lib/invite-link');

const token = 'ab'.repeat(32);
const link = links.buildInviteLink('https://story.peaces.lol/auth/callback?source=keep', token, 'https://story.peaces.lol');
const parsed = new URL(link);
assert.equal(parsed.searchParams.get('token'), null);
assert.equal(parsed.hash, `#token=${token}`);
assert.equal(links.readInviteToken(parsed.hash), token);
assert.equal(links.readInviteToken('#token=short'), undefined);
assert.throws(() => links.buildInviteLink('https://evil.example/auth/callback', token, 'https://story.peaces.lol'));

const exif = Buffer.from('Exif\0\0GPS', 'ascii');
const app1Size = exif.length + 2;
const original = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe1, app1Size >> 8, app1Size & 0xff]),
  exif,
  Buffer.from([0xff, 0xd9]),
]);
assert.equal(image.jpegHasExif(original), true);
const stripped = image.stripJpegMetadata(original);
assert.equal(image.jpegHasExif(stripped), false);
const prepared = prepare.preparedChildPhotoBytes(original);
assert.equal(image.jpegHasExif(prepared), false);
assert.equal(Buffer.from(prepared).includes(Buffer.from('Exif')), false);
assert.equal(Buffer.from(prepared).includes(Buffer.from('GPS')), false);
assert.equal(prepared[0], 0xff);
assert.equal(prepared[1], 0xd8);
assert.equal(stripped[0], 0xff);
assert.equal(stripped[stripped.length - 1], 0xd9);

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  Buffer.from([0, 0, 0, 4, 0x74, 0x45, 0x58, 0x74, 1, 2, 3, 4, 0, 0, 0, 0]),
  Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0, 0, 0, 0]),
]);
const pngStripped = Buffer.from(image.stripPngMetadata(png));
assert.equal(pngStripped.includes(Buffer.from('tEXt')), false);
assert.equal(pngStripped.includes(Buffer.from('IEND')), true);

const inviteUrl = `https://story.peaces.lol/auth/callback#token=${token}`;
const inviteText = 'You’re invited to add Stories in Storytime.';
assert.equal(await share.presentInviteLink(inviteUrl, inviteText, {
  platform: 'web',
  webCopy: async (value) => { assert.equal(value, inviteUrl); },
  sharedAction: 'sharedAction',
}), 'copied');
assert.equal(await share.presentInviteLink(inviteUrl, inviteText, {
  platform: 'web',
  webShare: async (payload) => {
    assert.deepEqual(payload, { title: 'Storytime', text: inviteText, url: inviteUrl });
  },
  webCopy: async () => { throw new Error('A completed share must not also copy'); },
  sharedAction: 'sharedAction',
}), 'shared');
assert.equal(await share.presentInviteLink(inviteUrl, inviteText, {
  platform: 'web',
  webShare: async () => { throw Object.assign(new Error('dismissed'), { name: 'AbortError' }); },
  webCopy: async () => { throw new Error('A dismissed share must not copy'); },
  sharedAction: 'sharedAction',
}), 'dismissed');
assert.equal(await share.presentInviteLink(inviteUrl, inviteText, {
  platform: 'ios',
  nativeShare: async () => ({ action: 'dismissedAction' }),
  sharedAction: 'sharedAction',
}), 'dismissed');
assert.equal(await share.presentInviteLink(inviteUrl, inviteText, {
  platform: 'ios',
  nativeShare: async (message) => {
    assert.equal(message.includes(inviteUrl), true);
    return { action: 'sharedAction' };
  },
  sharedAction: 'sharedAction',
}), 'shared');
assert.equal(await share.presentInviteLink(inviteUrl, inviteText, {
  platform: 'android',
  nativeShare: async () => ({ action: 'sharedAction', activityType: null }),
  sharedAction: 'sharedAction',
}), 'dismissed');
assert.equal(await share.presentInviteLink(inviteUrl, inviteText, {
  platform: 'android',
  nativeShare: async () => ({ action: 'sharedAction' }),
  sharedAction: 'sharedAction',
}), 'dismissed');
assert.equal(await share.presentInviteLink(inviteUrl, inviteText, {
  platform: 'android',
  nativeShare: async () => ({ action: 'sharedAction', activityType: 'chosen' }),
  sharedAction: 'sharedAction',
}), 'shared');
assert.equal(await share.presentInviteLink(inviteUrl, inviteText, {
  platform: 'android',
  nativeShare: async () => ({ action: 'dismissedAction' }),
  sharedAction: 'sharedAction',
}), 'dismissed');

const { readFile } = await import('node:fs/promises');
const { createRequire } = await import('node:module');
const require = createRequire(import.meta.url);
const expoRequire = createRequire(require.resolve('expo/package.json'));
const { queryAutolinkingModulesFromProjectAsync } = expoRequire('expo-modules-autolinking/exports');
const inviteConfig = JSON.parse(await readFile(new URL('../modules/invite-share/expo-module.config.json', import.meta.url)));
assert.deepEqual(inviteConfig.platforms, ['android']);
const androidModules = await queryAutolinkingModulesFromProjectAsync(process.cwd(), { platform: 'android' });
const inviteModule = androidModules.find((item) => item.packageName === 'invite-share');
assert.ok(inviteModule, 'invite-share autolinks on android');
const kotlin = await readFile(new URL('../modules/invite-share/android/src/main/java/expo/modules/inviteshare/InviteShareModule.kt', import.meta.url), 'utf8');
const manifest = await readFile(new URL('../modules/invite-share/android/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
assert.ok(kotlin.includes('EXTRA_CHOSEN_COMPONENT'));
assert.ok(kotlin.includes('FLAG_MUTABLE'));
assert.ok(kotlin.includes('createChooser'));
assert.ok(!kotlin.includes('Log.'));
assert.ok(!kotlin.includes('println'));
assert.ok(!kotlin.includes('EXTRA_TEXT') || kotlin.includes('Intent.EXTRA_TEXT'));
assert.ok(manifest.includes('android:exported="false"'));
console.log('parent settings image and invite link checks passed');

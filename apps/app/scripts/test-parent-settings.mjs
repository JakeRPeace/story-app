import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'parent-settings-'));
try {
  const sources = [
    ['auth-redirect', '../src/auth/auth-redirect.ts'],
    ['image-metadata', '../src/lib/image-metadata.ts'],
    ['invite-link', '../src/lib/invite-link.ts'],
  ];
  for (const [name, relativePath] of sources) {
    const source = await readFile(new URL(relativePath, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    const rewritten = outputText.replaceAll('@/auth/auth-redirect', './auth-redirect.mjs');
    await writeFile(join(directory, `${name}.mjs`), rewritten);
  }
  const image = await import(pathToFileURL(join(directory, 'image-metadata.mjs')).href);
  const links = await import(pathToFileURL(join(directory, 'invite-link.mjs')).href);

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
  console.log('parent settings image and invite link checks passed');
} finally {
  await rm(directory, { recursive: true, force: true });
}

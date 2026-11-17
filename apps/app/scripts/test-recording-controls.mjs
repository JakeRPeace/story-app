import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'recording-controls-'));
const source = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const compile = async (input, output, replace = (text) => text) => {
  const text = await source(input);
  const { outputText } = ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  await writeFile(join(directory, output), replace(outputText));
};

try {
  await compile('../src/components/record/recording-controls.ts', 'recording-controls.mjs');
  const controls = await import(pathToFileURL(join(directory, 'recording-controls.mjs')));
  assert.deepEqual(controls.RECORDING_COUNTDOWN, [3, 2, 1]);
  assert.equal(controls.pauseRecordingMode(true), 'native');
  assert.equal(controls.pauseRecordingMode(false), 'segmented');
  assert.equal(controls.elapsedRecordingMs({
    completedDurationMs: 0, segmentStartedAt: 1_000, now: 6_000, pausedAt: 0, pausedDurationMs: 0,
  }), 5_000);
  assert.equal(controls.elapsedRecordingMs({
    completedDurationMs: 0, segmentStartedAt: 1_000, now: 10_000, pausedAt: 6_000, pausedDurationMs: 0,
  }), 5_000, 'the clock stays still during a native pause');
  assert.equal(controls.elapsedRecordingMs({
    completedDurationMs: 0, segmentStartedAt: 1_000, now: 11_000, pausedAt: 0, pausedDurationMs: 4_000,
  }), 6_000, 'the clock excludes time spent paused');
  assert.equal(controls.elapsedRecordingMs({
    completedDurationMs: 5_000, segmentStartedAt: 0, now: 20_000, pausedAt: 0, pausedDurationMs: 0,
  }), 5_000, 'the clock stays still between saved segments');

  await writeFile(join(directory, 'react-native.mjs'), `
export const dialogs = [];
export const Alert = { alert(...args) { dialogs.push(args); } };
`);
  await compile('../src/components/confirm.ts', 'confirm-native.mjs', (text) => text.replace("from 'react-native'", "from './react-native.mjs'"));
  await compile('../src/components/confirm.web.ts', 'confirm-web.mjs');
  const native = await import(pathToFileURL(join(directory, 'confirm-native.mjs')));
  const { dialogs: nativeDialogs } = await import(pathToFileURL(join(directory, 'react-native.mjs')));

  let result = native.confirmFinishStory();
  let [title, , buttons] = nativeDialogs.at(-1);
  assert.equal(title, 'Finish your Story?');
  assert.deepEqual(buttons.map(({ text }) => text), ['Keep Recording', 'Finish Story']);
  buttons[0].onPress();
  assert.equal(await result, false);
  result = native.confirmFinishStory();
  nativeDialogs.at(-1)[2][1].onPress();
  assert.equal(await result, true);

  result = native.confirmLeaveRecording();
  [title, , buttons] = nativeDialogs.at(-1);
  assert.equal(title, "You’re still recording");
  assert.equal(nativeDialogs.at(-1)[1], 'Are you sure you want to leave?');
  assert.deepEqual(buttons.map(({ text }) => text), ['Keep Recording', 'Leave Recording']);
  buttons[0].onPress();
  assert.equal(await result, false);
  result = native.confirmLeaveRecording();
  nativeDialogs.at(-1)[2][1].onPress();
  assert.equal(await result, true);
  result = native.confirmDiscard();
  assert.equal(nativeDialogs.at(-1)[0], 'Discard this Story?');
  nativeDialogs.at(-1)[2][1].onPress();
  assert.equal(await result, true);

  const webPrompts = [];
  let webConsent = false;
  globalThis.window = { confirm: (prompt) => { webPrompts.push(prompt); return webConsent; } };
  const web = await import(pathToFileURL(join(directory, 'confirm-web.mjs')));
  assert.equal(await web.confirmFinishStory(), false);
  assert.equal(webPrompts.at(-1), 'Finish your Story?');
  webConsent = true;
  assert.equal(await web.confirmLeaveRecording(), true);
  assert.equal(webPrompts.at(-1), "You’re still recording\nAre you sure you want to leave?");
  assert.equal(await web.confirmDiscard(), true);
  assert.equal(webPrompts.at(-1), 'Discard this Story?');
  delete globalThis.window;

  const cameraSource = await source('../src/components/record/camera-recorder.tsx');
  const routeSource = await source('../src/app/record.tsx');
  const layoutSource = await source('../src/app/_layout.tsx');
  const headerBackSource = await source('../src/components/navigation/header-back-button.tsx');
  const devLoginSource = await source('../src/components/dev/dev-login-panel.tsx');
  for (const required of [
    'Ready for story time?', 'A few tips for Story Time', 'Start Recording',
    'Hold your book however feels natural. We recommend turning your phone sideways so ${listenerName} can see both you and the pages.',
    'Find a cozy spot and share it however feels natural. ${listenerName} will love seeing and hearing you.',
    'testID="recording-countdown"', '● Recording', 'label={paused ? \'Resume\' : \'Pause\'}',
    'label="Switch camera"', 'label="Stop"', 'pauseRecordingMode(toggleRecordingAsyncAvailable)',
  ]) assert.ok(cameraSource.includes(required), `recording UI is missing ${required}`);
  assert.ok(routeSource.includes("navigation.addListener('beforeRemove'"));
  assert.ok(routeSource.includes('confirmLeaveRecording()'));
  assert.ok(routeSource.includes('confirmDiscard()'));
  assert.ok(cameraSource.includes('if (reuseExistingDraft) {\n      await discardDraftReplacement(draftId);'),
    'leaving a re-record discards only the replacement attempt');
  assert.ok(routeSource.includes('label="Use sample clip"'));
  assert.ok(layoutSource.includes("from '@/components/navigation/header-back-button'"),
    'root layout uses the shared HeaderBackButton');
  assert.match(headerBackSource, /headerBackTarget:\s*\{[\s\S]*?minWidth:\s*44,[\s\S]*?minHeight:\s*44,/,
    'custom stack Back buttons have 44 by 44 point targets');
  assert.equal(devLoginSource.includes('Continue as test user'), false, 'the dev login heading is removed');
  console.info('Countdown, pause clocks, camera controls and finish/leave/discard confirmations passed.');
} finally {
  delete globalThis.window;
  await rm(directory, { recursive: true, force: true });
}

import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/components/record/recording-budget.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext },
});
const { canCheckRecordingStorage, maxRecordingFileSize, RECORDING_BYTES_PER_MINUTE, recordingMinutes, recordingWarning } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

assert.equal(RECORDING_BYTES_PER_MINUTE, Math.ceil((10_000_000 + 128_000) / 8 * 60 * 1.1));
for (const factor of [1, 2]) {
  for (const freeBytes of [Number.NaN, undefined, Infinity, -Infinity]) {
    assert.equal(canCheckRecordingStorage(freeBytes), false);
    assert.equal(recordingMinutes(freeBytes, factor), 0);
  }
  assert.equal(canCheckRecordingStorage(0), true);
  assert.equal(canCheckRecordingStorage(950_000_000), true);
  assert.equal(recordingMinutes(0, factor), 0);
  assert.equal(recordingMinutes(200_000_000, factor), 0);
  assert.equal(recordingMinutes(200_000_000 + RECORDING_BYTES_PER_MINUTE * factor - 1, factor), 0);
  assert.equal(recordingMinutes(200_000_000 + RECORDING_BYTES_PER_MINUTE * factor, factor), 1);
  assert.equal(recordingMinutes(200_000_000 + RECORDING_BYTES_PER_MINUTE * factor * 31, factor), 30);
}
assert.equal(recordingMinutes(950_000_000, 1), 8);
assert.equal(recordingMinutes(950_000_000, 2), 4);
assert.equal(maxRecordingFileSize(60), RECORDING_BYTES_PER_MINUTE);
assert.equal(maxRecordingFileSize(1800), RECORDING_BYTES_PER_MINUTE * 30);
assert.equal(maxRecordingFileSize(1800), maxRecordingFileSize(900) * 2);
for (const factor of [1, 2]) {
  const freeBytes = 200_000_000 + RECORDING_BYTES_PER_MINUTE * factor * 30;
  const minutes = recordingMinutes(freeBytes, factor);
  assert.ok(maxRecordingFileSize(minutes * 60) <= freeBytes - 200_000_000);
}
assert.equal(recordingWarning(1800, 1499), undefined);
assert.equal(recordingWarning(1800, 1500), '5 minutes left');
assert.equal(recordingWarning(1800, 1501), '5 minutes left');
assert.equal(recordingWarning(1800, 1560), '4 minutes left');
assert.equal(recordingWarning(1800, 1740), '1 minute left');
assert.equal(recordingWarning(1800, 1799), '1 minute left');
for (const limit of [240, 300]) {
  assert.equal(recordingWarning(limit, limit - 61), undefined);
  assert.equal(recordingWarning(limit, limit - 60), '1 minute left');
  assert.equal(recordingWarning(limit, limit - 1), '1 minute left');
}
assert.equal(recordingWarning(240, 0), undefined);
assert.equal(recordingWarning(300, 0), undefined);
assert.equal(recordingWarning(60, 0), undefined);
assert.equal(recordingWarning(60, 1), '1 minute left');
console.info('Recording budget tests passed');

import assert from 'node:assert/strict';
import { createTsTestLoader } from './ts-test-loader.mjs';

let alertButtons;
const loader = createTsTestLoader({ stubs: {
  'react-native': { Alert: { alert: (_title, _message, buttons) => { alertButtons = buttons; } }, Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View', StyleSheet: { create: (x) => x } },
} });
const dialog = loader.load('@/data/native-dialog-state');
const failures = loader.load('@/data/visible-failures');
const { VisibleFailures } = loader.load('@/components/ui/visible-failures');
let finish;
const pending = dialog.withNativeDialog(() => new Promise((resolve) => { finish = resolve; }));
failures.addVisibleFailure({ source: 'library.local', phase: 'repairProtection' });
assert.equal(VisibleFailures().props.visible, false, 'an alert does not present over a native dialog');
finish(false); // cancellation is not a failure
assert.equal(await pending, false);
assert.equal(failures.getVisibleFailures().length, 1, 'the queued failure survives dismissal');
await new Promise((resolve) => setTimeout(resolve, 450));
assert.equal(VisibleFailures().props.visible, true, 'the pending failure becomes visible after dismissal');
failures.dismissVisibleFailure(failures.getVisibleFailures()[0].id);
assert.equal(VisibleFailures().props.visible, false);
const { confirmDiscard } = loader.load('@/components/confirm');
const confirm = confirmDiscard();
failures.addVisibleFailure({ source: 'recording', phase: 'capture' });
assert.equal(VisibleFailures().props.visible, false);
alertButtons[0].onPress();
assert.equal(await confirm, false);
await new Promise((resolve) => setTimeout(resolve, 450));
assert.equal(VisibleFailures().props.visible, true);
assert.equal(failures.getVisibleFailures().length, 1, 'cancel does not create an error');
console.log('Native dialog notification component tests passed');

// The fallback clean-up must not delete a wall before the boards archiver has saved it (GitHub starts it hours late).
// Run on freshly started emulators:  node tests/cleanup-test.ts
import {get, ref} from 'firebase/database';
import {EMULATOR_CONFIG, openDatabase, signInHost} from '../src/lib/fb.ts';
import {FALLBACK_STALE_MS} from '../src/lib/types.ts';
import {WallHost} from '../src/lib/wall-host.ts';

const backend = {config: EMULATOR_CONFIG, emulatorHost: '127.0.0.1'};
const {app, db} = openDatabase(backend);
const uid = await signInHost(app, backend);
const walls = {
  live: await WallHost.create(db, uid, {preset: 'custom', section: 'GE5071 BS11', title: 'Clean-up test', prompt: 'x'}),
  hidden: await WallHost.create(db, uid, {preset: 'wk13-spot9', section: 'BS11'}),
  review: await WallHost.create(db, uid, {preset: 'wk16-review', section: 'BS11'}),
  hello: await WallHost.create(db, uid, {preset: 'ge5071-hello', section: 'GE5071 BS11'}),
  helloEnded: await WallHost.create(db, uid, {preset: 'ge5071-hello', section: 'GE5071 TS57'}),
};
await walls.helloEnded.finish();
let failures = 0;
for (const [hours, expected] of [[5, 'live hidden review hello helloEnded'], [7, 'live review hello'], [25, 'live hello'], [71, 'live hello'], [73, 'hello'], [24 * 14 - 1, 'hello'], [24 * 14 + 1, '']] as const) {
  await WallHost.cleanupStale(db, Date.now() + hours * 3600_000, FALLBACK_STALE_MS);
  const left: string[] = [];
  for (const [k, w] of Object.entries(walls)) if ((await get(ref(db, `walls/${w.view.code}/meta`))).exists()) left.push(k);
  const ok = left.join(' ') === expected;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  after ${hours} h: ${left.join(', ') || 'none'} left`);
}
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);

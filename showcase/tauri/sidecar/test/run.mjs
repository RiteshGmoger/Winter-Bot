// Runs the sidecar's tests (npm test): every test/*.test.mjs, each in its own process, the original ones first in
// their old order and any newer file after them by name, stopping at the first failure. A new test file is picked up
// without touching package.json, so changes that each add one don't collide there.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const FIRST = [
  'reply.test.mjs',
  'store.test.mjs',
  'repeat.test.mjs',
  'brain.test.mjs',
  'pointing.test.mjs',
  'safety.test.mjs',
  'voicemodel.test.mjs',
  'agentstream.test.mjs',
  'claudecode.test.mjs',
  'providers.test.mjs',
  'toolschema.test.mjs',
  'hands.test.mjs',
  'toolplay.test.mjs',
  'marks.test.mjs',
  'draw.test.mjs',
  'markdown.test.mjs',
  'caret.test.mjs',
  'tagplace.test.mjs',
  'intro.test.mjs',
  'speech.test.mjs',
  'fish.test.mjs',
  'gemini.test.mjs',
  'voicestudio.test.mjs',
  'wintray.test.mjs',
  'speaker.test.mjs',
  'secrets.test.mjs',
  'looks.test.mjs',
  'activity.test.mjs',
  'prompt.test.mjs',
  'platform.test.mjs',
  'hitrects.test.mjs',
  'askbar.test.mjs',
  'diagnostics.test.mjs',
  'errors.test.mjs',
  'local.test.mjs',
  'about.test.mjs',
  'agents.test.mjs',
  'agentrun.test.mjs',
  'agenthome.test.mjs',
  'whatsnew.test.mjs',
];
const all = readdirSync(dir).filter((f) => f.endsWith('.test.mjs'));
const order = [...FIRST.filter((f) => all.includes(f)), ...all.filter((f) => !FIRST.includes(f)).sort()];
for (const f of order) {
  // Each file gets its own home folder, so no test ever reads or migrates the real ~/.gg or ~/PAI.
  const data = mkdtempSync(path.join(os.tmpdir(), 'pai-test-'));
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (['HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'PAI_DATA_DIR', 'PAI_RESOURCE_DIR'].includes(key.toUpperCase())) delete env[key];
  }
  Object.assign(env, { HOME: data, USERPROFILE: data });
  if (process.platform === 'win32') Object.assign(env, { LOCALAPPDATA: path.join(data, 'local'), APPDATA: path.join(data, 'roaming') });
  const r = spawnSync(process.execPath, [path.join(dir, f)], { stdio: 'inherit', env });
  rmSync(data, { recursive: true, force: true });
  if (r.status !== 0) { console.error(`\n${f} failed`); process.exit(r.status ?? 1); }
}

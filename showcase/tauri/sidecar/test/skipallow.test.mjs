// Routine overwrites can skip approval. Deletion, unverified shell commands and blocked commands need separate checks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTools } from '../tools.mjs';

const noop = async () => {};
const base = { allowActions: () => true, ui: () => {}, openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Test' };

function actionsWith({ skipAllow, answer }) {
  const workdir = fs.mkdtempSync(path.join(os.homedir(), 'pai-approval-test-'));
  const file = path.join(workdir, 'x.txt');
  fs.writeFileSync(file, 'hi');
  const asked = [];
  const ask = async (opts) => { asked.push(opts); return answer; };
  const { tools } = createTools({ ...base, ask, workdir, skipAllow: skipAllow ? () => true : () => false });
  const run = tools.find((t) => t.name === 'run_command');
  const write = tools.find((t) => t.name === 'write_file');
  return { run, write, file, asked, workdir };
}

for (const skipAllow of [false, true]) {
  const { run, write, file, asked, workdir } = actionsWith({ skipAllow, answer: null });
  try {
    const edit = write.execute({ path: 'x.txt', content: 'updated' });
    if (skipAllow) await edit;
    else await assert.rejects(edit, /said no/);
    assert.equal(asked.length, skipAllow ? 0 : 1);
    assert.equal(fs.readFileSync(file, 'utf8'), skipAllow ? 'updated' : 'hi');
    asked.length = 0;

    for (const command of [process.platform === 'win32' ? 'del x.txt' : 'rm -f x.txt', 'unverified-tool x.txt']) {
      await assert.rejects(run.execute({ command }), /said no/);
      assert.equal(asked.pop()?.always, true);
      assert.ok(fs.existsSync(file));
    }
    await assert.rejects(run.execute({ command: 'sudo ls' }), /Blocked for safety/);
    assert.deepEqual(asked, []);
  } finally { fs.rmSync(workdir, { recursive: true, force: true }); }
}

console.log('skipallow: ok');

// The working folder (~/PAI for the chat): commands run there, and the tool says so instead of "home folder".
{
  const workdir = fs.mkdtempSync(path.join(os.tmpdir(), 'workdir-'));
  const { tools } = createTools({ ...base, ask: async () => null, workdir });
  const run = tools.find((t) => t.name === 'run_command');
  assert.ok(run.description.includes(`its working folder (${workdir})`), 'run_command names its folder');
  assert.ok(!run.description.includes("the user's home folder"));
  const out = await run.execute({ command: process.platform === 'win32' ? 'cd' : 'pwd' }, undefined);
  assert.ok(String(out).includes(fs.realpathSync(workdir)) || String(out).includes(workdir), 'and runs there');
  fs.rmSync(workdir, { recursive: true, force: true });
  console.log('workdir tests: passed');
}

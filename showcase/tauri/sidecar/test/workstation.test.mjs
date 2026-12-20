import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const home = await mkdtemp(path.join(os.tmpdir(), 'pai-workstation-'));
process.env.PAI_DATA_DIR = home;
try {
  const store = await import('../store.mjs');
  const { displayText, transcript } = await import('../workstation.mjs');
  const session = store.newSession(null, null);
  session.messages = [
    { role: 'system', content: 'internal' },
    { role: 'user', content: '[Sun, Nov 29, 2026, 11:58:19 PM UTC] Compare routes\n(Attached: area)' },
    { role: 'tool', content: [{ type: 'text', text: 'private tool output' }] },
    {
      role: 'assistant',
      content: [
        { type: 'thinking', text: 'private reasoning' },
        { type: 'text', text: 'The ridge is longer.' },
      ],
    },
  ];
  await store.saveSession(session);
  assert.deepEqual(await store.savedSessionIds(), [session.id]);
  assert.deepEqual(transcript(await store.readSavedSession(session.id)), [
    { role: 'user', text: 'Compare routes' },
    { role: 'assistant', text: 'The ridge is longer.' },
  ]);
  assert.equal(await store.readSavedSession('../settings'), null);
  assert.equal(await store.sessionRevision('../settings'), null);
  assert.ok(await store.sessionRevision(session.id));
  assert.deepEqual(
    transcript({
      messages: [
        { role: 'user', content: store.TRIMMED_CONTEXT + '(Compare these)\n(include the totals)' },
        {
          role: 'user',
          content:
            '[Sun, Nov 29, 2026, 11:58:19 PM UTC] Notes\n(keep these words)\n(Meanwhile, from your agents (private report)',
        },
        {
          role: 'user',
          content: '[Sun, Nov 29, 2026, 11:58:19 PM UTC] (System, not user: background event)',
        },
      ],
    }),
    [
      { role: 'user', text: '(Compare these)\n(include the totals)' },
      { role: 'user', text: 'Notes\n(keep these words)' },
    ],
  );
  session.kind = 'intro';
  await store.saveSession(session);
  assert.equal(await store.readSavedSession(session.id), null);
  const fact = await store.addFact('Prefers coffee');
  assert.equal(await store.editFact(fact.id, 'Stale value', 'Tea'), false);
  assert.equal(await store.editFact(fact.id, 'Prefers coffee', 'Prefers tea'), true);
  assert.equal(store.listFacts()[0].id, fact.id);
  assert.equal(store.listFacts()[0].text, 'Prefers tea');
  assert.equal(displayText('My password is test-value'), '[Sensitive content hidden]');
  assert.equal(displayText('sk-' + 'x'.repeat(23)), '<key>');
  console.log('workstation history, memory and credential projection passed');
} finally {
  await rm(home, { recursive: true, force: true });
}

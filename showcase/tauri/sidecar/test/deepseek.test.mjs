import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getAuthStorageKeys, getModel, getModelsForProvider } from '@kenkaiiii/gg-core';
import { DEEPSEEK_CHAT, DEEPSEEK_REASONER, canSkipDeepSeekThinking, deepseekFallbackModel, registerDeepSeekModels } from '../deepseek.mjs';
import { summaryModelFor } from '../brain.mjs';
import { bundle } from '../bundle.mjs';
import { DrawArgs, directDrawing } from '../draw.mjs';
import { explain } from '../errors.mjs';
import { limitFrom } from '../limits.mjs';
import { findModelMention, pickVision, quickChat } from '../route.mjs';

registerDeepSeekModels();

// Live api.deepseek.com models and V4 entries coexist cleanly under the deepseek provider.
const ids = getModelsForProvider('deepseek').map((m) => m.id);
for (const id of [DEEPSEEK_CHAT, DEEPSEEK_REASONER, 'deepseek-flash', 'deepseek-v4-pro']) {
  assert.ok(ids.includes(id), `${id} is registered under deepseek`);
  assert.ok(getAuthStorageKeys('deepseek', id).includes('deepseek'), `${id} uses the deepseek API key`);
}
assert.equal(getModel(DEEPSEEK_CHAT).supportsThinking, false, 'deepseek-chat runs without thinking latency');
assert.equal(getModel(DEEPSEEK_REASONER).supportsThinking, true, 'deepseek-reasoner enables full reasoning');

// Summary/memory side-calls on live DeepSeek use deepseek-chat instead of wasting a round-trip on V4 ids.
assert.equal(summaryModelFor('deepseek', DEEPSEEK_CHAT), DEEPSEEK_CHAT);
assert.equal(summaryModelFor('deepseek', DEEPSEEK_REASONER), DEEPSEEK_CHAT);
assert.equal(summaryModelFor('deepseek', 'deepseek-v4-pro'), 'deepseek-flash');

// Live api.deepseek.com fallback mapping and official error phrasing ("Model Not Exist", "Insufficient Balance").
assert.equal(deepseekFallbackModel('deepseek-v4-pro'), DEEPSEEK_REASONER);
assert.equal(deepseekFallbackModel('deepseek-flash'), DEEPSEEK_CHAT);
assert.equal(deepseekFallbackModel(DEEPSEEK_CHAT), null);
assert.equal(limitFrom(new Error('400 Model Not Exist'))?.kind, 'missing');
assert.equal(limitFrom(new Error('Insufficient Balance'))?.kind, 'credit');
assert.equal(explain('reply', new Error('Model Not Exist'), { who: 'DeepSeek' }).code, 'E26');
assert.equal(explain('reply', new Error('Insufficient Balance'), { who: 'DeepSeek' }).code, 'E23');

// DeepSeek multi-card root marks and loose field shapes in draw.mjs.
const parsedDraw = DrawArgs.parse({
  say: 'Here are the requested views.',
  marks: [
    { kind: 'flow', nodes: ['Input', { label: 'Validate' }, { id: 3, name: 'Save' }], links: [['1', '2'], { source: 2, target: 3 }] },
    { kind: 'bars', bars: [['Rust', 92], { name: 'JS', count: '64' }] },
    { kind: 'table', columns: ['Rank', 'Score', 'Pass'], rows: [[1, 98.5, true]] },
    { kind: 'timeline', events: [['0.0s', 'Boot'], { time: '0.2s', label: 'Ready' }] },
    { kind: 'map', region: 'Asia', shade: ['India', 'Japan'] },
    { kind: 'math', steps: ['x^2 = 4', { latex: 'x = \\pm 2' }] },
  ],
});
assert.equal(parsedDraw.beats.length, 1);
assert.equal(parsedDraw.beats[0].marks.length, 6);
assert.deepEqual(parsedDraw.beats[0].marks[0].nodes.map((n) => [n.id, n.text]), [['1', 'Input'], ['2', 'Validate'], ['3', 'Save']]);
assert.deepEqual(parsedDraw.beats[0].marks[0].links, [{ from: '1', to: '2' }, { from: '2', to: '3' }]);
assert.deepEqual(parsedDraw.beats[0].marks[1].bars, [{ label: 'Rust', value: 92 }, { label: 'JS', value: 64 }]);
assert.deepEqual(parsedDraw.beats[0].marks[2].rows, [['1', '98.5', 'true']]);
assert.deepEqual(parsedDraw.beats[0].marks[3].events, [{ when: '0.0s', text: 'Boot' }, { when: '0.2s', text: 'Ready' }]);
assert.deepEqual(parsedDraw.beats[0].marks[4].shade, [{ name: 'India' }, { name: 'Japan' }]);
assert.deepEqual(parsedDraw.beats[0].marks[5].steps.map((s) => s.tex), ['x^2 = 4', 'x = \\pm 2']);

// Direct offline drawing improvements (sub-country part, => arrows, percentage bars).
assert.equal(directDrawing('Draw a map of England')?.region, 'United Kingdom');
assert.equal(directDrawing('Draw a flowchart: Input => Validate => Save')?.nodes.length, 3);
assert.equal(directDrawing('Draw a bar chart: Pass=92%, Retry=8%')?.unit, '%');

// Fast-turn skip logic: skips thinking on automatic quick chat, keeps thinking on Reasoner or explicit effort.
assert.equal(canSkipDeepSeekThinking('deepseek', 'deepseek-flash', ''), true);
assert.equal(canSkipDeepSeekThinking('deepseek', 'deepseek-v4-pro', ''), true);
assert.equal(canSkipDeepSeekThinking('deepseek', DEEPSEEK_REASONER, ''), false);
assert.equal(canSkipDeepSeekThinking('deepseek', 'deepseek-flash', 'high'), false);
assert.equal(quickChat('What is the capital of Japan?'), true);
assert.equal(quickChat('Tell me a short joke'), true);

// Same-account vision fallback: text-only DeepSeek Chat/Pro routes screen captures to DeepSeek Flash on the same key.
const dsChat = { provider: 'deepseek', model: DEEPSEEK_CHAT };
const dsFlash = { provider: 'deepseek', model: 'deepseek-flash' };
const geminiFlash = { provider: 'gemini', model: 'gemini-3.8-flash' };
assert.equal(pickVision({ current: dsChat, models: [dsChat, dsFlash, geminiFlash], available: (p) => p === dsFlash || p === geminiFlash }), dsFlash);

// Natural language mention routing recognizes DeepSeek models.
const cands = getModelsForProvider('deepseek').map((m) => ({ provider: 'deepseek', id: m.id, name: m.name }));
assert.equal(findModelMention('use DeepSeek Reasoner to verify this algorithm', cands, { deepseek: DEEPSEEK_CHAT })?.model, DEEPSEEK_REASONER);
assert.equal(findModelMention('switch to DeepSeek for this', cands, { deepseek: DEEPSEEK_CHAT })?.model, DEEPSEEK_CHAT);

// Bundled gg-ai wire check: switching from thinking history to non-thinking deepseek-chat omits reasoning_content & thinking param.
const dir = await mkdtemp(join(tmpdir(), 'pai-deepseek-wire-'));
const entry = join(dir, 'transport.mjs');
const requests = [];
const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  requests.push(JSON.parse(Buffer.concat(chunks).toString()));
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  res.write(`data: ${JSON.stringify({ id: '1', choices: [{ index: 0, delta: { role: 'assistant', content: 'Fast reply!' }, finish_reason: null }] })}\n\n`);
  res.write(`data: ${JSON.stringify({ id: '1', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 3 } })}\n\n`);
  res.write('data: [DONE]\n\n');
  res.end();
});
try {
  await bundle([fileURLToPath(new URL('./responses-fixture.mjs', import.meta.url))], { outfile: entry });
  const { stream } = await import(pathToFileURL(entry));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
  const messages = [
    { role: 'user', content: 'Hard question' },
    { role: 'assistant', content: [{ type: 'thinking', text: 'Step 1...' }, { type: 'text', text: '42' }] },
    { role: 'user', content: 'Thanks!' },
  ];
  const s = stream({ provider: 'deepseek', model: DEEPSEEK_CHAT, apiKey: 'sk-test', baseUrl, messages });
  for await (const _ of s) {}
  await s.response;
  const sent = requests[0];
  assert.equal(sent.model, DEEPSEEK_CHAT);
  assert.equal(sent.thinking, undefined, 'deepseek-chat omits thinking object when off');
  const priorAssistant = sent.messages.find((m) => m.role === 'assistant');
  assert.equal(priorAssistant.reasoning_content, undefined, 'prior reasoning_content is omitted when thinking is off');
} finally {
  server.close();
  await rm(dir, { recursive: true, force: true });
}

console.log('deepseek tests: passed');

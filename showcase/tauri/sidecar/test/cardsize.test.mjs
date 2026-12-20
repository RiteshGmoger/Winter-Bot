// The assistant choosing a card's starting size (card_size): what the draw tool takes, and that it reaches the overlay.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { holdAfterLaunch } from '../agents.mjs';
import { DrawArgs, guidedDrawTool } from '../draw.mjs';
import { createTools } from '../tools.mjs';

const list = (card_size) => ({ beats: [{ say: 'A list.', marks: [{ kind: 'list', title: 'plan', items: ['one', 'two'], ...(card_size ? { card_size } : {}) }] }] });
for (const s of ['small', 'normal', 'large', 'full', undefined]) assert.equal(DrawArgs.safeParse(list(s)).success, true, `${s} is a size`);
assert.equal(DrawArgs.safeParse(list('huge')).success, false, 'only the four sizes');

const events = [];
const noop = async () => {};
let sent;
const made = createTools({ allowActions: () => false, ui: (m) => {
  if (m.kind !== 'agent' || m.e?.type !== 'draw') return;
  events.push(m.e);
  made.ink.started(m.e.id, m.e.seg);
  sent?.(m.e);
}, ask: async () => false, openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Test' });
const draw = made.tools.find((t) => t.name === 'draw');
assert.match(draw.description, /card_size: small for an aside, large for something to read closely/, 'the model is told when to use each');
await draw.execute(list('large'), { toolCallId: 'size1' });
assert.equal(events[0].beats[0].marks[0].card_size, 'large', 'the size reaches the overlay');

// The chat tool wrappers must keep the render confirmation option all the way to the overlay.
holdAfterLaunch(made.tools, () => 1);
const guided = guidedDrawTool(draw, 'list');
for (const ok of [false, true]) {
  const sentDrawing = new Promise((resolve) => { sent = resolve; });
  const result = guided.execute(list('large'), { toolCallId: 'model-drawing' });
  const event = await sentDrawing;
  assert.equal(event.confirmRender, true);
  made.ink.rendered(event.id, event.seg, ok);
  if (ok) assert.match(await result, /^Drew /);
  else await assert.rejects(result, /could not finish the drawing/);
}

// The render acknowledgement includes every tab, including the last one and its independent size.
const views = { beats: [{ say: '', marks: [{ kind: 'card', title: 'Overview', text: 'Summary', card_size: 'small' }] },
  { say: '', marks: [{ kind: 'list', title: 'Checklist', items: ['Step one'], card_size: 'large' }] }] };
const tabEvents = [];
sent = (event) => { tabEvents.push(event); made.ink.rendered(event.id, event.seg, true); };
assert.match(await draw.execute(views, { toolCallId: 'tabs' }), /2 views are open as tabs/);
assert.deepEqual(tabEvents.map((e) => [e.tabs, e.beats[0].marks[0].tab, e.beats[0].marks[0].card_size, e.confirmRender]), [
  [['Overview', 'Checklist'], 0, 'small', true], [['Overview', 'Checklist'], 1, 'large', true],
]);
assert.match(made.ink.describe(), /Overview.*Checklist/);

// The overlay opens at that size and still lets the user resize it or make it full screen.
const ink = readFileSync(new URL('../../../pai/ink.js', import.meta.url), 'utf8');
assert.match(ink, /m\.card_size === 'small' \? 0\.8 : m\.card_size === 'large' \? 1\.5 : 1/);
assert.match(ink, /if \(m\.card_size === 'full' && !c\.full\) await toggleFull\(c\);/);
assert.match(ink, /kind: 'resize'/, 'the resize corner is still there');
console.log('card size tests: passed');
process.exit(0);

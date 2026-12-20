// The overlay's click-through (showcase/pai/host.js): a button that appears under a cursor that isn't moving takes
// the click without the mouse having to move first. Regression: "Don't install" needed three presses while the
// reply was still being spoken. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const noop = () => {};
const calls = [], timers = [];
const el = () => new Proxy({ style: {}, setAttribute: noop, addEventListener: noop, focus: noop }, { get: (t, k) => (k in t ? t[k] : noop) });
let over = false; // whether the page has something clickable under the cursor
const window = {
  __TAURI__: { core: { invoke: (cmd, args) => { calls.push([cmd, args]); return Promise.resolve(true); } } },
  Companion: { ptr: () => over },
};
const ctx = {
  window, Companion: window.Companion, navigator: { platform: 'MacIntel' }, performance, Math, JSON, Promise, Set, Map, Array, Object, String, Number, RegExp, Date,
  document: { createElement: el, addEventListener: noop, body: el(), hidden: false },
  addEventListener: noop, setTimeout: noop, clearTimeout: noop, clearInterval: noop, setInterval: (f, ms) => { timers.push([f, ms]); return timers.length; },
  matchMedia: () => ({ matches: false, addEventListener: noop }), requestAnimationFrame: noop, innerWidth: 1512, innerHeight: 982,
};
vm.runInNewContext(fs.readFileSync(new URL('../../../pai/host.js', import.meta.url), 'utf8'), ctx);
const hot = () => calls.filter(([c]) => c === 'set_hot').map(([, a]) => a.hot);
const tick = () => timers.filter(([, ms]) => ms <= 200).forEach(([f]) => f());

window.__companionPtr(700, 120, 0);
assert.deepEqual(hot(), [false], 'nothing there: clicks go through');
over = true; // the Allow buttons grow into place under the resting cursor; the shell sends nothing new
tick();
assert.deepEqual(hot(), [false, true], 'the next check makes the window take the click');
tick();
assert.deepEqual(hot(), [false, true], 'no repeat while nothing changes');
over = false; tick();
assert.deepEqual(hot(), [false, true, false], 'and lets clicks through again once it has gone');
console.log('host click-through tests: passed');

// Regression (#108): hiding the Companion (the summon keys) while it was talking left the voice going.
{
  let hidden = 0, hushed = 0, talking = true;
  const agent = { visible: true, hide: () => { hidden++; agent.visible = false; }, show: () => false, act: noop };
  window.Companion.tiles = [{ creature: { agent } }];
  window.Companion.voiceOut = { playing: () => talking, stop: () => { hushed++; talking = false; } };
  calls.length = 0;
  window.__companionHost({ kind: 'summon' });
  assert.equal(hidden, 1);
  assert.equal(hushed, 1, 'the voice stops');
  assert.ok(calls.some(([c, a]) => c === 'sidecar_send' && a.msg.type === 'menu' && a.msg.id === 'stop'), 'the answer stops too');
  // Not talking: hiding sends no stop.
  agent.visible = true; calls.length = 0;
  window.__companionHost({ kind: 'summon' });
  assert.ok(!calls.some(([c, a]) => c === 'sidecar_send' && a.msg.id === 'stop'));
  console.log('host hide-stops-voice tests: passed');
}

// Regression (#165): with the capsule on, the summon keys brought the capsule out while a Companion left by the cursor
// stayed, so both showed. Turning the capsule on sends it away too.
{
  let hidden = 0, hellos = 0;
  const agent = window.Companion.tiles[0].creature.agent; // host.js keeps the first one it found
  Object.assign(agent, { visible: true, hide: () => { hidden++; agent.visible = false; } });
  window.Companion.voiceOut = { playing: () => false, stop: noop };
  window.Companion.notch = { enabled: false, active: false, hello: () => { hellos++; window.Companion.notch.active = true; }, close: noop };
  window.__companionHost({ kind: 'notch', on: true });
  assert.equal(hidden, 1, 'turning the capsule on sends the Companion away');
  agent.visible = true;
  window.__companionHost({ kind: 'summon' });
  assert.equal(hellos, 1, 'the capsule comes out');
  assert.equal(agent.visible, false, 'and the Companion goes');
  window.__companionHost({ kind: 'notch', on: false });
  assert.equal(hidden, 2, 'turning it off leaves the Companion alone');
  delete window.Companion.notch;
  console.log('host capsule-summon tests: passed');
}

// The persistent overlay restores its requested visibility after a monitor move.
{
  const agent = window.Companion.tiles[0].creature.agent;
  let auto = true;
  let flush;
  window.PAI_COMPANION_KEEP_SUMMONED = true;
  ctx.setTimeout = (fn) => { flush = fn; };
  ctx.dispatchEvent = noop;
  ctx.Event = class {};
  Object.assign(agent, {
    visible: false,
    setAuto: (value) => { auto = value; },
    show: () => { agent.visible = true; return true; },
    act: () => { agent.visible = true; },
    hide: () => { agent.visible = false; },
  });
  window.__companionHost({ kind: 'summon', show: true, quiet: true });
  assert.equal(agent.visible, true);
  assert.equal(auto, false);
  window.__companionMoved();
  assert.equal(agent.visible, false);
  flush();
  assert.equal(agent.visible, true);
  window.__companionHost({ kind: 'summon', show: false });
  window.__companionHost({ kind: 'summon', show: false });
  window.__companionHost({ kind: 'greet' });
  window.__companionMoved();
  flush();
  assert.equal(agent.visible, false, 'intentional hide survives a greeting and a monitor move');
  assert.equal(auto, true);
  console.log('host persistent visibility tests: passed');
}

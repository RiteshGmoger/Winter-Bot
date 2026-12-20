import assert from 'node:assert/strict';
import { aboutPai } from '../about.mjs';

// The app's manual for about_pai: each platform's own wording, and only the features this copy has.
const base = { name: 'JARVIS', looks: ['Companion', 'JARVIS', 'Anime Girl'], mac: false, linux: false, snap: false, pointer: false, voice: false, hotkeys: false };
const mac = aboutPai({ ...base, mac: true, snap: true, pointer: true, voice: true, hotkeys: true, wake: true });
const win = aboutPai(base);
const linux = aboutPai({ ...base, linux: true, voice: true, wake: true });
assert.match(mac, /lives in the menu bar at the top of the screen/);
assert.match(mac, /Show JARVIS, Ask JARVIS…, Ask About an Area…, Stop, Quit PAI/);
assert.match(mac, /Look: Companion, JARVIS or Anime Girl/);
assert.match(mac, /Wake word \(say "Hey PAI"/);
assert.match(mac, /Voice Provider: Fish Audio, Gemini or VoiceStudio/);
assert.match(win, /bottom right of the taskbar/);
assert.ok(!/Ask About an Area|Wake word|Enable microphone|Cursor, a little arrow/.test(win), 'features this copy lacks are left out');
assert.match(linux, /AppIndicator extension/);
assert.match(linux, /installs? by themselves when PAI runs as an AppImage/);
assert.match(linux, /Wake word \(say "Hey PAI"/, 'the wake word on Windows and Linux too (#97)');
assert.match(linux, /Live conversation \(say the wake word or "let's talk"/, 'live conversation is on the Listening page (#195)');
assert.match(aboutPai({ ...base, voice: true }), /Live conversation \(say "let's talk"/, 'no wake word to offer without one');
// The settings pages as the panel names them (Speaking, Listening, Shortcuts, General since the split; Routines is an Abilities tab).
assert.match(mac, /Speaking \(Replies:.*Listening \(Enable microphone.*Shortcuts \(.*General \(Screen access/);
assert.match(linux, /Shortcuts \(the commands to bind/, 'no global keys there: the commands to bind');
for (const t of [mac, win, linux]) assert.ok(!/Behavior \(|, Voice \(/.test(t), 'no old page names');
// The Model page's local servers (#63, #66): Ollama, LM Studio and any other server, as the panel names them.
assert.match(win, /Models \(.*Ollama and LM Studio, each with Connect or Disconnect.*Another server with Add server.*Its models can see images/);
for (const t of [mac, win, linux]) {
  assert.match(t, /Save Diagnostics/);
  assert.match(t, /workstation edition credit for Ritesh G Moger/);
  assert.ok(!/\$\{|undefined/.test(t), 'every part is filled in');
}
console.log('about tests: passed');
// Scheduled jobs, skills and connections: one Abilities page with a tab each, and that they're made by asking.
for (const t of [mac, win, linux]) {
  assert.match(t, /Memory has Facts[^]*Commitments \(/);
  assert.match(t, /Under Workspace, open Skills \(how-tos you learned, each with View[^]*Learn from tasks in Settings → General[^]*Connections \([^]*and Routines \(Morning Briefing/);
  assert.ok(!/, (Routines|Connections) \(/.test(t.slice(t.indexOf('Under Settings, open Models'))), 'not settings pages any more');
  assert.match(t, /Scheduled Jobs: work a background agent does at set times, made by asking you \(schedule_job\)[^]*Run Now, Pause or Resume, and Remove/);
  assert.match(t, /Connections \(apps and services you use through their MCP servers[^]*the Connect an App form stays inside Workspace/);
}
assert.match(mac, /kept in the Keychain\) and Routines/);
assert.match(win, /kept in the Windows key store\) and Routines/);
console.log('about (jobs, skills, connections) tests: passed');

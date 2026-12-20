// Hybrid models: which kind of job a request is, and which model it should run on (route.mjs). Run: npm test
import assert from 'node:assert/strict';
import { findModelByName, findModelMention, hybridOn, isChitchat, jobKinds, kindOfTool, parseSpec, pickHeavy, pickVision, quickChat, userDefault, wantsScreen } from '../route.mjs';

const no = () => false; // the agent check: not under test here
const kinds = (t) => jobKinds(t, { agentCheck: no });

// Computer use
assert.deepEqual(kinds('Click the blue button in the toolbar'), ['computer']);
assert.deepEqual(kinds('can you open the Slack app and read my messages'), ['computer']);
assert.deepEqual(kinds("what's on my screen right now?"), ['computer']);
assert.deepEqual(kinds('type my address into the form'), ['computer']);

for (const request of [
  'Can you tell me what is on my screen?',
  'Look at my screen and explain the warning',
  'What does this error on my screen mean?',
  'Summarise the document in the current window',
  'What am I looking at?',
  'Can you take a look at my screen and point out the warning?',
  'Explain what the dialog on the screen says.',
  'Can you take a screenshot of my screen and describe it?',
  'Take one screenshot and tell me what you see.',
  'Look at the picture on my screen.',
]) assert.equal(wantsScreen(request), true, request);
for (const request of [
  'Draw a bar chart on my desktop',
  'Can you take screenshots?',
  'How do I take a screenshot of this window?',
  'Explain how screen sharing works',
  "Don't look at my screen. What does this error mean?",
  'Explain this without screenshotting my screen',
  'What does this message mean? No screenshot, please.',
  'Translate "Look at my screen" into French.',
  "Use 'Look at my screen' in the example.",
  'Do you know how to look at my screen?',
  'Explain how to capture my screen.',
  'What does this error mean? Permission denied.',
  'Take a screenshot of example.com.',
  'Write a script to read my screen.',
  'Explain `look at my screen` as an example of an imperative.',
  'Click the blue button in the toolbar',
]) assert.equal(wantsScreen(request), false, request);

const textModel = { provider: 'deepseek', model: 'deepseek-chat' };
const ollamaVision = { provider: 'local', model: 'local/ollama/qwen3-vl:4b-instruct' };
const hostedVision = { provider: 'gemini', model: 'gemini-3.8-flash' };
const available = (pick) => pick !== textModel;
assert.equal(pickVision({ current: textModel, models: [hostedVision, ollamaVision], available }), ollamaVision);
assert.equal(pickVision({ current: hostedVision, models: [ollamaVision], available }), hostedVision);
assert.equal(pickVision({ preferred: hostedVision, current: textModel, models: [ollamaVision], available }), hostedVision);
assert.equal(pickVision({ preferred: hostedVision, current: textModel, models: [ollamaVision], available: (p) => p === ollamaVision }), undefined);
assert.equal(pickVision({ current: textModel, models: [hostedVision], available }), undefined);

// Code, files and commands
assert.deepEqual(kinds('fix the bug in my login function'), ['code']);
assert.deepEqual(kinds('write a python script that renames these'), ['code']);
assert.deepEqual(kinds('run the tests please'), ['code']);
assert.deepEqual(kinds('git push my changes'), ['code']);
assert.deepEqual(kinds('tidy up the files in my downloads folder'), ['code']);

// Drawing and web
assert.deepEqual(kinds('draw a diagram of how DNS works'), ['draw']);
assert.deepEqual(kinds('what is the latest news about the election'), ['web']);
assert.deepEqual(kinds('search the web for dentist chairs'), ['web']);

// A request can be several kinds; computer use is listed first
assert.deepEqual(kinds('open the Figma app and draw a flowchart of the checkout'), ['computer', 'draw']);

// Ordinary chat is none, so it stays on the default model
for (const t of ['how are you today?', 'tell me a joke', "what's the capital of France", 'remind me to call mum at 5', 'thanks!', 'ok', '(Reminder: stand up)', '', null]) {
  assert.deepEqual(kinds(t), [], String(t));
}
assert.ok(isChitchat('Thanks.') && isChitchat('yes') && !isChitchat('yes, then run the tests'));
assert.ok(quickChat('Hi!') && quickChat('In two short sentences, explain what binary search is. Text only, please.'));
for (const t of ['Explain this error on my screen in one sentence', 'Briefly explain the latest ruling',
  'Explain the bug, then fix it in one sentence', 'Prove this theorem in two sentences', 'Draw a simple example']) assert.equal(quickChat(t), false);

// Background agents use wantsAgent (agents.mjs)
assert.equal(jobKinds('send an agent to research dentist chairs')[0], 'agents');
assert.ok(jobKinds('send an agent to tidy my desktop').includes('agents'));
assert.ok(!jobKinds('what is an agent?').includes('agents'));

// Tools that mean a job is under way
assert.equal(kindOfTool('run_command'), 'code');
assert.equal(kindOfTool('act_in_app'), 'computer');
assert.equal(kindOfTool('web_search'), 'web');
assert.equal(kindOfTool('remember_commitment'), null);

// 'provider:model' specs (model ids may hold colons)
assert.deepEqual(parseSpec('anthropic:claude-opus-5-5'), { provider: 'anthropic', model: 'claude-opus-5-5', spec: 'anthropic:claude-opus-5-5' });
assert.equal(parseSpec('local:ollama:qwen3-vl:8b').provider, 'local');
assert.equal(parseSpec('local:ollama:qwen3-vl:8b').model, 'ollama:qwen3-vl:8b');
for (const bad of ['', ':x', 'x:', 'nocolon', null, undefined]) assert.equal(parseSpec(bad), null, String(bad));

// Picking: the first kind that has a runnable model set
const heavy = { computer: 'anthropic:claude-opus-5-5', code: 'openai:gpt-6.1-sol', web: '', draw: 'gemini:gone' };
const can = (p, m) => !(p === 'gemini');
assert.equal(pickHeavy(['code', 'computer'], heavy, can).kind, 'code'); // the order given decides
assert.equal(pickHeavy(['computer'], heavy, can).model, 'claude-opus-5-5');
assert.equal(pickHeavy(['web'], heavy, can), null); // no model set
assert.equal(pickHeavy(['draw'], heavy, can), null); // not runnable (signed out, key removed)
assert.equal(pickHeavy([], heavy, can), null);
assert.equal(hybridOn(heavy), true);
assert.equal(hybridOn({ code: '', web: '' }), false);
assert.equal(hybridOn(undefined), false);


// Naming a model in their own words: any kind of work, only models that can run
{
  const cands = [
    { provider: 'anthropic', id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' },
    { provider: 'anthropic', id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
    { provider: 'anthropic', id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' },
    { provider: 'openai', id: 'gpt-6-luna', name: 'GPT-6 Luna' },
    { provider: 'openai', id: 'gpt-6.1-sol', name: 'GPT-6.1 Sol' },
    { provider: 'openai', id: 'gpt-6.1-sol-fast', name: 'GPT-6.1 Sol Fast' },
    { provider: 'gemini', id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash' },
    { provider: 'gemini', id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro Preview' },
  ];
  const defaults = { anthropic: 'claude-sonnet-5-5', openai: 'gpt-6.1-sol', gemini: 'gemini-3.8-flash' };
  const pick = (t) => findModelMention(t, cands, defaults)?.spec ?? null;
  assert.equal(pick('hand this off to Opus please'), 'anthropic:claude-opus-5-5');
  assert.equal(pick('use haiku for this one'), 'anthropic:claude-haiku-5-5');
  assert.equal(pick('ask Luna to plan my week'), 'openai:gpt-6-luna');
  assert.equal(pick('can you do the taxes summary with gemini'), 'gemini:gemini-3.8-flash', 'a platform alone: its default');
  assert.equal(pick('let claude handle it'), 'anthropic:claude-sonnet-5-5', 'default of the platform');
  assert.equal(pick('switch to Sol'), 'openai:gpt-6.1-sol', 'the plain one, not the fast variant');
  assert.equal(pick('give this to gemini 3.1 pro preview'), 'gemini:gemini-3.1-pro-preview', 'a full name wins');
  assert.equal(pick('hand it over to Claude Opus 5.5 and keep it short'), 'anthropic:claude-opus-5-5');
  // Not a hand-over, or not the model
  for (const t of ['what is Opus?', 'is haiku better than sonnet', 'write a haiku about spring', 'use the Gemini API in my script', 'use claude code to fix it', 'tell me about luna', '(Reminder: use opus)', '']) {
    assert.equal(pick(t), null, t);
  }
  // A model they can't run is never picked
  assert.equal(findModelMention('use grok for this', cands, defaults), null);
  assert.equal(findModelMention('use opus', [], defaults), null);
  // By name, for send_agent's model argument
  const by = (n) => findModelByName(n, cands, defaults)?.spec ?? null;
  assert.equal(by('opus'), 'anthropic:claude-opus-5-5');
  assert.equal(by('Gemini'), 'gemini:gemini-3.8-flash');
  assert.equal(by('openai:gpt-6-luna'), 'openai:gpt-6-luna');
  assert.equal(by('Claude Haiku 5.5'), 'anthropic:claude-haiku-5-5');
  assert.equal(by('grok'), null);
  assert.equal(by(''), null);

  // AWS Bedrock models run under provider 'local' on the shared AWS Bedrock key, and match by model family name.
  const bedrockCands = [
    { provider: 'local', id: 'local/aws-bedrock/amazon.nova-lite-v1:0', name: 'Amazon Nova Lite (AWS)' },
    { provider: 'local', id: 'local/aws-bedrock/amazon.nova-pro-v1:0', name: 'Amazon Nova Pro (AWS)' },
    { provider: 'local', id: 'local/aws-bedrock/apac.anthropic.claude-sonnet-4-5-v1:0', name: 'Claude Sonnet (Bedrock)' },
  ];
  assert.equal(findModelMention('use Nova for this', bedrockCands)?.spec, 'local:local/aws-bedrock/amazon.nova-pro-v1:0');
  assert.equal(findModelMention('use Nova for this', bedrockCands, { local: 'local/aws-bedrock/amazon.nova-lite-v1:0' })?.spec, 'local:local/aws-bedrock/amazon.nova-lite-v1:0');
  assert.equal(findModelMention('switch to Sonnet', bedrockCands)?.spec, 'local:local/aws-bedrock/apac.anthropic.claude-sonnet-4-5-v1:0');
}

// While a computer-use job borrows its own model, the default shown and saved stays the user's pick (#161).
{
  const config = { provider: 'openrouter', model: 'nvidia/nemotron-3.5-super-vl:free' }; // routed: config holds the job's model
  const mine = { provider: 'gemini', model: 'gemini-3.5-flash-lite' };
  assert.deepEqual(userDefault(config, { slot: 'computer' }, mine), mine);
  assert.deepEqual(userDefault(config, null, null), config);
}

console.log('route tests: passed');

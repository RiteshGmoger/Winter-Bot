import assert from 'node:assert/strict';
import { z } from 'zod';
import { agentEvents } from '../agentstream.mjs';
import { AwsBedrockAgent, NOVA_LITE, checkAwsBedrock, parseAwsCredentials, signAwsSigV4 } from '../aws-bedrock.mjs';
import { DrawArgs } from '../draw.mjs';
import { presentationBeats, presentationCatalog } from '../presentation.mjs';
import {
  WINTER_DECK,
  createWinterTools,
  directWinterBeats,
  directWinterMission,
  evaluateWinterCedar,
  offlineWinterAssistant,
  probeAwsHelper,
  resetWinterShelters,
  solveAndaazRecipe,
  solveBlanketRun,
  solveClearAir,
  solveFogRescue,
  solveSecretSanta,
  solveShaadiSeating,
  winterBeats,
} from '../winter-aws.mjs';

// 1. Real AWS Helper probe (Strands Agents + Cedar + SAM)
const status = await probeAwsHelper();
assert.equal(status.awsCedar, true);
assert.equal(status.samTemplate, true);

// 2. AWS Cedar authorization policies (allow, anti-hoarding 60-unit cap, unverified deny, coordinator-only, forbid purge)
const okClaim = await evaluateWinterCedar({ actor: 'ritesh', role: 'volunteer', action: 'claim_blanket_bundle', quantity: 20, verified: true });
assert.equal(okClaim.allowed, true);
assert.equal(okClaim.decision, 'ALLOW');

const hoardClaim = await evaluateWinterCedar({ actor: 'ritesh', role: 'volunteer', action: 'claim_blanket_bundle', quantity: 75, verified: true });
assert.equal(hoardClaim.allowed, false);
assert.match(hoardClaim.reason, /60-unit/);

const unverifiedClaim = await evaluateWinterCedar({ actor: 'anon', role: 'volunteer', action: 'claim_blanket_bundle', quantity: 10, verified: false });
assert.equal(unverifiedClaim.allowed, false);

const purgeAttempt = await evaluateWinterCedar({ actor: 'admin', role: 'coordinator', action: 'purge_shelter_ledger', verified: true });
assert.equal(purgeAttempt.allowed, false);
assert.match(purgeAttempt.reason, /FORBID/);

// 3. All 6 Winter Bot missions produce valid DrawArgs multi-card desktop diagrams
assert.equal(WINTER_DECK.length, 6);
for (const item of WINTER_DECK) {
  const beats = await winterBeats(item.id);
  assert.ok(Array.isArray(beats) && beats.length >= 1, `${item.id} returns beats`);
  const parsed = DrawArgs.parse({ beats });
  assert.ok(parsed.beats[0].marks.length >= 2, `${item.id} opens at least 2 desktop diagram tabs`);
  assert.ok(presentationCatalog.some((p) => p.id === item.id), `${item.id} is in Showcase catalog`);
  assert.ok(presentationBeats(item.id)[0].marks.length >= 2, `${item.id} plays as tabbed cards in Showcase`);
}

// 4. Direct offline prompt triggers work without an AI key
assert.equal(directWinterMission('Winter fog rescue'), 'winter-fog');
assert.equal(directWinterMission('Show clear air window'), 'winter-air');
assert.equal(directWinterMission('Run blanket run'), 'winter-blanket');
assert.equal(directWinterMission('Shaadi seating plan'), 'winter-shaadi');
assert.equal(directWinterMission("Dadi's halwa"), 'winter-andaaz');
assert.equal(directWinterMission('Secret Santa draw'), 'winter-santa');
assert.equal(directWinterMission('Explain quantum mechanics'), null);

// Parameter-aware offline resolution (NDLS junction, Bengaluru smog, 520 wedding guests, ₹1800 Secret Santa)
const ndlsBeats = await directWinterBeats('Winter fog rescue at New Delhi');
assert.match(ndlsBeats[0].say, /New Delhi/);
const blrBeats = await directWinterBeats('Bengaluru clear air window');
assert.match(blrBeats[0].say, /Sankey Canopy/);
const shaadi520 = await directWinterBeats('Solve winter shaadi seating for 520 guests');
assert.match(shaadi520[0].marks[0].title, /526 Guests/);
const santa1800 = await directWinterBeats('Secret Santa draw for ₹1800');
assert.match(santa1800[0].marks[0].title, /₹1800/);

// 5. Domain logic & tool execution checks
resetWinterShelters();
assert.ok(solveFogRescue({ junction: 'CNB', layoverMins: 40, delayMins: 28, silentMins: 42 }).missPct > 65);
assert.equal(solveClearAir({ campus: 'delhi' }).recommended.name, 'South Hostel Turf');
assert.equal(solveShaadiSeating({ guests: 400, lateRsvpDelta: 8 }).totalGuests, 408);
assert.equal(solveAndaazRecipe().steps.length, 5);
assert.equal(solveSecretSanta({ budgetInr: 1500, dropout: 'Rohan' }).participantCount, 4);

// Atomic concurrent double-claim race protection
resetWinterShelters();
const [claimA, claimB] = await Promise.all([
  solveBlanketRun({ bundleId: 'BND-101', volunteer: 'vol_A', quantity: 10, expectedVersion: 1 }),
  solveBlanketRun({ bundleId: 'BND-101', volunteer: 'vol_B', quantity: 10, expectedVersion: 1 }),
]);
assert.equal(claimA.ok, true);
assert.match(claimA.summary, /Atomic lock v2/);
assert.equal(claimB.ok, false);
assert.equal(claimB.conflict, true);
assert.match(claimB.summary, /CONFLICT_DOUBLE_CLAIM/);

const drawn = [];
const tools = createWinterTools({ drawBeats: async (b) => drawn.push(b) });
assert.equal(tools.length, 7);
const fogOut = await tools.find((t) => t.name === 'winter_fog_rescue').execute({ junction: 'NDLS' });
assert.match(fogOut, /New Delhi/);
assert.equal(drawn.length, 1);

// 6. Zero-Sign-In Offline Assistant answers winter, AWS, and greeting prompts without an API key
const hiReply = await offlineWinterAssistant('hello what can you do?');
assert.match(hiReply.reply, /Zero-Sign-In Offline Mode/);
const fogReply = await offlineWinterAssistant('my train at Kanpur is stuck in fog');
assert.ok(fogReply.beats?.length >= 1);
assert.match(fogReply.reply, /Kanpur Central/);
const awsReply = await offlineWinterAssistant('how does AWS fit in Winter Bot?');
assert.match(awsReply.reply, /AWS Strands Agents/);
assert.match(awsReply.reply, /AWS Cedar/);

// Casual follow-ups without an AI key never draw random maps
for (const casual of ['thanks man', 'what about delhi?', 'give me a gift idea', 'which platform is best for studying?']) {
  const res = await offlineWinterAssistant(casual);
  assert.equal(res.beats, null, `casual message "${casual}" must not draw a random map`);
}

// 7. Real Amazon Bedrock Converse API wire verification (Bearer ABSK key + IAM SigV4 + regional profile fallback + tool calling)
const parsedBearer = parseAwsCredentials('ABSK' + Buffer.from('bedrock-api-key-us-east-1-test').toString('base64'));
assert.equal(parsedBearer.kind, 'bearer');
assert.equal(parsedBearer.region, 'us-east-1');

const parsedIam = parseAwsCredentials('AKIAIOSFODNN7EXAMPLE:wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY@ap-south-1');
assert.equal(parsedIam.kind, 'sigv4');
assert.equal(parsedIam.region, 'ap-south-1');

const fixedDate = new Date('2026-12-20T12:00:00.000Z');
const signed = signAwsSigV4({
  method: 'POST',
  url: 'https://bedrock-runtime.ap-south-1.amazonaws.com/model/apac.amazon.nova-lite-v1%3A0/converse',
  headers: { 'Content-Type': 'application/json' },
  body: '{"messages":[{"role":"user","content":[{"text":"hi"}]}]}',
  ...parsedIam,
  now: fixedDate,
});
assert.equal(
  signed.Authorization,
  'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20261220/ap-south-1/bedrock/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=46f8c6cf61ac4ee350f5ab2447d10d6171c8c8224cd9f25e291607ce256f2155',
  'SigV4 signature matches AWS botocore byte-for-byte on Bedrock :0 model IDs',
);

const seenRequests = [];
const origFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const json = JSON.parse(init.body);
  const auth = init.headers?.Authorization || init.headers?.authorization;
  seenRequests.push({ url: u, auth, json });
  if (u.includes('/model/amazon.nova-lite-v1%3A0/converse')) {
    return new Response(
      JSON.stringify({ message: 'Invocation of model ID with on-demand throughput is not supported. Retry with an inference profile.' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } },
    );
  }
  const lastMsg = json.messages.at(-1);
  const hasToolResult = lastMsg?.content?.some((b) => b.toolResult);
  const wantsTool = json.toolConfig?.tools?.length && !hasToolResult;
  if (wantsTool) {
    return new Response(JSON.stringify({
      output: { message: { role: 'assistant', content: [{ toolUse: { toolUseId: 'call_1', name: 'get_temp', input: { city: 'Kanpur' } } }] } },
      stopReason: 'tool_use',
      usage: { inputTokens: 25, outputTokens: 12 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  const toolOut = lastMsg?.content?.find((b) => b.toolResult)?.toolResult?.content?.[0]?.text;
  return new Response(JSON.stringify({
    output: { message: { role: 'assistant', content: [{ text: toolOut ? `Kanpur is ${toolOut}.` : 'OK' }] } },
    stopReason: 'end_turn',
    usage: { inputTokens: 30, outputTokens: 8 },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
const mockUrl = 'https://bedrock-runtime.ap-south-1.amazonaws.com';
try {
  await checkAwsBedrock('ABSK-test-token', NOVA_LITE, mockUrl);
  assert.ok(seenRequests.some((r) => r.auth === 'Bearer ABSK-test-token' && r.url.includes('apac.amazon.nova-lite-v1%3A0')));

  const agent = new AwsBedrockAgent({
    rawModel: NOVA_LITE,
    baseUrl: mockUrl,
    apiKey: () => 'AKIAIOSFODNN7EXAMPLE:wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY@ap-south-1',
    tools: [{
      name: 'get_temp',
      description: 'Get winter temperature',
      parameters: z.object({ city: z.string() }),
      execute: async ({ city }) => `${city}: 4°C dense fog`,
    }],
  });
  let replyText = '';
  let toolRan = false;
  for await (const ev of agentEvents(agent.prompt('Check Kanpur temperature'))) {
    if (ev.type === 'tool_call_end' && !ev.isError) toolRan = true;
    if (ev.type === 'text_delta') replyText += ev.text;
  }
  assert.equal(toolRan, true);
  assert.equal(replyText, 'Kanpur is Kanpur: 4°C dense fog.');
} finally {
  globalThis.fetch = origFetch;
}

console.log('winter-aws tests: passed');

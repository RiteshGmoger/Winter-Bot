import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { z } from 'zod';
import { bundle } from '../bundle.mjs';

const dir = await mkdtemp(join(tmpdir(), 'pai-responses-test-'));
const entry = join(dir, 'transport.mjs');
const token = 'test-provider-token';
const calls = [];
let status = 200;
let events = [];
let redirect = false;
const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
  calls.push({ path: req.url, method: req.method, auth: req.headers.authorization, client: req.headers.originator, body });
  if (req.headers.authorization !== `Bearer ${token}`) {
    res.writeHead(401).end();
  } else if (req.url === '/v1/models') {
    if (redirect) res.writeHead(302, { Location: '/unexpected' }).end();
    else res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'gpt-6.2-sol', context_length: 32768 }] }));
  } else if (req.url === '/v1/responses' && redirect) {
    res.writeHead(307, { Location: '/unexpected' }).end();
  } else if (req.url === '/v1/responses' && status === 200) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    for (const event of events) res.write(`data: ${JSON.stringify(event)}\n\n`);
    res.end();
  } else {
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: { message: `Test failure ${token}` } }));
  }
});

try {
  await bundle([fileURLToPath(new URL('./responses-fixture.mjs', import.meta.url))], { outfile: entry });
  const { connectLocal, localTransport, newServer, serverList, stream } = await import(pathToFileURL(entry));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
  const definition = newServer([], { label: 'Mock Gateway', baseUrl, responses: true, images: true }).server;
  const endpoint = serverList([definition]).at(-1);
  const saved = [];
  const auth = { setLocalEndpoint: (...v) => saved.push(v), getCredentials: () => undefined };
  const bad = await connectLocal(auth, endpoint, { save: true, apiKey: 'invalid-test-key' });
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /HTTP 401/);
  assert.equal(saved.length, 0);
  const connected = await connectLocal(auth, endpoint, { save: true, apiKey: token });
  assert.equal(connected.ok, true);
  const [model] = connected.models;
  assert.equal(model.id, 'local/mock-gateway/gpt-6.2-sol');
  assert.deepEqual(saved, [['mock-gateway', baseUrl, token]]);
  assert.equal(calls.at(-1).method, 'GET');
  assert.equal(calls.at(-1).path, '/v1/models');
  assert.equal(calls.at(-1).client, 'pai');
  assert.deepEqual(localTransport({ provider: 'local' }), {});

  const options = {
    ...localTransport(model), provider: 'local', model: model.id, apiKey: token, baseUrl,
    supportsImages: true, maxTokens: 256, signal: AbortSignal.timeout(8000),
    tools: [{ name: 'read_color', description: 'Return a synthetic color', parameters: z.object({ sample: z.string() }) }],
  };
  const messages = [{ role: 'system', content: 'Use the synthetic input.' }, { role: 'user', content: [
    { type: 'text', text: 'What color?' }, { type: 'image', mediaType: 'image/png', data: 'aGVsbG8=' },
  ] }];
  const call = { type: 'function_call', call_id: 'fc_call_1', id: 'fc_item_1', name: 'read_color', arguments: '' };
  const complete = { type: 'response.completed', response: { status: 'completed', usage: { input_tokens: 10, output_tokens: 4 } } };
  events = [
    { type: 'response.output_item.added', item: call },
    { type: 'response.function_call_arguments.delta', item_id: call.id, delta: '{"sample":' },
    { type: 'response.function_call_arguments.delta', item_id: call.id, delta: '"A"}' },
    { type: 'response.output_item.done', item: { ...call, arguments: '{"sample":"A"}' } },
    complete,
  ];
  const firstStream = stream({ ...options, messages });
  firstStream.response.catch(() => {});
  const toolEvents = [];
  for await (const event of firstStream) toolEvents.push(event);
  const first = await firstStream.response;
  assert.equal(first.stopReason, 'tool_use');
  assert.equal(toolEvents.filter((event) => event.type === 'toolcall_delta').length, 2);
  const tool = first.message.content.find((part) => part.type === 'tool_call');
  assert.deepEqual(tool.args, { sample: 'A' });
  const wire = calls.at(-1);
  assert.equal(wire.path, '/v1/responses');
  assert.equal(wire.auth, `Bearer ${token}`);
  assert.equal(wire.client, 'pai');
  assert.equal(wire.body.model, 'gpt-6.2-sol');
  assert.equal(wire.body.store, false);
  assert.equal(wire.body.stream, true);
  assert.equal(wire.body.max_output_tokens, 256);
  assert.equal(wire.body.instructions, messages[0].content);
  assert.equal(wire.body.input[0].content[1].image_url, 'data:image/png;base64,aGVsbG8=');
  assert.equal(wire.body.tools[0].name, 'read_color');
  assert.equal('paiResponses' in wire.body, false);

  events = [
    { type: 'response.output_item.added', item: { type: 'message', id: 'msg_1' } },
    { type: 'response.output_text.delta', item_id: 'msg_1', delta: 'It is ' },
    { type: 'response.output_text.delta', item_id: 'msg_1', delta: 'blue.' },
    complete,
  ];
  const followUp = [...messages, first.message, { role: 'tool', content: [{ toolCallId: tool.id, name: 'read_color', content: 'blue' }] }];
  const second = stream({ ...options, messages: followUp });
  second.response.catch(() => {});
  const deltas = [];
  for await (const event of second) if (event.type === 'text_delta') deltas.push(event.text);
  assert.deepEqual(deltas, ['It is ', 'blue.']);
  assert.equal((await second.response).usage.inputTokens, 10);
  const nextInput = calls.at(-1).body.input;
  assert.equal(nextInput.find((item) => item.type === 'function_call').call_id, call.call_id);
  assert.equal(nextInput.find((item) => item.type === 'function_call_output').call_id, call.call_id);

  status = 403;
  await assert.rejects(stream({ ...options, messages }).response, (err) => err.statusCode === 403 && !err.message.includes(token));
  status = 200;
  events = [];
  await assert.rejects(stream({ ...options, messages }).response, { message: /Stream ended before completion/ });
  await assert.rejects(stream({ provider: 'local', model: model.id, apiKey: token, baseUrl, messages }).response);
  assert.equal(calls.at(-1).path, '/v1/chat/completions');
  redirect = true;
  assert.equal((await connectLocal(auth, endpoint, { apiKey: token })).ok, false);
  await assert.rejects(stream({ ...options, messages }).response);
  assert.equal(calls.some(({ path }) => path === '/unexpected'), false);
  console.log('Responses discovery, streaming, vision payload, tool round trip, errors, and legacy routing passed');
} finally {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(dir, { recursive: true, force: true });
}

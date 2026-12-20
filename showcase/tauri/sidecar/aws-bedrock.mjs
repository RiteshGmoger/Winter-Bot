// Amazon Bedrock Runtime (native Converse API: Bearer Bedrock API keys + AWS IAM SigV4) for Winter Bot.
import { createHash, createHmac } from 'node:crypto';
import { AgentStream } from '@kenkaiiii/gg-agent';
import { resolveToolSchema } from '@kenkaiiii/gg-ai';
import { localAuthStorageKey } from '@kenkaiiii/gg-core';
import { agentEvents } from './agentstream.mjs';
import { createToolBridge } from './claudecode.mjs';

export const AWS_BEDROCK_REGION = process.env.AWS_REGION || 'ap-south-1';
export const AWS_BEDROCK = {
  id: 'aws-bedrock',
  label: 'AWS Bedrock',
  baseUrl: process.env.WINTER_BOT_BEDROCK_URL || `https://bedrock-runtime.${AWS_BEDROCK_REGION}.amazonaws.com`,
};

const modelId = (raw) => `local/${AWS_BEDROCK.id}/${raw}`;
export const AWS_BEDROCK_KEY = localAuthStorageKey(AWS_BEDROCK.id);
export const NOVA_LITE = 'amazon.nova-lite-v1:0';
export const NOVA_PRO = 'amazon.nova-pro-v1:0';
export const BEDROCK_SONNET = 'apac.anthropic.claude-sonnet-4-5-v1:0';

export const AWS_BEDROCK_DEFAULT = modelId(NOVA_LITE);
export const AWS_BEDROCK_MODELS = [
  [NOVA_LITE, 'Amazon Nova Lite', 'low', true],
  [NOVA_PRO, 'Amazon Nova Pro', 'medium', true],
  [BEDROCK_SONNET, 'Claude Sonnet (Bedrock)', 'high', true],
].map(([raw, label, costTier, supportsImages]) => ({
  id: modelId(raw),
  raw,
  label,
  name: `${label} (AWS)`,
  provider: 'local',
  contextWindow: 128_000,
  maxOutputTokens: 8192,
  costTier,
  supportsThinking: false,
  supportsImages,
  supportsVideo: false,
  authStorageKeys: [AWS_BEDROCK_KEY],
}));

export const isAwsBedrock = (model) => AWS_BEDROCK_MODELS.some((entry) => entry.id === model);

export function awsBedrockRoute(model) {
  const info = AWS_BEDROCK_MODELS.find((entry) => entry.id === model);
  return info ? { model: info.raw, label: info.label } : null;
}

const REGION_RE = /\b((?:us|ap|eu|ca|sa|me|af|il)-(?:gov-)?[a-z]+-\d)\b/;

/** Parses Bedrock Bearer API key (`ABSK...`), `AKIA...:SECRET[:SESSION][@region]`, JSON credentials, or env fallback. */
export function parseAwsCredentials(rawKey, defaultRegion = AWS_BEDROCK_REGION) {
  const text = String(rawKey ?? '').trim();
  if (!text) {
    if (process.env.AWS_BEARER_TOKEN_BEDROCK) {
      return { kind: 'bearer', token: process.env.AWS_BEARER_TOKEN_BEDROCK.trim(), region: defaultRegion };
    }
    if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
      return {
        kind: 'sigv4',
        accessKeyId: process.env.AWS_ACCESS_KEY_ID.trim(),
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY.trim(),
        sessionToken: process.env.AWS_SESSION_TOKEN?.trim() || undefined,
        region: process.env.AWS_REGION || defaultRegion,
      };
    }
    return null;
  }
  if (text.startsWith('{')) {
    try {
      const j = JSON.parse(text);
      if (j.token || j.bearerToken || j.apiKey) {
        return { kind: 'bearer', token: String(j.token || j.bearerToken || j.apiKey).trim(), region: j.region || defaultRegion, endpoint: j.baseUrl || j.endpoint };
      }
      if (j.accessKeyId && j.secretAccessKey) {
        return { kind: 'sigv4', accessKeyId: String(j.accessKeyId).trim(), secretAccessKey: String(j.secretAccessKey).trim(), sessionToken: j.sessionToken ? String(j.sessionToken).trim() : undefined, region: j.region || defaultRegion, endpoint: j.baseUrl || j.endpoint };
      }
    } catch {}
  }
  let body = text, explicitRegion = null;
  const atMatch = /^(.*)@([a-z]{2}-[a-z-]+-\d)$/i.exec(body);
  if (atMatch) { body = atMatch[1].trim(); explicitRegion = atMatch[2].toLowerCase(); }

  if (/^(?:AKIA|ASIA)[A-Z0-9]{12,24}[:|,]/i.test(body)) {
    const parts = body.split(/[:|,]/).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      let region = explicitRegion || defaultRegion;
      let sessionToken;
      if (parts.length >= 3) {
        if (REGION_RE.test(parts[parts.length - 1]) && parts[parts.length - 1].length <= 20) {
          region = parts.pop().toLowerCase();
        }
        if (parts.length >= 3) sessionToken = parts.slice(2).join(':');
      }
      return { kind: 'sigv4', accessKeyId: parts[0], secretAccessKey: parts[1], sessionToken, region };
    }
  }

  const cleanBearer = body.replace(/^Bearer\s+/i, '').trim();
  let detectedRegion = explicitRegion;
  if (!detectedRegion && cleanBearer.startsWith('ABSK')) {
    try {
      const decoded = Buffer.from(cleanBearer.slice(4), 'base64').toString('utf8');
      const m = REGION_RE.exec(decoded);
      if (m) detectedRegion = m[1];
    } catch {}
  }
  return { kind: 'bearer', token: cleanBearer, region: detectedRegion || defaultRegion };
}

const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
const encodeRfc3986 = (str) => encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export function signAwsSigV4({ method = 'POST', url, headers = {}, body = '', accessKeyId, secretAccessKey, sessionToken, region, service = 'bedrock', now = new Date() }) {
  const u = new URL(url);
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);
  // AWS SigV4 (non-S3, including Bedrock Runtime): URI-encode the already-encoded request path (%3A -> %253A).
  const canonPath = u.pathname.split('/').map((seg) => encodeRfc3986(seg)).join('/') || '/';
  const queryPairs = [...u.searchParams.entries()]
    .map(([k, v]) => [encodeRfc3986(k), encodeRfc3986(v)])
    .sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
  const canonQuery = queryPairs.map(([k, v]) => `${k}=${v}`).join('&');

  const outHeaders = { ...headers, host: u.host, 'x-amz-date': amzDate, 'x-amz-content-sha256': payloadHash };
  if (sessionToken) outHeaders['x-amz-security-token'] = sessionToken;

  const lowerMap = Object.entries(outHeaders)
    .map(([k, v]) => [k.toLowerCase(), String(v).trim().replace(/\s+/g, ' ')])
    .sort((a, b) => a[0].localeCompare(b[0]));
  const canonicalHeaders = lowerMap.map(([k, v]) => `${k}:${v}\n`).join('');
  const signedHeaders = lowerMap.map(([k]) => k).join(';');

  const canonicalRequest = [method.toUpperCase(), canonPath, canonQuery, canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, dateStamp), region), service), 'aws4_request');
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');

  return {
    ...outHeaders,
    Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

/** Candidate Bedrock model IDs in priority order so regional inference profiles (apac./us./eu.) work seamlessly. */
export function bedrockModelCandidates(rawModel, region = AWS_BEDROCK_REGION) {
  const bare = String(rawModel).replace(/^(?:apac|us|eu|global)\./, '');
  const prefix = region.startsWith('ap-') ? 'apac' : region.startsWith('eu-') ? 'eu' : 'us';
  return [...new Set([`${prefix}.${bare}`, rawModel, bare, `us.${bare}`, `apac.${bare}`])];
}

function imageFormat(mediaType = 'image/png') {
  const sub = String(mediaType).toLowerCase().split('/')[1] || 'png';
  if (sub === 'jpg') return 'jpeg';
  return ['png', 'jpeg', 'gif', 'webp'].includes(sub) ? sub : 'png';
}

function toConverseContent(content) {
  if (typeof content === 'string') return content ? [{ text: content }] : [{ text: ' ' }];
  if (!Array.isArray(content)) return [{ text: String(content ?? ' ') }];
  const out = [];
  for (const part of content) {
    if (!part) continue;
    if (part.type === 'text' && part.text) out.push({ text: part.text });
    else if (part.type === 'image' && part.data) {
      out.push({ image: { format: imageFormat(part.mediaType), source: { bytes: part.data } } });
    } else if (part.type === 'tool_call') {
      out.push({ toolUse: { toolUseId: part.id, name: part.name, input: part.args ?? {} } });
    } else if (part.type === 'tool_result') {
      const text = typeof part.content === 'string'
        ? part.content
        : Array.isArray(part.content)
          ? part.content.map((b) => (b.type === 'text' ? b.text : '[image]')).join('\n')
          : JSON.stringify(part.content ?? '');
      out.push({
        toolResult: {
          toolUseId: part.toolCallId,
          content: [{ text: text || 'OK' }],
          status: part.isError ? 'error' : 'success',
        },
      });
    }
  }
  return out.length ? out : [{ text: ' ' }];
}

export function buildConversePayload({ messages, system, tools = [], maxTokens = 4096, toolChoice }) {
  const sysBlocks = [];
  if (system) sysBlocks.push({ text: String(system) });
  const converseMsgs = [];
  for (const m of messages) {
    if (!m) continue;
    if (m.role === 'system') {
      const t = typeof m.content === 'string' ? m.content : (m.content ?? []).map((p) => p.text || '').join('\n');
      if (t.trim()) sysBlocks.push({ text: t });
      continue;
    }
    const role = m.role === 'assistant' ? 'assistant' : 'user';
    const blocks = toConverseContent(m.content);
    const prev = converseMsgs.at(-1);
    if (prev && prev.role === role) prev.content.push(...blocks);
    else converseMsgs.push({ role, content: blocks });
  }
  if (converseMsgs[0]?.role === 'assistant') converseMsgs.unshift({ role: 'user', content: [{ text: '(continued)' }] });
  if (!converseMsgs.length) converseMsgs.push({ role: 'user', content: [{ text: 'Hello' }] });

  const toolSpecs = (tools ?? []).flatMap((t) => {
    try {
      return [{ toolSpec: { name: t.name, description: t.description || t.name, inputSchema: { json: resolveToolSchema(t) } } }];
    } catch { return []; }
  });

  const payload = {
    messages: converseMsgs,
    inferenceConfig: { maxTokens },
    ...(sysBlocks.length ? { system: sysBlocks } : {}),
  };
  if (toolSpecs.length) {
    payload.toolConfig = {
      tools: toolSpecs,
      ...(toolChoice?.name ? { toolChoice: { tool: { name: toolChoice.name } } } : {}),
    };
  }
  return payload;
}

async function invokeBedrockConverse({ creds, baseUrl, model, payload, signal }) {
  const customUrl = baseUrl || creds.endpoint || process.env.WINTER_BOT_BEDROCK_URL;
  const root = (customUrl && !/amazonaws\.com\/openai\/v1\/?$/i.test(customUrl)
    ? customUrl
    : `https://bedrock-runtime.${creds.region}.amazonaws.com`).replace(/\/+$/, '');

  const candidates = customUrl ? [model, ...bedrockModelCandidates(model, creds.region)] : bedrockModelCandidates(model, creds.region);
  let lastErr;
  for (const candidate of [...new Set(candidates)]) {
    const url = `${root}/model/${encodeURIComponent(candidate)}/converse`;
    const body = JSON.stringify(payload);
    const baseHeaders = { 'Content-Type': 'application/json', Accept: 'application/json' };
    const headers = creds.kind === 'sigv4'
      ? signAwsSigV4({ method: 'POST', url, headers: baseHeaders, body, ...creds })
      : { ...baseHeaders, Authorization: `Bearer ${creds.token}` };

    const res = await fetch(url, { method: 'POST', headers, body, signal });
    const raw = await res.text();
    let parsed = null;
    try { parsed = raw ? JSON.parse(raw) : null; } catch {}
    if (res.ok && parsed) return parsed;

    const errMsg = parsed?.message || parsed?.Message || parsed?.error?.message || raw || `HTTP ${res.status}`;
    lastErr = new Error(`Bedrock ${res.status}: ${errMsg}`);
    const retryableModelErr = res.status === 400 || res.status === 404
      ? /inference profile|model identifier|on-demand throughput|not supported|does not exist|ResourceNotFound/i.test(errMsg)
      : false;
    if (!retryableModelErr) throw lastErr;
  }
  throw lastErr ?? new Error('Amazon Bedrock Converse call failed.');
}

const usageOf = (u = {}) => ({
  inputTokens: u.inputTokens ?? 0,
  cacheRead: u.cacheReadInputTokens ?? 0,
  cacheWrite: u.cacheWriteInputTokens ?? 0,
  outputTokens: u.outputTokens ?? 0,
});

export class AwsBedrockAgent {
  #running = false;
  constructor(options) {
    this.options = options;
    this.messages = [...(options.system ? [{ role: 'system', content: options.system }] : []), ...(options.priorMessages ?? [])];
  }
  getMessages() { return [...this.messages]; }
  setSignal(signal) { this.options = { ...this.options, signal }; }
  prompt(content) {
    if (this.#running) throw new Error('Agent is already running');
    this.#running = true;
    this.messages.push({ role: 'user', content });
    return new AgentStream(this.#run(), () => { this.#running = false; });
  }
  async *#run() {
    const o = this.options;
    const rawKey = await o.apiKey?.();
    const creds = parseAwsCredentials(rawKey);
    if (!creds) throw new Error('AWS Bedrock credentials are not configured.');
    const signal = o.signal;
    const maxTurns = o.maxTurns ?? 16;
    let totalTurns = 0;
    const totalUsage = { inputTokens: 0, cacheRead: 0, cacheWrite: 0, outputTokens: 0 };
    let lastAssistant = { role: 'assistant', content: [] };

    for (let turn = 1; turn <= maxTurns; turn++) {
      if (signal?.aborted) break;
      const contextMsgs = o.transformContext ? await o.transformContext(this.messages, {}) : this.messages;
      const payload = buildConversePayload({
        messages: contextMsgs,
        system: contextMsgs.some((m) => m.role === 'system') ? undefined : o.system,
        tools: o.tools ?? [],
        maxTokens: 4096,
        toolChoice: turn === 1 ? o.toolChoice : undefined,
      });
      const response = await invokeBedrockConverse({
        creds,
        baseUrl: o.baseUrl,
        model: o.rawModel || o.model,
        payload,
        signal,
      });
      totalTurns = turn;
      const usage = usageOf(response.usage);
      totalUsage.inputTokens += usage.inputTokens;
      totalUsage.cacheRead += usage.cacheRead;
      totalUsage.cacheWrite += usage.cacheWrite;
      totalUsage.outputTokens += usage.outputTokens;

      const blocks = response?.output?.message?.content ?? [];
      const assistantContent = [];
      const toolUses = [];

      for (const b of blocks) {
        if (typeof b.text === 'string' && b.text.length) {
          assistantContent.push({ type: 'text', text: b.text });
          yield { type: 'text_delta', text: b.text };
        } else if (b.reasoningContent?.reasoningText?.text) {
          yield { type: 'thinking_delta', text: b.reasoningContent.reasoningText.text };
        } else if (b.toolUse) {
          const call = {
            id: b.toolUse.toolUseId || `bedrock-tool-${turn}-${toolUses.length + 1}`,
            name: b.toolUse.name,
            args: b.toolUse.input && typeof b.toolUse.input === 'object' ? b.toolUse.input : {},
          };
          toolUses.push(call);
          assistantContent.push({ type: 'tool_call', ...call });
        }
      }

      lastAssistant = { role: 'assistant', content: assistantContent };
      if (assistantContent.length) this.messages.push(lastAssistant);

      const stopReason = toolUses.length || response.stopReason === 'tool_use' ? 'tool_use' : 'end_turn';
      yield { type: 'turn_end', turn, usage, stopReason };

      if (!toolUses.length) break;

      const pendingEvents = [];
      const bridge = createToolBridge({
        tools: o.tools ?? [],
        signal,
        onEvent: (ev) => pendingEvents.push(ev),
      });
      const toolResults = [];
      for (const call of toolUses) {
        if (signal?.aborted) break;
        const startEv = { type: 'tool_call_start', toolCallId: call.id, name: call.name, args: call.args };
        yield startEv;
        pendingEvents.length = 0;
        const reply = await bridge.callTool(call.name, call.args, call.id, signal ?? new AbortController().signal);
        for (const ev of pendingEvents) {
          if (ev.type !== 'tool_call_start') yield ev;
        }
        toolResults.push({ ...reply, name: call.name });
      }
      if (toolResults.length) this.messages.push({ role: 'tool', content: toolResults });
    }

    yield { type: 'agent_done', totalTurns, totalUsage };
    return { message: lastAssistant, totalTurns, totalUsage };
  }
}

export async function checkAwsBedrock(key, rawModel = NOVA_LITE, baseUrl = undefined) {
  const signal = AbortSignal.timeout(25_000);
  const agent = new AwsBedrockAgent({
    rawModel,
    baseUrl,
    apiKey: () => key,
    signal,
    tools: [],
    maxTurns: 1,
    system: 'Connection check. Reply with OK.',
  });
  let reply = '';
  for await (const ev of agentEvents(agent.prompt('Reply with OK.'))) {
    if (ev.type === 'error') throw ev.error;
    if (ev.type === 'text_delta') reply += ev.text;
  }
  if (!reply.trim()) throw new Error('AWS Bedrock returned an empty verification response.');
}

export function awsBedrockProblem(error) {
  const msg = String(error?.message ?? error);
  if (/AccessDenied|not authorized to perform: bedrock:InvokeModel|explicit deny/i.test(msg)) {
    return 'AWS IAM denied bedrock:InvokeModel or model access is not enabled in this region.';
  }
  if (/\b(?:401|403)\b|unauthori[sz]ed|invalid.*key|signature|security token|UnrecognizedClientException|InvalidSignatureException/i.test(msg)) {
    return 'AWS Bedrock rejected the credentials. Enter a valid Bedrock API key (ABSK…) or ACCESS_KEY:SECRET_KEY@region.';
  }
  if (/\b429\b|throttl|quota|limit/i.test(msg)) {
    return 'AWS Bedrock throttled the request. Wait a moment or switch to Nova Lite.';
  }
  if (/timed? ?out|fetch failed|network|ECONN|ENOTFOUND/i.test(msg)) {
    return 'Could not reach AWS Bedrock endpoint. Check your internet or region URL.';
  }
  return 'Could not verify AWS Bedrock credentials. Check your Bedrock key and try again.';
}

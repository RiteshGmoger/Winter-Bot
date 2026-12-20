import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ggAi = import.meta.resolve('@kenkaiiii/gg-ai');
const { version } = JSON.parse(await readFile(new URL('../package.json', ggAi), 'utf8'));
if (version !== '5.109.0') throw new Error(`Review the Responses build adapter for gg-ai ${version}.`);
const ggCore = import.meta.resolve('@kenkaiiii/gg-core');
const core = JSON.parse(await readFile(new URL('../package.json', ggCore), 'utf8'));
if (core.version !== '5.109.0') throw new Error(`Review the Responses build adapter for gg-core ${core.version}.`);

function replaceOnce(contents, before, after, label) {
  if (contents.split(before).length !== 2) throw new Error(`Unexpected ${label} source.`);
  return contents.replace(before, after);
}

// gg-ai does not export its Responses adapter. Keep this compatibility change
// pinned to the bundled dependency until its public API supports custom URLs.
const responses = {
  name: 'local-responses',
  setup({ onLoad }) {
    onLoad({ filter: /[\\/]@kenkaiiii[\\/]gg-core[\\/]dist[\\/]index\.js$/ }, async ({ path }) => {
      let contents = await readFile(path, 'utf8');
      contents = replaceOnce(contents, '    Accept: "application/json"\n  };\n}\nasync function fetchJson',
        '    Accept: "application/json",\n    ...(endpoint.responses ? endpoint.headers : {})\n  };\n}\nasync function fetchJson', 'gg-core model discovery headers');
      contents = replaceOnce(contents, '      method,\n      signal: controller.signal,\n      headers: body ?',
        '      method,\n      signal: controller.signal,\n      ...(endpoint.responses ? { redirect: "error" } : {}),\n      headers: body ?', 'gg-core model discovery request');
      return { contents, resolveDir: dirname(path) };
    });
    onLoad({ filter: /[\\/]@kenkaiiii[\\/]gg-ai[\\/]dist[\\/]index\.js$/ }, async ({ path }) => {
      let contents = await readFile(path, 'utf8');
      const replace = (before, after, label) => {
        contents = replaceOnce(contents, before, after, `gg-ai ${label}`);
      };
      replace(`  stream: (options) => streamOpenAI({
    ...options,
    baseUrl: requireLocalBaseUrl(options.baseUrl),
    model: localWireModelId(options.model),
    webSearch: false
  }),`, `  stream: (options) => {
    const wire = {
      ...options,
      baseUrl: requireLocalBaseUrl(options.baseUrl),
      model: localWireModelId(options.model),
      webSearch: false
    };
    if (wire.providerOptions?.paiResponses !== true) return streamOpenAI(wire);
    const { paiResponses, ...providerOptions } = wire.providerOptions;
    return streamOpenAIResponses({ ...wire, providerOptions, accountId: undefined });
  },`, 'local provider');
      replace('  const deferredPlan = !plan && supportsResponsesToolSearch(options.model)',
        '  const deferredPlan = options.provider !== "local" && !plan && supportsResponsesToolSearch(options.model)', 'tool search');
      replace('  const json = JSON.stringify(mergeProviderOptions(body, options.providerOptions));\n  providerDiag("openai_responses_request_body"',
        `  if (options.provider === "local") {
    Object.assign(headers, options.defaultHeaders);
    if (!localBearerKey(options.apiKey)) delete headers.Authorization;
    if (options.maxTokens) body.max_output_tokens = options.maxTokens;
  }
  const json = JSON.stringify(mergeProviderOptions(body, options.providerOptions));
  providerDiag("openai_responses_request_body"`, 'Responses body');
      replace('  const response = await providerFetch(url, {\n    method: "POST",\n    headers,\n    body: json,',
        `  const fetchResponse = options.provider === "local" && options.onTransportActivity
    ? withBodyActivity(providerFetch, options.onTransportActivity) : providerFetch;
  const response = await fetchResponse(url, {
    method: "POST",
    headers,
    ...(options.provider === "local" ? { redirect: "error" } : {}),
    body: json,`, 'Responses transport');
      replace('    const message = parsed.message ?? `OpenAI returned HTTP ${response.status}.`;',
        `    const message = options.provider === "local"
      ? redactText(parsed.message ?? \`Server returned HTTP \${response.status}.\`, { secrets: [options.apiKey ?? ""] })
      : parsed.message ?? \`OpenAI returned HTTP \${response.status}.\`;`, 'Responses error');
      replace(`      if (thinkingParts) {
        assistantMsg[reasoningField] = thinkingParts;
      }`, `      if (thinkingParts && !(options?.provider === "deepseek" && !options?.thinking)) {
        assistantMsg[reasoningField] = thinkingParts;
      }`, 'DeepSeek non-thinking history');
      replace(`    } else if (!isGlmAlwaysThinking) {
      params.thinking = { type: "disabled" };
    }`, `    } else if (!isGlmAlwaysThinking && !(options.provider === "deepseek" && options.model === "deepseek-chat")) {
      params.thinking = { type: "disabled" };
    }`, 'DeepSeek chat wire params');
      return { contents, resolveDir: dirname(path) };
    });
  },
};

export const bundle = (entryPoints, output) => build({
  entryPoints,
  ...output,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['@huggingface/transformers', 'ogg-opus-decoder',
    '@mozilla/readability', 'turndown', 'turndown-plugin-gfm', 'unpdf'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  plugins: [responses],
  logLevel: 'warning',
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await bundle(['sidekick.mjs', 'agentrun.mjs'], { outdir: 'dist', outExtension: { '.js': '.mjs' } });
}

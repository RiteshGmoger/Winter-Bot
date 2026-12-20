// DeepSeek models and fast-turn helpers: registers the live api.deepseek.com model ids (deepseek-chat,
// deepseek-reasoner) alongside gg-core's V4 entries so any DeepSeek key works immediately at full speed.
import { getModel, registerRuntimeModels } from '@kenkaiiii/gg-core';

export const DEEPSEEK_CHAT = 'deepseek-chat';
export const DEEPSEEK_REASONER = 'deepseek-reasoner';

export const DEEPSEEK_RUNTIME_MODELS = [
  {
    id: DEEPSEEK_CHAT,
    name: 'DeepSeek Chat',
    provider: 'deepseek',
    contextWindow: 128_000,
    maxOutputTokens: 8192,
    supportsThinking: false,
    supportsImages: false,
    supportsVideo: false,
    costTier: 'low',
    authStorageKeys: ['deepseek'],
  },
  {
    id: DEEPSEEK_REASONER,
    name: 'DeepSeek Reasoner',
    provider: 'deepseek',
    contextWindow: 128_000,
    maxOutputTokens: 65_536,
    supportsThinking: true,
    supportsImages: false,
    supportsVideo: false,
    costTier: 'medium',
    maxThinkingLevel: 'max',
    authStorageKeys: ['deepseek'],
  },
];

export function registerDeepSeekModels() {
  const missing = DEEPSEEK_RUNTIME_MODELS.filter((m) => !getModel(m.id));
  if (missing.length) registerRuntimeModels(missing);
}

/** Quick conversational turns skip Chain-of-Thought on DeepSeek when Effort is left on Automatic (''). */
export function canSkipDeepSeekThinking(provider, model, effortSetting = '') {
  if (effortSetting) return false;
  if (provider !== 'deepseek' && !/deepseek/i.test(String(model ?? ''))) return false;
  if (model === DEEPSEEK_REASONER || /reasoner|-r1\b/i.test(String(model ?? ''))) return false;
  return true;
}

/** Live api.deepseek.com equivalent when an account rejects a V4 model id with "Model Not Exist". */
export function deepseekFallbackModel(model) {
  if (model === 'deepseek-v4-pro') return DEEPSEEK_REASONER;
  if (model === 'deepseek-flash') return DEEPSEEK_CHAT;
  return null;
}

registerDeepSeekModels();

// OpenRouter (OpenAI-compatible). Every AI slot is an OpenRouter key: OpenRouter 1 is the main one,
// OpenRouter 2, 3... are backups. The default model 'openrouter/free' picks one of the free models.
// Keys: https://openrouter.ai/keys
import { createOpenAiCompatible } from './openaiCompat.js';

/** @param slot { n, key, model, visionModel } from config.ai.openRouters */
export const createOpenRouter = (ai, slot) => createOpenAiCompatible({
  name: `OpenRouter ${slot.n}`, key: slot.key, model: slot.model, visionModel: slot.visionModel,
  baseUrl: ai.openRouterBaseUrl, maxTokens: ai.openRouterMaxTokens,
  headers: { 'HTTP-Referer': ai.openRouterReferer, 'X-Title': 'Edgeline' },
});

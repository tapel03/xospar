// Shared client for providers that speak the OpenAI chat-completions format
// (OpenRouter). Each slot only supplies its URL, key, model and extras.
import { fetchJson } from '../../../../libs/http/index.js';

export function createOpenAiCompatible({ name, key, baseUrl, model, visionModel = '', maxTokens, tokenField = 'max_tokens', headers = {}, extraBody = {}, timeoutMs = 30000 }) {
  return {
    name,
    enabled: Boolean(key && model),
    /**
     * @param input.messages  { role, text } or { role, parts } (parts = OpenAI content parts: text, image_url, file)
     * @param input.plugins   OpenRouter plugins, e.g. the PDF file-parser
     * @param input.vision    true when the message has photos: use the vision model if one is set
     */
    async chat({ system, messages, plugins, vision, timeoutMs: callTimeoutMs }) {
      const data = await fetchJson(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        provider: name, timeoutMs: callTimeoutMs || timeoutMs, method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, ...headers },
        body: JSON.stringify({
          model: vision && visionModel ? visionModel : model,
          ...(maxTokens ? { [tokenField]: maxTokens } : {}),
          ...extraBody,
          ...(plugins?.length ? { plugins } : {}),
          messages: [{ role: 'system', content: system }, ...messages.map((m) => ({ role: m.role, content: m.parts || m.text }))],
        }),
      });
      return data?.choices?.[0]?.message?.content ?? '';
    },
  };
}

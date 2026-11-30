import { http } from '../../services/http/client';

/**
 * The AI keys (OpenRouter 1, 2...) and models live on the server.
 * @param {{ messages: {role:'user'|'assistant', text:string}[], persona?: 'market'|'asset'|'mentor', context?: {symbol?: string}, attachments?: {name:string, mime:string, data:string}[] }} req
 * attachments (photos, PDFs, Word, text) belong to the LAST user message; data is base64.
 * @returns {Promise<{ reply: string, provider: string, remaining: number }>}
 */
export const aiApi = {
  // Reading files takes longer, so the caller can pass a longer timeout.
  chat: (req, opts) => http.post('/v1/ai/chat', req, { timeoutMs: 35000, ...(opts || {}) }),
  /** { providers: ['OpenRouter 1', 'OpenRouter 2', ...] } in fallback order; empty when no key is set on the server. */
  status: () => http.get('/v1/ai/status'),
  /**
   * Voice typing. audio is the recording as base64, mime its type ("audio/mp4" from a phone, "audio/webm" from a browser).
   * @returns {Promise<{ text: string }>} the spoken words (empty when nothing was heard)
   */
  transcribe: (req) => http.post('/v1/ai/transcribe', req, { timeoutMs: 45000 }),
};
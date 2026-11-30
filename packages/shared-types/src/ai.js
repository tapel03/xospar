/**
 * @typedef {'market'|'asset'|'mentor'} AiPersona
 * @typedef {{ role: 'user'|'assistant', text: string }} AiMessage
 * @typedef {{ name: string, mime: string, data: string }} AiAttachment   data = base64 (a data: URL prefix is tolerated)
 * @typedef {{ messages: AiMessage[], persona?: AiPersona, context?: { symbol?: string }, attachments?: AiAttachment[] }} AiChatRequest
 * @typedef {{ reply: string, provider: string, remaining: number }} AiChatResponse
 */
export const AI_PERSONAS = ['market', 'asset', 'mentor'];
export const AI_MAX_MESSAGES = 20;
export const AI_MAX_CHARS = 4000;

// Attachments (photos, PDFs, Word, text). They ride on the LAST user message, as base64 in the JSON body.
export const AI_MAX_ATTACHMENTS = 5;
export const AI_MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024;        // per file, before base64
export const AI_MAX_TOTAL_ATTACHMENT_BYTES = 15 * 1024 * 1024;  // all files of one message
export const AI_MAX_BODY_BYTES = 24 * 1024 * 1024;              // request limit for /v1/ai/chat only (base64 is ~33% bigger)
export const AI_MAX_FILE_TEXT_CHARS = 20000;                    // text pulled out of one txt/csv/docx file
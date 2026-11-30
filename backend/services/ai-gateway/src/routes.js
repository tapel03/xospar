import { validateChatRequest, checkReply, AiRequestError } from './safety.js';
import { systemPromptFor } from './prompts/index.js';
import { aiCache, aiCacheKey, AI_CACHE_SECONDS } from './cache.js';
import { appMentor } from './prompts/appMentor.js';
import { buildAppContext, userFromRequest } from './appContext.js';
import { splitActions } from './actions.js';
import { prepareAttachments, attachToLastMessage } from './attachments.js';
import { AI_MAX_BODY_BYTES } from '@edgeline/shared-types';
import { createQuota } from './quota.js';
import { prepareAudio, transcribe, VoiceError, VOICE_BODY_BYTES } from './transcribe.js';

export function aiRoutes(app, { router, quota, db, bus, providers, calendarSource, logger, config }) {
  // Only this route accepts a large body (photos and documents arrive as base64). Every other route keeps Fastify's 1 MB.
  app.post('/v1/ai/chat', { bodyLimit: AI_MAX_BODY_BYTES }, async (req, reply) => {
    let input, files;
    try { input = validateChatRequest(req.body); files = await prepareAttachments(req.body.attachments); } catch (err) {
      if (err instanceof AiRequestError) return reply.code(err.status).send({ error: err.code, message: err.message });
      throw err;
    }
    // The mentor chat asks to use the app's data. That needs a signed-in user, and is never cached:
    // the answer is personal and the prices move.
    const useAppData = req.body.useAppData === true && input.persona === 'mentor';
    const user = useAppData ? userFromRequest(db, req) : null;
    if (useAppData && !user) return reply.code(401).send({ error: 'unauthorized', message: 'Sign-in required' });

    const key = useAppData || files ? null : aiCacheKey(input.persona, input.context, input.messages);
    const cached = key ? aiCache.get(key) : undefined;
    if (cached) return { ...cached, cached: true };

    const remaining = quota.consume(req.ip);
    if (remaining < 0) return reply.code(429).send({ error: 'quota_exceeded', message: 'Daily AI message limit reached' });

    try {
      const system = useAppData
        ? appMentor(await buildAppContext({ db, userId: user.id, bus, providers, calendarSource, logger, text: input.messages.slice(-3).map((m) => m.text).join(' ') }))
        : systemPromptFor(input.persona, input.context);
      const { reply: text, provider } = await router.chat({
        system,
        messages: attachToLastMessage(input.messages, files),
        ...(files ? {
          vision: files.hasImages,
          timeoutMs: 60000,   // reading files takes longer than a plain question
          plugins: files.hasPdf ? [{ id: 'file-parser', pdf: { engine: config?.ai?.pdfEngine || 'pdf-text' } }] : undefined,
        } : {}),
      });
      const parts = useAppData ? splitActions(text) : { text };
      const body = { reply: parts.actions?.length && !parts.text ? 'Here you go.' : checkReply(parts.text), actions: parts.actions, provider, remaining };
      if (key) aiCache.set(key, { reply: body.reply, provider, remaining }, AI_CACHE_SECONDS);
      return body;
    } catch (err) {
      quota.refund(req.ip);   // a failed call shouldn't cost the user a message
      logger?.warn(`ai chat: ${err.message}`);
      return reply.code(err.status || 502).send({ error: err.code || 'ai_error', message: err.message });
    }
  });

  // Voice typing: a short recording (base64) in, the spoken words out. Only this route accepts a body this large besides chat.
  const voiceQuota = createQuota({ dailyLimit: config?.groq?.dailyQuota ?? 100 });
  const voiceFail = (reply, err) => reply.code(err.status).send({ error: err.code, message: err.message });
  app.post('/v1/ai/transcribe', { bodyLimit: VOICE_BODY_BYTES }, async (req, reply) => {
    if (!config?.groq?.key) return voiceFail(reply, new VoiceError(424, 'voice_not_configured', 'Voice typing is not set up on the server yet.'));
    let audio;
    try { audio = prepareAudio(req.body); } catch (err) { if (err instanceof VoiceError) return voiceFail(reply, err); throw err; }
    if (voiceQuota.consume(req.ip) < 0) return voiceFail(reply, new VoiceError(429, 'quota_exceeded', 'Daily voice typing limit reached'));
    try {
      return { text: await transcribe(config, audio) };
    } catch (err) {
      voiceQuota.refund(req.ip);   // a failed recording shouldn't cost the user one
      logger?.warn(`voice: ${err.message}`);
      return voiceFail(reply, err instanceof VoiceError ? err : new VoiceError(502, 'voice_failed', 'Could not transcribe that recording.'));
    }
  });

  app.get('/v1/ai/status', async () => ({ providers: router.available(), detail: router.status?.() }));
}
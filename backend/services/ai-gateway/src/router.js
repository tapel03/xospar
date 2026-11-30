// AI routing: OpenRouter only, with numbered backups.
//
// OpenRouter 1 (OPENROUTER_API_KEY_1) answers first. If it fails, times out or returns nothing,
// OpenRouter 2 answers the same message, then 3, and so on.
//
// When a slot says it is out of tokens or credit (HTTP 429 / 402) or rejects the key (401 / 403),
// it is "benched" for a while so later messages go straight to the backup instead of waiting on a
// slot that will only fail again. It is tried again once the bench time is over.
import { createOpenRouter } from './providers/openrouter.js';

/** How long to skip a provider after this error, in ms. 0 = don't skip (a one-off failure). */
export function benchFor(err, { quotaCooldownMs = 10 * 60_000, authCooldownMs = 60 * 60_000 } = {}) {
  const s = err?.status;
  if (s === 429 || s === 402) return quotaCooldownMs;   // out of tokens / credit / rate limited
  if (s === 401 || s === 403) return authCooldownMs;    // bad or revoked key
  return 0;
}

export function buildProviders(aiConfig) {
  return (aiConfig.openRouters || []).map((slot) => createOpenRouter(aiConfig, slot));
}

export function createAiRouter(aiConfig, overrides, { logger, now = () => Date.now() } = {}) {
  const providers = overrides || buildProviders(aiConfig);
  const benchedUntil = new Map();
  const cooldowns = { quotaCooldownMs: aiConfig?.quotaCooldownMs, authCooldownMs: aiConfig?.authCooldownMs };
  const clean = Object.fromEntries(Object.entries(cooldowns).filter(([, v]) => Number.isFinite(v)));

  const isBenched = (p) => (benchedUntil.get(p.name) || 0) > now();

  return {
    available: () => providers.filter((p) => p.enabled).map((p) => p.name),
    status: () => providers.filter((p) => p.enabled).map((p) => ({
      name: p.name,
      benchedUntil: isBenched(p) ? new Date(benchedUntil.get(p.name)).toISOString() : null,
    })),
    async chat(input) {
      const usable = providers.filter((p) => p.enabled);
      if (!usable.length) { const e = new Error('No OpenRouter key is configured on the server'); e.code = 'ai_unconfigured'; e.status = 503; throw e; }
      // Providers on the bench go to the back of the queue rather than being dropped: if every
      // provider is benched we still try them all before giving up.
      const queue = [...usable.filter((p) => !isBenched(p)), ...usable.filter(isBenched)];
      const errors = [];
      for (const p of queue) {
        try {
          const reply = await p.chat(input);
          if (typeof reply !== 'string' || !reply.trim()) throw Object.assign(new Error(`${p.name} returned an empty reply`), { status: 0 });
          benchedUntil.delete(p.name);
          if (errors.length) logger?.info?.(`ai: answered by ${p.name} after ${errors.map((e) => e.provider).join(', ')} failed`);
          return { reply, provider: p.name };
        } catch (err) {
          errors.push({ provider: p.name, message: err.message });
          const ms = benchFor(err, clean);
          if (ms) { benchedUntil.set(p.name, now() + ms); logger?.warn?.(`ai: ${p.name} benched for ${Math.round(ms / 60000)} min (${err.message})`); }
          else logger?.warn?.(`ai: ${p.name} failed (${err.message}), trying the next provider`);
        }
      }
      const e = new Error(`All OpenRouter keys failed: ${errors.map((x) => x.message).join('; ')}`);
      e.code = 'ai_upstream'; e.status = 502; throw e;
    },
  };
}

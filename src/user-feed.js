/** Public username discovery shared by Now Boarding and the OBS Live Link.
 * Each source keeps its own last-good cache. Partial failures must never prove
 * that a train disappeared or allow saved per-train settings to be removed.
 *
 * A definitive "no such profile" is handled per source. Trainly's 404 means the
 * profile is unknown or private, so it clears that source's cache: a private
 * profile must not come back from storage. RaidPal's 204 does not: its API is
 * undocumented, and a streamer with a dozen trains must never be told they have
 * none because one read went odd. A RaidPal 204 over a cached list serves that
 * list marked `stale: 'notfound'`, which is never a Verified read.
 */
import { RAIDPAL, TRAINLY } from './sources/index.js';
import { retry } from './backoff.js';

export const USER_SOURCES = [RAIDPAL, TRAINLY];

export function sourceUserCacheKey(prefix, login, source = RAIDPAL) {
  // The RaidPal key is deliberately unchanged for existing installations.
  return prefix + (source.key === 'raidpal' ? '' : `${source.key}.`) + login.trim().toLowerCase();
}

function readEntry(storage, key) {
  try {
    const entry = JSON.parse(storage.getItem(key));
    return entry && Object.hasOwn(entry, 'payload') ? entry : null;
  } catch { return null; }
}

function writeEntry(storage, key, payload, savedAt) {
  try { storage.setItem(key, JSON.stringify({ payload, savedAt })); } catch { /* storage is optional */ }
}

/** Bound the whole read, including the response body; an unavailable service
 * must not hold the other service's trains behind an indefinite spinner. */
async function fetchUser(source, login, { fetchImpl, timeoutMs, setTimer, clearTimer }) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      (async () => {
        const payload = await source.fetchUserPayload(login, (url) => fetchImpl(url, { signal: controller.signal }));
        const user = payload == null ? null : source.normalizeUser(payload);
        return { payload, user };
      })(),
      new Promise((_, reject) => {
        timer = setTimer(() => {
          controller.abort();
          reject(new Error(`${source.label} took too long to respond.`));
        }, timeoutMs);
      }),
    ]);
  } finally { clearTimer(timer); }
}

async function loadOne(login, source, deps) {
  const { storage, prefix, clock, freshMs, force, retryOptions } = deps;
  const key = sourceUserCacheKey(prefix, login, source);
  const cached = readEntry(storage, key);
  const fromCache = () => ({
    user: cached.payload == null ? null : source.normalizeUser(cached.payload),
    fromCache: true,
  });
  if (!force && cached && clock() - cached.savedAt < freshMs) {
    try { return { ...fromCache(), source }; } catch { /* re-fetch corrupt caches */ }
  }
  try {
    const result = await retry(() => fetchUser(source, login, deps), retryOptions);
    if (result.payload == null && !source.clearsUserCacheOnAbsence && cached?.payload != null) {
      // RaidPal said "no such login" over a list we hold: keep it and say so.
      try { return { ...fromCache(), source, stale: 'notfound' }; } catch { /* invalid cached payload */ }
    }
    if (result.payload != null || source.clearsUserCacheOnAbsence) writeEntry(storage, key, result.payload, clock());
    return { user: result.user, source, fromCache: false };
  } catch (error) {
    if (cached) {
      try { return { ...fromCache(), source, error }; } catch { /* invalid cached payload */ }
    }
    return { source, user: null, fromCache: false, error };
  }
}

/**
 * Look a login up on every source and merge what they return.
 *
 * Returns `{ user, error?, failedSources, allFailed, stale?, notFound, fromCache }`.
 * `error` is set when any source failed (the message is English, for logs);
 * `failedSources` names those sources' labels so a UI can say it in its own
 * language. `notFound` is true only when every source answered "no profile".
 */
export async function loadUserFeeds(login, {
  fetchImpl = globalThis.fetch.bind(globalThis), storage, prefix,
  clock = Date.now, freshMs = 0, force = false, sources = USER_SOURCES,
  requestTimeoutMs = 8000, retryOptions = { attempts: 1 },
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id),
}) {
  const key = login.trim().toLowerCase();
  const results = await Promise.all(sources.map((source) => loadOne(key, source, {
    fetchImpl, storage, prefix, clock, freshMs, force, retryOptions,
    timeoutMs: requestTimeoutMs, setTimer, clearTimer,
  })));
  const available = results.filter((r) => r.user);
  const failures = results.filter((r) => r.error);
  const error = failures.length
    ? new Error(`Could not refresh ${failures.map((r) => r.source.label).join(' and ')}; showing saved trains where available.`)
    : undefined;
  const events = new Map();
  for (const { user, source } of available) {
    for (const event of user.events) events.set(event.slug, { ...event, source: source.key, id: event.id ?? event.slug });
  }
  const first = available[0]?.user;
  const stale = results.some((r) => r.stale === 'notfound') ? 'notfound' : undefined;
  return {
    user: first ? {
      ...first,
      timezone: available.find((r) => r.user.timezone)?.user.timezone ?? null,
      events: [...events.values()].sort((a, b) => a.starttime - b.starttime),
    } : null,
    error,
    failedSources: failures.map((r) => r.source.label),
    allFailed: failures.length === results.length,
    ...(stale ? { stale } : {}),
    notFound: !first && !error,
    fromCache: results.some((r) => r.fromCache),
  };
}

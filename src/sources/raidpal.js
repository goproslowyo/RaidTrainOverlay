/**
 * RaidPal source: owns all RaidPal I/O — the event fetch every source has, and
 * its user/profile fetch (My Raid Trains, Live Link). Reading
 * an event payload is shared with any source that speaks the same shape, so it
 * lives in event-wire. The single fetch lives here — the proxy swap point.
 */
import { normalizeEvent, normalizeUser } from './event-wire.js';

export { normalizeEvent, normalizeUser };

const API_BASE = 'https://api.raidpal.com/rest/event/';
const USER_API_BASE = 'https://api.raidpal.com/rest/user/';

/**
 * The single isolated fetch: if RaidPal's CORS posture ever
 * changes, a proxy swaps in here and nowhere else. Returns the raw wire
 * payload — exported so event-feed can cache exactly what the API returned,
 * then normalize on read.
 */
export async function fetchEventPayload(slug, fetchImpl = globalThis.fetch.bind(globalThis)) {
  const response = await fetchImpl(API_BASE + encodeURIComponent(slug));
  if (!response.ok) {
    throw new Error(`RaidPal API responded ${response.status} for event "${slug}"`);
  }
  return response.json();
}

/** Load an Event by slug. Throws on network error, non-ok status, or unknown slug. */
export async function loadEvent(slug, { fetchImpl = globalThis.fetch.bind(globalThis) } = {}) {
  return normalizeEvent(await fetchEventPayload(slug, fetchImpl));
}

/** A short, safe hint at what came back instead of a profile — for the log, not the UI. */
function describeBody(body) {
  const head = body.trim().slice(0, 120).replace(/\s+/g, ' ');
  if (/^<(?:!doctype|html)/i.test(head)) return `an HTML page: ${head}`;
  return `${body.length} characters starting: ${head}`;
}

/**
 * Fetch a user's raw wire payload (profile + joined/organised Events), or null
 * when RaidPal doesn't know the login.
 *
 * Three outcomes, and keeping them apart is the whole point (#49):
 *
 * - **`{ user: … }`** → the answer.
 * - **Nothing at all** → "no such login". The live API answers unknown *and*
 *   malformed logins with `204 No Content` and an empty body — not 404, not
 *   JSON (probed 2026-08-06, `docs/research/raidpal-user-endpoint-edge-cases.md`).
 *   An empty body on a **200** is read the same way, deliberately: the API is
 *   undocumented and unversioned, and this outcome should not hinge on which
 *   status code it picks for "nobody here".
 * - **Something we cannot read** → a **failed** read, so it throws. A body that
 *   will not parse, or parses without a `user`, means RaidPal answered but not
 *   with a profile — a Cloudflare backend-down page (observed), a truncated
 *   response, a captive portal. It used to be folded into "not found", which
 *   told a streamer with 13 trains that they had no RaidPal profile and, worse,
 *   quietly withheld the **Verified read** that #39's pruning and #41's Cleanup
 *   both require. Throwing puts it on #47's retry curve and, if that does not
 *   help, on the honest "RaidPal didn't answer just now" path.
 *
 * The message stays plain because it reaches the Configurator's error card;
 * the technical detail rides on `error.detail` for logs.
 */
export async function fetchUserPayload(login, fetchImpl = globalThis.fetch.bind(globalThis)) {
  const response = await fetchImpl(USER_API_BASE + encodeURIComponent(login));
  if (!response.ok) {
    throw new Error(`RaidPal API responded ${response.status} for user "${login}"`);
  }
  if (response.status === 204) return null;
  const body = await response.text();
  if (body.trim() === '') return null;
  const unreadable = (detail) => {
    const error = new Error('RaidPal answered with something we could not read.');
    error.detail = `user "${login}": ${detail}`;
    return error;
  };
  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    throw unreadable(describeBody(body));
  }
  if (!payload?.user) throw unreadable(`parsed, but carried no "user" — ${describeBody(body)}`);
  return payload;
}

/** Load a user by Twitch login. Null for an unknown login; throws on failed reads. */
export async function loadUser(login, { fetchImpl = globalThis.fetch.bind(globalThis) } = {}) {
  const payload = await fetchUserPayload(login, fetchImpl);
  return payload == null ? null : normalizeUser(payload);
}

/** A RaidPal slug: lowercase/digit start, then lowercase/digit/hyphen. */
const SLUG = /^[a-z0-9][a-z0-9-]*$/i;

/**
 * User input → event slug, or null. A pasted RaidPal URL is handled by
 * anchoring on the last `event/` marker (covers `/event/<slug>`,
 * `/<locale>/event/<slug>`, www/no-www, with/without protocol, the API URL
 * form, trailing slashes, `?query`, and `#fragment`); the captured segment is
 * then validated against the slug grammar. Without the marker the whole input
 * is treated as a bare slug. The slug is returned verbatim (RaidPal slugs are
 * lowercase; a bad one surfaces as an API 404 — fail visibly at fetch).
 */
export function extractSlug(input) {
  const trimmed = (input ?? '').trim();
  if (trimmed === '') return null;
  const markerIdx = trimmed.toLowerCase().lastIndexOf('event/');
  const candidate = markerIdx === -1
    ? trimmed
    : trimmed.slice(markerIdx + 'event/'.length).split(/[/?#]/)[0];
  return SLUG.test(candidate) ? candidate : null;
}

/**
 * RaidPal as an event source (see sources/index.js). `event=` and the
 * unprefixed cache keys predate the registry and ship inside OBS browser
 * sources and streamers' localStorage, so they stay exactly as they were.
 */
export const RAIDPAL = {
  key: 'raidpal',
  param: 'event',
  label: 'RaidPal',
  cachePrefix: 'raidtrainoverlay.cache.v2.',
  fetchEventPayload,
  normalizeEvent,
  fetchUserPayload,
  normalizeUser,
  extractId: extractSlug,
  linkFor: (slug) => `https://raidpal.com/event/${encodeURIComponent(slug)}`,
};

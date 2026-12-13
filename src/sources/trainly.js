/**
 * Trainly source: Trainly's read-only overlay feed (trainlybynbhd.com). Trainly
 * re-shapes a train as RaidPal's event payload by agreement, so event-wire
 * reads it; this module owns the fetch and the one thing Trainly adds that the
 * shared reader does not know — `trainly_slot`, the booked slot each row was
 * split from. No sign-in; CORS `*`; 120 requests a minute per IP.
 */
import { normalizeEvent, normalizeUser } from './event-wire.js';

const API_BASE = 'https://www.trainlybynbhd.com/api/v1/public/overlay/event/';
const USER_API_BASE = 'https://www.trainlybynbhd.com/api/v1/public/overlay/user/';

/** Public profiles only. A private/unknown profile is a definitive absence. */
export async function fetchTrainlyUserPayload(login, fetchImpl = globalThis.fetch.bind(globalThis)) {
  const response = await fetchImpl(USER_API_BASE + encodeURIComponent(login.trim().toLowerCase()));
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Trainly could not refresh your trains (HTTP ${response.status}).`);
  const payload = await response.json();
  // A malformed response is a failed read, never evidence to prune settings.
  if (!payload?.user || !Array.isArray(payload.user.events) || !Array.isArray(payload.user.events_joined)) {
    throw new Error('Trainly answered with something we could not read.');
  }
  return payload;
}

/** Preserve the existing RaidPal wire reader, but give Trainly its own identities. */
export function normalizeTrainlyUser(payload) {
  const user = normalizeUser(payload);
  user.events = user.events.map((event) => {
    const id = trainlyId(event.slug);
    if (!id || !Number.isFinite(+event.starttime) || !Number.isFinite(+event.endtime)) {
      throw new Error('Trainly returned an invalid train summary.');
    }
    return { ...event, slug: `trainly:${id}`, source: 'trainly', id };
  });
  return user;
}

/** A Trainly train id: a UUID, the same as in a train link `/t/<id>`. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A train link or the feed URL on a Trainly host, capturing the id. */
const TRAINLY_LINK = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*[a-z0-9-]*trainly[a-z0-9-]*\.[a-z]+\/(?:t|api\/v1\/public\/overlay\/event)\/([0-9a-f-]{36})(?:[/?#]|$)/i;

/** A bare train id → lowercased, or null. The config schema validates with it. */
export function trainlyId(value) {
  const trimmed = (value ?? '').trim();
  return UUID.test(trimmed) ? trimmed.toLowerCase() : null;
}

/** User input (a train link, the feed URL, or a bare id) → train id, or null. */
export function extractTrainlyId(input) {
  const trimmed = (input ?? '').trim();
  const match = TRAINLY_LINK.exec(trimmed);
  return trainlyId(match ? match[1] : trimmed);
}

/** Fetch one train's raw wire payload. Throws on network error or a non-ok status. */
export async function fetchTrainlyPayload(id, fetchImpl = globalThis.fetch.bind(globalThis)) {
  const response = await fetchImpl(API_BASE + encodeURIComponent(id));
  if (!response.ok) {
    throw new Error(`Trainly API responded ${response.status} for train "${id}"`);
  }
  return response.json();
}

/**
 * Wire payload → normalized Event, each slot carrying its `booking`: the
 * Trainly slot it was split from. A long Trainly slot arrives as several rows;
 * mergeRuns already joins an occupied run by broadcaster id, and `booking` lets
 * it join an open one too, so an open hour draws one Car, not two.
 */
export function normalizeTrainlyEvent(payload) {
  const event = normalizeEvent(payload);
  const rows = payload.event.time_table;
  event.slots.forEach((slot, i) => {
    const n = rows[i]?.trainly_slot;
    slot.booking = n == null ? null : `trainly:${n}`;
  });
  return event;
}

/** Trainly as an event source (see sources/index.js). */
export const TRAINLY = {
  key: 'trainly',
  param: 'trainly',
  label: 'Trainly',
  cachePrefix: 'raidtrainoverlay.cache.v2.trainly.',
  fetchEventPayload: fetchTrainlyPayload,
  normalizeEvent: normalizeTrainlyEvent,
  fetchUserPayload: fetchTrainlyUserPayload,
  normalizeUser: normalizeTrainlyUser,
  extractId: extractTrainlyId,
  linkFor: (id) => `https://www.trainlybynbhd.com/t/${encodeURIComponent(id)}`,
  // A 404 means unknown or private: the cached list must not outlive it.
  clearsUserCacheOnAbsence: true,
};

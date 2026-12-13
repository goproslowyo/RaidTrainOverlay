/**
 * event-wire: reads one event payload in RaidPal's `/rest/event/<slug>` shape
 * into the normalized Event `buildTrain` consumes. Shared by every source that
 * speaks that shape — RaidPal natively, Trainly by agreement — so the reading
 * lives here and each source module keeps only its own I/O. Pure; no fetch.
 */

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Decode the HTML entities RaidPal embeds in display strings. No DOM — runs under Node. */
export function decodeEntities(text) {
  if (typeof text !== 'string') return text;
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (match, hex, dec, name) => {
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    if (dec) return String.fromCodePoint(parseInt(dec, 10));
    return NAMED_ENTITIES[name.toLowerCase()] ?? match;
  });
}

function normalizeSlot(slot) {
  return {
    order: slot.order,
    starttime: new Date(slot.starttime),
    occupied: slot.slot_occupied,
    broadcaster: slot.slot_occupied
      ? {
          displayName: decodeEntities(slot.broadcaster_display_name),
          image: slot.broadcaster_image,
          live: slot.broadcaster_live,
          id: slot.broadcaster_id,
          timezone: slot.user_timezone,
        }
      : null,
  };
}

/** Wire payload { event: {...} } → normalized Event. Pure. */
export function normalizeEvent(payload) {
  const wire = payload?.event;
  if (!wire) {
    throw new Error('Event payload has no event — unknown event or unexpected response shape');
  }
  return {
    title: decodeEntities(wire.title),
    description: decodeEntities(wire.description),
    status: wire.status,
    starttime: new Date(wire.starttime),
    endtime: new Date(wire.endtime),
    slotDurationMins: wire.slot_duration_mins,
    organiser: {
      displayName: decodeEntities(wire.organiser_display_name),
      image: wire.organiser_image,
      link: wire.organiser_link,
      timezone: wire.organiser_timezone,
    },
    raidpalLink: wire.raidpal_link,
    slots: wire.time_table.map(normalizeSlot),
  };
}

/** An Event summary's slug, from the api_link tail (event identity is slug-only). */
function slugFromLinks(entry) {
  const link = entry.api_link ?? entry.raidpal_link ?? '';
  return link.slice(link.lastIndexOf('/') + 1) || null;
}

function normalizeEventSummary(entry, organiser) {
  return {
    slug: slugFromLinks(entry),
    title: decodeEntities(entry.title),
    starttime: new Date(entry.starttime),
    endtime: new Date(entry.endtime),
    raidpalLink: entry.raidpal_link,
    apiLink: entry.api_link,
    organiser,
  };
}

/**
 * Wire payload { user: {...} } → normalized user. Pure. RaidPal's user shape;
 * Trainly's username endpoint serves the same one.
 *
 * `events` merges the trains the user organises (`user.events` — a key that is
 * ABSENT entirely for non-organisers) with `events_joined`, deduped by
 * raidpal_link (organisers who take a slot in their own train appear in both
 * arrays, and no id field exists), sorted ascending by starttime — the API's
 * ordering is unguaranteed. Organised entries carry `organiser: true`.
 */
export function normalizeUser(payload) {
  const wire = payload?.user;
  if (!wire) {
    throw new Error('User payload has no user — unknown login or unexpected response shape');
  }
  const merged = new Map();
  for (const entry of wire.events ?? []) {
    merged.set(entry.raidpal_link, normalizeEventSummary(entry, true));
  }
  for (const entry of wire.events_joined ?? []) {
    if (!merged.has(entry.raidpal_link)) merged.set(entry.raidpal_link, normalizeEventSummary(entry, false));
  }
  return {
    displayName: decodeEntities(wire.display_name),
    profileImage: wire.profile_image,
    twitchUri: wire.twitch_uri,
    timezone: wire.timezone,
    events: [...merged.values()].sort((a, b) => a.starttime - b.starttime),
  };
}

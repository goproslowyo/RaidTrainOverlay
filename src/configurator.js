/**
 * Configurator pure logic: read an event link from user input (a pasted
 * RaidPal or Trainly link, or a bare id), and synthesize a canonical Overlay query string
 * from raw form state. No DOM, no storage — the page wires these to inputs.
 */
import { parseConfig, serializeConfig } from './config.js';
import { encodeLineup } from './lineup-codec.js';
import { extractSlug } from './sources/raidpal.js';
import { parseEventRef } from './sources/index.js';
import { zonedWallClockToInstant, normalizeHandle, snapDuration, clampCount } from './manual-lineup.js';

/** Re-exported: the Configurator's callers predate the sources split. */
export { extractSlug };

/**
 * Raw form state → canonical Overlay query string (no leading `?`). Builds a
 * draft query from the raw fields, then round-trips it through the config
 * schema (`serializeConfig(parseConfig(draft))`) so the Configurator reuses the
 * Overlay's exact validation, normalization, and omit-defaults rules — no
 * schema drift, and the output is the tested-idempotent serialize∘parse, which
 * is what makes a copied URL reproduce the form state. `event` is run through
 * parseEventRef so a pasted link becomes its source's own param and a clean id.
 *
 * Three Event sources, most specific first: a Live Link `user` (with its
 * optional `trains` blob and `upcoming` horizon), a hand-built `manual`
 * lineup, or an event link (RaidPal `event` or Trainly `trainly`). Exactly one
 * is emitted.
 */
/**
 * Manual-editor state → the lineup wire model the codec encodes, or null if there are
 * no usable DJs. Handles are cleaned; the wall-clock start resolves to an absolute
 * instant in the chosen zone so the Overlay's times are correct for every viewer.
 */
function buildLineupModel(m) {
  // Each DJ holds N slots ("×N"); the wire stores absolute minutes = N × the base set length.
  const base = snapDuration(m.slotMins || 60);
  const djs = (m.djs || [])
    .map((d) => ({ h: normalizeHandle(d.handle), d: clampCount(d.slots) * base }))
    .filter((d) => d.h);
  if (djs.length === 0) return null;
  const zone = m.zone || 'UTC';
  const model = {
    t: (m.title || '').trim() || 'My Raid Train',
    o: { n: (m.organiser || '').trim().replace(/^@+/, '') || 'You' },
    z: zone,
    s: m.startISO ? zonedWallClockToInstant(m.startISO, zone) : new Date().toISOString(),
    d: djs,
  };
  return model;
}

export function buildOverlayQuery(formState = {}) {
  const params = new URLSearchParams();
  // The lineup SOURCE: a hand-built manual lineup (?lineup=) or an event link
  // (?event= for RaidPal, ?trainly= for Trainly). Only one is ever emitted; everything else (the knobs below) is shared.
  if (formState.user) {
    // Live Link: a Profile login, not an Event — the Overlay resolves the live/next
    // train itself. Its per-train mapping blob and Upcoming-card Horizon ride along.
    params.set('user', String(formState.user));
    if (formState.trains) params.set('trains', String(formState.trains));
    if (formState.upcoming) params.set('upcoming', String(formState.upcoming));
    // The Upcoming card's own knobs (per-Profile Live Link prefs, never per-train).
    if (formState.uppos) params.set('uppos', String(formState.uppos));
    if (formState.upstyle) params.set('upstyle', String(formState.upstyle));
    if (formState.uponly) params.set('uponly', '1');
    // The between-Pass occasion is on by default, so only the opt-out is ever
    // emitted — the third position of "when the card appears" is the absence
    // of this param, not a value.
    if (String(formState.upgap) === '0') params.set('upgap', '0');
    // Turn-aware selection's two knobs. Both are Live-Link-only because nothing
    // else knows which train the streamer is on, and both emit only on their
    // non-default value so a link built today matches one built before the
    // fields existed. `lead` is compared numerically: 0 is a real answer (the
    // Train arrives exactly on the Turn), not an absence.
    if (formState.wholetrain) params.set('wholetrain', '1');
    const lead = formState.lead;
    if (lead != null && String(lead).trim() !== '' && Number(lead) !== 60) {
      params.set('lead', String(Number(lead)));
    }
    for (const key of ['upop', 'upcycle', 'upscroll']) {
      const value = formState[key];
      if (value != null && String(value).trim() !== '') params.set(key, String(value));
    }
  } else if (formState.source === 'manual') {
    const model = buildLineupModel(formState.manual || {});
    if (model) params.set('lineup', encodeLineup(model));
  } else {
    const ref = parseEventRef(formState.event);
    if (ref) params.set(ref.source.param, ref.id);
  }
  if (formState.lang) params.set('lang', String(formState.lang));
  if (formState.mode) params.set('mode', formState.mode);
  if (formState.track) params.set('track', String(formState.track));
  if (formState.openslots) params.set('openslots', '1');
  if (formState.hidefinished) params.set('hidefinished', '1');
  if (formState.enginedim) params.set('enginedim', String(formState.enginedim));
  if (formState.theme) params.set('theme', String(formState.theme));
  if (formState.spotlight) params.set('spotlight', String(formState.spotlight));
  if (formState.tz) params.set('tz', String(formState.tz));
  for (const key of ['interval', 'speed', 'scale', 'height', 'refresh', 'trackfadein', 'trackfadeout']) {
    const value = formState[key];
    if (value != null && String(value).trim() !== '') params.set(key, String(value));
  }
  // The round-trip drops defaults and garbage; parseConfig/serializeConfig fix
  // the param order, so the draft insertion order above doesn't matter.
  return serializeConfig(parseConfig(params.toString()));
}

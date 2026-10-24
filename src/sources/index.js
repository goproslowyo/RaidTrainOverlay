/**
 * The event-source registry. A source is one service that serves a raid train
 * in RaidPal's event shape, described by:
 *
 *   key               — stable id ('raidpal', 'trainly')
 *   param             — the Overlay query param that carries its id
 *   label             — the service's name, for logs and UI
 *   cachePrefix       — its localStorage namespace for last-good payloads
 *   fetchEventPayload — (id, fetchImpl) → raw wire payload
 *   normalizeEvent    — raw wire payload → normalized Event
 *   extractId         — user input (pasted link or bare id) → id, or null
 *
 * Only events go through here. RaidPal's user/profile endpoint (My Raid
 * Trains, Live Link) has no counterpart elsewhere, so it stays in raidpal.js.
 */
import { RAIDPAL } from './raidpal.js';
import { TRAINLY } from './trainly.js';

export { RAIDPAL, TRAINLY };

/**
 * Most specific first. Order matters twice: a pasted link is offered to each
 * source in turn (a Trainly feed URL ends in `event/<uuid>`, and a UUID passes
 * RaidPal's slug grammar), and a URL carrying two source params resolves to
 * the earlier one.
 */
export const SOURCES = [TRAINLY, RAIDPAL];

export function sourceByKey(key) {
  return SOURCES.find((source) => source.key === key) ?? null;
}

/** User input → `{ source, id }` for the first source that recognizes it, or null. */
export function parseEventRef(input) {
  for (const source of SOURCES) {
    const id = source.extractId(input);
    if (id) return { source, id };
  }
  return null;
}

/** A parsed config → `{ source, id }` for the source param it carries, or null. */
export function eventRefFromConfig(config) {
  for (const source of SOURCES) {
    if (config[source.param]) return { source, id: config[source.param] };
  }
  return null;
}

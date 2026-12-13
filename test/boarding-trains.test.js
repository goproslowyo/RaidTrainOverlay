import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBoardingTrains, loadEventDetails, refreshEventDetail, userCacheKey, eventCacheKey } from '../src/my-raid-trains.js';
import { sourceUserCacheKey } from '../src/user-feed.js';
import { RAIDPAL, TRAINLY, eventRefFromKey, eventLinkFromKey } from '../src/sources/index.js';
import { fetchTrainlyUserPayload, normalizeTrainlyUser } from '../src/sources/trainly.js';
import { readVerdict, planCleanup } from '../src/feed-verdict.js';
import { buildOverlayQuery } from '../src/configurator.js';
import { encodeTrainMap, decodeTrainMap, effectiveQuery } from '../src/live-link.js';
import { addProfile, parseProfiles, serializeProfiles, upsertTrainConfig } from '../src/profiles.js';
import { encodeBackup, decodeBackup } from '../src/backup.js';
import { trainCardHtml } from '../src/train-list.js';
import { makeT } from '../src/i18n/index.js';
import en from '../src/i18n/locales/en.js';
import { makeUserPayload } from './fixtures/user-payload.js';
import { TRAINLY_ID, makeTrainlyPayload } from './fixtures/trainly-payload.js';

const KEY = `trainly:${TRAINLY_ID}`;
const PREFIX = 'raidtrainoverlay.myraidtrains.v1.user.';
const NOW = Date.parse('2026-10-24T20:15:00Z');
const R_URL = 'https://api.raidpal.com/rest/user/goproflowyo';
const T_URL = 'https://www.trainlybynbhd.com/api/v1/public/overlay/user/goproflowyo';
const T_EVENT = `https://www.trainlybynbhd.com/api/v1/public/overlay/event/${TRAINLY_ID}`;
const summary = {
  id: TRAINLY_ID, title: 'Trainly party', starttime: '2026-10-24T20:00:00Z', endtime: '2026-10-24T23:30:00Z',
  raidpal_link: `https://www.trainlybynbhd.com/t/${TRAINLY_ID}`, api_link: T_EVENT,
};
const trainlyUser = () => ({ source: 'trainly', user: {
  display_name: 'GoProFlowYo', twitch_uri: 'https://www.twitch.tv/goproflowyo', profile_image: null,
  timezone: null, events: [summary], events_joined: [summary],
} });
const ok = (payload) => ({ ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) });
const absent = (url) => url === R_URL ? { ok: true, status: 204 } : { ok: false, status: 404 };
function storage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), map };
}
const deps = (fetchImpl, store = storage()) => ({ fetchImpl, storage: store, clock: () => NOW, retryOptions: { attempts: 1 } });
const ready = (r) => ({ status: 'ready', events: r.user?.events ?? [], error: r.error, fromCache: r.fromCache });

test('Trainly accepts a normalized Twitch login; private/unknown profiles are absent, other failures throw', async () => {
  let requested;
  assert.equal(await fetchTrainlyUserPayload(' GoProFlowYo ', async (url) => {
    requested = url; return { ok: false, status: 404 };
  }), null);
  assert.equal(requested, T_URL);
  await assert.rejects(fetchTrainlyUserPayload('x', async () => ({ ok: false, status: 429 })), /429/);
  await assert.rejects(fetchTrainlyUserPayload('x', async () => ok({ user: {} })), /could not read/);
  const bad = trainlyUser(); bad.user.events = [{ ...summary, starttime: 'invalid' }];
  assert.throws(() => normalizeTrainlyUser(bad), /invalid train/);
});

test('both sources merge chronologically; organize/join duplicates collapse without colliding with a UUID RaidPal slug', async () => {
  const raidpal = makeUserPayload({ events: [], events_joined: [{ ...summary,
    title: 'Separate RaidPal train', starttime: '2026-10-23T20:00:00Z',
    raidpal_link: `https://raidpal.com/event/${TRAINLY_ID}`, api_link: `https://api.raidpal.com/rest/event/${TRAINLY_ID}`,
  }] });
  const r = await loadBoardingTrains(' GoProFlowYo ', deps(async (url) => ok(url === R_URL ? raidpal : trainlyUser())));
  assert.deepEqual(r.user.events.map(e => [e.slug, e.source, e.organiser]), [[TRAINLY_ID, 'raidpal', false], [KEY, 'trainly', true]]);
  assert.equal(r.user.timezone, 'America/Los_Angeles');
  assert.equal(readVerdict(ready(r)).verified, true);
});

for (const provider of ['raidpal', 'trainly', 'neither']) test(`lookup with public profile on ${provider}`, async () => {
  const r = await loadBoardingTrains('goproflowyo', deps(async url =>
    provider === 'raidpal' && url === R_URL ? ok(makeUserPayload()) :
      provider === 'trainly' && url === T_URL ? ok(trainlyUser()) : absent(url)));
  assert.equal(r.notFound, provider === 'neither');
  assert.equal(r.error, undefined);
  if (r.user) assert.ok(r.user.events.every(e => e.source === provider));
});

test('old RaidPal cache is retained while Trainly is discovered; force refresh reads both sources', async () => {
  const store = storage();
  store.setItem(userCacheKey('goproflowyo'), JSON.stringify({ payload: makeUserPayload(), savedAt: NOW }));
  const log = [];
  const d = deps(async url => { log.push(url); return ok(url === R_URL ? makeUserPayload() : trainlyUser()); }, store);
  const r = await loadBoardingTrains('goproflowyo', d);
  assert.deepEqual(log, [T_URL]);
  assert.equal(r.user.events.length, 4);
  assert.equal(readVerdict(ready(r)).verified, false);
  assert.equal(sourceUserCacheKey(PREFIX, 'GoProFlowYo', RAIDPAL), userCacheKey('goproflowyo'));
  assert.ok(store.getItem(sourceUserCacheKey(PREFIX, 'goproflowyo', TRAINLY)));
  log.length = 0;
  await loadBoardingTrains('goproflowyo', d);
  assert.deepEqual(log, []);
  await loadBoardingTrains('goproflowyo', { ...d, force: true });
  assert.deepEqual(log.sort(), [R_URL, T_URL].sort());
});

test('an unavailable provider keeps its last good trains; partial reads never authorize cleanup', async () => {
  const store = storage();
  await loadBoardingTrains('goproflowyo', deps(async url => ok(url === R_URL ? makeUserPayload() : trainlyUser()), store));
  for (const failing of [R_URL, T_URL]) {
    const r = await loadBoardingTrains('goproflowyo', { ...deps(async url => {
      if (url === failing) throw new Error('offline');
      return ok(url === R_URL ? makeUserPayload() : trainlyUser());
    }, store), force: true });
    assert.equal(r.user.events.length, 4);
    assert.ok(r.error);
    assert.equal(r.notFound, false);
    assert.equal(readVerdict(ready(r)).verified, false);
    assert.equal(planCleanup({ feed: ready(r), store: {}, login: 'goproflowyo', now: NOW }), null);
  }
  const recovered = await loadBoardingTrains('goproflowyo', { ...deps(async url => ok(url === R_URL ? makeUserPayload() : trainlyUser()), store), force: true });
  assert.equal(readVerdict(ready(recovered)).verified, true);
});

test('a cold partial outage still returns the healthy provider, without claiming the profile is missing', async () => {
  const r = await loadBoardingTrains('goproflowyo', deps(async url => {
    if (url === R_URL) throw new Error('offline');
    return ok(trainlyUser());
  }));
  assert.equal(r.user.events[0].slug, KEY);
  assert.deepEqual(r.failedSources, ['RaidPal']);
  assert.equal(r.notFound, false);
});

test('malformed and rate-limited responses cannot poison Trainly cache; a definitive 404 clears it', async () => {
  const store = storage();
  const load = (reply) => loadBoardingTrains('goproflowyo', { ...deps(async url => url === R_URL ? absent(url) : reply, store), force: true });
  await load(ok(trainlyUser()));
  for (const reply of [ok({ user: {} }), { ok: false, status: 429 }]) {
    const r = await load(reply);
    assert.equal(r.user.events[0].slug, KEY);
    assert.ok(r.error);
  }
  const missing = await load({ ok: false, status: 404 });
  assert.equal(missing.notFound, true);
  assert.equal(JSON.parse(store.getItem(sourceUserCacheKey(PREFIX, 'goproflowyo', TRAINLY))).payload, null);
  const outage = await load({ ok: false, status: 503 });
  assert.equal(outage.user, null, 'a private profile must not reappear from older cache');
  assert.equal(outage.notFound, false, 'an outage is not proof of absence');
});

test('a hung provider is bounded and aborted, including a response body that never finishes', async () => {
  let signal;
  const r = await loadBoardingTrains('goproflowyo', {
    ...deps(async (url, options) => {
      if (url === T_URL) return ok(trainlyUser());
      signal = options.signal;
      return { ok: true, status: 200, text: () => new Promise(() => {}) };
    }), requestTimeoutMs: 10,
  });
  assert.equal(signal.aborted, true);
  assert.equal(r.user.events[0].slug, KEY);
  assert.deepEqual(r.failedSources, ['RaidPal']);
});

test('Trainly card details and manual refresh use the Trainly endpoint, booking normalizer, and independent cache', async () => {
  const store = storage(); const log = [];
  const d = deps(async url => { log.push(url); assert.equal(url, T_EVENT); return ok(makeTrainlyPayload()); }, store);
  const [detail] = await loadEventDetails([{ slug: KEY }], d);
  assert.equal(detail.event.slots[0].booking, 'trainly:1');
  assert.ok(store.getItem(eventCacheKey(KEY)));
  assert.equal(store.getItem(eventCacheKey(TRAINLY_ID)), null);
  await loadEventDetails([{ slug: KEY }], d);
  assert.equal(log.length, 1);
  await refreshEventDetail(KEY, d);
  assert.equal(log.length, 2);
});

test('pinned links and previews select the correct provider even when a RaidPal slug is a UUID', () => {
  for (const [key, param] of [[KEY, 'trainly'], [TRAINLY_ID, 'event']]) {
    const query = new URLSearchParams(buildOverlayQuery({ event: eventLinkFromKey(key) }));
    assert.equal(query.get(param), TRAINLY_ID);
    assert.equal(query.has(param === 'event' ? 'trainly' : 'event'), false);
  }
  assert.equal(eventRefFromKey(KEY).source, TRAINLY);
  assert.equal(eventRefFromKey(TRAINLY_ID).source, RAIDPAL);
});

test('Trainly settings survive profile storage, backup, and Live Link encoding alongside old RaidPal keys', async () => {
  let profiles = addProfile(parseProfiles(null), 'goproflowyo');
  profiles = upsertTrainConfig(profiles, 'goproflowyo', KEY, { overrides: { theme: 'neon' } });
  profiles = upsertTrainConfig(profiles, 'goproflowyo', TRAINLY_ID, { overrides: { theme: 'classic' } });
  assert.deepEqual(parseProfiles(serializeProfiles(profiles)), profiles);
  const restored = await decodeBackup(await encodeBackup({ profiles }));
  assert.deepEqual(restored.profiles, profiles);
  const map = Object.fromEntries(Object.entries(profiles.profiles.goproflowyo.trains).map(([key, config]) => [key, { overrides: config.overrides, spotlight: config.spotlight }]));
  assert.deepEqual(decodeTrainMap(encodeTrainMap(map)), map);
  const params = new URLSearchParams(effectiveQuery('?user=goproflowyo', { overrides: { theme: 'neon', trainly: TRAINLY_ID } }));
  assert.equal(params.get('theme'), 'neon');
  assert.equal(params.has('trainly'), false, 'a per-train style cannot repoint the data source');
});

test('train cards label their provider and use provider-specific refresh help', () => {
  const event = normalizeTrainlyUser(trainlyUser()).events[0];
  const html = trainCardHtml({ event, status: 'upcoming', when: 'Tomorrow' }, makeT(en));
  assert.match(html, /<span class="chip-src">Trainly<\/span>/, 'its own chip, not the Organiser badge');
  assert.match(html, /from Trainly/);
  assert.doesNotMatch(html, /from RaidPal/);
});

test('a RaidPal 204 over a cached list keeps that list while Trainly answers, and authorizes no cleanup', async () => {
  // RaidPal's undocumented API can say "no such login" for a streamer it knew
  // an hour ago. Trainly answering must not turn that into a Verified read that
  // lets Cleanup drop the RaidPal trains' saved settings.
  const store = storage();
  const entry = JSON.stringify({ payload: makeUserPayload(), savedAt: NOW - 7 * 60 * 60_000 });
  store.setItem(userCacheKey('goproflowyo'), entry);
  const r = await loadBoardingTrains('goproflowyo', deps(async (url) =>
    url === R_URL ? { ok: true, status: 204, text: async () => '' } : ok(trainlyUser()), store));
  assert.equal(r.stale, 'notfound');
  assert.ok(r.user.events.some((e) => e.source === 'raidpal'), 'the RaidPal trains are still listed');
  assert.ok(r.user.events.some((e) => e.source === 'trainly'));
  assert.equal(store.getItem(userCacheKey('goproflowyo')), entry, 'RaidPal\'s cache is untouched');
  const verdict = readVerdict({ ...ready(r), stale: r.stale });
  assert.equal(verdict.events, null, 'not a Good read');
  assert.equal(verdict.verified, false);
});

test('a Trainly 404 clears its cached list, unlike RaidPal', async () => {
  const store = storage();
  const tKey = sourceUserCacheKey(PREFIX, 'goproflowyo', TRAINLY);
  store.setItem(tKey, JSON.stringify({ payload: trainlyUser(), savedAt: NOW - 7 * 60 * 60_000 }));
  const r = await loadBoardingTrains('goproflowyo', deps(async (url) => url === R_URL ? ok(makeUserPayload()) : { ok: false, status: 404 }, store));
  assert.equal(r.stale, undefined);
  assert.ok(r.user.events.every((e) => e.source === 'raidpal'));
  assert.equal(JSON.parse(store.getItem(tKey)).payload, null);
});

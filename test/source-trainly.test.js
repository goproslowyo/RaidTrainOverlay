import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRAINLY, fetchTrainlyPayload, normalizeTrainlyEvent, extractTrainlyId } from '../src/sources/trainly.js';
import { buildTrain } from '../src/lineup-engine.js';
import { makeTrainlyPayload, TRAINLY_ID } from './fixtures/trainly-payload.js';

test('fetchTrainlyPayload fetches the raw payload from the overlay feed URL', async () => {
  const payload = makeTrainlyPayload();
  let calledUrl;
  const fakeFetch = async (url) => {
    calledUrl = url;
    return { ok: true, status: 200, json: async () => payload };
  };
  const raw = await fetchTrainlyPayload(TRAINLY_ID, fakeFetch);
  assert.equal(calledUrl, `https://www.trainlybynbhd.com/api/v1/public/overlay/event/${TRAINLY_ID}`);
  assert.equal(raw, payload);
});

test('a failed Trainly fetch names Trainly, not RaidPal, and carries the status', async () => {
  const fakeFetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
  const error = await fetchTrainlyPayload(TRAINLY_ID, fakeFetch).catch((e) => e);
  assert.match(error.message, /Trainly/);
  assert.match(error.message, /404/);
  assert.doesNotMatch(error.message, /RaidPal/);
});

test('normalizeTrainlyEvent reads the RaidPal-shaped payload into a normalized Event', () => {
  const event = normalizeTrainlyEvent(makeTrainlyPayload());
  assert.equal(event.title, 'Overlay test train');
  assert.equal(event.slotDurationMins, 30);
  assert.equal(event.organiser.displayName, 'NBHD Demo');
  assert.equal(event.organiser.image, null);
  assert.equal(event.slots.length, 6);
  assert.equal(event.slots[0].broadcaster.id, 'ovltest_comet');
  assert.equal(event.slots[0].broadcaster.image, null);
});

test('each slot keeps the Trainly slot it was split from as its booking', () => {
  const { slots } = normalizeTrainlyEvent(makeTrainlyPayload());
  assert.deepEqual(slots.map((s) => s.booking), ['trainly:1', 'trainly:1', 'trainly:3', 'trainly:4', 'trainly:4', 'trainly:5']);
});

test('a split open Trainly slot draws one open Car, not one per row', () => {
  const event = normalizeTrainlyEvent(makeTrainlyPayload());
  const train = buildTrain(event, new Date('2026-10-24T19:00:00Z'), { openslots: true, spotlight: [], tz: [] });
  // Comet Kai (2 rows → 1), the break keeps the Private car apart, the open
  // hour (2 rows → 1), then Nova.
  assert.deepEqual(
    train.cars.map((c) => (c.isOpen ? 'open' : c.broadcaster.displayName)),
    ['Comet Kai', 'Confirmed streamer', 'open', 'Nova'],
  );
});

test('extractTrainlyId reads a train link, the feed URL, or a bare id — lowercased', () => {
  assert.equal(extractTrainlyId(`https://www.trainlybynbhd.com/t/${TRAINLY_ID}`), TRAINLY_ID);
  assert.equal(extractTrainlyId(`trainlybynbhd.com/t/${TRAINLY_ID}/`), TRAINLY_ID);
  assert.equal(extractTrainlyId(`https://www.trainlybynbhd.com/t/${TRAINLY_ID}?ref=x#top`), TRAINLY_ID);
  assert.equal(
    extractTrainlyId(`https://www.trainlybynbhd.com/api/v1/public/overlay/event/${TRAINLY_ID}`),
    TRAINLY_ID,
  );
  assert.equal(extractTrainlyId(`  ${TRAINLY_ID.toUpperCase()}  `), TRAINLY_ID);
});

test('extractTrainlyId rejects RaidPal links, slugs and garbage', () => {
  assert.equal(extractTrainlyId('https://raidpal.com/en/event/trainwreck-lucky-13'), null);
  assert.equal(extractTrainlyId('trainwreck-lucky-13'), null);
  assert.equal(extractTrainlyId('https://www.trainlybynbhd.com/t/not-a-uuid'), null);
  assert.equal(extractTrainlyId(''), null);
  assert.equal(extractTrainlyId(null), null);
});

test('the Trainly descriptor wires its own param, label and cache namespace', () => {
  assert.equal(TRAINLY.key, 'trainly');
  assert.equal(TRAINLY.param, 'trainly');
  assert.equal(TRAINLY.label, 'Trainly');
  assert.equal(TRAINLY.fetchEventPayload, fetchTrainlyPayload);
  assert.equal(TRAINLY.normalizeEvent, normalizeTrainlyEvent);
  assert.equal(TRAINLY.extractId, extractTrainlyId);
});

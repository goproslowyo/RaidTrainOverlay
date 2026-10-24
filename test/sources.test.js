import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOURCES, RAIDPAL, TRAINLY, parseEventRef, eventRefFromConfig, sourceByKey } from '../src/sources/index.js';
import { parseConfig } from '../src/config.js';
import { TRAINLY_ID } from './fixtures/trainly-payload.js';

test('every source is a complete descriptor', () => {
  for (const source of SOURCES) {
    for (const field of ['key', 'param', 'label', 'cachePrefix']) {
      assert.equal(typeof source[field], 'string', `${source.key}.${field}`);
    }
    for (const fn of ['fetchEventPayload', 'normalizeEvent', 'extractId']) {
      assert.equal(typeof source[fn], 'function', `${source.key}.${fn}`);
    }
  }
});

test('every source param is a key the config schema parses', () => {
  const config = parseConfig('');
  for (const source of SOURCES) assert.ok(source.param in config, source.param);
});

test('no two sources share a param or a cache namespace', () => {
  assert.equal(new Set(SOURCES.map((s) => s.param)).size, SOURCES.length);
  // Neither prefix may be a prefix of the other's keys: RaidPal slugs never
  // contain a dot, so `…v2.trainly.` can never collide with a RaidPal slug.
  assert.equal(new Set(SOURCES.map((s) => s.cachePrefix)).size, SOURCES.length);
});

test('RaidPal keeps the event= param and its existing cache keys', () => {
  // Both ship inside links and caches streamers already have.
  assert.equal(RAIDPAL.param, 'event');
  assert.equal(RAIDPAL.cachePrefix, 'raidtrainoverlay.cache.v2.');
});

test('parseEventRef picks the source from a pasted link', () => {
  assert.deepEqual(
    parseEventRef(`https://www.trainlybynbhd.com/t/${TRAINLY_ID}`),
    { source: TRAINLY, id: TRAINLY_ID },
  );
  assert.deepEqual(
    parseEventRef('https://raidpal.com/en/event/trainwreck-lucky-13'),
    { source: RAIDPAL, id: 'trainwreck-lucky-13' },
  );
  assert.deepEqual(parseEventRef('trainwreck-lucky-13'), { source: RAIDPAL, id: 'trainwreck-lucky-13' });
});

test('a Trainly feed URL is not mistaken for a RaidPal event/<slug> link', () => {
  // It ends in `event/<uuid>`, and a UUID passes RaidPal's slug grammar.
  const ref = parseEventRef(`https://www.trainlybynbhd.com/api/v1/public/overlay/event/${TRAINLY_ID}`);
  assert.equal(ref.source, TRAINLY);
});

test('parseEventRef returns null for garbage', () => {
  assert.equal(parseEventRef(''), null);
  assert.equal(parseEventRef('not a slug!'), null);
});

test('eventRefFromConfig reads whichever source param is set, Trainly before RaidPal', () => {
  assert.deepEqual(eventRefFromConfig(parseConfig(`?trainly=${TRAINLY_ID}`)), { source: TRAINLY, id: TRAINLY_ID });
  assert.deepEqual(eventRefFromConfig(parseConfig('?event=foo')), { source: RAIDPAL, id: 'foo' });
  assert.equal(eventRefFromConfig(parseConfig(`?trainly=${TRAINLY_ID}&event=foo`)).source, TRAINLY);
  assert.equal(eventRefFromConfig(parseConfig('?lineup=abc')), null);
});

test('sourceByKey finds a source by key, or null', () => {
  assert.equal(sourceByKey('trainly'), TRAINLY);
  assert.equal(sourceByKey('raidpal'), RAIDPAL);
  assert.equal(sourceByKey('nope'), null);
});

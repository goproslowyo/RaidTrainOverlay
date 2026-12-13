import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { THEMES, SHUFFLE_THEMES, loadAllThemes } from '../src/themes/registry.js';
import { buildTrain } from '../src/lineup-engine.js';
import { normalizeEvent } from '../src/sources/event-wire.js';
import { makeEventPayload } from './fixtures/event-payload.js';

// Shuffle paints whatever it draws onto any streamer's stream, so a Theme that
// shows a scheduler's brand (Trainly, NBHD) must be pick-only. This renders
// every Theme Shuffle can draw and checks what it would actually put on screen.
const BRAND = /trainly|nbhd/i;

test('no Theme that shuffle can draw paints a scheduler brand', async () => {
  await loadAllThemes();
  const event = normalizeEvent(makeEventPayload());
  const train = buildTrain(event, new Date('2026-06-16T20:30:00Z'), { openslots: true });
  for (const key of SHUFFLE_THEMES) {
    const { document: doc } = parseHTML('<html><head></head><body><main class="rt-stage"></main></body></html>');
    const theme = THEMES[key];
    theme.ensureStyles(doc);
    const view = theme.build(train, { doc, config: {} });
    const painted = `${doc.head.innerHTML}${view.node.outerHTML}${theme.buildTrack?.({ doc, config: {}, maxTimeLines: 1 })?.outerHTML ?? ''}`;
    assert.doesNotMatch(painted, BRAND, `${key} paints a brand; add it to PICK_ONLY_THEMES`);
  }
});

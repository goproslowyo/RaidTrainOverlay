import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import filmstrip from '../src/themes/filmstrip.js';
import { loadAllThemes } from '../src/themes/registry.js';
import { renderTrain } from '../src/train-renderer.js';
import { buildTrain } from '../src/lineup-engine.js';
import { normalizeEvent } from '../src/sources/raidpal.js';
import { makeEventPayload } from './fixtures/event-payload.js';

await loadAllThemes();
const event = normalizeEvent(makeEventPayload());
const config = { theme: 'filmstrip', openslots: true, spotlight: ['dj charlie'] };
const scene = () => parseHTML('<!doctype html><html><head></head><body><main></main></body></html>').document;
const at = (time) => buildTrain(event, new Date(`2026-06-16T${time}:00Z`), config);

test('filmstrip moves schedule state without replacing frames or portraits', () => {
  const doc = scene();
  const before = at('20:30');
  const view = filmstrip.build(before, { doc, config });
  doc.body.append(view.node);
  const frames = [...view.node.querySelectorAll('.rt-car')];
  const images = [...view.node.querySelectorAll('image')];
  const currentOrder = before.cars.find((c) => c.isCurrent).slotOrder;
  const current = view.node.querySelector(`[data-slot="${currentOrder}"]`);
  assert.ok(current.classList.contains('rt-car--current'));
  assert.ok(current.classList.contains('rt-car--spotlit'));
  view.update(at('21:30'));
  assert.deepEqual([...view.node.querySelectorAll('.rt-car')], frames);
  assert.deepEqual([...view.node.querySelectorAll('image')], images);
  assert.ok(current.classList.contains('rt-car--departed'));
  assert.ok(!current.classList.contains('rt-car--current'));
  assert.ok(current.classList.contains('rt-car--spotlit'));
  assert.equal(current.querySelector('.ff-time').textContent, '');
});

test('filmstrip maintains independent SVG references in repeated copies', () => {
  const doc = scene();
  for (let i = 0; i < 3; i++) doc.body.append(filmstrip.build(at('20:30'), { doc, config }).node);
  const ids = [...doc.querySelectorAll('[id]')].map((node) => node.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const image of doc.querySelectorAll('image')) {
    const id = image.getAttribute('clip-path').slice(5, -1);
    assert.ok(image.closest('svg').querySelector(`#${id}`));
  }
});

test('filmstrip retains fallback initials, escapes names, and localizes badges per build', () => {
  const doc = scene();
  const train = at('20:30');
  train.cars[0].broadcaster = { displayName: 'A <script> & B', image: 'https://example.invalid/portrait.jpg' };
  const localized = filmstrip.build(train, { doc, config: { t: (key) => `translated:${key}` } });
  const english = filmstrip.build(train, { doc, config });
  assert.equal(localized.node.querySelector('script'), null);
  assert.ok(localized.node.textContent.includes('A <script> & B'));
  assert.ok(localized.node.textContent.includes('AS'));
  assert.ok(localized.node.textContent.includes('translated:overlay.now'));
  assert.ok(english.node.textContent.includes('NOW'));
  assert.ok(!english.node.textContent.includes('translated:'));
  assert.equal(localized.node.querySelector('[data-engine] .ff-stamp'), null);
});

test('filmstrip preserves all three time zones in a fixed height', () => {
  const doc = scene();
  const train = at('17:00');
  train.cars[0].timeLines = ['10:00 AM PT', '1:00 PM ET', '6:00 PM GMT'];
  const view = filmstrip.build(train, { doc, config, maxTimeLines: 3 });
  const lines = view.node.querySelector(`[data-slot="${train.cars[0].slotOrder}"] .ff-time`);
  assert.deepEqual([...lines.children].map((el) => el.textContent), train.cars[0].timeLines);
  assert.deepEqual([...lines.children].map((el) => el.getAttribute('y')), ['164', '176', '188']);
  assert.equal(filmstrip.foot, 250 / 252);
});

test('filmstrip distinguishes an open frame and does not infer an engine by index', () => {
  const doc = scene();
  const train = at('19:30');
  train.engine.isHidden = true;
  const view = filmstrip.build(train, { doc, config });
  assert.equal(view.node.querySelector('[data-engine]'), null);
  const open = train.cars.find((car) => car.isOpen);
  const frame = view.node.querySelector(`[data-slot="${open.slotOrder}"]`);
  assert.ok(frame.classList.contains('rt-car--current'));
  assert.equal(frame.querySelector('image'), null);
  assert.equal(frame.querySelector('.ff-stamp'), null);
  assert.ok(frame.textContent.includes('sign up!'));
});

test('filmstrip requests joined marquee copies; other themes retain their spacing', (t) => {
  // Linkedom shares this prototype between Documents: install one scoped mock.
  t.mock.method(scene().defaultView.HTMLElement.prototype, 'getBoundingClientRect', () => ({ width: 600, left: 0, top: 0 }));
  for (const [theme, expected] of [['filmstrip', '0vw'], ['classic', '4vw']]) {
    const doc = scene();
    doc.defaultView.innerWidth = 1200;
    const container = doc.querySelector('main');
    // No layout engine: emulate one 600px train to check host choreography.
    const handle = renderTrain(at('20:30'), container, { ...config, theme, mode: 'marquee' });
    const track = container.querySelector('.rt-track');
    assert.equal(track.style.gap, expected);
    const travel = theme === 'filmstrip' ? 600 : 648;
    assert.ok(doc.getElementById('rt-train-mode-style').textContent.includes(`translateX(${-travel}px)`),
      'the loop travels exactly one copy plus its configured gap');
    assert.ok(track.querySelectorAll(':scope > svg').length >= 2);
    const frames = [...track.querySelectorAll('.rt-car')];
    handle.updateTime(at('21:30'));
    assert.deepEqual([...track.querySelectorAll('.rt-car')], frames);
  }
});


test('zero-gap filmstrip bounds its copies when a hidden mount has no measured width', () => {
  const doc = scene();
  doc.defaultView.innerWidth = 1200;
  const container = doc.querySelector('main');
  assert.equal(container.getBoundingClientRect().width, 0);
  renderTrain(at('20:30'), container, { ...config, mode: 'marquee' });
  assert.equal(container.querySelectorAll('.rt-track > svg').length, 2);
});


test('film exposure numbers do not depend on source slot indexing or an engine being present', () => {
  const doc = scene();
  for (const firstSlot of [0, 1]) {
    for (const hideEngine of [false, true]) {
      const train = at('17:00');
      train.engine.isHidden = hideEngine;
      train.cars.forEach((car, i) => { car.slotOrder = firstSlot + i; });
      const view = filmstrip.build(train, { doc, config });
      const expected = train.cars.map((_, i) => `${String(i + 1).padStart(2, '0')} ▸`);
      if (!hideEngine) expected.unshift('00 ▸');
      assert.deepEqual([...view.node.querySelectorAll('.ff-frame-number')].map((el) => el.textContent), expected);
    }
  }
});

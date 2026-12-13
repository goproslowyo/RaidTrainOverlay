import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import sleigh from '../src/themes/sleigh.js';
import { buildTrain } from '../src/lineup-engine.js';
import { normalizeEvent } from '../src/sources/event-wire.js';
import { makeEventPayload } from './fixtures/event-payload.js';

const event = normalizeEvent(makeEventPayload());
const config = { openslots: true, spotlight: ['dj charlie'] };
const at = time => buildTrain(event, new Date(`2026-06-16T${time}:00Z`), config);
const scene = () => parseHTML('<html><head></head><body><main class="rt-stage"></main></body></html>').document;

test('sleigh preserves moving coaches and portraits across a schedule handoff', () => {
  const doc = scene(), train = at('20:30'), view = sleigh.build(train, { doc, config });
  doc.querySelector('main').append(view.node);
  view.afterAttach();
  const cars = [...view.node.querySelectorAll('.rt-car')];
  const photos = [...view.node.querySelectorAll('image')];
  const order = train.cars.find(c => c.isCurrent).slotOrder;
  const current = view.node.querySelector(`[data-slot="${order}"]`);
  assert.ok(current.classList.contains('rt-car--spotlit'));
  assert.ok(current.classList.contains('rt-car--current'));
  assert.equal(current.querySelector('.ss-time').textContent, '');
  view.update(at('21:30'));
  assert.deepEqual([...view.node.querySelectorAll('.rt-car')], cars);
  assert.deepEqual([...view.node.querySelectorAll('image')], photos);
  assert.ok(current.classList.contains('rt-car--departed'));
  assert.ok(!current.classList.contains('rt-car--current'));
  assert.ok(current.classList.contains('rt-car--spotlit'));
  assert.ok(doc.querySelector('main').classList.contains('rt-stage--sleigh'));
});

test('sleigh marquee copies keep their own portrait clip references', () => {
  const doc = scene();
  for (let i = 0; i < 3; i++) doc.body.append(sleigh.build(at('20:30'), { doc, config }).node);
  const ids = [...doc.querySelectorAll('[id]')].map(n => n.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const image of doc.querySelectorAll('image')) {
    const id = image.getAttribute('clip-path').slice(5, -1);
    assert.ok(image.closest('svg').querySelector(`#${id}`));
  }
});

test('sleigh fits three zones below the name without changing its floor', () => {
  const doc = scene(), train = at('17:00');
  train.cars[0].timeLines = ['10:00 AM PT', '1:00 PM ET', '6:00 PM GMT'];
  const view = sleigh.build(train, { doc, config });
  const lines = view.node.querySelector(`[data-slot="${train.cars[0].slotOrder}"] .ss-time`);
  assert.deepEqual([...lines.children].map(n => n.textContent), train.cars[0].timeLines);
  const nameY = Number(lines.parentElement.querySelector('.ss-name').getAttribute('y'));
  for (const line of lines.children) {
    assert.ok(Number(line.getAttribute('y')) > nameY + 10);
    assert.ok(Number(line.getAttribute('y')) < sleigh.foot * 294);
  }
});

test('sleigh supports a current open slot and hidden engine without changing coach identity', () => {
  const doc = scene(), train = at('19:30');
  train.engine.isHidden = true;
  const view = sleigh.build(train, { doc, config });
  assert.equal(view.node.querySelector('[data-engine]'), null);
  const open = train.cars.find(c => c.isOpen);
  const car = view.node.querySelector(`[data-slot="${open.slotOrder}"]`);
  assert.ok(car.classList.contains('rt-car--current'));
  assert.equal(car.querySelector('image'), null);
  assert.equal(car.querySelector('.ss-stamp'), null);
  assert.ok(car.textContent.includes('sign up!'));
});

test('sleigh escapes untrusted names and keeps fallback initials beneath missing images', () => {
  const doc = scene(), train = at('17:00');
  train.cars[0].broadcaster = { displayName: 'A <script> & B', image: 'https://example.invalid/missing.jpg' };
  const view = sleigh.build(train, { doc, config });
  assert.equal(view.node.querySelector('script'), null);
  assert.ok(view.node.textContent.includes('A <script> & B'));
  assert.ok(view.node.textContent.includes('AS'));
  assert.equal(view.node.querySelector('[data-engine] .ss-stamp'), null);
});

test('sleigh styles and translated badges are isolated between documents and builds', () => {
  const doc = scene();
  sleigh.ensureStyles(doc);
  sleigh.ensureStyles(doc);
  assert.equal(doc.querySelectorAll('#rt-theme-sleigh-style').length, 1);
  const local = sleigh.build(at('20:30'), { doc, config: { t: k => `translated:${k}` } });
  const english = sleigh.build(at('20:30'), { doc, config });
  assert.ok(local.node.textContent.includes('translated:overlay.now'));
  assert.ok(english.node.textContent.includes('NOW'));
  assert.ok(!english.node.textContent.includes('translated:'));
});

test('sleigh can start and finish with no coaches and retains reduced-motion support', () => {
  const doc = scene(), train = at('17:00');
  train.engine.isHidden = true;
  train.cars = [];
  const view = sleigh.build(train, { doc, config });
  doc.body.append(view.node);
  view.afterAttach();
  view.update(train);
  assert.equal(view.node.querySelectorAll('.rt-car').length, 0);
  assert.ok(Number(view.node.getAttribute('viewBox').split(' ')[2]) > 0);
  sleigh.ensureStyles(doc);
  assert.match(doc.getElementById('rt-theme-sleigh-style').textContent, /prefers-reduced-motion/);
});

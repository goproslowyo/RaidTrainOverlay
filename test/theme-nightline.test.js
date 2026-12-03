import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import nightline from '../src/themes/trainly-nightline/index.js';

const scene = () => parseHTML('<html><head></head><body></body></html>').document;
const lineup = (current = 1, count = 4) => ({
  organiser: { displayName: 'The NBHD', image: 'https://example.invalid/organiser.png' },
  engine: { isHidden: false, isDimmed: current >= count },
  cars: Array.from({ length: count }, (_, i) => ({
    slotOrder: i,
    isCurrent: i === current,
    isDeparted: i < current,
    isSpotlit: i === 2,
    isOpen: i === count - 1,
    displayName: 'OPEN',
    broadcaster: { displayName: `Broadcaster ${i}`, image: 'https://example.invalid/portrait.png' },
    timeLines: ['1:00 PM PT', '4:00 PM ET', '9:00 PM GMT'],
  })),
});
function build(train = lineup(), opts = {}) {
  const doc = opts.doc ?? scene();
  nightline.ensureStyles(doc);
  const handle = nightline.build(train, { doc, maxTimeLines: 3, ...opts });
  doc.body.append(handle.node);
  handle.afterAttach();
  return handle;
}

test('the live fire moves between existing coaches and clears after the event', () => {
  const handle = build();
  const cars = [...handle.node.querySelectorAll('[data-slot]')];
  const fire = cars[1].querySelector('.nl-fire');
  const wheel = cars[1].querySelector('.rt-wheel');
  handle.update(lineup(2));
  assert.deepEqual([...handle.node.querySelectorAll('[data-slot]')], cars);
  assert.equal(cars[1].querySelector('.nl-fire'), fire);
  assert.equal(cars[1].querySelector('.rt-wheel'), wheel);
  assert.equal(cars[1].classList.contains('rt-car--current'), false);
  assert.equal(cars[1].classList.contains('rt-car--departed'), true);
  assert.equal(cars[2].classList.contains('rt-car--current'), true);
  assert.equal(cars[2].classList.contains('rt-car--spotlit'), true);
  handle.update(lineup(4));
  assert.equal(handle.node.querySelectorAll('.rt-car--current').length, 0);
  assert.equal(handle.node.querySelectorAll('[data-slot].rt-car--departed').length, 4);
  assert.ok(handle.node.querySelector('[data-engine].rt-car--departed'));
  assert.equal(handle.node.querySelector('[data-engine] .nl-fire'), null);
});

test('three clocks stay stacked and update inside the same coach', () => {
  const handle = build();
  const coach = handle.node.querySelector('[data-slot="1"]');
  const lines = [...coach.querySelectorAll('.nl-time-line')];
  assert.deepEqual(lines.map(e => e.textContent), ['1:00 PM PT', '4:00 PM ET', '9:00 PM GMT']);
  const ys = lines.map(e => Number(e.getAttribute('y')));
  assert.ok(ys[0] < ys[1] && ys[1] < ys[2]);
  assert.ok(ys[2] < Number(coach.querySelector('.nl-live-trim').getAttribute('y')));
  const next = lineup();
  next.cars[1].timeLines = ['in 2m'];
  handle.update(next);
  assert.equal(handle.node.querySelector('[data-slot="1"]'), coach);
  assert.deepEqual([...coach.querySelectorAll('.nl-time-line')].map(e => e.textContent), ['in 2m']);
  assert.match(handle.node.querySelector('[data-slot="3"] .nl-time').textContent, /sign up!.*1:00 PM PT/);
});

test('a hidden engine never turns the first remaining coach into a locomotive', () => {
  const train = lineup(0);
  train.engine.isHidden = true;
  const { node } = build(train);
  assert.equal(node.querySelector('[data-engine]'), null);
  assert.equal(node.querySelector('[data-slot]').getAttribute('data-slot'), '0');
  assert.ok(node.querySelector('[data-slot="0"].rt-car--current .nl-fire'));
  assert.equal(node.querySelectorAll('.nl-name').length, train.cars.length);
});

test('SVG resources are unique across long trains and marquee copies', () => {
  const doc = scene();
  const first = build(lineup(8, 24), { doc });
  const second = build(lineup(8, 24), { doc });
  const ids = [...doc.querySelectorAll('[id]')].map(e => e.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(first.node.querySelectorAll('[data-slot]').length, 24);
  assert.equal(second.node.querySelectorAll('[data-slot]').length, 24);
  for (const el of doc.querySelectorAll('[clip-path], [fill], [filter]')) {
    for (const name of ['clip-path', 'fill', 'filter']) {
      const ref = el.getAttribute(name)?.match(/^url\(#(.+)\)$/)?.[1];
      if (ref) assert.ok(doc.getElementById(ref), `unresolved SVG reference ${ref}`);
    }
  }
});

test('unusual names stay text and absent portraits keep an initials fallback', () => {
  const train = lineup();
  train.cars[0].broadcaster = { displayName: '<script>alert("x")</script> & friends', image: null };
  const { node } = build(train);
  const coach = node.querySelector('[data-slot="0"]');
  assert.equal(coach.querySelector('script'), null);
  assert.equal(coach.querySelector('.nl-name').textContent, train.cars[0].broadcaster.displayName);
  assert.equal(coach.querySelector('image'), null);
  assert.match(coach.textContent, /SC/);
  assert.equal(node.querySelector('[data-engine] image').getAttribute('href'), train.organiser.image);
});

test('translated labels use the caller translator and have fitting bounds', () => {
  const words = { 'overlay.open': 'FREIER PLATZ', 'overlay.now': 'JETZT', 'overlay.played': 'GESPIELT', 'overlay.signUp': 'Mitmachen!' };
  const { node } = build(lineup(3), { config: { t: key => words[key] } });
  assert.equal(node.querySelector('[data-slot="3"] .nl-name').textContent, words['overlay.open']);
  assert.match(node.querySelector('[data-slot="3"] .nl-time').textContent, /Mitmachen!/);
  assert.equal(node.querySelector('.rt-pointer text').textContent, words['overlay.now']);
  assert.equal(node.querySelector('.nl-stamp text').textContent, words['overlay.played']);
  assert.ok(node.querySelector('.rt-pointer text').hasAttribute('data-nl-fit'));
});

test('a failed portrait uncovers initials instead of a broken-image symbol', () => {
  const { node } = build();
  const coach = node.querySelector('[data-slot="0"]');
  const image = coach.querySelector('image');
  image.dispatchEvent(new node.ownerDocument.defaultView.Event('error'));
  assert.equal(coach.querySelector('image'), null);
  assert.match(coach.textContent, /BR/);
  assert.equal(node.querySelectorAll('[data-slot]').length, 4);
});

test('names fit synchronously and refit after bundled fonts load without rebuilding', async () => {
  const doc = scene();
  let finish;
  const ready = new Promise(resolve => { finish = resolve; });
  doc.fonts = { load: () => ready };
  nightline.ensureStyles(doc);
  const handle = nightline.build(lineup(), { doc, maxTimeLines: 3 });
  const name = handle.node.querySelector('.nl-name');
  let width = 220;
  name.getComputedTextLength = () => width;
  doc.body.append(handle.node);
  handle.afterAttach();
  assert.equal(name.getAttribute('textLength'), '174');
  width = 90;
  finish([]);
  await ready;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(handle.node.querySelector('.nl-name'), name);
  assert.equal(name.hasAttribute('textLength'), false, 'short names retain their natural proportions after fonts load');
});

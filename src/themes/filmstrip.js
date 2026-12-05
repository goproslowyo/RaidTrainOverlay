/**
 * Filmstrip — a continuous 35mm ribbon, with a portrait in each exposure.
 * The organiser occupies the leader frame; every booked streamer gets a frame.
 * Sprockets are actual transparent cutouts, not background-coloured rectangles.
 * No undulate: independent car motion would tear the connected film edges apart.
 * The host owns all travel; this theme needs no timers, observers or teardown.
 * Original SVG artwork by mrkoopz of Trainly (MIT).
 */
import { esc, initials, fitAll, toVehicles, themeT, SVG_NS } from './shared-svg.js';

const FRAME_W = 240;
const VIEW_H = 252;
const TOP = 28;
const FLOOR = 250;
const PHOTO = { x: 15, y: 59, w: 210, h: 138 };
const STYLE_ID = 'rt-theme-filmstrip-style';
let nextBuild = 0;

export function ensureStyles(doc) {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .rt-theme-filmstrip { --rt-ride: 0; font-family: "Courier New", Courier, monospace; }
    .rt-theme-filmstrip .rt-car { animation: none !important; }
    .rt-theme-filmstrip .ff-photo { filter: saturate(.88) sepia(.08); }
    .rt-theme-filmstrip .ff-current-edge { visibility: hidden; }
    .rt-theme-filmstrip .rt-car--current .ff-current-edge { visibility: visible; }
    .rt-theme-filmstrip .ff-spotlight { visibility: hidden; }
    .rt-theme-filmstrip .rt-car--spotlit .ff-spotlight { visibility: visible; }
    .rt-theme-filmstrip .ff-stamp { visibility: hidden; }
    .rt-theme-filmstrip .rt-car--departed .ff-stamp { visibility: visible; }
    .rt-theme-filmstrip .rt-car--departed .ff-photo { filter: saturate(.5) sepia(.12) brightness(.88); }
    .rt-theme-filmstrip .rt-car--current .ff-name { fill: #ffd483; }
  `;
  doc.head.appendChild(style);
}

function roundedRect(x, y, w, h, r) {
  return `M${x + r},${y}h${w - 2 * r}q${r},0 ${r},${r}v${h - 2 * r}q0,${r} -${r},${r}h-${w - 2 * r}q-${r},0 -${r},-${r}v-${h - 2 * r}q0,-${r} ${r},-${r}z`;
}

function filmPath(x) {
  let path = `M${x},${TOP}h${FRAME_W}v${FLOOR - TOP}h-${FRAME_W}z`;
  for (let i = 0; i < 8; i++) {
    for (const y of [35, 232]) path += roundedRect(x + 7 + i * 30, y, 16, 11, 2);
  }
  return path;
}

function states(v) {
  const departed = v.kind === 'engine' ? v.isDimmed : v.isDeparted;
  return `${v.isCurrent ? ' rt-car--current' : ''}${v.isSpotlit ? ' rt-car--spotlit' : ''}${departed ? ' rt-car--departed' : ''}`;
}

function frame(v, index, id, L, frameNumber) {
  const x = index * FRAME_W;
  const cx = x + FRAME_W / 2;
  const px = x + PHOTO.x;
  const engine = v.kind === 'engine';
  // Exposure numbers describe the ribbon, not a source's zero/one-based slot IDs.
  const number = String(frameNumber).padStart(2, '0');
  const clip = `${id}-photo-${index}`;
  const identity = engine ? 'data-engine="1"' : `data-slot="${v.slotOrder}"`;
  const caption = v.isOpen ? L('overlay.open') : v.name;
  let portrait = `<rect x="${px}" y="${PHOTO.y}" width="${PHOTO.w}" height="${PHOTO.h}" fill="#302d28"/>`;
  if (v.isOpen) {
    portrait += `<circle cx="${cx}" cy="111" r="19" fill="none" stroke="#928674" stroke-width="1.5" stroke-dasharray="3 4"/>
      <path d="M${cx - 7},111h14M${cx},104v14" stroke="#e9d8b9" stroke-width="1.5"/>
      <text x="${cx}" y="149" text-anchor="middle" font-size="12" fill="#ddd0bc">${esc(L('overlay.signUp'))}</text>`;
  } else {
    portrait += `<text x="${cx}" y="145" text-anchor="middle" font-size="52" fill="#d8c6a6">${esc(initials(v.name))}</text>`;
    if (v.image) portrait += `<image class="ff-photo" href="${esc(v.image)}" x="${px}" y="${PHOTO.y}" width="${PHOTO.w}" height="${PHOTO.h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})"/>`;
  }
  return `<g class="rt-car${states(v)}" ${identity}>
    <defs><clipPath id="${clip}"><rect x="${px}" y="${PHOTO.y}" width="${PHOTO.w}" height="${PHOTO.h}" rx="2"/></clipPath></defs>
    <g class="ff-art">
      <path class="ff-stock" d="${filmPath(x)}" fill="#161512" fill-rule="evenodd"/>
      <path d="M${x},${TOP + .5}h${FRAME_W}M${x},${FLOOR - .5}h${FRAME_W}" stroke="#887960" stroke-opacity=".7"/>
      <path d="M${x},49h${FRAME_W}M${x},225h${FRAME_W}" stroke="#82745c" stroke-opacity=".26"/>
      <text class="ff-frame-number" x="${px}" y="55" font-size="7" letter-spacing="2.4" fill="#d0a367">${number} ▸</text>
      <text x="${x + FRAME_W - 15}" y="55" text-anchor="end" font-size="6.5" letter-spacing="1.8" fill="#8c785a">35 · 400</text>
      ${portrait}
      <rect x="${px}" y="${PHOTO.y}" width="${PHOTO.w}" height="${PHOTO.h}" rx="2" fill="none" stroke="#b6a78d" stroke-width="1.5"/>
      <rect class="ff-current-edge" x="${px - 2}" y="${PHOTO.y - 2}" width="${PHOTO.w + 4}" height="${PHOTO.h + 4}" rx="3" fill="none" stroke="#ffc66d" stroke-width="2.5"/>
      <rect class="ff-spotlight" x="${px + 5}" y="${PHOTO.y + 5}" width="${PHOTO.w - 10}" height="${PHOTO.h - 10}" fill="none" stroke="#6be0d7" stroke-width="2" stroke-dasharray="14 4"/>
      <rect class="ff-time-shade" x="${px + 1}" y="147" width="${PHOTO.w - 2}" height="49" fill="url(#${id}-shade)"/>
      <text class="ff-time" x="${x + FRAME_W - 24}" text-anchor="end" font-size="10" font-weight="700" fill="#fff4e1"></text>
      <text class="ff-name rt-fit" data-maxw="${FRAME_W - 38}" x="${cx}" y="215" text-anchor="middle" font-size="15" font-weight="700" letter-spacing=".2" fill="#f1e9da">${esc(caption)}</text>
      ${!engine && !v.isOpen ? `<g class="ff-stamp"><rect x="${x + FRAME_W - 88}" y="68" width="64" height="18" rx="2" fill="#1b1915" fill-opacity=".9" stroke="#c6bba6" stroke-width=".7"/><text class="rt-fit" data-maxw="54" x="${x + FRAME_W - 56}" y="80.5" text-anchor="middle" font-size="9" font-weight="700" fill="#ece0cd">${esc(L('overlay.played'))}</text></g>` : ''}
      <g class="rt-pointer"><rect x="${px + 8}" y="68" width="67" height="19" rx="2" fill="#ffc66d"/><circle cx="${px + 17}" cy="77.5" r="2.4" fill="#35230c"/><text class="rt-fit" data-maxw="46" x="${px + 45}" y="81" text-anchor="middle" font-size="10" font-weight="700" fill="#35230c">${esc(L('overlay.now'))}</text></g>
    </g>
  </g>`;
}

function setTime(ref, lines) {
  // Replace only text spans; retain every frame and the host's moving ribbon.
  const values = (lines ?? []).filter(Boolean).slice(0, 3);
  ref.shade.style.visibility = values.length ? 'visible' : 'hidden';
  const x = ref.time.getAttribute('x');
  const spans = values.map((value, i) => {
    const span = ref.time.ownerDocument.createElementNS(SVG_NS, 'tspan');
    span.setAttribute('x', x);
    span.setAttribute('y', String(188 - (values.length - 1 - i) * 12));
    span.textContent = value;
    return span;
  });
  ref.time.replaceChildren(...spans);
}

export function build(train, opts = {}) {
  const { doc } = opts;
  const L = themeT(opts);
  const vehicles = toVehicles(train);
  const id = `rt-filmstrip-${++nextBuild}`;
  let exposure = 0;
  const holder = doc.createElement('div');
  holder.innerHTML = `<svg class="rt-theme-filmstrip" viewBox="0 0 ${Math.max(vehicles.length, 1) * FRAME_W} ${VIEW_H}" role="img">
    <title>${esc(vehicles.map((v) => v.name).join(', '))}</title>
    <defs><linearGradient id="${id}-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#080807" stop-opacity="0"/><stop offset="1" stop-color="#080807" stop-opacity=".88"/></linearGradient></defs>
    ${vehicles.map((v, i) => frame(v, i, id, L, v.kind === 'engine' ? 0 : ++exposure)).join('')}
  </svg>`;
  const node = holder.firstElementChild;
  const refs = new Map();
  let engineRef;
  node.querySelectorAll('.rt-car').forEach((group, i) => {
    const ref = { group, time: group.querySelector('.ff-time'), shade: group.querySelector('.ff-time-shade') };
    if (group.hasAttribute('data-engine')) engineRef = ref;
    else refs.set(Number(group.dataset.slot), ref);
    setTime(ref, vehicles[i].isCurrent ? [] : vehicles[i].timeLines);
  });
  return {
    node,
    update(nextTrain) {
      for (const car of nextTrain.cars) {
        const ref = refs.get(car.slotOrder);
        if (!ref) continue;
        ref.group.classList.toggle('rt-car--current', Boolean(car.isCurrent));
        ref.group.classList.toggle('rt-car--spotlit', Boolean(car.isSpotlit));
        ref.group.classList.toggle('rt-car--departed', Boolean(car.isDeparted));
        setTime(ref, car.isCurrent ? [] : car.timeLines ?? [car.relativeTime]);
      }
      engineRef?.group.classList.toggle('rt-car--departed', Boolean(nextTrain.engine.isDimmed));
    },
    afterAttach() { fitAll(node); },
  };
}

export const foot = FLOOR / VIEW_H;
// Join the last frame to the next copy: the sprocket pitch divides FRAME_W exactly.
export const marqueeGap = 0;
export default { key: 'filmstrip', ensureStyles, build, foot, marqueeGap };

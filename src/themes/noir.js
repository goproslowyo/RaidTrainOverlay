/** Noir Express — a monochrome, Art Deco night train. All movement is owned
 * by the host, apart from the shared CSS wheel rotation. No timers/assets.
 * Grayscale is applied to portraits too; current and spotlight use shape,
 * weight and inverted type rather than introducing a colour accent. */
import { esc, initials, fitAll, toVehicles, themeT, SVG_NS } from './shared-svg.js';

const CAR = 236, ENGINE = 294, GAP = 12, HEIGHT = 264, FLOOR = 260;
let serial = 0;

export function ensureStyles(doc) {
  if (doc.getElementById('rt-theme-noir-style')) return;
  const style = doc.createElement('style');
  style.id = 'rt-theme-noir-style';
  style.textContent = `
    .rt-theme-noir { font-family: "Helvetica Neue", Helvetica, sans-serif; }
    .rt-theme-noir .rt-car { animation: none; }
    .rt-theme-noir .nx-mono { font-family: "Courier New", Courier, monospace; }
    .rt-theme-noir .nx-spot, .rt-theme-noir .nx-stamp { visibility: hidden; }
    .rt-theme-noir .rt-car--spotlit .nx-spot,
    .rt-theme-noir .rt-car--departed .nx-stamp { visibility: visible; }
    .rt-theme-noir .rt-car--departed .nx-photo { opacity: .65; }
    .rt-theme-noir .rt-car--current .nx-body { stroke: #fff; stroke-width: 3; }
    .rt-theme-noir .rt-car--current .nx-panel { fill: #fff; }
    .rt-theme-noir .rt-car--current .nx-name,
    .rt-theme-noir .rt-car--current .nx-time { fill: #080808; }
    .rt-stage--noir .rt-track { filter: grayscale(1); }
    .rt-stage--noir .rt-lead { color: #eee; background: #111; border-color: #777; border-radius: 0; font-family: "Courier New", monospace; }
  `;
  doc.head.appendChild(style);
}

function wheels(width) {
  return [42, width - 42].map((x) => `<g class="rt-wheel">
    <circle cx="${x}" cy="250" r="10" fill="#080808" stroke="#c4c4c4" stroke-width="1.5"/>
    <circle cx="${x}" cy="250" r="6" fill="none" stroke="#555"/>
    <path d="M${x - 6},250h12M${x},244v12" stroke="#ddd"/>
    <circle cx="${x}" cy="250" r="2" fill="#fff"/>
  </g>`).join('');
}

function state(v) {
  return `${v.isCurrent ? ' rt-car--current' : ''}${v.isSpotlit ? ' rt-car--spotlit' : ''}${(v.kind === 'engine' ? v.isDimmed : v.isDeparted) ? ' rt-car--departed' : ''}`;
}

function portrait(v, id, x, y, w, h, L, engine = false) {
  const cx = x + w / 2;
  return `<defs><clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${engine ? 28 : 8}"/></clipPath><filter id="${id}-mono" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/></filter></defs>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${engine ? 28 : 8}" fill="#242424"/>
    ${v.isOpen ? `<path d="M${cx - 10},${y + 42}h20M${cx},${y + 32}v20" stroke="#bbb" stroke-width="1.5"/><text class="rt-fit nx-mono" data-maxw="${w - 24}" x="${cx}" y="${y + 79}" text-anchor="middle" font-size="12" fill="#ddd">${esc(L('overlay.signUp'))}</text>` : `<text class="nx-mono" x="${cx}" y="${y + h * .64}" text-anchor="middle" font-size="38" fill="#ddd">${esc(initials(v.name))}</text>${v.image ? `<image class="nx-photo" filter="url(#${id}-mono)" href="${esc(v.image)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="${engine ? 'xMidYMid meet' : 'xMidYMid slice'}" clip-path="url(#${id})"/>` : ''}`}
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${engine ? 28 : 8}" fill="none" stroke="#999" stroke-width="1"/>`;
}

function coach(v, id, number, L) {
  return `<g class="nx-art">
    <rect class="nx-body" x="2" y="39" width="232" height="203" rx="15" fill="#0b0b0b" stroke="#aaa" stroke-width="1.4"/>
    <path d="M20,45h196M16,173h204M16,237h204" stroke="#777" stroke-width=".7"/>
    ${portrait(v, id, 18, 54, 200, 112, L)}
    <path class="nx-spot" d="M23,75V59h16M197,59h16v16M23,145v16h16M197,161h16v-16" fill="none" stroke="#fff" stroke-width="3"/>
    <rect class="nx-panel" x="13" y="177" width="210" height="57" rx="3" fill="#151515"/>
    <text class="nx-name rt-fit" data-maxw="186" x="118" y="194" text-anchor="middle" font-size="16" font-weight="600" fill="#fff">${esc(v.isOpen ? L('overlay.open') : v.name)}</text>
    <text class="nx-time nx-mono" x="118" text-anchor="middle" font-size="10" fill="#ccc"></text>
    <text class="nx-number nx-mono" x="118" y="48" text-anchor="middle" font-size="5.5" letter-spacing="3" fill="#ddd">${String(number).padStart(2, '0')}</text>
    ${!v.isOpen ? `<g class="nx-stamp"><rect x="139" y="62" width="70" height="19" fill="#101010" stroke="#aaa" stroke-width=".7"/><text class="rt-fit nx-mono" data-maxw="60" x="174" y="75" text-anchor="middle" font-size="9" fill="#eee">${esc(L('overlay.played'))}</text></g>` : ''}
  </g>
  ${wheels(CAR)}
  <g class="rt-pointer"><rect x="77" y="6" width="82" height="22" fill="#fff"/>
    <circle cx="88" cy="17" r="2.5" fill="#080808"/>
    <text class="rt-fit nx-mono" data-maxw="54" x="125" y="21" text-anchor="middle" font-size="11" font-weight="700" fill="#080808">${esc(L('overlay.now'))}</text>
    <path d="M114,28l4,7 4,-7" fill="#fff"/>
  </g>`;
}

function locomotive(v, id, L) {
  return `<g class="nx-art">
    <path d="M287,40H149Q69,40 38,116L9,196Q2,211 9,224L21,240H287Z" fill="#0b0b0b" stroke="#bbb" stroke-width="1.6"/>
    <path d="M284,46H149Q78,46 48,117L19,195M283,234H24M28,215H126M31,208H123M35,201H120" fill="none" stroke="#bfbfbf" stroke-width="1"/>
    <path d="M126,63Q75,77 60,121L49,150H126Z" fill="#d5d5d5"/>
    <path d="M119,76Q84,89 72,121L65,138H119Z" fill="#222"/>
    <path d="M129,64V231" stroke="#777" stroke-width=".8"/>
    ${portrait(v, id, 148, 61, 120, 108, L, true)}
    <text class="nx-name rt-fit" data-maxw="136" x="209" y="195" text-anchor="middle" font-size="16" font-weight="600" fill="#fff">${esc(v.name)}</text>
    <text class="rt-fit nx-mono" data-maxw="130" x="209" y="213" text-anchor="middle" font-size="8" letter-spacing="1" fill="#bbb">${esc(L('overlay.conductor'))}</text>
    <text x="83" y="178" text-anchor="middle" font-family="Georgia, serif" font-size="18" letter-spacing="3" fill="#fff">NOIR</text>
    <text class="nx-mono" x="83" y="190" text-anchor="middle" font-size="6" letter-spacing="2.6" fill="#bbb">EXPRESS</text>
    <circle cx="21" cy="195" r="5" fill="#fff"/>
  </g>${wheels(ENGINE)}`;
}

function setTime(node, lines) {
  if (!node) return;
  const values = (lines ?? []).filter(Boolean).slice(0, 3);
  node.replaceChildren(...values.map((line, i) => {
    const span = node.ownerDocument.createElementNS(SVG_NS, 'tspan');
    span.setAttribute('x', '118');
    span.setAttribute('y', String(230 - (values.length - 1 - i) * 11));
    span.textContent = line;
    return span;
  }));
}

export function build(train, opts = {}) {
  const { doc } = opts, L = themeT(opts), vehicles = toVehicles(train);
  const id = `rt-noir-${++serial}`;
  let x = 2, number = 0;
  const art = vehicles.map((v, i) => {
    const engine = v.kind === 'engine', width = engine ? ENGINE : CAR;
    const at = x;
    x += width + GAP;
    // Position outside .rt-car so shared animation cannot overwrite the layout.
    return `<g transform="translate(${at},0)"><g class="rt-car${state(v)}" ${engine ? 'data-engine="1"' : `data-slot="${v.slotOrder}"`}>
      ${i < vehicles.length - 1 ? `<path d="M${width},224h${GAP}" stroke="#ccc" stroke-width="2"/>` : ''}
      ${engine ? locomotive(v, `${id}-${i}`, L) : coach(v, `${id}-${i}`, ++number, L)}
    </g></g>`;
  }).join('');
  const holder = doc.createElement('div');
  holder.innerHTML = `<svg class="rt-theme-noir" viewBox="0 0 ${Math.max(x - GAP + 2, 1)} ${HEIGHT}" role="img"><title>${esc(vehicles.map(v => v.name).join(', '))}</title>${art}</svg>`;
  const node = holder.firstElementChild, refs = new Map();
  let engine;
  node.querySelectorAll('.rt-car').forEach((group, i) => {
    if (group.hasAttribute('data-engine')) engine = group;
    else {
      const ref = { group, time: group.querySelector('.nx-time') };
      refs.set(Number(group.dataset.slot), ref);
      setTime(ref.time, vehicles[i].isCurrent ? [] : vehicles[i].timeLines);
    }
  });
  return {
    node,
    update(next) {
      for (const car of next.cars) {
        const ref = refs.get(car.slotOrder);
        if (!ref) continue;
        for (const [name, value] of [['current', car.isCurrent], ['departed', car.isDeparted], ['spotlit', car.isSpotlit]]) ref.group.classList.toggle(`rt-car--${name}`, Boolean(value));
        setTime(ref.time, car.isCurrent ? [] : car.timeLines ?? [car.relativeTime]);
      }
      engine?.classList.toggle('rt-car--departed', Boolean(next.engine.isDimmed));
    },
    afterAttach() {
      node.closest('.rt-stage')?.classList.add('rt-stage--noir');
      fitAll(node);
    },
  };
}

// Resting wheel floor, excluding the transient live marker above the roof.
export const foot = FLOOR / HEIGHT;
export default { key: 'noir', ensureStyles, build, foot };

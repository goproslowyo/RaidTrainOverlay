/** Santa's Sleigh — a reindeer-led Christmas procession with gift portraits.
 * Self-contained SVG: no downloaded art, timers or theme-owned traversal.
 * Flight and twinkle use bounded CSS animation and respect reduced motion.
 * Glows are static stroke halos, not filters: every car sits inside the
 * animated .ss-flight group, which Blink re-rasterizes each frame.
 * Original SVG artwork by mrkoopz of Trainly (MIT). */
import { esc, initials, fitAll, toVehicles, themeT, SVG_NS } from './shared-svg.js';

const CAR = 242, ENGINE = 442, GAP = 14, HEIGHT = 294, FLOOR = 277;
let serial = 0;

export function ensureStyles(doc) {
  if (doc.getElementById('rt-theme-sleigh-style')) return;
  const style = doc.createElement('style');
  style.id = 'rt-theme-sleigh-style';
  style.textContent = `
    .rt-theme-sleigh { font-family: "Helvetica Neue", Helvetica, sans-serif; }
    .rt-theme-sleigh .rt-car { animation: none; }
    .rt-theme-sleigh .ss-flight { animation: ss-flight 4.8s ease-in-out infinite; }
    .rt-theme-sleigh .ss-spark { animation: ss-twinkle 3s ease-in-out infinite; }
    .rt-theme-sleigh .ss-mono { font-family: "Courier New", monospace; }
    .rt-theme-sleigh .ss-spot, .rt-theme-sleigh .ss-stamp { visibility: hidden; }
    .rt-theme-sleigh .rt-car--spotlit .ss-spot,
    .rt-theme-sleigh .rt-car--departed .ss-stamp { visibility: visible; }
    .rt-theme-sleigh .rt-car--departed .ss-photo { opacity: .65; }
    .rt-theme-sleigh .rt-car--current .ss-panel { fill: #b72d40; }
    .rt-theme-sleigh .rt-car--current .ss-name,
    .rt-theme-sleigh .rt-car--current .ss-time { fill: #fff4d8; }
    .rt-theme-sleigh .rt-car--current .ss-body { stroke: #ff8b81; stroke-width: 2.5; }
    .rt-theme-sleigh .ss-halo { visibility: hidden; }
    .rt-theme-sleigh .rt-car--current .ss-halo { visibility: visible; }
    .rt-stage--sleigh .rt-lead { background: #153e32; color: #fff4d8; border-color: #d9ad58; }
    @keyframes ss-flight { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
    @keyframes ss-twinkle { 0%,100% { opacity: .45; } 50% { opacity: 1; } }
    @media (prefers-reduced-motion: reduce) {
      .rt-theme-sleigh .ss-flight, .rt-theme-sleigh .ss-spark { animation: none; }
    }
  `;
  doc.head.appendChild(style);
}

const sparkle = (x, y, r = 7) => `<path class="ss-spark" d="M${x},${y-r}l2,${r-2} ${r-2},2 -${r-2},2 -2,${r-2} -2,-${r-2} -${r-2},-2 ${r-2},-2Z" fill="#ffe4a1"/>`;

function bow(x, y) {
  return `<g transform="translate(${x},${y})"><path d="M0,0C-35,-29 -40,10 -4,10L-15,28 0,22 15,28 4,10C40,10 35,-29 0,0" fill="#ad2d39" stroke="#f1c975" stroke-width="1.4"/><path d="M-24,-5L-4,5M24,-5L4,5" stroke="#ed6c66" stroke-width="2"/><rect x="-5" y="-2" width="10" height="13" rx="3" fill="#edbb5d"/></g>`;
}

function portrait(v, id, x, y, w, h, L, engine = false) {
  const cx = x + w / 2;
  return `<defs><clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${engine ? 28 : 13}"/></clipPath></defs>
    <rect x="${x-4}" y="${y-4}" width="${w+8}" height="${h+8}" rx="${engine ? 32 : 17}" fill="#183e32" stroke="#efc77d" stroke-width="2"/>
    ${v.isOpen ? `<path d="M${cx-13},${y+42}h26M${cx},${y+29}v26" stroke="#f5dca5" stroke-width="2"/><text class="rt-fit" data-maxw="${w-20}" x="${cx}" y="${y+80}" text-anchor="middle" font-size="14" fill="#fff4d8">${esc(L('overlay.signUp'))}</text>` : `<text x="${cx}" y="${y+h*.65}" text-anchor="middle" font-family="Georgia,serif" font-size="34" fill="#f5dca5">${esc(initials(v.name))}</text>${v.image ? `<image class="ss-photo" href="${esc(v.image)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="${engine ? 'xMidYMid meet' : 'xMidYMid slice'}" clip-path="url(#${id})"/>` : ''}`}
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${engine ? 28 : 13}" fill="none" stroke="#ffedc5" stroke-width="1"/>`;
}

function currentMarker(L) {
  // The host moves this marker at handoff. The elf sits on the gift's right
  // corner, leaving the portrait and bow clear; no separate animation/timer.
  return `<g class="rt-pointer">
    <g class="ss-now-sign"><rect x="80" y="8" width="82" height="23" rx="11" fill="none" stroke="#ff4058" stroke-opacity=".3" stroke-width="8"/><rect x="80" y="8" width="82" height="23" rx="11" fill="#b72d40" stroke="#ff8b81"/>
      <text class="rt-fit ss-mono" data-maxw="64" x="121" y="24" text-anchor="middle" font-size="12" font-weight="700" fill="#fff4d8">${esc(L('overlay.now'))}</text>
      <path d="M117,31l4,6 4,-6" fill="#ed5b65"/>
    </g>
    <g class="ss-elf" aria-hidden="true">
      <!-- Striped stockings and curled boots hang beside the portrait. -->
      <path d="M193,63l3,22M205,63l10,13" fill="none" stroke="#c83a45" stroke-width="7" stroke-linecap="round"/>
      <path d="M190,71l7,-1M191,78l7,-1M207,72l5,-4" stroke="#fff1d4" stroke-width="3"/>
      <path d="M191,83h9v7h5q6,0 7,-5q3,12 -9,12h-11Z M211,74l7,-3 4,8q7,1 9,-5q3,13 -10,13h-6Z" fill="#32814e" stroke="#b8d393" stroke-width="1"/>
      <circle cx="212" cy="85" r="2" fill="#f4cc6b"/><circle cx="231" cy="74" r="2" fill="#f4cc6b"/>
      <!-- A little green coat, red collar and a gold belt buckle. -->
      <path d="M187,46q11,-9 24,0l5,20h-33Z" fill="#318353" stroke="#b8d393" stroke-width="1"/>
      <path d="M186,59h28" stroke="#51392d" stroke-width="4"/><rect x="196" y="57" width="6" height="5" rx="1" fill="none" stroke="#f4cc6b" stroke-width="1.5"/>
      <path d="M188,46l4,7 7,-5 7,5 5,-7" fill="#c83a45"/>
      <path d="M187,49l-7,9M211,48l10,5 5,-13" fill="none" stroke="#318353" stroke-width="7" stroke-linecap="round"/>
      <path d="M177,56l5,4M223,40l6,2" stroke="#fff1d4" stroke-width="3"/>
      <circle cx="177" cy="61" r="4" fill="#f2c398"/>
      <path d="M225,39l-2,-6M226,38l2,-7M228,39l5,-5" fill="none" stroke="#f2c398" stroke-width="3" stroke-linecap="round"/>
      <ellipse cx="227" cy="38" rx="4" ry="5" fill="#f2c398"/>
      <!-- Pointed ears, rosy cheeks, and a crooked hat with a tiny bell. -->
      <path d="M186,30l-11,-5 5,14 7,1M210,30l11,-5 -4,14 -7,1" fill="#f2c398" stroke="#c28e63" stroke-width="1"/>
      <ellipse cx="198" cy="33" rx="13" ry="14" fill="#f2c398"/>
      <path d="M185,30q3,-14 13,-12q12,0 13,12l-6,-5 -6,3 -5,-4Z" fill="#ad6b35"/>
      <circle cx="194" cy="33" r="1.4" fill="#293b2c"/><circle cx="203" cy="33" r="1.4" fill="#293b2c"/>
      <circle cx="190" cy="38" r="2.5" fill="#e6977d"/><circle cx="207" cy="38" r="2.5" fill="#e6977d"/>
      <path d="M195,40q4,4 8,-1" fill="none" stroke="#94533f" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M184,25q4,-17 15,-16q11,1 21,11l6,-4q0,13 -11,13l-4,-4Z" fill="#318353" stroke="#b8d393" stroke-width="1"/>
      <path d="M185,25q13,-5 27,1" fill="none" stroke="#c83a45" stroke-width="5" stroke-linecap="round"/>
      <circle cx="227" cy="17" r="3.5" fill="#f4cc6b"/><path d="M225,19h4" stroke="#947539" stroke-width="1"/>
    </g>
  </g>`;
}

function coach(v, id, L) {
  return `<g class="ss-art">
    <rect x="29" y="65" width="184" height="134" rx="9" fill="#1b513c" stroke="#a6b497"/>
    <path d="M39,79l164,106M39,111l117,76M86,73l117,76" stroke="#317151" stroke-width="8"/>
    <path d="M119,64v128M29,154h184" stroke="#d6ac59" stroke-width="12"/>
    ${portrait(v, id, 55, 67, 132, 116, L)}
    <path d="M55,69Q61,61 77,64H164Q180,60 187,69" fill="none" stroke="#fff8e9" stroke-width="6" stroke-linecap="round"/>
    ${bow(121, 51)}
    <g class="ss-spot" fill="none" stroke="#fff7e1" stroke-width="3"><path d="M43,85v-20h17M182,65h17v20M43,163v20h17M182,183h17v-20"/></g>
    <g class="ss-halo" fill="none" stroke-linejoin="round"><path d="M24,185H219V222Q219,250 190,250H55Q30,250 19,228L6,200Q0,187 7,179Q15,172 23,179L31,190" stroke="#e52b46" stroke-opacity=".18" stroke-width="18"/><path d="M24,185H219V222Q219,250 190,250H55Q30,250 19,228L6,200Q0,187 7,179Q15,172 23,179L31,190" stroke="#ff4058" stroke-opacity=".35" stroke-width="9"/></g>
    <path class="ss-body" d="M24,185H219V222Q219,250 190,250H55Q30,250 19,228L6,200Q0,187 7,179Q15,172 23,179L31,190" fill="#a32635" stroke="#e6bd6d" stroke-width="1.7"/>
    <path d="M30,191H215M34,243H189Q210,242 213,222" fill="none" stroke="#e77366" stroke-width="1.2"/>
    <rect class="ss-panel" x="35" y="194" width="173" height="54" rx="6" fill="#771d2a"/>
    <text class="ss-name rt-fit" data-maxw="157" x="121" y="207" text-anchor="middle" font-size="15" font-weight="700" fill="#fff6dd">${esc(v.isOpen ? L('overlay.open') : v.name)}</text>
    <text class="ss-time ss-mono" x="121" text-anchor="middle" font-size="18" font-weight="700" fill="#fff1c4"></text>
    <path d="M48,251l-8,19M184,251l8,19" stroke="#d9a64f" stroke-width="5"/>
    <path d="M222,273H38Q10,273 8,255Q7,244 17,244Q24,244 24,251" fill="none" stroke="#c58e3e" stroke-width="8" stroke-linecap="round"/>
    <path d="M222,270H38Q15,270 12,255" fill="none" stroke="#ffe6a6" stroke-width="2" stroke-linecap="round"/>
    ${!v.isOpen ? `<g class="ss-stamp"><rect x="128" y="155" width="64" height="20" rx="3" fill="#153e32" stroke="#f5dca5"/><text class="rt-fit ss-mono" data-maxw="56" x="160" y="169" text-anchor="middle" font-size="9" fill="#fff4d8">${esc(L('overlay.played'))}</text></g>` : ''}
  </g>
  ${sparkle(27, 45, 6)}${sparkle(213, 107, 5)}
  ${currentMarker(L)}`;
}

function locomotive(v, id, L) {
  return `<g class="ss-art">
    <rect class="rt-lead-anchor" x="319" y="65" width="104" height="1" fill="none"/>
    <!-- Reindeer, harness and a red nose facing the direction of travel. -->
    <path d="M120,175Q181,201 259,160M118,164Q185,180 260,156" fill="none" stroke="#d6ad61" stroke-width="2"/>
    <path d="M75,183l-12,33 -24,11M107,184l17,27 22,8" fill="none" stroke="#71432d" stroke-width="9" stroke-linecap="round"/>
    <path d="M38,226l-7,2M145,219l7,3" stroke="#352a25" stroke-width="8" stroke-linecap="round"/>
    <ellipse cx="92" cy="170" rx="40" ry="24" fill="#aa7546"/>
    <path d="M63,179Q47,156 48,135L64,129Q67,146 81,154" fill="#aa7546"/>
    <ellipse cx="48" cy="129" rx="22" ry="15" fill="#bb8755"/>
    <path d="M52,116l-8,-15Q62,101 64,115M118,154l16,-11 -5,20" fill="#aa7546"/>
    <path d="M60,114L69,90 62,69M67,94l16,-9 2,-15M64,79l-11,-5M55,113L48,89 37,80M48,93l-12,3" fill="none" stroke="#e4c392" stroke-width="4" stroke-linecap="round"/>
    <circle cx="42" cy="125" r="2.5" fill="#27251f"/><circle cx="26" cy="132" r="6" fill="#e24d43"/>
    <circle cx="24" cy="130" r="2" fill="#ffc3a2"/>
    <path d="M54,147l17,-7M88,147v45" stroke="#94313a" stroke-width="7"/>
    <circle cx="67" cy="149" r="5" fill="#efc777"/><path d="M65,152h4" stroke="#765329"/>
    <path d="M68,187l-5,28 19,8M109,187l-3,28 19,16" fill="none" stroke="#b78351" stroke-width="8" stroke-linecap="round"/>
    <path d="M80,222l7,3M123,230l6,3" stroke="#352a25" stroke-width="8" stroke-linecap="round"/>
    <!-- Gift sack, Santa's hat, coat, beard and mitten. -->
    <path d="M303,185Q294,128 323,116L322,103 344,108 352,101 353,121Q383,133 369,189Z" fill="#275b3b" stroke="#b6b57a" stroke-width="1.2"/>
    <path d="M320,120l35,4" stroke="#d6ac59" stroke-width="4"/>
    <path d="M258,142Q282,130 304,149L322,200H245Z" fill="#be3740"/>
    <path d="M246,182h67" stroke="#3b2e28" stroke-width="10"/><rect x="272" y="178" width="13" height="9" rx="1" fill="none" stroke="#f3c365" stroke-width="3"/>
    <ellipse cx="278" cy="116" rx="23" ry="25" fill="#efb18a"/>
    <path d="M254,110Q257,76 281,79Q305,73 315,101L303,104Q296,89 282,96" fill="#b62838"/>
    <circle cx="312" cy="105" r="9" fill="#fff5e6"/>
    <path d="M255,106Q276,96 296,108" fill="none" stroke="#fff5e6" stroke-width="10" stroke-linecap="round"/>
    <path d="M255,125Q264,135 274,128Q282,134 297,125Q301,150 279,164Q256,150 255,125" fill="#fff5e6"/>
    <ellipse cx="269" cy="125" rx="7" ry="5" fill="#f6c5a4"/><circle cx="262" cy="117" r="2" fill="#382d2a"/>
    <path d="M257,148l-18,17 -21,-5" fill="none" stroke="#be3740" stroke-width="15" stroke-linecap="round"/>
    <path d="M225,161l-3,9" stroke="#fff5e6" stroke-width="8"/><ellipse cx="213" cy="162" rx="9" ry="7" fill="#295c40"/>
    ${portrait(v, id, 327, 79, 88, 97, L, true)}
    <!-- The main sleigh; organizer identity remains separate from Santa. -->
    <path d="M219,181H430V221Q430,251 399,251H250Q222,251 210,227L194,195Q186,177 198,170Q209,166 215,176" fill="#a32635" stroke="#e6bd6d" stroke-width="2"/>
    <path d="M219,183H428" stroke="#fff5e6" stroke-width="7" stroke-linecap="round"/>
    <path d="M235,194H417V230Q417,240 401,240H252Z" fill="#771d2a" stroke="#da9d57"/>
    <text class="rt-fit" data-maxw="167" x="331" y="215" text-anchor="middle" font-size="19" font-family="Georgia,serif" fill="#fff4d8">${esc(v.name)}</text>
    <text class="rt-fit ss-mono" data-maxw="153" x="331" y="232" text-anchor="middle" font-size="8" letter-spacing="1.1" fill="#f5dca5">${esc(L('overlay.organisedBy'))}</text>
    <path d="M247,251l-8,19M397,251l8,19" stroke="#d9a64f" stroke-width="5"/>
    <path d="M433,273H232Q201,273 198,254Q196,243 207,242Q216,242 216,251" fill="none" stroke="#c58e3e" stroke-width="8" stroke-linecap="round"/>
    <path d="M432,270H232Q207,270 202,254" fill="none" stroke="#ffe6a6" stroke-width="2" stroke-linecap="round"/>
  </g>${sparkle(164, 107, 9)}${sparkle(136, 52, 5)}${sparkle(180, 244, 5)}`;
}

function state(v) {
  return `${v.isCurrent ? ' rt-car--current' : ''}${v.isSpotlit ? ' rt-car--spotlit' : ''}${(v.kind === 'engine' ? v.isDimmed : v.isDeparted) ? ' rt-car--departed' : ''}`;
}

function setTime(node, lines) {
  if (!node) return;
  const values = (lines ?? []).filter(Boolean).slice(0, 3);
  // Make a single hour/countdown prominent, with room for stacked time zones.
  const size = values.length === 3 ? 12 : values.length === 2 ? 14 : 18;
  const bottom = values.length === 3 ? 244 : values.length === 2 ? 243 : 237;
  const leading = values.length === 3 ? 12 : 16;
  node.setAttribute('font-size', String(size));
  node.replaceChildren(...values.map((line, i) => {
    const span = node.ownerDocument.createElementNS(SVG_NS, 'tspan');
    span.setAttribute('x', '121');
    span.setAttribute('y', String(bottom - (values.length - 1 - i) * leading));
    span.textContent = line;
    return span;
  }));
}

export function build(train, opts = {}) {
  const { doc } = opts, L = themeT(opts), vehicles = toVehicles(train);
  const id = `rt-sleigh-${++serial}`;
  let x = 2;
  const art = vehicles.map((v, i) => {
    const engine = v.kind === 'engine', width = engine ? ENGINE : CAR, at = x;
    x += width + GAP;
    // Position outside the animated group so flight cannot overwrite layout.
    return `<g transform="translate(${at},0)"><g class="rt-car${state(v)}" ${engine ? 'data-engine="1"' : `data-slot="${v.slotOrder}"`}><g class="ss-flight">
      ${i < vehicles.length - 1 ? `<path d="M${width-10},234q${(GAP+20)/2},9 ${GAP+20},0" fill="none" stroke="#e6bd6d" stroke-width="2"/>` : ''}
      ${engine ? locomotive(v, `${id}-${i}`, L) : coach(v, `${id}-${i}`, L)}
    </g></g></g>`;
  }).join('');
  const holder = doc.createElement('div');
  holder.innerHTML = `<svg class="rt-theme-sleigh" viewBox="0 0 ${Math.max(x-GAP+2, 1)} ${HEIGHT}" role="img"><title>${esc(vehicles.map(v => v.name).join(', '))}</title>${art}</svg>`;
  const node = holder.firstElementChild, refs = new Map();
  let engine;
  node.querySelectorAll('.rt-car').forEach((group, i) => {
    if (group.hasAttribute('data-engine')) engine = group;
    else {
      const ref = { group, time: group.querySelector('.ss-time') };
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
      node.closest('.rt-stage')?.classList.add('rt-stage--sleigh');
      fitAll(node);
    },
  };
}

// Bottom of the resting runners; flying animation does not alter alignment.
export const foot = FLOOR / HEIGHT;
export default { key: 'sleigh', ensureStyles, build, foot };

/**
 * Trainly Nightline — midnight coaches with a fire effect on the current slot.
 * Original SVG artwork for RaidTrainOverlay by GOPROSLOWYO (MIT).
 * Uses the original renderer and helpers. All moving parts sit outside the
 * static glow layer; state updates retain the existing train and animation.
 */
import { esc, avatarSVG, undulate, toVehicles, themeT } from "../shared-svg.js";
const H = 280,
  ENGINE = 270,
  COACH = 222,
  GAP = 10,
  WHEEL_Y = 234,
  WHEEL_R = 21;
export const key = "trainly-nightline";
const timeRows = (count = 1) => Math.max(1, Math.min(3, Number(count) || 1));
const extraHeight = (count) => (timeRows(count) - 1) * 13;
// Include the wheel stroke; decorative rails and the live glow may bleed below it.
export const foot = ({ maxTimeLines = 1 } = {}) => {
  const extra = extraHeight(maxTimeLines);
  return (WHEEL_Y + WHEEL_R + 1.25 + extra) / (H + extra);
};
const fontReadiness = new WeakMap();
let sequence = 0;
const font = (name) =>
  new URL(`./assets/fonts/${name}-latin-wght-normal.woff2`, import.meta.url)
    .href;
export function ensureStyles(doc) {
  if (doc.getElementById("rt-nightline-style")) return;
  const style = doc.createElement("style");
  style.id = "rt-nightline-style";
  style.textContent = `
    @font-face{font-family:NLManrope;src:url('${font("manrope")}') format('woff2');font-weight:200 800;font-display:swap}
    @font-face{font-family:NLUnbounded;src:url('${font("unbounded")}') format('woff2');font-weight:200 900;font-display:swap}
    @font-face{font-family:NLMono;src:url('${font("jetbrains-mono")}') format('woff2');font-weight:100 800;font-display:swap}
    .rt-theme-nightline{font-family:NLManrope,sans-serif;--rt-ride:.5}
    .rt-theme-nightline .nl-mono{font-family:NLMono,monospace}
    .rt-theme-nightline .nl-display{font-family:NLUnbounded,sans-serif}
    .rt-theme-nightline .nl-shell{stroke:#5e6c80;stroke-width:1.5}
    .rt-theme-nightline .nl-edge{stroke:#e7b483;stroke-width:2;opacity:.7}
    .rt-theme-nightline .nl-live-trim{fill:#ffb67f;opacity:0;transition:opacity .45s}
    .rt-theme-nightline .rt-car--current .nl-live-trim{opacity:1}
    .rt-theme-nightline .rt-car--current .nl-shell{stroke:#ffd1a0;stroke-width:2.8}
    .rt-theme-nightline .rt-car--current .nl-art{filter:drop-shadow(0 0 5px #ff9a6080)}
    .rt-theme-nightline .nl-current-halo{opacity:0;pointer-events:none;transition:opacity .45s}
    .rt-theme-nightline .rt-car--current .nl-current-halo{opacity:1;animation:nl-live-glow 3.2s ease-in-out infinite}
    .rt-theme-nightline .nl-current-outline{opacity:0;transition:opacity .45s}
    .rt-theme-nightline .rt-car--current .nl-current-outline{opacity:1}
    @keyframes nl-live-glow{0%,100%{opacity:.7}50%{opacity:1}}
    .rt-theme-nightline .nl-fire{opacity:0;pointer-events:none;transition:opacity .4s}
    .rt-theme-nightline .rt-car--current .nl-fire{opacity:1}
    .rt-theme-nightline .nl-flame{transform-box:fill-box;transform-origin:50% 100%}
    .rt-theme-nightline .rt-car--current .nl-flame{animation:nl-flame var(--f-time,1.3s) ease-in-out infinite alternate;animation-delay:var(--f-delay,0s)}
    .rt-theme-nightline .rt-car--current .nl-ember{animation:nl-ember 2.2s ease-out infinite;animation-delay:var(--e-delay,0s)}
    @keyframes nl-flame{0%{transform:scaleY(.8) skewX(-5deg);opacity:.84}55%{transform:scaleY(1.06) skewX(4deg);opacity:1}100%{transform:scaleY(.93) skewX(-2deg);opacity:.94}}
    @keyframes nl-ember{0%{transform:translate(0,0);opacity:0}15%{opacity:.9}100%{transform:translate(10px,-46px);opacity:0}}
    .rt-theme-nightline .nl-window-ring{stroke:#dcb387;stroke-width:1.5}
    .rt-theme-nightline .rt-car--spotlit .nl-window-ring{stroke:#86ded0;stroke-width:2.5}
    .rt-theme-nightline .rt-car--current .nl-window-ring{stroke:#ffce9c;stroke-width:2.5}
    .rt-theme-nightline .nl-spotlight{opacity:0;transition:opacity .35s}
    .rt-theme-nightline .rt-car--spotlit .nl-spotlight{opacity:1}
    .rt-theme-nightline .nl-stamp{opacity:0;transition:opacity .35s}
    .rt-theme-nightline .rt-car--departed .nl-stamp{opacity:1}
    .rt-theme-nightline .rt-car--departed .nl-art{opacity:.76}
    .rt-theme-nightline .nl-open .nl-shell{stroke:#9ab9a3}
    .rt-theme-nightline .nl-warm-light{opacity:.24}
    .rt-theme-nightline .rt-car--current .nl-warm-light{opacity:.5}
    .rt-theme-nightline .nl-wheel-center{fill:#f1b882}
    @media(prefers-reduced-motion:reduce){.rt-theme-nightline *{animation:none!important;transition:none!important}}
  `;
  doc.head.appendChild(style);
}
export function buildTrack({ doc, maxTimeLines = 1 }) {
  const rail = doc.createElement("div");
  rail.className = "rt-rails nl-rails";
  rail.style.cssText = `top:calc(var(--rt-th) * ${foot({ maxTimeLines })});height:calc(var(--rt-th) * .038);background:linear-gradient(#d9ad8280 0 10%,#111c2d 10% 35%,transparent 35%),repeating-linear-gradient(90deg,transparent 0 24px,#62728566 24px 29px,transparent 29px 48px);border-bottom:1px solid #7a889755;`;
  return rail;
}
function wheel(cx, r = WHEEL_R, extra = 0) {
  const cy = WHEEL_Y + extra;
  return `<g class="rt-wheel"><circle cx="${cx}" cy="${cy}" r="${r}" fill="#101929" stroke="#697b92" stroke-width="2.5"/><circle cx="${cx}" cy="${cy}" r="${r - 5}" fill="none" stroke="#91a4bc" stroke-width=".8"/>${Array.from({ length: 8 }, (_, i) => `<path d="M${cx} ${cy - r + 4}V${cy + r - 4}" stroke="#72869c" stroke-width="1.4" transform="rotate(${i * 22.5} ${cx} ${cy})"/>`).join("")}<circle class="nl-wheel-center" cx="${cx}" cy="${cy}" r="4.5"/></g>`;
}
function loco(v, id, L, extra) {
  const name = esc(v.name);
  return `<g transform="translate(0 ${extra})"><g class="nl-art">
    <path class="nl-shell" d="M19 214 10 194 23 149Q38 119 85 116H138V94Q138 80 151 80H242Q255 80 255 95V216Z" fill="url(#${id}-body)"/>
    <path d="M136 80Q138 70 153 70H244L257 82Z" fill="#8190a4"/><path d="M144 83H246" stroke="#e6b989" stroke-width="2"/>
    <path d="M31 151Q62 127 111 128H137V172H24Z" fill="url(#${id}-nose)"/><path d="M33 150Q70 135 130 136" fill="none" stroke="#f4bb88" stroke-width="3"/>
    <rect x="151" y="93" width="86" height="61" rx="10" fill="#111e2d" stroke="#dcb388" stroke-width="2"/>
    <rect x="157" y="99" width="34" height="48" rx="5" fill="url(#${id}-glass)"/><rect x="196" y="99" width="34" height="48" rx="5" fill="url(#${id}-glass)"/>
    ${avatarSVG(`${id}-organiser`, 213, 123, 19, v.image, v.name, "#f3c38e")}
    <path d="M164 104 181 104 163 132Z" fill="#fff8dd" opacity=".2"/>
    <rect x="60" y="96" width="24" height="25" rx="4" fill="#24354a" stroke="#7c8da3"/><rect x="56" y="94" width="32" height="6" rx="3" fill="#9aabbe"/>
    <path d="M13 201H253V214H19Z" fill="#ee916b"/><path d="M23 215H253" stroke="#fee0b4" stroke-width="2"/>
    <text x="139" y="182" text-anchor="middle" class="nl-display" fill="#f4eee4" font-size="23" font-weight="700" letter-spacing="-.7">TRAINLY</text>
    <text x="139" y="195" text-anchor="middle" class="nl-mono" fill="#9daec3" font-size="7.5" letter-spacing="3">N I G H T L I N E</text>
    <circle cx="28" cy="170" r="7" fill="#ffe4b4"/><circle cx="28" cy="170" r="11" fill="#ffbf6b" opacity=".17"/>
    <rect x="223" y="162" width="19" height="28" rx="3" fill="#101c2e" stroke="#5d7189"/>
    <path d="M226 168H239M226 174H239M226 180H239" stroke="#91a6bc"/>
    <path d="M55 225H211" stroke="#4d6078" stroke-width="12" stroke-linecap="round"/>
    <text class="nl-mono" data-nl-fit data-maxw="135" x="138" y="211" text-anchor="middle" font-size="9" font-weight="700" fill="#30231f">${name}</text>
    <rect class="rt-lead-anchor" x="145" y="74" width="101" height="1" fill="transparent"/>
  </g><g class="nl-front">${wheel(64)}${wheel(190)}
    <g class="rt-smoke" fill="#c4cbd2">${[0, 1, 2, 3, 4].map((n) => `<circle cx="${70 + n * 3}" cy="${88 - n * 6}" r="${5 + n * 0.8}"/>`).join("")}</g>
  </g></g>`;
}
function coach(v, id, L, extra, rows) {
  const open = v.isOpen;
  const stamp = esc(L("overlay.played"));
  const name = open ? esc(L("overlay.open")) : esc(v.name);
  const avatar = open
    ? `<circle cx="111" cy="131" r="23" fill="#1e3d37" stroke="#9cc5a8" stroke-width="1.5" stroke-dasharray="3 4"/><path d="M111 120V142M100 131H122" stroke="#b6dfbc" stroke-width="2.5" stroke-linecap="round"/>`
    : avatarSVG(
        `${id}-portrait-${v.slotOrder}`,
        111,
        131,
        29,
        v.image,
        v.name,
        "#d8b58a",
      );
  return `<g class="nl-current-halo" aria-hidden="true"><rect x="9" y="76" width="204" height="${149 + extra}" rx="18" fill="#ff995d" fill-opacity=".63" filter="url(#${id}-halo)"/></g>
  <g class="nl-fire" aria-hidden="true">
    ${[
      [-2, 53, 0.8],
      [24, 44, 1],
      [52, 58, 0.8],
      [144, 55, 0.85],
      [170, 40, 1.1],
      [197, 57, 0.8],
      [-12, 139, 0.8],
      [205, 148, 0.72],
    ]
      .map(
        ([x, y, s], i) =>
          `<g transform="translate(${x} ${y}) scale(${s})"><g class="nl-flame" style="--f-time:${1.1 + i * 0.11}s;--f-delay:${-i * 0.19}s"><path d="M17 52C-1 43 0 29 10 18C10 27 16 27 15 19C14 11 23 4 25 0C24 15 38 23 35 34C34 43 29 50 17 52Z" fill="url(#${id}-fire)"/><path d="M19 48C9 41 12 32 19 26C18 33 23 32 24 25C31 34 29 43 19 48Z" fill="#ffe6a2" opacity=".9"/></g></g>`,
      )
      .join("")}
    ${[
      [29, 52],
      [61, 65],
      [177, 44],
      [201, 69],
      [14, 123],
      [213, 135],
    ]
      .map(
        ([x, y], i) =>
          `<circle class="nl-ember" cx="${x}" cy="${y}" r="${i % 2 ? 1.6 : 2.1}" fill="#ffd78e" style="--e-delay:${-i * 0.36}s"/>`,
      )
      .join("")}
  </g>
  <g class="nl-art">
    <path class="nl-shell" d="M11 94Q11 79 29 79H193Q211 79 211 94V${213 + extra}Q211 ${222 + extra} 200 ${222 + extra}H22Q11 ${222 + extra} 11 ${213 + extra}Z" fill="url(#${id}-body)"/>
    <path d="M12 92Q12 73 31 73H191Q210 73 210 92" fill="#25374e" stroke="#63778f" stroke-width="1.5"/>
    <path class="nl-edge" d="M27 79H195" fill="none"/>
    <rect class="nl-current-outline" x="15" y="82" width="192" height="${136 + extra}" rx="12" fill="none" stroke="#ffb57f" stroke-width="1"/>
    <rect x="24" y="97" width="174" height="67" rx="10" fill="url(#${id}-window)" class="nl-window-ring"/>
    <rect x="26" y="99" width="170" height="63" rx="9" fill="#ffc58b" class="nl-warm-light"/>
    <path d="M30 105H70L30 148Z M155 104H184L154 134Z" fill="#ffefd7" opacity=".1"/>
    <path d="M68 102V158M154 102V158" stroke="#e0bd93" opacity=".3"/>
    ${avatar}
    <g stroke="#adbea5" opacity=".45" stroke-width="2"><path d="M37 119H56M37 125H56M37 131H56M37 137H56M166 119H185M166 125H185M166 131H185M166 137H185"/></g>
    <text class="nl-name" data-nl-fit data-maxw="174" x="111" y="190" text-anchor="middle" font-size="21" font-weight="750" fill="${open ? "#bbdabb" : "#f6eee3"}">${name}</text>
    <text class="nl-time nl-mono" x="111" y="208" text-anchor="middle" font-size="11.5" fill="#a4b5c8">${timeMarkup(v, L, rows)}</text>
    <rect class="nl-live-trim" x="22" y="${215 + extra}" width="178" height="5" rx="2.5"/>
    <path d="M22 ${214 + extra}H200" stroke="#bd8e65" opacity=".5"/>
    <path d="M42 ${225 + extra}H180" stroke="#4a5d74" stroke-width="11" stroke-linecap="round"/>
    <g class="nl-stamp"><rect x="75" y="61" width="72" height="19" rx="9.5" fill="#243647" stroke="#819297"/><text x="111" y="74" text-anchor="middle" class="nl-mono" data-nl-fit data-maxw="60" font-size="8.5" fill="#d3ddd1">${stamp}</text></g>
    <g class="nl-spotlight"><path d="m192 62 3 6 6 1-4.5 4.5 1 6.5-5.5-3-5.5 3 1-6.5L183 69l6-1Z" fill="#83dbcb"/></g>
  </g>
  <g class="nl-front">${wheel(47, WHEEL_R, extra)}${wheel(175, WHEEL_R, extra)}</g>
  <g class="rt-pointer rt-now-bob"><rect x="74" y="35" width="74" height="24" rx="12" fill="#ffad83"/><circle cx="87" cy="47" r="3" fill="#462f24"/><text x="117" y="51" text-anchor="middle" class="nl-mono" data-nl-fit data-maxw="46" font-size="11" font-weight="800" fill="#30211c">${esc(L("overlay.now"))}</text><path d="m105 58 6 7 6-7Z" fill="#ffad83"/></g>`;
}
function timeMarkup(v, L, rows) {
  const lines = (v.timeLines ?? []).slice(0, rows);
  if (v.isOpen)
    lines[0] = lines[0]
      ? `${L("overlay.signUp")} · ${lines[0]}`
      : L("overlay.signUp");
  return lines
    .map(
      (line, i) =>
        `<tspan class="nl-time-line" data-nl-fit data-maxw="174" x="111" y="${208 + i * 13}">${esc(line ?? "")}</tspan>`,
    )
    .join("");
}
function fitText(node) {
  node.querySelectorAll("[data-nl-fit]").forEach((el) => {
    if (typeof el.getComputedTextLength !== "function") return;
    el.removeAttribute("textLength");
    el.removeAttribute("lengthAdjust");
    const width = Number(el.getAttribute("data-maxw"));
    if (el.getComputedTextLength() > width) {
      el.setAttribute("textLength", String(width));
      el.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
  });
}
function fontsReady(doc) {
  if (!doc.fonts?.load) return null;
  if (!fontReadiness.has(doc)) {
    fontReadiness.set(
      doc,
      Promise.all([
        doc.fonts.load("750 21px NLManrope"),
        doc.fonts.load("700 23px NLUnbounded"),
        doc.fonts.load("500 11px NLMono"),
      ]).catch(() => {}),
    );
  }
  return fontReadiness.get(doc);
}
export function build(train, opts = {}) {
  const { doc } = opts,
    L = themeT(opts),
    vehicles = toVehicles(train),
    id = `nl-${++sequence}`;
  const rows = timeRows(opts.maxTimeLines),
    extra = extraHeight(rows);
  let x = 20;
  const xs = vehicles.map((v) => {
    const start = x;
    x += (v.kind === "engine" ? ENGINE : COACH) + GAP;
    return start;
  });
  const width = x + 10;
  const holder = doc.createElement("div");
  holder.innerHTML = `<svg class="rt-theme-nightline" viewBox="0 0 ${width} ${H + extra}" role="img" aria-label="Trainly Nightline animated train">
    <defs>
      <filter id="${id}-halo" x="-40%" y="-50%" width="180%" height="200%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="13"/></filter>
      <linearGradient id="${id}-fire" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#ed622f"/><stop offset=".52" stop-color="#ffad46"/><stop offset="1" stop-color="#ffe5a4"/></linearGradient>
      <linearGradient id="${id}-body" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2b3e57"/><stop offset=".47" stop-color="#182a40"/><stop offset="1" stop-color="#111e31"/></linearGradient>
      <linearGradient id="${id}-window" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#625745"/><stop offset="1" stop-color="#162736"/></linearGradient>
      <linearGradient id="${id}-glass" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffc58d"/><stop offset="1" stop-color="#9d6544"/></linearGradient>
      <linearGradient id="${id}-nose" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#354d64"/><stop offset="1" stop-color="#17263d"/></linearGradient>
    </defs>
    ${vehicles.map((v, i) => `${i ? `<path d="M${xs[i] - 17} ${210 + extra}H${xs[i] + 14}" stroke="#66798c" stroke-width="5" stroke-linecap="round"/>` : ""}<g class="nl-position" transform="translate(${xs[i]},0)"><g class="rt-car${v.isCurrent && v.kind !== "engine" ? " rt-car--current" : ""}${v.isSpotlit && v.kind !== "engine" ? " rt-car--spotlit" : ""}${(v.kind === "engine" ? v.isDimmed : v.isDeparted) ? " rt-car--departed" : ""}${v.isOpen ? " nl-open" : ""}" ${v.kind === "engine" ? 'data-engine="1"' : `data-slot="${v.slotOrder}"`}>${v.kind === "engine" ? loco(v, id, L, extra) : coach(v, id, L, extra, rows)}</g></g>`).join("")}
  </svg>`;
  const node = holder.firstElementChild;
  // SVG images can paint a broken-image symbol over the initials. Remove only
  // that image on failure so the existing portrait fallback remains visible.
  node.querySelectorAll('image').forEach(image => {
    image.addEventListener('error', () => image.remove(), { once: true });
  });
  const refs = new Map(
    [...node.querySelectorAll("[data-slot]")].map((el) => [
      Number(el.dataset.slot),
      el,
    ]),
  );
  const engine = node.querySelector("[data-engine]");
  return {
    node,
    update(next) {
      for (const v of toVehicles(next)) {
        if (v.kind === "engine") {
          engine?.classList.toggle("rt-car--departed", Boolean(v.isDimmed));
          continue;
        }
        const el = refs.get(v.slotOrder);
        if (!el) continue;
        el.classList.toggle("rt-car--current", Boolean(v.isCurrent));
        el.classList.toggle("rt-car--spotlit", Boolean(v.isSpotlit));
        el.classList.toggle("rt-car--departed", Boolean(v.isDeparted));
        const time = el.querySelector(".nl-time");
        const markup = timeMarkup(v, L, rows);
        // Keep the coach and its animations; only its clock's text nodes change.
        if (time.dataset.lines !== markup) {
          time.innerHTML = markup;
          time.dataset.lines = markup;
          fitText(time);
        }
      }
    },
    afterAttach() {
      // Fit synchronously, including inactive OBS scenes, then refit if local
      // fonts finish loading later. Detached copies are never measured again.
      fitText(node);
      fontsReady(doc)?.then(() => {
        if (node.isConnected) fitText(node);
      });
      undulate(node);
    },
  };
}
export default { key, ensureStyles, build, buildTrack, foot };

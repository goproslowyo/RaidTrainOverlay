/**
 * train-renderer: the Theme host. Owns the Theme-agnostic shell — the Stage
 * (vertical position), the Track (Mode traversal), and the marquee copies — and
 * dispatches the actual art to a Theme by `config.theme`.
 *
 * Two motion layers: the Mode traversal here translates the whole
 * Train across a stationary Track; each Theme owns its ambient animation (wheel
 * spin, smoke, per-Car undulation), which the base CSS below provides the shared
 * keyframes for. This module HOSTS Themes; it does not list them. The roster is
 * declared once in src/themes/registry.js, and config's enum and the
 * Configurator's labels derive from it — so adding a Theme in JS means the art
 * module plus one line of registry. Its name still has to be translated in the
 * 11 catalogs, and the Configurator's swatch and preview chip are still written
 * by hand (no build step, by design); test/theme-registry.test.js holds those
 * honest.
 */
import { THEMES, THEME_LOADERS } from './themes/registry.js';
import { breatherCycle } from './gap-choreography.js';
import { stageClock } from './stage-clock.js';

/**
 * config.theme → Theme, falling back to classic for unknown/unshipped keys.
 *
 * Synchronous, and deliberately so. The art arrives over the network now (#89),
 * but FETCHING is `loadTheme`'s job and the caller's moment to choose; resolving
 * is a lookup. Keeping it a lookup is what keeps `renderTrain` synchronous, and
 * keeping THAT synchronous is what makes a render one indivisible turn — the
 * property the whole shape rests on. With an `await` in here, `renderTrain`
 * clears the container AFTER the await, past the last point any caller can
 * interpose, so a render decided before the feed goes idle destroys the
 * **Upcoming card** the shell put up in the meantime. That was measured against
 * a negative control, not reasoned about.
 *
 * A key the roster KNOWS but nobody loaded throws, rather than quietly painting
 * classic. That throw is load-bearing pessimism: silently painting classic for a
 * Theme the user actually chose is precisely the failure #70 closed, and lazy
 * loading would otherwise re-open it along a new axis — not "the roster drifted"
 * but "the art had not arrived yet". A caller that has not loaded its art has a
 * bug, and a bug should be loud. Unknown keys still fall back, because that is a
 * runtime condition (a stale URL from an older release) rather than a caller bug.
 */
export function resolveTheme(key) {
  if (THEME_LOADERS[key] && !Object.hasOwn(THEMES, key)) {
    throw new Error(`RaidTrainOverlay: Theme "${key}" has not been loaded — await loadTheme(${JSON.stringify(key)}) before rendering.`);
  }
  const theme = THEMES[key] ?? THEMES.classic;
  if (!theme) {
    throw new Error('RaidTrainOverlay: no Theme has been loaded — await loadTheme(config.theme) before rendering.');
  }
  return theme;
}

/**
 * Theme-agnostic CSS, injected once. The Stage owns vertical position
 * (translateY); the Track owns the Mode's horizontal motion (translateX) —
 * separate elements so the two transforms never clobber each other. The ambient
 * primitives (undulation, wheel spin, smoke, pointer bob) are shared keyframes
 * every Theme's markup hooks into; reduced-motion disables them.
 */
function ensureBaseStyles(doc) {
  if (doc.getElementById('rt-train-style')) return;
  const style = doc.createElement('style');
  style.id = 'rt-train-style';
  style.textContent = `
    .rt-stage {
      position: absolute;
      left: 0;
      right: 0;
      /* Effective Train height = the --train-height baseline (overlay.html) ×
         the --train-scale multiplier (scale param). */
      --rt-th: calc(var(--train-height, 28vh) * var(--train-scale, 1));
      /* Clamp the Train within the canvas: --train-pos (0..1, the
         height param / 100) places it from top-flush (0) to bottom-flush (1),
         centred at 0.5. The Train is always fully on-canvas and a lower-third
         stays put when resized — no centre-anchored vertical clip.

         --rt-foot is the Theme's BASELINE: where its floor sits, as a fraction of
         --rt-th measured from the Stage top (set per Theme from theme.foot below).
         No Theme's art happens to end exactly at its layout box — some leave dead
         space below the wheels, some bleed past — so measuring the drop against the
         raw box made the height param mean a different thing on every Theme (floors landed
         anywhere from 20px below the canvas edge to 65px above it). Measuring it
         against the FLOOR instead makes height=100 mean "this Theme's floor rests on
         the bottom edge" everywhere, so a Preset needs no per-Theme nudge. Defaults
         to 1 (the old behaviour) for a Theme that declares no baseline. */
      top: calc(var(--train-pos, 0.5) * (100vh - var(--rt-th) * var(--rt-foot, 1)));
    }
    .rt-track {
      display: flex;
      align-items: center;
      width: max-content;
      /* Modes animate transform only — one composited layer, no layout work. */
      will-change: transform;
      /* Sit above the stationary Track. will-change already makes a stacking
         context, but z-index on a static box is ignored, so position it. */
      position: relative;
      z-index: 1;
    }
    /* The stationary Track (rails/ties) the Train rolls over:
       a full-canvas-width sibling of .rt-track, painted behind the Train and never
       given the Mode transform. The Theme owns its look + vertical placement (it
       inherits --rt-th here); this only fixes it stationary, full-width, behind. */
    .rt-rails {
      position: absolute;
      left: 0;
      width: 100vw;
      z-index: 0;
      pointer-events: none;
    }
    .rt-track > svg {
      flex: none;
      /* width:auto keeps the aspect ratio, so everything inside the viewBox
         scales together with the effective height. */
      height: var(--rt-th);
      width: auto;
      /* Let an undulating edge Car (Caboose right / Engine left) draw past the
         viewBox instead of being clipped by the SVG's own bounds. The
         viewBox has vertical headroom but no horizontal margin, and the layout
         box (which the marquee/pass timing measure via getBoundingClientRect)
         stays the viewBox width — so spacing is unchanged; only the few px of
         sway bleed past, into the wide marquee gap (the canvas edge still clips
         via overlay.html's overflow:hidden). Theme-agnostic: every Theme shares
         this undulation, so the headroom belongs here, not per-Theme. */
      overflow: visible;
    }

    /* The Now Marker pointer is always rendered; the current Car reveals it. */
    .rt-pointer { visibility: hidden; }
    .rt-car--current .rt-pointer { visibility: visible; }

    /* Conductor badge: pinned by the renderer over the Engine (every Theme), so the
       Organiser driving the loco reads clearly. Understated — a muted pill, not a
       bright slab, so it marks without overpowering the art. */
    .rt-lead {
      position: absolute; z-index: 5; pointer-events: none; white-space: nowrap;
      /* Anchored at the loco body top (pinLeadBadges); -108% sits the badge a small,
         size-scaled gap just above it — no longer floating high off the old -118%. */
      transform: translate(-50%, -108%);
      font: 700 calc(var(--rt-th) / 19) system-ui, "Segoe UI", sans-serif; letter-spacing: 0.08em;
      padding: 0.12em 0.6em; border-radius: 1em; background: rgba(18, 20, 26, 0.8);
      color: #f6cf5a; border: 1px solid rgba(244, 196, 48, 0.45); box-shadow: 0 0.1em 0.3em #0006;
    }
    /* Once the whole Event is over, the lead loco dims deeper than a played coach,
       so it reads clearly as finished (a played coach stays light + stamped). */
    .rt-stage [data-engine].rt-car--departed { opacity: 0.45; }
    /* The locomotive IS the organiser — it has no Slot, so it never "plays" one and
       must never carry a per-slot stamp. Some Themes render their stamp inside every
       car (incl. the loco) and reveal it on .rt-car--departed; post-event the engine
       gets that class (to dim, above) and the stamp would ride along. Suppress any
       stamp on the engine here, Theme-agnostically: every Theme names its stamp
       *-stamp (cl-stamp, hv-stamp, tk-stamp, dp-stamp, …). The engine still dims;
       it just isn't stamped. (Coaches are unaffected — this is scoped to [data-engine].) */
    .rt-stage [data-engine] [class*="-stamp"] { display: none !important; visibility: hidden !important; }

    /* Ambient animation: per-Car undulation, spinning spoked wheels,
       puffing smoke, and the Now Marker's bob. Compositor-only (transform/opacity).
       Undulation is a gentle side-to-side SWAY + a small ROCK about the wheel line
       — never a vertical bob (a train rides the rails, it doesn't bounce off them).
       transform-box/-origin pin the rock to each Car's own wheels so it can't turn
       into a position-dependent "wave" across the whole Train. The per-Car phase
       stagger (set after attach, softened in undulate() for long Trains) makes
       neighbours flex like an accordion without an exaggerated wave down the tail. */
    .rt-car {
      transform-box: fill-box; transform-origin: 50% 94%;
      animation: rt-undulate var(--rt-period, 3s) ease-in-out infinite;
    }
    /* Organic per-Car undulation. Sway (translateX) peaks at 0/50/100%
       and rock (rotate about the wheel line) at 25/75% — decorrelated WITHIN the
       cycle, so a Car rolls instead of sway-rocking in lock-step. Amplitude
       (--rt-sway/--rt-rock), period (--rt-period) and phase (animation-delay) are
       per-Car, set by undulate() with stable-random variation and scaled by the
       per-Theme Ride character (--rt-ride); that per-Car period spread is what
       decoheres the old mechanical travelling-wave. */
    @keyframes rt-undulate {
      0%   { transform: translateX(var(--rt-sway, 2.5px)) rotate(0deg); }
      25%  { transform: translateX(0) rotate(var(--rt-rock, 0.6deg)); }
      50%  { transform: translateX(calc(-1 * var(--rt-sway, 2.5px))) rotate(0deg); }
      75%  { transform: translateX(0) rotate(calc(-1 * var(--rt-rock, 0.6deg))); }
      100% { transform: translateX(var(--rt-sway, 2.5px)) rotate(0deg); }
    }
    .rt-wheel { transform-box: fill-box; transform-origin: 50% 50%; animation: rt-spin 2.1s linear infinite; }
    @keyframes rt-spin { to { transform: rotate(-360deg); } }
    /* transform-box/-origin pin each puff's scale to its OWN centre; without them
       an SVG puff scales about the viewBox origin, so it drifts back toward the
       chimney as it shrinks — reading as smoke going IN, not out (restores the
       mockup's .rt-smoke>* rule). */
    .rt-smoke > * { transform-box: fill-box; transform-origin: center; animation: rt-puff 2.1s ease-out infinite; opacity: 0; }
    .rt-smoke > *:nth-child(2) { animation-delay: 0.42s; }
    .rt-smoke > *:nth-child(3) { animation-delay: 0.84s; }
    .rt-smoke > *:nth-child(4) { animation-delay: 1.26s; }
    .rt-smoke > *:nth-child(5) { animation-delay: 1.68s; }
    @keyframes rt-puff {
      0% { transform: translateY(4px) scale(0.45); opacity: 0.9; }
      100% { transform: translateY(-30px) scale(1.55); opacity: 0; }
    }
    .rt-now-bob { animation: rt-bob 1.1s ease-in-out infinite; }
    @keyframes rt-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }

    @media (prefers-reduced-motion: reduce) {
      .rt-car, .rt-wheel, .rt-smoke > *, .rt-now-bob { animation: none !important; }
      .rt-smoke > * { opacity: 0; }
      /* The Breather clears the stage on a cycle; with reduced motion the
         Train simply stays put rather than fading away and back — and a Stage
         that never faded has nothing to be eased back from. */
      .rt-stage--breather, .rt-stage--breather-return { animation: none !important; }
    }
  `;
  doc.head.appendChild(style);
}

// This render has no empty stretch to choreograph anything into: a preview (no
// traversal at all), or a marquee whose streamer opted out of the Breather.
const NO_TIMING = Object.freeze({ kind: 'none' });

/** Per-render generated keyframes (durations depend on measured track width). */
function setModeStyle(doc, cssText) {
  let style = doc.getElementById('rt-train-mode-style');
  if (!style) {
    style = doc.createElement('style');
    style.id = 'rt-train-mode-style';
    doc.head.appendChild(style);
  }
  style.textContent = cssText;
}

// Base traversal velocity: 5.4% of the canvas width per second, times `speed`.
// Viewport-relative like everything else: the same Event crosses a
// 720p and a 1080p source in the same wall-clock time. Eased 10% → 8% → 6% → 5.4%
// (the last after real-OBS testing) so a Broadcaster's name is readable
// as the Train rolls by; `speed` scales from here, default 1 = this pace.
const BASE_VELOCITY_VW_PER_SEC = 0.054;
// Gap between marquee Train copies, as a fraction of the canvas width.
const MARQUEE_GAP_VW = 0.04;

/**
 * Start the Mode animation on the track. Reads layout once (one measure, then
 * writes) — keyframes are generated because durations depend on Train length.
 *
 * Returns this Mode's TAGGED TIMING — the empty stretch the Upcoming card can be
 * choreographed into, and which kind of stretch it is (see renderTrain).
 *
 * `mode=pass`: one infinite animation whose period is the Pass interval; the
 * traversal occupies the leading fraction of the keyframes and the Train holds
 * off-screen for the rest, so "one Pass every N minutes" is pure CSS — no
 * timers to drift or be throttled. An interval shorter than the traversal
 * clamps to back-to-back Passes.
 *
 * `mode=marquee`: enough Train copies to cover the canvas plus one, translated
 * by exactly one repeating unit (copy + gap) per loop — at the loop point the
 * next copy occupies the first one's start position, so the jump is invisible.
 */
function applyMode(doc, track, config, buildCopy, marqueeGap) {
  // The mount's own window: the Mode's geometry is measured against the scene
  // this Track was built into, not whatever page happens to be global.
  const view = doc.defaultView ?? window;
  // Preview ROLL (Configurator + preview page): a continuous right-to-left sweep so you
  // can watch the whole Train roll past, looping at once rather than waiting the Pass
  // interval (minutes). A single Theme rolls at the real traversal velocity; Shuffle's
  // showcase rolls brisk so each Theme sweeps fully past in a few seconds before the
  // next cycles in. Mode-agnostic; it just shows the motion and the art rolling by.
  if (config?.previewRoll) {
    const rollSpeed = config?.speed > 0 ? config.speed : 1;
    const boost = config?.shuffleRoll ? 3 : 1;
    const vw = view.innerWidth;
    const rollVelocity = BASE_VELOCITY_VW_PER_SEC * vw * rollSpeed * boost;
    const sweepSec = (track.getBoundingClientRect().width + vw) / rollVelocity;
    setModeStyle(doc, `
      @keyframes rt-preview-roll {
        from { transform: translateX(100vw); }
        to { transform: translateX(-100%); }
      }
      .rt-track--proll { animation: rt-preview-roll ${sweepSec}s linear infinite; }
    `);
    track.style.transform = 'translateX(100vw)';
    track.classList.add('rt-track--proll');
    return NO_TIMING;
  }

  // Preview/showcase (?preview=1): a STILL, centred Train that never traverses, so
  // the whole Train is visible to study (or screenshot). The per-Car ambient motion
  // (undulation, wheels, smoke) still plays — only the Mode traversal is suppressed.
  if (config?.preview) {
    const trackWidth = track.getBoundingClientRect().width;
    const tx = Math.max((view.innerWidth - trackWidth) / 2, 8);
    track.style.transform = `translateX(${tx}px)`;
    return NO_TIMING;
  }

  // The Track's fade durations, shared by both Modes: the pass gap fades the
  // rails, and a marquee Breather fades the whole Stage over the same spans.
  const fadeInSec = Number.isFinite(config?.trackfadein) ? config.trackfadein : 15;
  const fadeOutSec = Number.isFinite(config?.trackfadeout) ? config.trackfadeout : 10;
  const speed = config?.speed > 0 ? config.speed : 1;
  const viewportWidth = view.innerWidth;
  const velocity = BASE_VELOCITY_VW_PER_SEC * viewportWidth * speed;

  if (config?.mode === 'marquee') {
    // A connected ribbon can opt into zero spacing between copies. Other
    // themes keep the established 4vw gap. Never let zero layout width create
    // an unbounded copy count in a hidden/constructed document.
    const gapVw = Number.isFinite(marqueeGap) && marqueeGap >= 0 ? marqueeGap : MARQUEE_GAP_VW;
    const gapPx = gapVw * viewportWidth;
    track.style.gap = `${gapVw * 100}vw`;
    const measuredWidth = track.getBoundingClientRect().width;
    const unitWidth = measuredWidth > 0 ? measuredWidth + gapPx : Math.max(viewportWidth || 1, 1);
    const copies = Math.max(2, Math.ceil(viewportWidth / unitWidth) + 1);
    for (let i = 1; i < copies; i += 1) track.appendChild(buildCopy());
    let marqueeCss = `
      @keyframes rt-marquee {
        from { transform: translateX(0); }
        to { transform: translateX(${-unitWidth}px); }
      }
      .rt-track--marquee { animation: rt-marquee ${unitWidth / velocity}s linear infinite; }
    `;
    // The Breather: marquee has no gap, so the cycle manufactures one. Every
    // ~3 minutes the whole Stage — Train AND Track together — clears, the
    // Upcoming card takes the empty stage alone, and both return.
    //
    // It clears by FADING, not by running off. "The Track never moves" rules
    // out sliding it, and holding the Train off-screen instead would mean
    // carrying enough Train copies to cover three minutes of crawl (a dozen or
    // more full SVG Trains on an OBS source) purely to buy an exit. One
    // opacity animation on the Stage costs nothing per frame and clears the
    // stage just as completely. The crawl keyframe above is untouched: it
    // simply carries on, unseen, behind the fade.
    //
    // trackvis is deliberately not consulted — it stays a no-op on marquee, so
    // there is one Breather choreography rather than two.
    const cycle = breatherCycle({
      upcycleSec: config?.upcycle,
      style: config?.upstyle,
      upscrollSec: config?.upscroll,
      fadeOutSec,
      fadeInSec,
      // Only when there is actually a card to show: a Breather with nothing to
      // put in it is just the Train vanishing for no reason.
      enabled: Boolean(config?.user && config?.upcoming && config?.upgap && !config?.uponly),
    });
    if (cycle) {
      const pct = (sec) => (sec / cycle.cycleSec) * 100;
      const crawlPct = pct(cycle.crawlSec);
      marqueeCss += `
        @keyframes rt-breather {
          0%, ${crawlPct}% { opacity: 1; }
          ${crawlPct + pct(cycle.fadeOutSec)}%, ${100 - pct(cycle.fadeInSec)}% { opacity: 0; }
          100% { opacity: 1; }
        }
        .rt-stage--breather { animation: rt-breather ${cycle.cycleSec}s linear infinite; }
        /* Switched OFF mid-Breather, the Stage must not cut back: this one-shot
           ramp carries it from wherever the fade had got to up to full opacity,
           at the Breather's own fade-in RATE. Caught mid-fade-in, what is left
           to run is exactly what a natural return would have had left. Caught
           mid-fade-OUT, or anywhere across the empty stretch, it is deliberately
           SHORTER than that: the Breather is over, so there is nothing left to
           finish fading down for, and the Stage comes straight back up at the
           rate it would have come back at. A negative animation-delay starts it
           partway up — the same trick the card's layer uses. Its own keyframe
           NAME, because a rule that merely re-timed the Breather's own would
           seek the animation already running instead of starting one.
           At trackfadein=0 this ramp is 0s, so the return IS a cut. Named
           rather than fixed: 0 is a legal setting documented as "an instant
           cut", and the Breather's own return is a cut at that setting too, so
           easing here would be the one fade that setting did not switch off. */
        @keyframes rt-breather-return { from { opacity: 0; } to { opacity: 1; } }
        .rt-stage--breather-return { animation: rt-breather-return ${cycle.fadeInSec}s linear 1; }
      `;
    }
    // The keyframes are generated here; the CLASS is not applied. The renderer
    // can only tell whether a Breather is CONFIGURED — whether there is actually
    // a card to put in one depends on the Horizon, which the caller owns. Applied
    // eagerly, the Stage committed to a Breather the caller might switch straight
    // back off, so it briefly fades for nothing. Only the caller switches it on,
    // through the handle's setBreather.
    setModeStyle(doc, marqueeCss);
    track.classList.add('rt-track--marquee');
    return cycle ? { kind: 'breather', ...cycle } : NO_TIMING;
  }

  const intervalMins = config?.interval > 0 ? config.interval : 15;
  const trackWidth = track.getBoundingClientRect().width;
  const traversalSec = (trackWidth + viewportWidth) / velocity;
  const periodSec = Math.max(intervalMins * 60, traversalSec);
  const holdFrom = (traversalSec / periodSec) * 100;
  // visibility flips to hidden exactly at the hold boundary so the held-off-screen
  // Train can't peek back into view: at translateX(-100%) the Caboose's trailing
  // edge sits at the left viewport edge, and its ambient sway (plus the edge-Car
  // overflow:visible bleed) would otherwise show a stray sliver during the hold.
  // The CSS visibility step keeps it `visible` through the whole traversal (0→hold)
  // and only goes `hidden` for the off-screen hold (hold→100); 0% restores visible.
  let css = `
    @keyframes rt-pass {
      0% { transform: translateX(100vw); visibility: visible; }
      ${holdFrom}%, 100% { transform: translateX(-100%); visibility: hidden; }
    }
    .rt-track--pass { animation: rt-pass ${periodSec}s linear infinite; }
  `;
  // Periodic Track visibility (track=periodic): fade the stationary rails OUT
  // during the off-screen hold between Passes, and back IN just before the next
  // Pass enters — so the Overlay goes fully empty between Passes. Opacity-only,
  // on the same period as rt-pass (own animation name, so the shuffle
  // rt-pass-boundary listener ignores it). The Track never moves: this is a fade,
  // not a slide. A no-op when the Theme draws no rails, or when the interval is
  // so short there's effectively no gap to fade into.
  const rails = track.parentElement?.querySelector('.rt-rails');
  const holdPct = 100 - holdFrom; // the empty gap, as a % of the period
  // Each fade is clamped to ≤40% of the gap so a sliver of true-empty always
  // survives even at short intervals (graceful degradation).
  const fadeOutPct = Math.min((fadeOutSec / periodSec) * 100, 0.4 * holdPct);
  const fadeInPct = Math.min((fadeInSec / periodSec) * 100, 0.4 * holdPct);
  // The gap's true-empty stretch, handed back for the between-Pass card. Computed
  // whether or not the rails actually fade: the card's choreography is keyed to
  // the Pass period ALONE, so trackvis=always behaves identically — one rule.
  const timing = {
    kind: 'pass',
    periodSec,
    emptyFromSec: ((holdFrom + fadeOutPct) / 100) * periodSec,
    emptyToSec: ((100 - fadeInPct) / 100) * periodSec,
  };
  if (config?.track === 'periodic' && rails && holdPct > 1) {
    // The looping keyframe only fades in AHEAD of later Passes (its tail leads into
    // the next Pass), so on load — and on every shuffle re-render — the rails would
    // pop in at full opacity on the FIRST roll. A one-shot intro fades them up as that
    // first Train rolls in, over the same duration, capped at the traversal so it hands
    // opacity off to the loop (which holds 1 while the Train crosses) with no jump. It's
    // listed last so it wins over the loop while it runs; skipped when fade-in is 0.
    const introSec = Math.min((fadeInPct / 100) * periodSec, traversalSec);
    const intro = fadeInSec > 0;
    css += `
      @keyframes rt-rails-periodic {
        0%, ${holdFrom}% { opacity: 1; }
        ${holdFrom + fadeOutPct}%, ${100 - fadeInPct}% { opacity: 0; }
        100% { opacity: 1; }
      }
      ${intro ? '@keyframes rt-rails-intro { from { opacity: 0; } to { opacity: 1; } }' : ''}
      .rt-rails--periodic { animation: rt-rails-periodic ${periodSec}s linear infinite${intro ? `, rt-rails-intro ${introSec}s linear` : ''}; }
    `;
    rails.classList.add('rt-rails--periodic');
  }
  setModeStyle(doc, css);
  // Frame one is off-screen right — a Pass begins immediately on load.
  track.style.transform = 'translateX(100vw)';
  track.classList.add('rt-track--pass');
  return timing;
}

/**
 * What `rt-breather` paints `elapsedSec` into its cycle: full opacity through
 * the crawl, down across the fade-out, nothing across the empty stretch, back
 * up across the fade-in. The same four numbers that keyframe is generated from,
 * read as a value rather than as percentages — which is what lets a Breather
 * switched off mid-fade be eased back from where it actually is instead of cut.
 * It mirrors the keyframe above and moves with it.
 *
 * Pure — no DOM and no clock, so the one clock read stays at the switch and
 * this stays a rule a test can ask directly.
 */
export function breatherOpacityAt(elapsedSec, { cycleSec, crawlSec, fadeOutSec, fadeInSec } = {}) {
  if (!(cycleSec > 0)) return 1;
  // No floor, because a floor here was a no-op that read as a safeguard. It
  // used to say `Math.max(0, elapsedSec)`, and `crawlSec` is never below
  // MIN_CRAWL_SEC (60), so every negative already fell into the crawl branch
  // below and answered 1 with or without it — deleting it left all 502 tests
  // green, including one whose message named it.
  //
  // What matters is what that 1 MEANS for a negative: full opacity is the
  // branch that applies no ramp at all, so a backward step reads as "nothing to
  // ease" and the Stage cuts. On a wall clock that was the MECHANISM by which
  // #88 came back, not a guard against it (a -100s step measured 0.6674,
  // against 0.66742 for ripping the class off outright). Nothing arithmetic
  // here can fix that. What fixes it is the caller's epoch being monotonic —
  // see src/stage-clock.js — so elapsedSec cannot run backwards in the first
  // place.
  const at = elapsedSec % cycleSec;
  if (at <= crawlSec) return 1;
  if (at < crawlSec + fadeOutSec) return 1 - (at - crawlSec) / fadeOutSec;
  const fadeInFrom = cycleSec - fadeInSec;
  if (at <= fadeInFrom) return 0;
  return (at - fadeInFrom) / fadeInSec;
}

/*
 * The clock this module's epoch is read on lives in src/stage-clock.js, because
 * src/gap-card.js phases its own generated keyframe on the same timeline and
 * neither module may own the other's clock. See that module for the whole
 * argument and the measurements.
 */

/**
 * Render the Train into `container`, replacing previous content. The selected
 * Theme builds the art; this host wires up the Stage/Track and the Mode. Built
 * once; the returned handle updates time state in place (per copy) so a timer
 * tick never restarts a running Mode or ambient animation. Structural changes
 * (lineup edits) call renderTrain again — an animation restart is fine there.
 *
 * The handle also carries what the caller needs to choreograph the Upcoming card
 * against this Train: the Mode's tagged `timing`, and the Breather switch bound
 * to the Stage just built. Both belong to THIS render — nothing here outlives it.
 */
export function renderTrain(train, container, config) {
  const theme = resolveTheme(config?.theme);
  // The Document comes from the mount, once, and is threaded through everything
  // below — the Theme-agnostic shell here AND the Theme itself. `ensureStyles(doc)`
  // and the `doc` on the build context are part of the Theme contract
  // (docs/authoring-a-theme.md), so a Theme's own stylesheet and every Car of art
  // land in the same document as the Stage. A Train mounts anywhere: hand
  // renderTrain a container from a constructed Document or an iframe and the whole
  // Train — Stage, Track, art, stylesheets — is built there.
  const doc = container.ownerDocument ?? document;
  ensureBaseStyles(doc);
  theme.ensureStyles(doc);
  container.replaceChildren();

  // The Stage fixes vertical position (height param → translateY); the Track
  // carries the Mode's horizontal motion (translateX). The Train never moves
  // within the Track. Two elements so the transforms compose without clobbering.
  const stage = doc.createElement('div');
  stage.className = 'rt-stage';
  const track = doc.createElement('div');
  track.className = 'rt-track';

  // tz zone count reserves vertical room for the stacked time block per Car.
  const maxTimeLines = config?.tz?.length || 1;
  // The Theme's baseline (see --rt-foot in the base CSS): `height` drops the Train
  // until its FLOOR — not its layout box — reaches the bottom edge, so every Theme
  // bottoms out identically. A Theme with no declared baseline falls back to 1.
  //
  // A Theme whose box is content-driven declares `foot` as a FUNCTION of the render
  // context instead of a constant, because its floor moves with the content (the
  // pre-redesign synthwave stacked one time line per tz zone inside its card; no
  // roster Theme currently does). That is why this is stamped after maxTimeLines
  // is known.
  const declaredFoot = typeof theme.foot === 'function' ? theme.foot({ maxTimeLines }) : theme.foot;
  stage.style.setProperty('--rt-foot', String(Number.isFinite(declaredFoot) ? declaredFoot : 1));
  // Every built copy (the first, plus any marquee duplicates) is collected so a
  // time tick updates all of them — and afterAttach runs once each are in the DOM.
  // afterAttach must run SYNCHRONOUSLY (see the call below): it needs the DOM, not
  // a paint.
  const built = [];
  const buildCopy = () => {
    const copy = theme.build(train, { doc, config, maxTimeLines });
    built.push(copy);
    return copy.node;
  };
  track.appendChild(buildCopy());
  // The stationary Track (rails/ties) the Train rolls over.
  // Built once — never inside buildCopy, so marquee never duplicates it — and added
  // as a sibling behind .rt-track (a Theme may omit it; the renderer tolerates that).
  const rails = theme.buildTrack?.({ doc, config, maxTimeLines });
  if (rails) stage.appendChild(rails);
  stage.appendChild(track);
  container.appendChild(stage);
  const timing = applyMode(doc, track, config, buildCopy, theme.marqueeGap);
  // Resolved once, from THIS Stage's Document, so the epoch and the read that
  // measures against it can never turn out to be two different clocks.
  const now = stageClock(doc);
  // When `rt-stage--breather` last landed, which IS when `rt-breather` started,
  // so the cycle's phase is known without reading a frame back out of the Stage.
  let breatherFrom = 0;
  // The post-attach pass — every Theme's shrink-to-fit (fitAll) and the lead badge.
  // NEVER defer this to requestAnimationFrame. rAF only runs at a rendering
  // opportunity, so in a document that is never painted the callback sits queued and
  // the pass never runs: names render at full size, a name too wide for its Car wraps
  // to a second line, and the extra line pushes the Train past its baseline so
  // `height=100` clips it. A permanently hidden document holds that state forever; one
  // that is later shown gets it until the first frame after it becomes visible.
  // Nothing here needs a paint — only layout. Every read below (scrollWidth,
  // getBoundingClientRect, getComputedTextLength) forces the style+layout it needs, so
  // running synchronously is correct on its own terms, not because applyMode happened
  // to measure first (applyMode writes styles after its last read — layout is dirty here).
  for (const copy of built) copy.afterAttach?.();
  pinLeadBadges(doc, track, config);

  return {
    /** In-place time-state update: classes and text only, never structure. */
    updateTime(nextTrain) {
      for (const copy of built) copy.update(nextTrain);
    },
    /**
     * THIS render's empty stretch, tagged by which kind it is — a `pass` gap, the
     * `breather` a marquee cycle manufactures, or `none` when this Mode has
     * neither (a preview, or a marquee whose streamer opted out). Both kinds
     * carry `{ periodSec, emptyFromSec, emptyToSec }`, which is what
     * gap-choreography's gapSchedule reads; a `breather` carries the rest of its
     * cycle too. The caller reads the TAG rather than working the kind back out
     * from the shape — and reads it off the handle, so it can never be a stale
     * fact left over from some earlier render on a different Stage.
     */
    timing,
    /**
     * Turn the Breather on or off, on the Stage this render built. The renderer
     * can only tell whether a Breather is CONFIGURED; whether there is actually a
     * card to put in one depends on the Horizon, which the caller owns — so the
     * caller has the last word, and this keeps the DOM detail on this side of the
     * seam. A no-op when this render has no Breather.
     *
     * Off is not the mirror image of on. A Breather ENDS by fading the Stage
     * back — "Train and Track together, by a fade, never a slide" — so the
     * switch thrown mid-Breather (the **Horizon** empties on one resolve tick)
     * must end it the same way rather than restoring full opacity in one frame,
     * which measured a 0.67 jump on a single frame (#88). The Stage is handed
     * the one-shot return keyframe instead, seeded by its phase: the fade it was
     * in is finished upwards, and only then is the Stage plain again.
     */
    setBreather(on) {
      if (timing.kind !== 'breather') return;
      const classes = stage.classList;
      if (on) {
        // Already running: nothing here may be re-run. Every resolve tick that
        // finds the Horizon still full asks for the Breather again, and without
        // this the class would be re-added — restarting a three-minute
        // `rt-breather` from 0% — and the epoch would move with it, so the
        // Stage's phase would become the phase of whichever tick last fired.
        // That is #85's subject, on this side of the seam.
        if (classes.contains('rt-stage--breather')) return;
        // A return still easing back is over. `rt-breather` opens at 0%, which
        // is FULL opacity, so taking the Stage back mid-ramp steps it up from
        // wherever the ramp had got to — the review that found this measured 0.949
        // in one frame, larger
        // than the cut #88 fixed. It is held out of reach rather than handled,
        // and what holds it there starts with a cadence constant three modules
        // away: the Live Link resolve tick is floored at 15 minutes
        // (DEFAULT_RESOLVE_MIN in src/live-link-feed.js, and `refreshMinutes`
        // in src/config.js floors any value a streamer chooses to 15 as well),
        // while this ramp lasts at most `trackfadein`, capped at 120s. So the
        // Horizon does not empty and refill inside one ramp. The one thing that
        // emits twice within a tick — annotateMySlots painting cache-first and
        // then refining — cannot do it either, because it preserves the row
        // count, so an empty emit is never followed by a full one. Shorten that
        // cadence below the ramp and this becomes reachable; nothing nearer
        // than those three facts guards it, and all three are now asserted in
        // test/train-timing.test.js rather than only described here — the
        // cadence at its JITTERED floor (765s, not the nominal 900), the cap,
        // and the row count. The one residual the three do not close: a
        // window-spec Horizon re-filters per emit against a fresh `now`, so its
        // edge can admit a train between the two emits of one tick. Arithmetic
        // rather than impossibility, and vanishingly improbable.
        classes.remove('rt-stage--breather-return');
        stage.style.animationDelay = '';
        // The class landing is the cycle's epoch — one clock read, at the one
        // moment it moves, and the same moment the card re-seeds against (#85).
        // The two epochs never have to agree with EACH OTHER: they feed two
        // different keyframes (`rt-breather` here, `rt-gap-card` in
        // src/gap-card.js) and neither module reads the other's. What each must
        // agree with is the timeline its OWN keyframe runs on — and both now
        // do, because both take their clock from src/stage-clock.js. An earlier
        // note here read that independence as licence for the card to stay on
        // `Date.now()`. It was not: the question a shared epoch would raise is
        // not the question either epoch has to answer.
        breatherFrom = now();
        classes.add('rt-stage--breather');
        return;
      }
      // Already off, or already easing back: neither has a fade to finish, and
      // this guard is the only thing that says so. It is reached constantly —
      // gap-card's `clear()` throws the switch off on every empty-Horizon tick,
      // and `restart` throws it off again on a handle swap — so without it a
      // redundant off-call reads an epoch that has gone stale, lands in a fade
      // phase it was never in, and ramps a Stage that never faded up from
      // nothing. Deleting the line was invisible to the suite until the case
      // was written down; it is red now, in test/train-timing.test.js's
      // "switching the Breather OFF when it is already off changes nothing".
      if (!classes.contains('rt-stage--breather')) return;
      classes.remove('rt-stage--breather');
      const opacity = breatherOpacityAt((now() - breatherFrom) / 1000, timing);
      // Between the fades, at full opacity — and ONLY there. Nothing to ease,
      // and the class coming off is invisible. The threshold is full opacity
      // rather than anything below it because every opacity under 1 is a Stage
      // mid-fade, and cutting one of those back is exactly #88.
      if (opacity >= 1) {
        stage.style.animationDelay = '';
        return;
      }
      // The class and this inline delay outlive the one-shot — nothing clears
      // them when it ends, because clearing would want a listener this design
      // deliberately has none of. The linger is bounded, though: the next
      // `setBreather(true)` removes the class and blanks this delay before it
      // does anything else, and any re-render builds a fresh Stage. So the
      // exposure is a Stage that never gets another Breather, not every Stage.
      // Harmless only while `.rt-stage--breather-return` is the ONLY
      // rule that puts an `animation` on `.rt-stage`: an inline LONGHAND beats
      // a stylesheet SHORTHAND, so a future `animation:` on `.rt-stage` would
      // silently inherit this stale negative seed. Add one and clear this here.
      stage.style.animationDelay = `-${(opacity * timing.fadeInSec).toFixed(3)}s`;
      classes.add('rt-stage--breather-return');
    },
  };
}

/** Pin a LEAD badge over each Engine Car (incl. marquee copies) so the first
 *  streamer reads clearly as the lead on any Theme. It lives in the moving Track
 *  so it rides along, and is measured after layout so it sits over the loco art
 *  whatever shape the Theme drew. */
function pinLeadBadges(doc, track, config) {
  const conductor = config?.t ? config.t('overlay.conductor') : 'CONDUCTOR';
  const trackRect = track.getBoundingClientRect();
  for (const engine of track.querySelectorAll('[data-engine]')) {
    // Anchor the badge to the loco BODY itself — the `-art` group, which is the loco's
    // drawn body and (crucially) EXCLUDES the smoke/front layers and the always-in-DOM
    // (hidden) NOW pointer that inflate the car's bounding box. Earlier this anchored to
    // the first COACH's top, but that line varies per Theme and is polluted by those
    // hidden/tall elements, so the badge floated far above the loco (comic/paper/bullet)
    // or dropped onto a coach's sign (departures). The body top + a small CSS gap
    // (translateY in .rt-lead) puts it a consistent hair above every loco. Falls back to
    // the whole car only for Themes with no `-art` group (their car top is the body top).
    // A Theme whose loco art is tall in an awkward way (e.g. classic's smokestack
    // sits high in cl-art) can place an explicit, invisible `.rt-lead-anchor` at the
    // exact line the badge should sit above; otherwise use the loco body (`-art`).
    const body = engine.querySelector('.rt-lead-anchor') ?? engine.querySelector('[class$="-art"]') ?? engine;
    const rect = body.getBoundingClientRect();
    if (!rect.width) continue;
    const badge = doc.createElement('div');
    badge.className = 'rt-lead';
    badge.textContent = conductor;
    badge.style.left = `${rect.left - trackRect.left + rect.width / 2}px`;
    badge.style.top = `${rect.top - trackRect.top}px`;
    track.appendChild(badge);
  }
}

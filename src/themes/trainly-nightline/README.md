# Trainly Nightline

Midnight-blue passenger coaches, warm portrait windows, and animated flames on the current scheduled slot. The fire uses the existing `isCurrent` schedule state; it does not imply Twitch live detection. Spotlight remains a separate mint star, including when a coach is also current. Played slots retain their names and portraits.

The theme works with the shared RaidPal, Trainly, demo and manual lineup models. It adds no network client or theme-specific URL parameters. The renderer still controls travel, placement and scale. All theme motion is CSS; reduced motion leaves a stationary fire silhouette, bright outline and NOW badge while stopping the fire, ember and halo animations. Existing renderer traversal follows its existing behavior.

Up to three time zones fit in separate rows. Coaches and the baseline grow together. Names, translated badges and times shrink only when necessary; fitting runs synchronously and repeats after bundled fonts finish loading. Missing portraits keep the shared initials fallback. Every SVG copy has unique gradient, filter and clipping identifiers.

## Assets and attribution

Train artwork is original SVG by mrkoopz, under the repository's MIT license. Fonts are unmodified Latin variable WOFF2 files from `@fontsource-variable/manrope`, `@fontsource-variable/unbounded`, and `@fontsource-variable/jetbrains-mono` version 5.3.0, under the SIL Open Font License 1.1. Each family's full license notice is bundled beside its font in `assets/fonts/`. No demo portraits or Trainly application files are included in this theme.

Designed and contributed by mrkoopz of [Trainly by NBHD](https://www.trainlybynbhd.com). It does not create a separately hosted or rebranded overlay. It is a pick-only Theme: `theme=shuffle` never draws it.

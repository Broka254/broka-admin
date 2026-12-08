# AURORA UI kit

This is the working reference for the AURORA visual upgrade. The foundation
lives in [`app/globals.css`](../app/globals.css) (the "AURORA DECK layer"
section) and in the shared primitives
([`components/intelligence/visuals.tsx`](../components/intelligence/visuals.tsx),
[`components/ui/primitives.tsx`](../components/ui/primitives.tsx),
[`components/jarvis/ui/primitives.tsx`](../components/jarvis/ui/primitives.tsx)).
Page work composes these; it does not reinvent surfaces.

Read [`AURORA_UPGRADE_PLAN.md`](AURORA_UPGRADE_PLAN.md) for the direction first.

## Rules

1. **Do not change data, hooks, contracts or wording that states what is
   missing.** The admin never invents a figure. Visual upgrades only.
2. **Keep every heading, label, `aria-*`, `role`, `data-testid` and text the
   tests assert.** Restructure markup only when the accessible result is
   identical.
3. **Do not edit `app/globals.css`** or shared primitives owned by the Lead. If
   a page needs a keyframe that does not exist, put it in a CSS module next to
   the component (`components/<area>/<name>.module.css`) or use Tailwind
   arbitrary values.
4. **Motion is decoration.** Every new animation must be off under
   `prefers-reduced-motion: reduce`. Prefer transition/opacity/transform.
   Nothing loops in the reader's eyeline except very slow ambient drift.
5. **No new dependencies.** No layout libraries, no animation packages.
6. **No browser storage.** The authenticated shell forbids it.
7. Keep components client/server boundaries as they are.

## Foundation classes (globals.css)

### Surfaces
| Class | Use |
|---|---|
| `nx-panel` | The standard panel. Now has deep glass, corner brackets and glow. |
| `deck-surface` / `deck-surface--raised` | Standalone premium surface when `nx-panel` padding is wrong. |
| `deck-inset` | Recessed well for readouts inside a panel. |
| `jv-glass` / `jv-glass-raised` | Jarvis glass (already upgraded). |
| `hud-frame` + `hud-frame--spectrum` / `--cyan` / `--amber` / `--dim` | Corner brackets only. Do not combine with another `::after` utility. |
| `stat-tile` | One metric with an accent rail. |
| `holo-panel` | Gradient-edge glass for drawers/filters. |

### Motion
| Class | Use |
|---|---|
| `deck-enter` | One entrance for a page or a major block (blur + rise). |
| `deck-stagger` | Put on a container; direct children enter in sequence. |
| `beam` | `<span className="beam" aria-hidden />` inside a relative surface: a light pass. |
| `orbit-ring` / `orbit-ring--slow` / `--reverse` | Absolutely positioned dashed orbit. Needs size/position inline or via Tailwind. |
| `scan-host` + `scan-pass` | A slow scanning band inside a framed surface. |
| `ticker` + `ticker__track` | One-line marquee; duplicate the content once inside the track. |
| `glint` | Hover sheen (uses `::after`; only on elements without one). |
| `soft-float`, `hologram` | Ambient drift / subtle hologram breathing. |
| `deck-floor` | Perspective grid floor for a hero. |
| `nx-rise`, `nx-fade`, `nx-lens-panel`, `fade-up`, `stagger`, `breathe`, `breathe-glow`, `radar-sweep`, `live-dot` | Existing NEXUS/HUD motion, still valid. |

### Instrument details
| Class | Use |
|---|---|
| `serial` | Mono micro-label, e.g. `BRK-CYAN`. |
| `coord-ticks` | A tick ruler hairline. |
| `deck-chip` | Premium pill chip. |
| `deck-button` | Premium button treatment. |
| `spectrum-line` | Animated violet→cyan hairline rule. |
| `hud-sigil` | Small diamond glyph before an eyebrow. |
| `hud-readout` / `hud-label` / `hud-tag` | Mono readouts, labels, panel tags. |
| `micro-bar` + `micro-bar__fill` | Tiny animated meter. |
| `heat-cell` | One heat-grid cell; set `--heat-rgb` and `--heat-alpha`. |
| `progress-shimmer` | Shimmer over a progress fill. |
| `skeleton` | Loading shimmer (existing). |

## Composition recipes

**Page header** (already upgraded): `PageHeader` from `visuals.tsx`. Pass
`accent`, `icon`, `meta`, `actions`; the sector strip is automatic.

**Panel**: `Panel` from `visuals.tsx` (already upgraded). Add `tag="SYS/02"`
for the corner serial. Put `deck-stagger` on the body container when a panel
holds a list of cards.

**Hero**: `deck-surface deck-surface--raised relative overflow-hidden` +
`hud-frame hud-frame--spectrum` + optional `deck-floor` and `orbit-ring`.
Always keep the title and the provenance of its figures.

**Metric row**: `deck-stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-4` around
`StatTile`/`MetricCard`/`nx-metric`.

**Charts**: keep recharts data and accessibility labels; upgrade only the
container (`nx-panel`/`deck-inset`), axis colours (`#8491ac`), grid stroke
(`rgba(190,203,232,0.08)`) and gradients. `isAnimationActive={false}` stays
where it is; the entrance is CSS, not chart animation.

**Tables**: `table-shell` + `data-table` are already upgraded. `data-table`
rows get the violet hover rail.

## Per-team scopes

Each teammate owns only the files listed in their shared task. Shared files
(`globals.css`, `visuals.tsx`, `ui/primitives.tsx`, `nexus/*` except
`jarvis-context.tsx`, `layout/admin-shell.tsx`, `app/**`) belong to the Lead.

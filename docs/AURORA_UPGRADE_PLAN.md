# AURORA DECK — visual upgrade plan

A system-wide elevation of the BROKA admin from "dark command UI" to a
cinematic mission deck: depth, light, restrained motion and instrument-grade
detail on every page, without changing information architecture, contracts,
accessibility or the data honesty the admin is built around.

## 1. What exists today

- **BROKA tokens** (ink navy, violet, cyan, amber) and a **NEXUS** premium layer
  (`nx-*`) with its own palette, glass panels, metrics, hero, rail, header and
  workspace banners.
- A **Command HUD** layer: aurora field, constellation mesh, scanlines, corner
  brackets, spectrum rules, radar sweeps, staggered reveals.
- A **Jarvis** layer (`jv-*`): glass, orbit/breathe/sweep/draw motion for the
  Zeno workspace.
- Shared primitives in `components/intelligence/visuals.tsx` (Panel,
  PageHeader, StatTile, MetricCard, Ring, ProgressBar, Sparkline, RadarGlyph,
  DataFreshness, SectionHeading, Segmented, DetailDrawer) plus
  `components/jarvis/ui/primitives.tsx` (GlassPanel, SectionHeader,
  PageHeading, MetricTile, SignalCard).
- ~30 dashboard routes, 67 test files, strict contracts (`pnpm check`,
  `pnpm test`, `pnpm build` in CI).

The upgrade therefore **builds on** the system rather than replacing it: the
new layer is additive, token-driven, and every page inherits it through the
shared primitives.

## 2. Direction: "Aurora Deck"

Five principles:

1. **Depth before decoration.** Layered glass (void → panel → inset), light
   that comes from the top edge of every surface, and soft chromatic bloom
   instead of flat borders.
2. **Instrument, not toy.** Every number keeps its provenance label. Motion
   never implies data that is not there (no fake gauges, no invented series).
3. **Motion tied to state.** Entrances play once per mount, draws replay only
   when the measured series changes, pulses only mark genuinely live things.
   Nothing loops forever behind reading text except very slow ambient drift.
4. **One language, many rooms.** Each page gets a sector identity (accent,
   code, glyph) from the same vocabulary, so the deck feels like one ship.
5. **Cheap on the compositor.** Transform/opacity/background-position only;
   every animation is flattened by `prefers-reduced-motion`.

## 3. Architecture

```
tokens (globals.css :root)
  └─ surfaces      .deck-panel .deck-tile .deck-hero .deck-inset .holo-edge
      └─ motion    .deck-enter .deck-stagger .beam .orbit-ring .scan-line ...
          └─ primitives (visuals.tsx, jarvis/ui, nexus/*)
              └─ page composition (each route's view component)
```

### New foundation (globals.css, additive section)

- Tokens: aurora spectrum, elevation steps, motion easings/durations.
- Surfaces: `deck-panel`, `deck-tile`, `deck-hero`, `deck-inset`, `holo-edge`,
  `holo-surface`, `instrument-strip`.
- Motion: `deck-enter`, `deck-stagger`, `beam-sweep`, `orbit-spin`,
  `scan-pass`, `ticker-slide`, `glint-hover`, `soft-float`, `hologram`.
- Instrument details: `coord-tick`, `serial-label`, `segmented-ticks`,
  `micro-bar`, `heat-cell`, `spectrum-fill`.
- All entries have a `prefers-reduced-motion` opt-out and a print reset.

### Shared component upgrades

- `PageHeader` gains a deck frame, sector code, coordinate ticks, entrance
  stagger and an animated spectrum rule.
- `Panel` gains the deck surface, corner brackets, optional serial tag and a
  staggered body.
- `StatTile`, `MetricCard`, `Ring`, `ProgressBar`, `Sparkline`, `Segmented`,
  `DataFreshness`, `DetailDrawer`, `StatusBadge`, `ResourceState` get the new
  surface and motion treatments.
- Shell: rail, header, palette, Jarvis panel and status cards move to the deck
  language; a live telemetry ticker joins the header.
- Jarvis primitives (`GlassPanel`, `MetricTile`, `SignalCard`) inherit the
  same depth and motion so the assistant workspace matches the deck.

### Per-page signature treatment

| Group | Routes | Signature |
|---|---|---|
| Command | `/` | Hero hologram, metric strip beams, platform chart glow, priority queue rails |
| Founder | `/intelligence`, `/growth`, `/market`, `/reports`, `/reports/builder` | Sector header accents, matrix/heat visuals, report hologram |
| Respond | `/complaints`, `/email-reply`, `/alerts` | SLA heat ribbon, signal composer, alert severity rails |
| Money | `/revenue`, `/production-costs` | Profit curve glow, stream spectrum, cost ledger ticks |
| Operations | `/operations`, `/communications` | Service mesh readout, signal waveform, lifecycle timeline |
| Workspaces | `/users`, `/listings`, `/deals`, … (`[...slug]`) and record detail | Instrument tables, record dossier frame |
| Jarvis | `/assistant/*` (8 sections) | Core orb, domain lenses, live feed ribbon, studio grid |
| Access | `/login` | Boot-sequence hologram |

## 4. Guardrails

- No layout restructure that removes headings, labels or `aria-*` contracts.
- No new runtime dependencies.
- Every value keeps its unavailable / no-data wording.
- `prefers-reduced-motion: reduce` disables all new motion.
- Print styles keep reports readable on white.
- Tests, typecheck, lint and production build must pass.

## 5. Verification

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

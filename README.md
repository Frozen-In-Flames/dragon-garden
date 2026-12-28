# Dragon Garden

A browser 3D virtual town garden kept by Emberlyn, a dragon who gardens and evolves plants.

**Live demo:** https://frozen-in-flames.github.io/dragon-garden/

## What it does

- **3D town garden** — procedural houses, trees, market stall, roost, plaza, and 24 garden beds rendered with Three.js. Drag to look, pinch or scroll to zoom, W/A/S/D guide Emberlyn, E whistles her over. On phones the dragon and garden own the first screen: Garden / Emberlyn / Talk open as collapsible bottom sheets from the dock, and quality/debug readouts stay hidden unless `?debug=1` or `?bench=1`.
- **A dragon who gardens** — Emberlyn walks her rounds on her own: she finds the thirstiest plant and waters it, breathes warm light on blooms, rests at her roost when tired, and chases fireflies when playful.
- **Plants evolve** — every plant grows seed → sprout → bud → bloom → evolved. Three dragon breaths on a mature bloom evolve it: bigger, brighter, haloed.
- **Genetics you can read** — each plant carries genes (hue, height, petal count, glow, resilience). The Plants sheet shows an **offspring preview** (exact trait ranges the next cross-pollination can produce, from the two blooms it will use) before you commit, every plant card carries its **bed number and generation**, and cross-pollinated plants get a **lineage view**: both parents snapshotted, gene by gene, naming which parent each gene came from and flagging ⚡ mutations. Evolved plants radiate an **aura** (ground ring in 3D, note on the card): neighboring beds borrow their glow, grow faster, and dry slower in the simulation, with strength set by the evolved plant's glow gene.
- **Talk to the dragon** — keyword-aware original dialogue; she remembers your name.
- **Meters** — Fullness, Energy, Wonder, Joy, Calm decay and recover through feeding, rest, play, gardening, and conversation.
- **Diary** — leave notes in the town diary; the town feed logs garden events.
- **Shop** — spend harvested petals on seed packs, glow seeds, ember berries, feasts, a rain charm, and a sun lamp.
- **Persistence** — garden state saves in your browser (localStorage).

## Why

A living garden is a system: genes, water, care, and time compounding into evolution. The simulation core is pure dependency-free JavaScript (`src/garden.js`) so the rules are testable without a browser, and the 3D town (`src/app.js`) is a view over that state.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Tests

```bash
npm test
```

Tests cover stage progression, gene inheritance and mutation bounds, inheritance reporting (which parent, what mutated), offspring-preview ranges containing every actual child over hundreds of crosses, lineage recording and JSON persistence, backward-compatible normalization of pre-lineage saves, evolved-aura adjacency/strength and its real growth/water effect, growth/watering/evolution rules, meter decay/rest/feeding, shop purchases, dragon dialogue memory, quality tiers, and the playable-first UI contract.

## Quality baselines

Renders at the RK3588 ARM64 floor (720p internal cap, 60 fps target,
300 draw-call budget, 512 shadow map) by default and scales to the
Ryzen mini-PC class (1080p, 2048 shadows) only when the device
proves it. Auto tier detection, dynamic-resolution governor, Quality
selector, `?quality=` override, `?bench=1` proof mode. Beds, soil,
and trees are instanced to fit the draw budget. See
[QUALITY.md](QUALITY.md). On-device RK3588/Ryzen performance is
UNVERIFIED until a bench run on real hardware.

## Originality

All code, dialogue, names, and procedural geometry in this repository are original. No third-party assets, text, or characters are used. Three.js is vendored in `vendor/` under its MIT license. This repository is MIT licensed; see LICENSE.

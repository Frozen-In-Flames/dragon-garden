import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');

test('quality/debug HUD is hidden unless ?debug or ?bench', () => {
  assert.match(html, /id="debug-hud" hidden/);
  assert.ok(!html.split('id="debug-hud"')[0].includes('id="quality-line"'),
    'quality line must not be on the player HUD');
  assert.match(app, /debugMode = benchMode \|\| params\.has\("debug"\)/);
  assert.match(app, /if \(debugMode\) \$\("#debug-hud"\)\.hidden = false/);
});

test('panels are collapsible sheets, closed by default on phones', () => {
  assert.match(html, /id="panel" class="sheet"/);
  assert.match(html, /id="meters" class="sheet"/);
  assert.match(html, /id="dock-panel" aria-expanded="false"/);
  assert.match(html, /id="dock-meters" aria-expanded="false"/);
  assert.match(css, /aside\.sheet\{[^}]*opacity:0;pointer-events:none/);
  assert.match(css, /aside\.sheet\.open\{opacity:1;pointer-events:auto/);
  // Only desktop auto-opens; phone first screen is the dragon.
  assert.match(app, /if \(!isPhone\(\)\) \{ setSheet\("panel", true\); setSheet\("meters", true\); \}/);
  assert.match(app, /data-close/);
});

test('phone layout: bottom sheets capped, one-line speech, compact HUD', () => {
  const phone = css.split('@media(max-width:820px)')[1];
  assert.match(phone, /max-height:44dvh/);
  assert.match(phone, /-webkit-line-clamp:1/);
  assert.match(phone, /#hud-top h1\{font-size:19px\}/);
});

test('genetics visibility: preview, lineage, bed/gen, aura in Plants sheet', () => {
  assert.match(html, /id="offspring-preview"/);
  assert.match(app, /offspringPreview\(a\.genes, b\.genes\)/);
  assert.match(app, /describeLineage\(p\)/);
  assert.match(app, /Bed \$\{i \+ 1\} · Gen \$\{p\.generation\}/);
  assert.match(app, /evolvedAura\(state\.plants\)/);
  assert.match(app, /tickPlant\(p, 1, care, auras\[i\]\.strength\)/);
  // Lineage details survive the 1s re-render instead of snapping shut.
  assert.match(app, /openLineage/);
  // Old saves are normalized on load, not discarded.
  assert.match(app, /state\.plants\.forEach\(normalizePlant\)/);
});

test('portrait camera frames the dragon on the first screen', () => {
  assert.match(app, /portrait\(\) \? 64 : 50/);
  assert.match(app, /dist = portrait\(\) \? 23 : 30/);
  assert.match(app, /dragon\.position\.set\(0, 0, 4\)/);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mulberry32, stageFor, randomGenes, crossGenes, makePlant, tickPlant,
  waterPlant, dragonBreath, crossPollinate, freshMeters, tickMeters,
  feedDragon, buyItem, dragonReply, diaryEntry, SHOP,
} from "../src/garden.js";

test("stages progress seed to evolved", () => {
  assert.equal(stageFor(0, 0), "seed");
  assert.equal(stageFor(20, 0), "sprout");
  assert.equal(stageFor(50, 0), "bud");
  assert.equal(stageFor(80, 0), "bloom");
  assert.equal(stageFor(100, 3), "evolved");
  assert.equal(stageFor(100, 2), "bloom");
});

test("genetics: child inherits parent genes within mutation bounds", () => {
  const rng = mulberry32(42);
  const a = { hue: 10, height: 1.0, petals: 5, glow: 0.2, resilience: 0.4 };
  const b = { hue: 200, height: 1.6, petals: 9, glow: 0.9, resilience: 0.8 };
  for (let i = 0; i < 200; i++) {
    const c = crossGenes(a, b, rng);
    assert.ok(c.hue >= 0 && c.hue < 360);
    assert.ok(c.petals >= 3 && c.petals <= 14);
    assert.ok(c.glow >= 0 && c.glow <= 1);
    assert.ok(c.height >= 0.3 && c.height <= 2.4);
  }
  const noMut = crossGenes(a, b, mulberry32(7), 0);
  assert.ok([a.hue, b.hue].includes(noMut.hue));
  assert.ok([a.petals, b.petals].includes(noMut.petals));
});

test("random genes are in range and deterministic per seed", () => {
  assert.deepEqual(randomGenes(mulberry32(1)), randomGenes(mulberry32(1)));
  const g = randomGenes(mulberry32(99));
  assert.ok(g.petals >= 3 && g.petals <= 10);
});

test("plant grows, dries, waters, and evolves only when mature", () => {
  const p = makePlant(mulberry32(3));
  assert.equal(dragonBreath(p).evolved, false);
  for (let i = 0; i < 200; i++) { waterPlant(p); tickPlant(p, 1, 1); }
  assert.ok(p.growth >= 70, `growth ${p.growth}`);
  dragonBreath(p); dragonBreath(p);
  const third = dragonBreath(p);
  assert.equal(p.evolution, 3);
  if (p.growth >= 100) assert.equal(third.evolved, true);
  const dry = makePlant(mulberry32(4)); dry.water = 0;
  const wet = makePlant(mulberry32(4)); wet.water = 100;
  tickPlant(dry, 10); tickPlant(wet, 10);
  assert.ok(wet.growth > dry.growth);
});

test("cross-pollination needs blooms and bumps generation", () => {
  const rng = mulberry32(5);
  const a = makePlant(rng); const b = makePlant(rng);
  assert.equal(crossPollinate(a, b, rng), null);
  a.growth = 90; b.growth = 95;
  const child = crossPollinate(a, b, rng);
  assert.ok(child);
  assert.equal(child.generation, 2);
  assert.equal(child.growth, 0);
});

test("meters decay, rest restores, feeding fills", () => {
  const m = freshMeters();
  const before = m.fullness;
  tickMeters(m, 10, "garden");
  assert.ok(m.fullness < before);
  const e = m.energy;
  tickMeters(m, 10, "rest");
  assert.ok(m.energy > e);
  feedDragon(m, "feast");
  assert.ok(m.fullness > 50);
  for (const v of Object.values(m)) assert.ok(v >= 0 && v <= 100);
});

test("shop: purchase deducts petals, refuses when broke", () => {
  const wallet = { petals: 20 }; const inv = {};
  const ok = buyItem(wallet, inv, "berry");
  assert.equal(ok.ok, true); assert.equal(wallet.petals, 16); assert.equal(inv.berry, 1);
  assert.equal(buyItem(wallet, inv, "sun-lamp").ok, false);
  assert.equal(buyItem(wallet, inv, "nope").ok, false);
  assert.ok(SHOP.length >= 5);
});

test("dragon talks, remembers name, diary truncates", () => {
  const mem = {};
  const r1 = dragonReply("my name is Aries", mem, mulberry32(1));
  assert.match(r1.reply, /Aries/);
  assert.match(dragonReply("hello", mem).reply, /Aries/);
  assert.match(dragonReply("how do plants evolve?", mem).reply, /genes|breath/i);
  assert.match(dragonReply("who are you?", mem).reply, /Emberlyn/);
  assert.equal(diaryEntry("x".repeat(400)).text.length, 280);
});

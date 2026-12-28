import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mulberry32, makePlant, crossGenes, crossGenesWithReport, crossPollinate,
  offspringPreview, describeLineage, normalizePlant, evolvedAura, tickPlant,
  GENE_KEYS, GENE_BOUNDS, MUTATION_SPAN,
} from "../src/garden.js";

const A = { hue: 10, height: 1.0, petals: 5, glow: 0.2, resilience: 0.4 };
const B = { hue: 200, height: 1.6, petals: 9, glow: 0.9, resilience: 0.8 };

test("inheritance report: every gene names its parent, values match child", () => {
  const rng = mulberry32(123);
  for (let i = 0; i < 200; i++) {
    const { genes, inheritance } = crossGenesWithReport(A, B, rng);
    for (const gene of GENE_KEYS) {
      const inh = inheritance[gene];
      assert.ok(inh.from === "a" || inh.from === "b", gene);
      assert.equal(inh.parentValue, inh.from === "a" ? A[gene] : B[gene], gene);
      assert.equal(inh.value, genes[gene], gene);
      if (!inh.mutated) assert.equal(genes[gene], inh.parentValue, gene);
      const [lo, hi] = GENE_BOUNDS[gene];
      assert.ok(genes[gene] >= lo && genes[gene] <= hi, `${gene} ${genes[gene]}`);
    }
  }
});

test("mutation bounds: mutated genes shift at most the span, never past bounds", () => {
  const rng = mulberry32(9);
  let mutations = 0;
  for (let i = 0; i < 500; i++) {
    const { genes, inheritance } = crossGenesWithReport(A, B, rng, 1); // always mutate
    for (const gene of GENE_KEYS) {
      if (!inheritance[gene].mutated) continue;
      mutations++;
      if (gene === "hue") {
        const d = Math.abs(genes.hue - inheritance.hue.parentValue);
        assert.ok(Math.min(d, 360 - d) <= MUTATION_SPAN.hue, `hue shift ${d}`);
      } else {
        assert.ok(Math.abs(genes[gene] - inheritance[gene].parentValue) <= MUTATION_SPAN[gene] + 1e-9,
          `${gene} shift`);
      }
    }
  }
  assert.ok(mutations > 500, `expected many mutations, saw ${mutations}`);
  // Zero mutation rate: child is a pure pick of parent values.
  const pure = crossGenes(A, B, mulberry32(3), 0);
  for (const gene of GENE_KEYS) assert.ok([A[gene], B[gene]].includes(pure[gene]), gene);
});

test("offspring preview ranges contain every actual child", () => {
  const preview = offspringPreview(A, B);
  assert.deepEqual(preview.hue.parents, [10, 200]);
  assert.equal(preview.petals.min, 4); // 5 - 1 mutation
  assert.equal(preview.petals.max, 10); // 9 + 1 mutation
  assert.equal(preview.glow.min, 0); // 0.2 - 0.2 clamped
  assert.equal(preview.glow.max, 1); // 0.9 + 0.2 clamped
  const rng = mulberry32(77);
  for (let i = 0; i < 500; i++) {
    const child = crossGenes(A, B, rng);
    for (const gene of ["height", "petals", "glow", "resilience"]) {
      assert.ok(child[gene] >= preview[gene].min && child[gene] <= preview[gene].max,
        `${gene} ${child[gene]} outside ${preview[gene].min}..${preview[gene].max}`);
    }
    const hueNear = preview.hue.parents.some((p) => {
      const d = Math.abs(child.hue - p);
      return Math.min(d, 360 - d) <= preview.hue.mutationSpan;
    });
    assert.ok(hueNear, `hue ${child.hue} far from both parents`);
  }
});

test("lineage recording: parents snapshotted, mutations listed, survives JSON", () => {
  const rng = mulberry32(5);
  const a = makePlant(rng, { ...A }, "Ember Rose");
  const b = makePlant(rng, { ...B }, "Moon Fern");
  a.growth = 90; b.growth = 95; b.generation = 3;
  const child = crossPollinate(a, b, rng);
  assert.equal(child.generation, 4);
  assert.equal(child.lineage.parents.length, 2);
  assert.equal(child.lineage.parents[0].name, "Ember Rose");
  assert.equal(child.lineage.parents[1].generation, 3);
  assert.deepEqual(child.lineage.parents[0].genes, A);
  for (const gene of child.lineage.mutations) {
    assert.equal(child.lineage.inheritance[gene].mutated, true);
  }
  // Snapshot is a copy: later parent changes do not rewrite history.
  a.genes.hue = 999;
  assert.equal(child.lineage.parents[0].genes.hue, A.hue);
  // Persistence round-trip (localStorage shape) keeps lineage describable.
  const revived = normalizePlant(JSON.parse(JSON.stringify(child)));
  const rows = describeLineage(revived);
  assert.equal(rows.length, 5);
  for (const row of rows) {
    assert.ok(["Ember Rose", "Moon Fern"].includes(row.fromName));
    assert.equal(row.value, revived.genes[row.gene]);
  }
});

test("backward compatibility: pre-lineage saves normalize without losing data", () => {
  const old = { id: "plant-1", name: "Old Bloom", genes: { hue: 120, height: 1.2, petals: 6, glow: 0.5, resilience: 0.5 },
    growth: 80, water: 60, evolution: 1, generation: 2, age: 500 };
  const p = normalizePlant(JSON.parse(JSON.stringify(old)));
  assert.equal(p.lineage, null);
  assert.equal(describeLineage(p), null);
  assert.equal(p.growth, 80);
  assert.equal(p.generation, 2);
  assert.deepEqual(p.genes, old.genes);
  const broken = normalizePlant({ name: "Broken", genes: { hue: 9999, glow: "x" } });
  assert.ok(broken.genes.hue <= 359);
  assert.ok(broken.genes.glow >= 0 && broken.genes.glow <= 1);
  assert.equal(broken.generation, 1);
  assert.equal(broken.lineage, null);
});

test("evolved aura: orthogonal neighbors only, strength from glow gene", () => {
  const rng = mulberry32(11);
  const plants = Array.from({ length: 12 }, (_, i) => makePlant(rng, { ...A, glow: 0.8 }, `P${i}`));
  plants.forEach((p) => { p.growth = 50; }); // buds: no aura
  assert.ok(evolvedAura(plants).every((a) => a.strength === 0));
  plants[7].growth = 120; plants[7].evolution = 3; // evolved, row 1 col 1
  const aura = evolvedAura(plants);
  for (const idx of [1, 6, 8]) { // above, left, right of bed 7
    assert.equal(aura[idx].strength, 0.45, `bed ${idx}`); // 0.25 + 0.25*0.8
    assert.deepEqual(aura[idx].sources, ["P7"]);
  }
  assert.equal(aura[0].strength, 0, "diagonal gets nothing");
  assert.equal(aura[7].strength, 0, "source does not buff itself");
  assert.equal(aura[5].strength, 0, "far bed gets nothing");
});

test("aura is real: neighbor grows faster and dries slower than isolated twin", () => {
  const mk = () => { const p = makePlant(mulberry32(2), { ...A, resilience: 0.2 }); p.water = 80; return p; };
  const buffed = mk(), plain = mk();
  for (let i = 0; i < 30; i++) { tickPlant(buffed, 1, 0, 0.45); tickPlant(plain, 1, 0, 0); }
  assert.ok(buffed.growth > plain.growth, `${buffed.growth} vs ${plain.growth}`);
  assert.ok(buffed.water > plain.water, `${buffed.water} vs ${plain.water}`);
  // No aura = original math unchanged.
  const t1 = mk(), t2 = mk();
  tickPlant(t1, 5, 0.25); tickPlant(t2, 5, 0.25, 0);
  assert.equal(t1.growth, t2.growth);
  assert.equal(t1.water, t2.water);
});

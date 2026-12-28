// Dragon Garden core logic: pure, dependency-free, testable in Node and browser.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const STAGES = ["seed", "sprout", "bud", "bloom", "evolved"];

export function stageFor(growth, evolution) {
  if (growth >= 100 && evolution >= 3) return "evolved";
  if (growth >= 70) return "bloom";
  if (growth >= 40) return "bud";
  if (growth >= 15) return "sprout";
  return "seed";
}

export function randomGenes(rng) {
  return {
    hue: Math.floor(rng() * 360),
    height: +(0.6 + rng() * 1.1).toFixed(3),
    petals: 3 + Math.floor(rng() * 8),
    glow: +rng().toFixed(3),
    resilience: +rng().toFixed(3),
  };
}

export const GENE_KEYS = ["hue", "height", "petals", "glow", "resilience"];
// Hard bounds every gene is clamped to, mutation included.
export const GENE_BOUNDS = {
  hue: [0, 359], height: [0.3, 2.4], petals: [3, 14], glow: [0, 1], resilience: [0, 1],
};
// Largest shift one mutation can apply to each gene (hue wraps around 360).
export const MUTATION_SPAN = { hue: 30, height: 0.25, petals: 1, glow: 0.2, resilience: 0.2 };

// Cross two parents: inherit each gene from either parent, then mutate
// slightly. The report form also records, per gene, which parent it came
// from and whether mutation changed it, so lineage is legible in play.
// RNG draw order matches the original crossGenes exactly.
export function crossGenesWithReport(a, b, rng, mutationRate = 0.12) {
  const inheritance = {};
  const child = {};
  for (const gene of GENE_KEYS) {
    const from = rng() < 0.5 ? "a" : "b";
    child[gene] = from === "a" ? a[gene] : b[gene];
    inheritance[gene] = { from, parentValue: child[gene], value: child[gene], mutated: false };
  }
  const mutate = (gene, apply) => {
    if (rng() >= mutationRate) return;
    const before = child[gene];
    child[gene] = apply(before);
    inheritance[gene].value = child[gene];
    inheritance[gene].mutated = child[gene] !== before;
  };
  mutate("hue", (v) => (v + Math.floor(rng() * 61) - 30 + 360) % 360);
  mutate("height", (v) => +Math.max(0.3, Math.min(2.4, v + (rng() - 0.5) * 0.5)).toFixed(3));
  mutate("petals", (v) => Math.max(3, Math.min(14, v + (rng() < 0.5 ? -1 : 1))));
  mutate("glow", (v) => +Math.max(0, Math.min(1, v + (rng() - 0.5) * 0.4)).toFixed(3));
  mutate("resilience", (v) => +Math.max(0, Math.min(1, v + (rng() - 0.5) * 0.4)).toFixed(3));
  return { genes: child, inheritance };
}

export function crossGenes(a, b, rng, mutationRate = 0.12) {
  return crossGenesWithReport(a, b, rng, mutationRate).genes;
}

// Exact trait ranges an offspring of these two parents can land in, before
// planting: each gene is one parent's value, shifted at most MUTATION_SPAN
// by mutation and clamped to GENE_BOUNDS. Hue is circular, so it reports
// both parent centers plus the span instead of a linear min/max.
export function offspringPreview(aGenes, bGenes) {
  const range = (gene) => {
    const [lo, hi] = GENE_BOUNDS[gene];
    const span = MUTATION_SPAN[gene];
    const round = (v) => +v.toFixed(3);
    return {
      parents: [aGenes[gene], bGenes[gene]],
      min: round(Math.max(lo, Math.min(aGenes[gene], bGenes[gene]) - span)),
      max: round(Math.min(hi, Math.max(aGenes[gene], bGenes[gene]) + span)),
    };
  };
  return {
    hue: { parents: [aGenes.hue, bGenes.hue], mutationSpan: MUTATION_SPAN.hue },
    height: range("height"),
    petals: range("petals"),
    glow: range("glow"),
    resilience: range("resilience"),
  };
}

let plantSeq = 0;
export function makePlant(rng, genes = null, name = null) {
  plantSeq += 1;
  return {
    id: `plant-${plantSeq}`,
    name: name || `Bloom ${plantSeq}`,
    genes: genes || randomGenes(rng),
    growth: 0,
    water: 50,
    evolution: 0,
    generation: 1,
    age: 0,
    lineage: null, // founders; crossPollinate fills parents + inheritance
  };
}

// Backward-compatible save repair: plants saved before lineage existed (or
// with any field missing) gain safe defaults instead of breaking the UI.
// Existing values are never overwritten, only clamped into gene bounds.
export function normalizePlant(plant) {
  if (!plant || typeof plant !== "object") return plant;
  plant.genes = { ...randomGenes(() => 0.5), ...(plant.genes || {}) };
  for (const gene of GENE_KEYS) {
    const [lo, hi] = GENE_BOUNDS[gene];
    const v = Number(plant.genes[gene]);
    plant.genes[gene] = Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;
  }
  plant.growth = Number.isFinite(plant.growth) ? plant.growth : 0;
  plant.water = Number.isFinite(plant.water) ? plant.water : 50;
  plant.evolution = Number.isFinite(plant.evolution) ? plant.evolution : 0;
  plant.generation = Number.isFinite(plant.generation) && plant.generation >= 1
    ? Math.floor(plant.generation) : 1;
  plant.age = Number.isFinite(plant.age) ? plant.age : 0;
  if (!plant.lineage || !Array.isArray(plant.lineage.parents)) plant.lineage = null;
  return plant;
}

// Evolved plants radiate an aura to the beds orthogonally beside them
// (beds are a grid, `cols` wide, in planting order). Each evolved neighbor
// contributes 0.25 + 0.25 * its glow gene, capped at 1 total. The aura is
// real simulation input, not decoration: see tickPlant.
export function evolvedAura(plants, cols = 6) {
  return plants.map((plant, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const sources = [];
    let strength = 0;
    plants.forEach((other, j) => {
      if (j === i || stageFor(other.growth, other.evolution) !== "evolved") return;
      const oc = j % cols, orow = Math.floor(j / cols);
      if (Math.abs(oc - col) + Math.abs(orow - row) !== 1) return;
      sources.push(other.name);
      strength += 0.25 + 0.25 * other.genes.glow;
    });
    return { strength: +Math.min(1, strength).toFixed(3), sources };
  });
}

// One garden tick (dt in seconds). Dragon care boosts growth; dry soil slows
// it. An evolved-neighbor aura (0..1) lends resilience: soil dries slower
// and vigor rises, as if the evolved plant's glow/resilience rubs off.
export function tickPlant(plant, dt, care = 0, aura = 0) {
  plant.age += dt;
  const resilience = Math.min(1, plant.genes.resilience + aura * 0.3);
  plant.water = Math.max(0, plant.water - dt * (1.6 - resilience));
  const moisture = plant.water > 15 ? 1 : 0.25;
  const vigor = 0.7 + resilience * 0.6 + aura * 0.2;
  plant.growth = Math.min(130, plant.growth + dt * moisture * vigor * (1 + care));
  return stageFor(plant.growth, plant.evolution);
}

export function waterPlant(plant, amount = 45) {
  plant.water = Math.min(100, plant.water + amount);
  return plant.water;
}

// Dragon breath: only a blooming plant can evolve; each breath adds a charge.
export function dragonBreath(plant) {
  if (stageFor(plant.growth, plant.evolution) === "seed" ||
      stageFor(plant.growth, plant.evolution) === "sprout") {
    return { evolved: false, reason: "too-young" };
  }
  plant.evolution = Math.min(5, plant.evolution + 1);
  plant.growth = Math.min(130, plant.growth + 8);
  return { evolved: stageFor(plant.growth, plant.evolution) === "evolved", evolution: plant.evolution };
}

export function crossPollinate(a, b, rng) {
  if (stageFor(a.growth, a.evolution) !== "bloom" && stageFor(a.growth, a.evolution) !== "evolved") return null;
  if (stageFor(b.growth, b.evolution) !== "bloom" && stageFor(b.growth, b.evolution) !== "evolved") return null;
  const { genes, inheritance } = crossGenesWithReport(a.genes, b.genes, rng);
  const child = makePlant(rng, genes);
  child.generation = Math.max(a.generation, b.generation) + 1;
  child.name = `${a.name.split(" ")[0]}-${b.name.split(" ")[0]} Gen ${child.generation}`;
  // Snapshot both parents (name, generation, genes) so lineage stays
  // legible even after a parent is harvested or the save is reloaded.
  const snapshot = (p) => ({ id: p.id, name: p.name, generation: p.generation, genes: { ...p.genes } });
  child.lineage = {
    parents: [snapshot(a), snapshot(b)],
    inheritance,
    mutations: GENE_KEYS.filter((gene) => inheritance[gene].mutated),
  };
  return child;
}

// Structured lineage rows for display: one per gene, naming the parent the
// gene came from and flagging mutation. Null for founders / old saves.
export function describeLineage(plant) {
  if (!plant?.lineage?.parents?.length) return null;
  const [pa, pb] = plant.lineage.parents;
  return GENE_KEYS.map((gene) => {
    const inh = plant.lineage.inheritance?.[gene] || {};
    return {
      gene,
      value: plant.genes[gene],
      parentA: pa.genes[gene],
      parentB: pb.genes[gene],
      fromName: inh.from === "b" ? pb.name : pa.name,
      mutated: Boolean(inh.mutated),
    };
  });
}

export const METERS = ["fullness", "energy", "wonder", "joy", "calm"];
export function freshMeters() {
  return { fullness: 72, energy: 78, wonder: 64, joy: 70, calm: 66 };
}
const DECAY = { fullness: 0.22, energy: 0.16, wonder: 0.12, joy: 0.1, calm: 0.08 };
export function tickMeters(meters, dt, activity = "garden") {
  for (const m of METERS) meters[m] = clamp(meters[m] - DECAY[m] * dt);
  if (activity === "rest") { meters.energy = clamp(meters.energy + 2.2 * dt); meters.calm = clamp(meters.calm + 1.4 * dt); }
  if (activity === "garden") { meters.wonder = clamp(meters.wonder + 0.5 * dt); meters.joy = clamp(meters.joy + 0.35 * dt); }
  if (activity === "play") { meters.joy = clamp(meters.joy + 1.8 * dt); meters.energy = clamp(meters.energy - 0.7 * dt); }
  return meters;
}
export function clamp(v) { return Math.max(0, Math.min(100, +v.toFixed(2))); }
export function feedDragon(meters, food = "berry") {
  const gain = food === "feast" ? 34 : food === "berry" ? 16 : 10;
  meters.fullness = clamp(meters.fullness + gain);
  meters.joy = clamp(meters.joy + 4);
  return meters;
}

export const SHOP = [
  { id: "seed-pack", name: "Wild Seed Pack", price: 6, kind: "seed", blurb: "Three seeds with unknown genes." },
  { id: "glow-seed", name: "Glow Seed", price: 14, kind: "seed", blurb: "A seed bred for bright petals." },
  { id: "berry", name: "Ember Berries", price: 4, kind: "food", blurb: "The dragon's favorite snack." },
  { id: "feast", name: "Garden Feast", price: 12, kind: "food", blurb: "A full meal from the town kitchen." },
  { id: "rain-charm", name: "Rain Charm", price: 20, kind: "tool", blurb: "Waters every bed at once." },
  { id: "sun-lamp", name: "Sun Lamp", price: 26, kind: "tool", blurb: "Blooms grow faster near its light." },
];

export function buyItem(wallet, inventory, itemId) {
  const item = SHOP.find((s) => s.id === itemId);
  if (!item) return { ok: false, reason: "unknown-item" };
  if (wallet.petals < item.price) return { ok: false, reason: "not-enough-petals" };
  wallet.petals -= item.price;
  inventory[itemId] = (inventory[itemId] || 0) + 1;
  return { ok: true, item, petals: wallet.petals };
}

// Original dragon dialogue: keyword-aware, remembers the visitor's name.
export function dragonReply(message, memory = {}, rng = Math.random) {
  const text = String(message || "").toLowerCase();
  const nameMatch = text.match(/my name is ([a-z]+)/);
  if (nameMatch) {
    memory.visitorName = nameMatch[1][0].toUpperCase() + nameMatch[1].slice(1);
    return { reply: `A fine name, ${memory.visitorName}. I will carve it on the garden gate in my memory.`, memory };
  }
  const who = memory.visitorName ? `, ${memory.visitorName}` : "";
  if (/\b(hi|hello|hey)\b/.test(text)) return { reply: `Hello${who}. Mind the sprouts, my tail is wider than my manners.`, memory };
  if (/plant|flower|garden|grow/.test(text)) return { reply: `Every plant here carries genes from its parents. Water them, let me breathe on the blooms, and they evolve.`, memory };
  if (/evolv|breath|magic/.test(text)) return { reply: `My breath is warm rain and old sunlight. Three breaths on a full bloom and it becomes something new.`, memory };
  if (/hungry|food|eat|berry/.test(text)) return { reply: `Ember berries${who}. Always ember berries. The shop keeps a basket by the gate.`, memory };
  if (/sad|tired|lonely/.test(text)) return { reply: `Sit by the beds a while${who}. Gardens are slow on purpose, and so is healing.`, memory };
  if (/name|who are you/.test(text)) return { reply: `I am Emberlyn, keeper of this town garden. I plant, I water, I evolve what blooms.`, memory };
  if (/thank/.test(text)) return { reply: `You are welcome${who}. Leave a note in the diary so the town remembers you.`, memory };
  const fallback = [
    `Hmm${who}. The leaves rustled at that. Tell me more while I tend the beds.`,
    `I will think on that between waterings${who}.`,
    `The garden heard you${who}. Gardens keep every word and answer in petals.`,
  ];
  return { reply: fallback[Math.floor(rng() * fallback.length)], memory };
}

export function diaryEntry(text, when = new Date()) {
  return { text: String(text).slice(0, 280), at: when.toISOString() };
}

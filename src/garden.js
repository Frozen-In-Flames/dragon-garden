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

// Cross two parents: inherit each gene from either parent, then mutate slightly.
export function crossGenes(a, b, rng, mutationRate = 0.12) {
  const pick = (x, y) => (rng() < 0.5 ? x : y);
  const child = {
    hue: pick(a.hue, b.hue),
    height: pick(a.height, b.height),
    petals: pick(a.petals, b.petals),
    glow: pick(a.glow, b.glow),
    resilience: pick(a.resilience, b.resilience),
  };
  if (rng() < mutationRate) child.hue = (child.hue + Math.floor(rng() * 61) - 30 + 360) % 360;
  if (rng() < mutationRate) child.height = +Math.max(0.3, Math.min(2.4, child.height + (rng() - 0.5) * 0.5)).toFixed(3);
  if (rng() < mutationRate) child.petals = Math.max(3, Math.min(14, child.petals + (rng() < 0.5 ? -1 : 1)));
  if (rng() < mutationRate) child.glow = +Math.max(0, Math.min(1, child.glow + (rng() - 0.5) * 0.4)).toFixed(3);
  if (rng() < mutationRate) child.resilience = +Math.max(0, Math.min(1, child.resilience + (rng() - 0.5) * 0.4)).toFixed(3);
  return child;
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
  };
}

// One garden tick (dt in seconds). Dragon care boosts growth; dry soil slows it.
export function tickPlant(plant, dt, care = 0) {
  plant.age += dt;
  plant.water = Math.max(0, plant.water - dt * (1.6 - plant.genes.resilience));
  const moisture = plant.water > 15 ? 1 : 0.25;
  const vigor = 0.7 + plant.genes.resilience * 0.6;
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
  const child = makePlant(rng, crossGenes(a.genes, b.genes, rng));
  child.generation = Math.max(a.generation, b.generation) + 1;
  child.name = `${a.name.split(" ")[0]}-${b.name.split(" ")[0]} Gen ${child.generation}`;
  return child;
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

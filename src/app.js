import {
  mulberry32, makePlant, tickPlant, waterPlant, dragonBreath, crossPollinate,
  stageFor, freshMeters, tickMeters, feedDragon, SHOP, buyItem, dragonReply, diaryEntry,
  offspringPreview, describeLineage, normalizePlant, evolvedAura,
} from "./garden.js?v=20261228-genetics";
import { TIERS, detectTier, fitResolution, ScaleGovernor, evaluateBudget, probeSignals } from "./quality.js?v=20261228-genetics";

const params = new URLSearchParams(location.search);
let quality = detectTier(probeSignals(params.get("quality") || undefined));
let governor = new ScaleGovernor(quality.tier);
let rendererRef = null, sunRef = null, benchFrames = 0, benchMs = 0, frameNo = 0;
const benchMode = params.has("bench");
const debugMode = benchMode || params.has("debug");
function applyQuality() {
  if (!rendererRef) return;
  const r = fitResolution(innerWidth, innerHeight, quality.tier, governor.scale, devicePixelRatio || 1);
  rendererRef.setPixelRatio(r.pixelRatio);
  rendererRef.setSize(innerWidth, innerHeight);
  if (sunRef) {
    sunRef.shadow.mapSize.set(quality.tier.shadowMapSize, quality.tier.shadowMapSize);
    if (sunRef.shadow.map) { sunRef.shadow.map.dispose(); sunRef.shadow.map = null; }
  }
}
function setQuality(override) {
  quality = detectTier(probeSignals(override));
  governor = new ScaleGovernor(quality.tier);
  applyQuality();
}
const rng = mulberry32((Date.now() % 2147483647) || 12345);
const KEY = "dragon-garden-v1";
const $ = (s) => document.querySelector(s);

function defaultState() {
  const plants = [];
  const names = ["Ember Rose", "Moon Fern", "Sun Bell", "River Iris", "Star Poppy", "Honey Mint",
    "Cloud Orchid", "Berry Vine", "Dawn Lily", "Night Sage", "Amber Tulip", "Mist Daisy"];
  names.forEach((n, i) => {
    const p = makePlant(rng, null, n);
    p.growth = [88, 64, 46, 30, 76, 18, 55, 92, 38, 70, 24, 82][i];
    p.water = 45 + (i * 7) % 50;
    plants.push(p);
  });
  return {
    meters: freshMeters(), petals: 30, inventory: {}, plants,
    diary: [diaryEntry("Emberlyn opened the garden gate for the season.")],
    feed: ["Emberlyn watered the east beds at dawn.", "The town bell rang over the garden."],
    memory: {}, sunLamp: false, activity: "garden",
  };
}
let state;
try { state = JSON.parse(localStorage.getItem(KEY)) || defaultState(); }
catch { state = defaultState(); }
if (!state.plants?.length) state = defaultState();
// Older saves predate lineage: normalize in place, keep every saved value.
state.plants.forEach(normalizePlant);
{ const seen = new Set();
  for (const p of state.plants) { if (seen.has(p.id)) p.id = `${p.id}-${seen.size}`; seen.add(p.id); } }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };
const logFeed = (t) => { state.feed.unshift(t); state.feed = state.feed.slice(0, 40); };
const say = (t) => { $("#dragon-speech").textContent = `Emberlyn: “${t}”`; };
const setStatus = (t) => { $("#status-line").textContent = t; };

// ---------- UI ----------
const METER_LABEL = { fullness: "Fullness", energy: "Energy", wonder: "Wonder", joy: "Joy", calm: "Calm" };
$("#meter-rows").innerHTML = Object.keys(METER_LABEL).map((m) =>
  `<div class="meter"><span>${METER_LABEL[m]}</span><span class="bar"><i id="bar-${m}"></i></span><span id="val-${m}"></span></div>`).join("");

// Lineage <details> must survive the 1s re-render: remember which are open.
const openLineage = new Set();
document.addEventListener("toggle", (e) => {
  const d = e.target.closest?.("[data-lineage]");
  if (!d) return;
  if (d.open) openLineage.add(d.dataset.lineage); else openLineage.delete(d.dataset.lineage);
}, true);

// The pair Cross-pollinate will use is the first two blooms; show the exact
// trait ranges their offspring can land in before the player commits.
function renderOffspringPreview() {
  const el = $("#offspring-preview");
  const blooms = state.plants.filter((p) => ["bloom", "evolved"].includes(stageFor(p.growth, p.evolution)));
  if (blooms.length < 2) {
    el.innerHTML = `<small>🧬 Cross-pollination preview: grow ${2 - blooms.length} more bloom${blooms.length === 1 ? "" : "s"} to see offspring trait ranges here.</small>`;
    return;
  }
  const [a, b] = blooms;
  const pv = offspringPreview(a.genes, b.genes);
  const gen = Math.max(a.generation, b.generation) + 1;
  el.innerHTML = `<strong>🧬 Offspring preview · Gen ${gen}</strong>
    <small><span class="swatch" style="background:hsl(${a.genes.hue} 80% 60%)"></span>${escapeHtml(a.name)} × <span class="swatch" style="background:hsl(${b.genes.hue} 80% 60%)"></span>${escapeHtml(b.name)}<br>
    hue ${pv.hue.parents[0]}° or ${pv.hue.parents[1]}° (±${pv.hue.mutationSpan}° if mutated) · height ${pv.height.min}–${pv.height.max} · petals ${pv.petals.min}–${pv.petals.max}<br>
    glow ${pv.glow.min}–${pv.glow.max} · resilience ${pv.resilience.min}–${pv.resilience.max}<br>
    Each gene is inherited from one parent; mutation may shift it within these ranges.</small>`;
}

function renderUI() {
  $("#petals").textContent = state.petals;
  for (const m of Object.keys(METER_LABEL)) {
    const bar = $(`#bar-${m}`); if (bar) bar.style.width = `${state.meters[m]}%`;
    const val = $(`#val-${m}`); if (val) val.textContent = Math.round(state.meters[m]);
  }
  renderOffspringPreview();
  const auras = evolvedAura(state.plants);
  $("#plant-list").innerHTML = state.plants.map((p, i) => {
    const stage = stageFor(p.growth, p.evolution);
    const aura = auras[i];
    const lineage = describeLineage(p);
    const lineageHtml = lineage
      ? `<details class="lineage" data-lineage="${p.id}"${openLineage.has(p.id) ? " open" : ""}><summary>Lineage: ${escapeHtml(p.lineage.parents[0].name)} × ${escapeHtml(p.lineage.parents[1].name)}${p.lineage.mutations.length ? ` · ⚡ mutated ${p.lineage.mutations.join(", ")}` : " · no mutation"}</summary>
        <table>${lineage.map((r) => `<tr><td>${r.gene}</td><td>${r.parentA}</td><td>${r.parentB}</td><td><strong>${r.value}</strong></td><td>${r.mutated ? "⚡ mutated from " : "from "}${escapeHtml(r.fromName.split(" ")[0])}</td></tr>`).join("")}</table>
        <small>columns: gene · parent 1 · parent 2 · this plant · inherited</small></details>`
      : `<small class="founder">Founder plant, no parents recorded.</small>`;
    return `<li><div class="row"><strong><span class="swatch" style="background:hsl(${p.genes.hue} 80% 60%)"></span>${escapeHtml(p.name)}</strong><span class="gen-badge">Bed ${i + 1} · Gen ${p.generation}</span></div>
    <small>${stage}${stage === "evolved" ? " ✨ evolved, aura to neighboring beds" : ""} · growth ${Math.min(100, Math.round(p.growth))}% · water ${Math.round(p.water)}% · evolution ${p.evolution}/3<br>
    genes: hue ${p.genes.hue}° · height ${p.genes.height} · petals ${p.genes.petals} · glow ${p.genes.glow} · resilience ${p.genes.resilience}
    ${aura.strength > 0 ? `<br><span class="aura-note">✨ aura +${aura.strength} from ${aura.sources.map(escapeHtml).join(", ")}: grows faster, dries slower</span>` : ""}</small>
    ${lineageHtml}
    <div class="btn-row"><button data-act="water" data-id="${p.id}">Water</button>
    <button data-act="breathe" data-id="${p.id}">Dragon breath</button>
    <button data-act="harvest" data-id="${p.id}">Harvest petals</button></div></li>`;
  }).join("");
  $("#shop-list").innerHTML = SHOP.map((s) =>
    `<li><div class="row"><strong>${s.name}</strong><button data-buy="${s.id}">Buy · ${s.price} 🌸</button></div>
     <small>${s.blurb}${state.inventory[s.id] ? ` · owned ×${state.inventory[s.id]}` : ""}</small></li>`).join("");
  $("#diary-list").innerHTML = state.diary.map((d) =>
    `<li>${escapeHtml(d.text)}<br><small>${new Date(d.at).toLocaleString()}</small></li>`).join("");
  $("#feed-list").innerHTML = state.feed.map((f) => `<li>${escapeHtml(f)}</li>`).join("");
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

// Sheets start closed on phones so Emberlyn and the garden own the first
// screen; the dock opens one at a time. Desktop starts with both open.
const isPhone = () => matchMedia("(max-width: 820px)").matches;
function setSheet(id, open) {
  const sheet = document.getElementById(id);
  sheet.classList.toggle("open", open);
  sheet.setAttribute("aria-hidden", String(!open));
  const btn = document.getElementById(`dock-${id}`);
  if (btn) btn.setAttribute("aria-expanded", String(open));
}
function toggleSheet(id) {
  const willOpen = !document.getElementById(id).classList.contains("open");
  if (isPhone() && willOpen) setSheet(id === "panel" ? "meters" : "panel", false);
  setSheet(id, willOpen);
}
$("#dock-panel").addEventListener("click", () => toggleSheet("panel"));
$("#dock-meters").addEventListener("click", () => toggleSheet("meters"));
document.querySelectorAll("[data-close]").forEach((b) =>
  b.addEventListener("click", () => setSheet(b.dataset.close, false)));
$("#dock-talk").addEventListener("click", () => {
  const open = document.body.classList.toggle("talk-open");
  $("#dock-talk").setAttribute("aria-expanded", String(open));
  if (open) $("#talk-input").focus();
});
if (!isPhone()) { setSheet("panel", true); setSheet("meters", true); }
if (["panel", "meters"].includes(params.get("open"))) { setSheet("panel", false); setSheet("meters", false); setSheet(params.get("open"), true); }
if (debugMode) $("#debug-hud").hidden = false;

document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("active", x === b));
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.id === `tab-${b.dataset.tab}`));
}));

$("#panel").addEventListener("click", (e) => {
  const buy = e.target.closest("[data-buy]");
  if (buy) return purchase(buy.dataset.buy);
  const btn = e.target.closest("[data-act]");
  if (!btn) return;
  const plant = state.plants.find((p) => p.id === btn.dataset.id);
  if (!plant) return;
  if (btn.dataset.act === "water") { waterPlant(plant); logFeed(`You watered ${plant.name}.`); say(`${plant.name} drinks deep. Good.`); }
  if (btn.dataset.act === "breathe") breatheOn(plant);
  if (btn.dataset.act === "harvest") {
    const stage = stageFor(plant.growth, plant.evolution);
    if (stage !== "bloom" && stage !== "evolved") { say(`${plant.name} has no petals to spare yet.`); return; }
    const gain = stage === "evolved" ? 12 : 6;
    state.petals += gain; plant.growth = Math.max(45, plant.growth - 35);
    logFeed(`Harvested ${gain} petals from ${plant.name}.`);
    say(`${gain} petals, fairly earned. ${plant.name} will bloom again.`);
    rebuildAllPlants(); // harvesting an evolved plant ends its aura
  }
  save(); renderUI();
});

function breatheOn(plant) {
  const r = dragonBreath(plant);
  if (r.reason === "too-young") { say(`${plant.name} is too young for my breath. Let it bud first.`); return; }
  logFeed(`Emberlyn breathed warm light on ${plant.name} (evolution ${plant.evolution}/3).`);
  say(r.evolved ? `${plant.name} has evolved! Its aura now helps the beds beside it grow.` : `${plant.name} shimmers. ${3 - plant.evolution} more breaths to evolve.`);
  burstAt(plant, 0xffd166);
  if (r.evolved) rebuildAllPlants(); else rebuildPlant(plant);
}

function purchase(id) {
  const wallet = { petals: state.petals };
  const r = buyItem(wallet, state.inventory, id);
  if (!r.ok) { say(r.reason === "not-enough-petals" ? "Not enough petals yet. Harvest a bloom or two." : "That item is not on my shelf."); return; }
  state.petals = wallet.petals;
  if (id === "seed-pack") for (let i = 0; i < 3; i++) addPlant(makePlant(rng));
  if (id === "glow-seed") { const p = makePlant(rng); p.genes.glow = 0.95; addPlant(p); }
  if (id === "berry") { feedDragon(state.meters, "berry"); say("Ember berries! My favorite. Thank you."); }
  if (id === "feast") { feedDragon(state.meters, "feast"); say("A whole feast. The town kitchen outdid itself."); }
  if (id === "rain-charm") { state.plants.forEach((p) => waterPlant(p, 60)); say("Rain over every bed. Listen to them grow."); }
  if (id === "sun-lamp") { state.sunLamp = true; say("The sun lamp is lit. Blooms will hurry now."); }
  logFeed(`Bought ${r.item.name} for ${r.item.price} petals.`);
  save(); renderUI();
}
function addPlant(p) {
  if (state.plants.length >= 24) { say("The beds are full. Harvest or cross-pollinate first."); return; }
  while (state.plants.some((q) => q.id === p.id)) p.id = `${p.id}-x`;
  state.plants.push(p); buildPlantMesh(p);
  logFeed(`Planted ${p.name} (hue ${p.genes.hue}°, ${p.genes.petals} petals in its genes).`);
}

$("#btn-water-all").addEventListener("click", () => {
  state.plants.forEach((p) => waterPlant(p));
  logFeed("You watered every bed in the garden."); say("Every bed watered. The town smells of rain now.");
  save(); renderUI();
});
$("#btn-pollinate").addEventListener("click", () => {
  const blooms = state.plants.filter((p) => ["bloom", "evolved"].includes(stageFor(p.growth, p.evolution)));
  if (blooms.length < 2) { say("Cross-pollination needs two blooms. Grow a few more first."); return; }
  const child = crossPollinate(blooms[0], blooms[1], rng);
  if (child) {
    addPlant(child);
    const mut = child.lineage.mutations;
    logFeed(`Cross-pollinated ${blooms[0].name} × ${blooms[1].name}: ${child.name} (Gen ${child.generation})${mut.length ? `, mutated ${mut.join(", ")}` : ", no mutation"}.`);
    say(`A new seed: ${child.name}, generation ${child.generation}. ${mut.length ? `Mutation shifted its ${mut.join(" and ")}.` : "Its genes carry both parents, unchanged."} Open its Lineage to see who gave what.`);
  }
  save(); renderUI();
});
$("#btn-feed").addEventListener("click", () => { feedDragon(state.meters, "berry"); say("Berries. Perfect. You may stay."); save(); renderUI(); });
$("#btn-rest").addEventListener("click", () => { state.activity = "rest"; setStatus("Emberlyn is resting by the roost."); });
$("#btn-play").addEventListener("click", () => { state.activity = "play"; setStatus("Emberlyn is chasing fireflies over the beds."); });
$("#btn-whistle").addEventListener("click", whistle);
function whistle() { dragonTarget.set(0, 0, 4); state.activity = "garden"; setStatus("Emberlyn heard your whistle and is coming."); say("I heard you. Coming, coming, mind the tail."); }

$("#talk-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("#talk-input"); const msg = input.value.trim(); if (!msg) return;
  input.value = "";
  document.body.classList.add("talk-open");
  $("#dock-talk").setAttribute("aria-expanded", "true");
  const { reply, memory } = dragonReply(msg, state.memory, rng);
  state.memory = memory; say(reply);
  logFeed(`You said: “${msg.slice(0, 90)}”`);
  state.meters.joy = Math.min(100, state.meters.joy + 2);
  save(); renderUI();
});
$("#diary-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("#diary-input"); const text = input.value.trim(); if (!text) return;
  input.value = "";
  state.diary.unshift(diaryEntry(text)); state.diary = state.diary.slice(0, 60);
  logFeed("A visitor left a note in the town diary.");
  save(); renderUI();
});

// ---------- simulation tick ----------
setInterval(() => {
  tickMeters(state.meters, 1, state.activity);
  const care = state.sunLamp ? 0.6 : 0.25;
  const auras = evolvedAura(state.plants);
  state.plants.forEach((p, i) => {
    const before = stageFor(p.growth, p.evolution);
    const after = tickPlant(p, 1, care, auras[i].strength);
    if (after !== before) { logFeed(`${p.name} became a ${after}.`); rebuildPlant(p); }
  });
  if (state.meters.energy < 18) state.activity = "rest";
  if (state.activity === "rest" && state.meters.energy > 85) state.activity = "garden";
  save(); renderUI();
}, 1000);

// ---------- 3D town ----------
let THREE = null, dragon = null, dragonTarget = null, plantMeshes = new Map(), bursts = [];
const bedPos = (i) => {
  const col = i % 6, row = Math.floor(i / 6);
  return { x: -7.5 + col * 3, z: -4.5 + row * 3 };
};
function burstAt() {} // replaced once 3D loads
function rebuildPlant() {}
function rebuildAllPlants() {} // aura changes touch neighbors too
function buildPlantMesh() {}

async function init3D() {
  try {
    THREE = await import("../vendor/three.module.min.js");
  } catch {
    setStatus("3D could not load, but the garden panels still work.");
    return;
  }
  const T = THREE;
  dragonTarget = new T.Vector3(0, 0, 4);
  const renderer = new T.WebGLRenderer({ antialias: true });
  rendererRef = renderer;
  renderer.shadowMap.enabled = true;
  $("#scene").appendChild(renderer.domElement);

  const scene = new T.Scene();
  scene.background = new T.Color(0x9fd8e8);
  scene.fog = new T.Fog(0x9fd8e8, 45, 110);
  // Portrait phones get a wider lens and a closer, lower camera aimed at the
  // beds where Emberlyn starts, so the dragon is large on the first screen
  // instead of a speck behind the panels.
  const portrait = () => innerHeight > innerWidth;
  const camera = new T.PerspectiveCamera(portrait() ? 64 : 50, innerWidth / innerHeight, 0.1, 300);
  let yaw = 0.35, pitch = portrait() ? 0.46 : 0.58, dist = portrait() ? 23 : 30;
  const camTarget = new T.Vector3(0, 1.4, 1.5);
  const placeCam = () => {
    camera.position.set(
      camTarget.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      camTarget.y + Math.sin(pitch) * dist,
      camTarget.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(camTarget);
  };
  placeCam();

  scene.add(new T.HemisphereLight(0xcfefff, 0x3d6b35, 1.15));
  const sun = new T.DirectionalLight(0xfff2cc, 2.1);
  sun.position.set(18, 28, 12); sun.castShadow = true; sunRef = sun;
  sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
  sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
  scene.add(sun);

  const mat = (c, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
  const ground = new T.Mesh(new T.CircleGeometry(34, 48), mat(0x58a24c));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const plaza = new T.Mesh(new T.CircleGeometry(6, 32), mat(0xd9c49a));
  plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, 0.02, 9); plaza.receiveShadow = true; scene.add(plaza);
  const path = new T.Mesh(new T.PlaneGeometry(3, 16), mat(0xcbb489));
  path.rotation.x = -Math.PI / 2; path.position.set(0, 0.02, 1); path.receiveShadow = true; scene.add(path);

  // Town houses around the garden (all procedural, original).
  const houseCols = [0xf2d8a7, 0xe8b4b8, 0xa7c7e7, 0xc5e0b4, 0xf6e3c5, 0xd9b8e6, 0xf9c784, 0xb8e0d2];
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + 0.4;
    const x = Math.sin(ang) * 24, z = Math.cos(ang) * 24;
    const h = new T.Group();
    const walls = new T.Mesh(new T.BoxGeometry(4.4, 3.4, 4), mat(houseCols[i]));
    walls.position.y = 1.7; walls.castShadow = true; h.add(walls);
    const roof = new T.Mesh(new T.ConeGeometry(3.6, 2.2, 4), mat(0x8a4b3a));
    roof.position.y = 4.5; roof.rotation.y = Math.PI / 4; roof.castShadow = true; h.add(roof);
    const door = new T.Mesh(new T.BoxGeometry(0.9, 1.7, 0.1), mat(0x5b3a29));
    door.position.set(0, 0.85, 2.03); h.add(door);
    for (const wx of [-1.3, 1.3]) {
      const win = new T.Mesh(new T.BoxGeometry(0.9, 0.9, 0.1),
        mat(0xffe9a8, { emissive: 0xffc95e, emissiveIntensity: 0.55 }));
      win.position.set(wx, 2.1, 2.03); h.add(win);
    }
    h.position.set(x, 0, z); h.lookAt(0, 0, 0); scene.add(h);
  }
  // Trees, lamps, fence, roost, well, market stall.
  { // Trees instanced: 28 meshes -> 2 draw calls (RK3588 draw budget).
    const trunks = new T.InstancedMesh(new T.CylinderGeometry(0.22, 0.32, 1.8, 7), mat(0x6b4632), 14);
    const crowns = new T.InstancedMesh(new T.SphereGeometry(1, 10, 8), mat(0xffffff), 14);
    const m4 = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), sc = new T.Vector3();
    for (let i = 0; i < 14; i++) {
      const ang = rng() * Math.PI * 2, r = 16 + rng() * 13;
      const x = Math.sin(ang) * r, z = Math.cos(ang) * r, cr = 1.5 + rng();
      m4.compose(v.set(x, 0.9, z), q, sc.set(1, 1, 1)); trunks.setMatrixAt(i, m4);
      m4.compose(v.set(x, 2.9, z), q, sc.set(cr, cr, cr)); crowns.setMatrixAt(i, m4);
      crowns.setColorAt(i, new T.Color(i % 3 ? 0x3e7d3a : 0x5da24e));
    }
    trunks.castShadow = crowns.castShadow = true;
    scene.add(trunks, crowns);
  }
  const stall = new T.Group();
  const counter = new T.Mesh(new T.BoxGeometry(3.4, 1.1, 1.6), mat(0x9a6b45));
  counter.position.y = 0.55; counter.castShadow = true; stall.add(counter);
  const awning = new T.Mesh(new T.BoxGeometry(3.9, 0.12, 2.3), mat(0xc94f4f));
  awning.position.y = 2.5; awning.rotation.x = 0.18; stall.add(awning);
  for (const px of [-1.7, 1.7]) {
    const post = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 2.5, 6), mat(0x6b4632));
    post.position.set(px, 1.25, 0.8); stall.add(post);
  }
  stall.position.set(9, 0, 10); stall.rotation.y = -0.6; scene.add(stall);
  const roost = new T.Mesh(new T.CylinderGeometry(2.2, 2.6, 0.7, 9), mat(0x8d99ae));
  roost.position.set(-11, 0.35, 9); roost.castShadow = true; scene.add(roost);

  // Garden beds.
  { // Beds + soil instanced: 48 meshes -> 2 draw calls.
    const beds = new T.InstancedMesh(new T.BoxGeometry(2.5, 0.35, 2.5), mat(0x5d4030), 24);
    const soils = new T.InstancedMesh(new T.BoxGeometry(2.25, 0.1, 2.25), mat(0x3e2a1e), 24);
    const m4 = new T.Matrix4();
    for (let i = 0; i < 24; i++) {
      const { x, z } = bedPos(i);
      m4.makeTranslation(x, 0.17, z); beds.setMatrixAt(i, m4);
      m4.makeTranslation(x, 0.38, z); soils.setMatrixAt(i, m4);
    }
    beds.receiveShadow = beds.castShadow = true; soils.receiveShadow = true;
    scene.add(beds, soils);
  }

  buildPlantMesh = (plant) => {
    const idx = state.plants.indexOf(plant);
    const { x, z } = bedPos(Math.max(0, idx));
    const g = new T.Group(); g.position.set(x, 0.42, z);
    const stage = stageFor(plant.growth, plant.evolution);
    const scale = { seed: 0.25, sprout: 0.55, bud: 0.85, bloom: 1.15, evolved: 1.55 }[stage];
    const h = plant.genes.height * scale;
    const stem = new T.Mesh(new T.CylinderGeometry(0.05, 0.08, h, 6), mat(0x3e7d3a));
    stem.position.y = h / 2; stem.castShadow = true; g.add(stem);
    for (let i = 0; i < 3; i++) {
      const leaf = new T.Mesh(new T.SphereGeometry(0.3 * scale, 8, 6), mat(0x4c9440));
      leaf.scale.set(1.5, 0.35, 0.7);
      leaf.position.set(Math.cos(i * 2.1) * 0.32 * scale, h * (0.35 + i * 0.16), Math.sin(i * 2.1) * 0.32 * scale);
      leaf.rotation.y = -i * 2.1; g.add(leaf);
    }
    if (stage !== "seed") {
      const col = new T.Color().setHSL(plant.genes.hue / 360, 0.78, 0.6);
      // Neighbors of an evolved plant visibly borrow its glow.
      const aura = evolvedAura(state.plants)[Math.max(0, idx)]?.strength || 0;
      const petalMat = mat(col, {
        emissive: col,
        emissiveIntensity: stage === "evolved" ? 0.75 : plant.genes.glow * 0.35 + aura * 0.45,
      });
      const n = stage === "sprout" ? 3 : Math.min(plant.genes.petals, quality.tier.petalCap);
      for (let i = 0; i < n; i++) {
        const petal = new T.Mesh(new T.SphereGeometry(0.24 * scale, 8, 6), petalMat);
        petal.scale.set(1.6, 0.35, 0.8);
        const a = (i / n) * Math.PI * 2;
        petal.position.set(Math.cos(a) * 0.34 * scale, h + 0.08, Math.sin(a) * 0.34 * scale);
        petal.rotation.y = -a; petal.castShadow = true; g.add(petal);
      }
      const heart = new T.Mesh(new T.SphereGeometry(0.2 * scale, 10, 8),
        mat(0xffd166, { emissive: 0xffb703, emissiveIntensity: stage === "evolved" ? 0.9 : 0.3 }));
      heart.position.y = h + 0.12; g.add(heart);
      if (stage === "evolved") {
        const halo = new T.Mesh(new T.TorusGeometry(0.75 * scale, 0.045, 8, 32),
          mat(0xffe9a8, { emissive: 0xffd166, emissiveIntensity: 1.4 }));
        halo.rotation.x = Math.PI / 2.4; halo.position.y = h + 0.35; g.add(halo);
        // Ground aura ring reaching toward the neighboring beds it buffs.
        const ring = new T.Mesh(new T.TorusGeometry(1.45, 0.05, 8, 40),
          mat(0xffe9a8, { emissive: 0xffd166, emissiveIntensity: 0.9 + plant.genes.glow * 0.6 }));
        ring.rotation.x = Math.PI / 2; ring.position.y = 0.06; g.add(ring);
      }
    }
    scene.add(g); plantMeshes.set(plant.id, g);
    return g;
  };
  rebuildPlant = (plant) => {
    const old = plantMeshes.get(plant.id);
    if (old) { scene.remove(old); plantMeshes.delete(plant.id); }
    buildPlantMesh(plant);
  };
  rebuildAllPlants = () => state.plants.forEach(rebuildPlant);
  burstAt = (plant, color) => {
    const idx = state.plants.indexOf(plant); const { x, z } = bedPos(Math.max(0, idx));
    const geo = new T.BufferGeometry();
    const N = quality.tier.burstParticles;
    const pts = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pts[i * 3] = x + (rng() - 0.5); pts[i * 3 + 1] = 1 + rng() * 1.6; pts[i * 3 + 2] = z + (rng() - 0.5);
    }
    geo.setAttribute("position", new T.BufferAttribute(pts, 3));
    const points = new T.Points(geo, new T.PointsMaterial({ color, size: 0.14, transparent: true }));
    scene.add(points); bursts.push({ points, life: 1.6 });
  };

  // Emberlyn, procedural dragon.
  dragon = new T.Group();
  const scaleMat = mat(0x2e8b6e), bellyMat = mat(0xf6e3c5), wingMat = mat(0xe07a5f, { side: T.DoubleSide });
  const body = new T.Mesh(new T.SphereGeometry(1.05, 20, 16), scaleMat);
  body.scale.set(1, 0.92, 1.45); body.position.y = 1.35; body.castShadow = true; dragon.add(body);
  const belly = new T.Mesh(new T.SphereGeometry(0.82, 16, 12), bellyMat);
  belly.scale.set(0.82, 0.9, 1.3); belly.position.set(0, 1.18, 0.28); dragon.add(belly);
  const head = new T.Group(); head.position.set(0, 2.25, 1.55); dragon.add(head);
  const skull = new T.Mesh(new T.SphereGeometry(0.62, 18, 14), scaleMat);
  skull.castShadow = true; head.add(skull);
  const snout = new T.Mesh(new T.SphereGeometry(0.42, 14, 10), scaleMat);
  snout.scale.set(0.9, 0.72, 1.25); snout.position.set(0, -0.14, 0.55); head.add(snout);
  for (const sx of [-1, 1]) {
    const eye = new T.Mesh(new T.SphereGeometry(0.11, 10, 8), mat(0x1a1a2e, { emissive: 0xffd166, emissiveIntensity: 0.35 }));
    eye.position.set(sx * 0.34, 0.18, 0.48); head.add(eye);
    const horn = new T.Mesh(new T.ConeGeometry(0.13, 0.75, 8), mat(0xf6e3c5));
    horn.position.set(sx * 0.34, 0.62, -0.18); horn.rotation.z = -sx * 0.35; horn.rotation.x = -0.3; head.add(horn);
    const ear = new T.Mesh(new T.ConeGeometry(0.2, 0.55, 6), wingMat);
    ear.position.set(sx * 0.58, 0.3, -0.1); ear.rotation.z = -sx * 1.1; head.add(ear);
    const nostril = new T.Mesh(new T.SphereGeometry(0.05, 8, 6), mat(0x1a1a2e));
    nostril.position.set(sx * 0.16, -0.05, 1.02); head.add(nostril);
  }
  const wings = [];
  for (const sx of [-1, 1]) {
    const wing = new T.Group(); wing.position.set(sx * 0.75, 2.05, 0.1);
    const membrane = new T.Mesh(new T.ConeGeometry(1.5, 3.1, 4), wingMat);
    membrane.scale.set(1, 1, 0.12); membrane.rotation.z = sx * 1.85; membrane.position.x = sx * 1.35;
    membrane.castShadow = true; wing.add(membrane); dragon.add(wing); wings.push({ wing, sx });
  }
  const legs = [];
  for (const [lx, lz] of [[-0.62, 0.85], [0.62, 0.85], [-0.62, -0.85], [0.62, -0.85]]) {
    const leg = new T.Mesh(new T.CylinderGeometry(0.2, 0.26, 0.95, 8), scaleMat);
    leg.position.set(lx, 0.48, lz); leg.castShadow = true; dragon.add(leg); legs.push(leg);
  }
  const tailSegs = [];
  for (let i = 0; i < 6; i++) {
    const seg = new T.Mesh(new T.SphereGeometry(0.42 - i * 0.055, 10, 8), scaleMat);
    seg.position.set(0, 1.25 - i * 0.13, -1.45 - i * 0.52); seg.castShadow = true;
    dragon.add(seg); tailSegs.push(seg);
  }
  const tailSpade = new T.Mesh(new T.ConeGeometry(0.34, 0.8, 4), wingMat);
  tailSpade.position.set(0, 0.62, -4.85); tailSpade.rotation.x = -1.2; dragon.add(tailSpade);
  for (let i = 0; i < 5; i++) {
    const spike = new T.Mesh(new T.ConeGeometry(0.14, 0.42, 6), mat(0xf6e3c5));
    spike.position.set(0, 2.32 - i * 0.1, 0.9 - i * 0.62); dragon.add(spike);
  }
  dragon.position.set(0, 0, 4); scene.add(dragon);
  state.plants.forEach(buildPlantMesh);

  // Controls: drag orbit, pinch/wheel zoom, WASD guide, E whistle.
  let dragging = false, px = 0, py = 0;
  const pointers = new Map(); let pinchDist = 0;
  const el = renderer.domElement;
  el.addEventListener("pointerdown", (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragging = pointers.size === 1; px = e.clientX; py = e.clientY;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  const endPointer = (e) => { pointers.delete(e.pointerId); dragging = false; pinchDist = 0; };
  addEventListener("pointerup", endPointer);
  addEventListener("pointercancel", endPointer);
  addEventListener("pointermove", (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2 && pinchDist > 0) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 0) { dist = Math.max(12, Math.min(48, dist * pinchDist / d)); pinchDist = d; placeCam(); }
      return;
    }
    if (!dragging) return;
    yaw -= (e.clientX - px) * 0.005; pitch = Math.max(0.15, Math.min(1.25, pitch + (e.clientY - py) * 0.004));
    px = e.clientX; py = e.clientY; placeCam();
  });
  el.addEventListener("wheel", (e) => {
    dist = Math.max(12, Math.min(48, dist + e.deltaY * 0.03)); placeCam();
  }, { passive: true });
  const keys = {};
  addEventListener("keydown", (e) => {
    keys[e.key.toLowerCase()] = true;
    if (e.key.toLowerCase() === "e" && document.activeElement.tagName !== "INPUT") whistle();
  });
  addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });
  addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight; camera.fov = portrait() ? 64 : 50; camera.updateProjectionMatrix(); placeCam();
    applyQuality();
  });

  // Dragon behavior loop: garden rounds, watering, breath, rest, play.
  let taskTimer = 0, currentPlant = null, action = "walk";
  const clock = new T.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const rawDt = clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    frameNo++;
    if (rawDt > 0) { const g = governor.update(rawDt * 1000); if (g.changed) applyQuality(); }
    if (benchMode) { benchFrames++; benchMs += rawDt * 1000; if (benchFrames === 240) writeBench(); }
    const t = clock.elapsedTime;
    taskTimer -= dt;

    const manual = keys.w || keys.a || keys.s || keys.d;
    if (manual) {
      const sp = 7 * dt;
      if (keys.w) dragonTarget.z -= sp;
      if (keys.s) dragonTarget.z += sp;
      if (keys.a) dragonTarget.x -= sp;
      if (keys.d) dragonTarget.x += sp;
      dragonTarget.x = Math.max(-16, Math.min(16, dragonTarget.x));
      dragonTarget.z = Math.max(-12, Math.min(14, dragonTarget.z));
    } else if (taskTimer <= 0) {
      if (state.activity === "rest") {
        dragonTarget.set(-11, 0, 9); action = "rest"; taskTimer = 6;
        setStatus("Emberlyn is resting by the roost.");
      } else if (state.activity === "play") {
        dragonTarget.set((rng() - 0.5) * 20, 0, 4 + rng() * 8); action = "play"; taskTimer = 4;
        setStatus("Emberlyn is chasing fireflies over the beds.");
      } else {
        const thirsty = [...state.plants].sort((a, b) => a.water - b.water)[0];
        const blooming = state.plants.find((p) => stageFor(p.growth, p.evolution) === "bloom" && p.evolution < 3);
        currentPlant = thirsty && thirsty.water < 35 ? thirsty : (blooming || state.plants[Math.floor(rng() * state.plants.length)]);
        if (currentPlant) {
          const { x, z } = bedPos(state.plants.indexOf(currentPlant));
          dragonTarget.set(x, 0, z + 2.4);
          action = currentPlant === blooming && currentPlant.water >= 35 ? "breathe" : "water";
          taskTimer = 7;
          setStatus(action === "breathe"
            ? `Emberlyn is going to breathe on ${currentPlant.name}.`
            : `Emberlyn is walking to water ${currentPlant.name}.`);
        }
      }
    }

    const to = new T.Vector3().subVectors(dragonTarget, dragon.position); to.y = 0;
    const distLeft = to.length();
    const speed = state.activity === "play" ? 5.2 : 3.1;
    if (distLeft > 0.25) {
      to.normalize();
      dragon.position.addScaledVector(to, Math.min(distLeft, speed * dt));
      const targetYaw = Math.atan2(to.x, to.z);
      let dy = targetYaw - dragon.rotation.y;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      dragon.rotation.y += dy * Math.min(1, dt * 5);
      legs.forEach((leg, i) => { leg.rotation.x = Math.sin(t * 9 + i * Math.PI) * 0.45; });
      dragon.position.y = Math.abs(Math.sin(t * 9)) * 0.08;
    } else {
      legs.forEach((leg) => { leg.rotation.x *= 0.85; });
      dragon.position.y = state.activity === "rest" ? -0.25 : Math.sin(t * 2) * 0.04;
      if (currentPlant && taskTimer > 0 && !manual) {
        if (action === "water" && currentPlant.water < 90) {
          waterPlant(currentPlant, dt * 14);
          if (Math.random() < dt * 6) burstAt(currentPlant, 0x6ec6ff);
        }
        if (action === "breathe" && taskTimer < 6.4 && !currentPlant._breathedThisVisit) {
          currentPlant._breathedThisVisit = true;
          breatheOn(currentPlant); save(); renderUI();
          setTimeout(() => { delete currentPlant._breathedThisVisit; }, 9000);
        }
      }
    }
    const flap = state.activity === "play" ? 0.85 : 0.28;
    wings.forEach(({ wing, sx }) => { wing.rotation.z = sx * (0.15 + Math.sin(t * (state.activity === "play" ? 9 : 3)) * flap); });
    tailSegs.forEach((seg, i) => { seg.position.x = Math.sin(t * 2.4 - i * 0.7) * 0.16 * (i + 1) * 0.4; });
    head.rotation.y = Math.sin(t * 0.7) * 0.22;
    head.rotation.x = state.activity === "rest" ? 0.35 : Math.sin(t * 1.3) * 0.07;

    for (let i = bursts.length - 1; i >= 0; i--) {
      bursts[i].life -= dt;
      bursts[i].points.position.y += dt * 0.7;
      bursts[i].points.material.opacity = Math.max(0, bursts[i].life / 1.6);
      if (bursts[i].life <= 0) { scene.remove(bursts[i].points); bursts.splice(i, 1); }
    }
    renderer.render(scene, camera);
    if (debugMode && frameNo % 30 === 0) {
      const info = renderer.info.render;
      const el = document.querySelector("#quality-line");
      if (el) el.textContent = `${quality.tier.id} · ${Math.round(1000 / Math.max(governor.emaMs, 0.01))} fps · internal ${renderer.domElement.width}x${renderer.domElement.height} scale ${governor.scale} · draws ${info.calls}/${quality.tier.maxDrawCalls} · tris ${info.triangles}/${quality.tier.maxTriangles}`;
    }
  }
  function writeBench() {
    const avgMs = benchMs / benchFrames, avgFps = 1000 / avgMs;
    const info = renderer.info.render;
    const budget = evaluateBudget(quality.tier, { drawCalls: info.calls, triangles: info.triangles, fps: avgFps });
    const result = { tier: quality.tier.id, reason: quality.reason, frames: benchFrames,
      avgFps: +avgFps.toFixed(1), avgFrameMs: +avgMs.toFixed(2),
      internal: renderer.domElement.width + "x" + renderer.domElement.height,
      scale: governor.scale, drawCalls: info.calls, triangles: info.triangles,
      budgetOk: budget.ok, violations: budget.violations,
      hardware: "UNVERIFIED on RK3588/Ryzen hardware; measured in this browser only" };
    window.__qualityBench = result;
    const el = document.createElement("pre"); el.id = "bench-result";
    el.textContent = JSON.stringify(result); document.body.appendChild(el);
  }
  applyQuality();
  animate();
  setStatus("Emberlyn is tending the beds.");
}

const qualitySel = document.querySelector("#quality");
if (params.get("quality")) qualitySel.value = params.get("quality");
qualitySel.addEventListener("change", () => setQuality(qualitySel.value === "auto" ? undefined : qualitySel.value));
renderUI();
init3D();

// main.js — game state and loop for Lantern of the Shifting Labyrinth.
// Explore a seeded, shifting maze by lantern light: chart the map as you go,
// gather ember keys to unlock the Dawn Gate, keep the oil burning, and stay
// ahead of the Wraith. Three depths, each larger, darker and hungrier.

import { DEPTHS, TILE, generateMaze, findPath } from "./maze-gen.js";
import { VIEW_W, VIEW_H, TILE_PX, drawGame, cameraFor, fmtTime } from "./render.js";
import { ensureAudio, toggleMute, isMuted, sfx } from "./audio.js";

const canvas = document.getElementById("game");
const g = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const params = new URLSearchParams(location.search);

const TIDE_PERIOD = 13;      // seconds between tide-gate shifts
const OIL_DRAIN = 0.55;      // oil % per second walking
const WRAITH_STEP = 0.42;    // seconds per wraith tile (player: ~0.16)

let st = null;
let keysDown = new Set();
let lastTs = 0;

function newRun(depthIndex, seed, screen = "title") {
  const depth = DEPTHS[depthIndex];
  const maze = generateMaze(depth, seed);
  const explored = new Uint8Array(maze.W * maze.H);
  let floorCount = 0;
  for (let i = 0; i < maze.grid.length; i++) if (maze.grid[i] !== TILE.WALL) floorCount++;
  st = {
    screen, depthIndex, maze,
    px: maze.start.x, py: maze.start.y, tx: maze.start.x, ty: maze.start.y,
    facing: 1, moving: false, moveT: 0, fromX: maze.start.x, fromY: maze.start.y,
    path: [], time: 0, steps: 0, score: 0, keysGot: 0, embersGot: 0,
    oil: 100, explored, exploredCount: 0, floorCount,
    keysLeft: [...maze.keys], flasksLeft: [...maze.flasks], embersLeft: [...maze.embers],
    tideOpen: true, tideNext: TIDE_PERIOD, tideWarn: false,
    wraith: null, wraithTimer: 0, wraithWarned: false,
    particles: [], flash: 0, toast: null, bumpCooldown: 0,
    best: loadBest(depthIndex),
  };
  revealAround(st.tx, st.ty, 4);
  announce(`${depth.name}. Find ${depth.keys} ember keys and open the Dawn Gate.`);
  return st;
}

function loadBest(depthIndex) {
  try { return Number(localStorage.getItem(`lantern-best-${depthIndex}`)) || 0; } catch { return 0; }
}
function saveBest() {
  try {
    if (st.score > st.best) { st.best = st.score; localStorage.setItem(`lantern-best-${st.depthIndex}`, String(st.score)); }
  } catch { /* private mode: best simply does not persist */ }
}
function announce(text) { if (statusEl) statusEl.textContent = text; }
function toast(text, ms = 2600) { st.toast = { text, until: performance.now() + ms }; }

function revealAround(cx, cy, radius) {
  const { maze } = st;
  for (let y = Math.max(0, cy - radius); y <= Math.min(maze.H - 1, cy + radius); y++)
    for (let x = Math.max(0, cx - radius); x <= Math.min(maze.W - 1, cx + radius); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > radius * radius + 2) continue;
      const idx = y * maze.W + x;
      if (!st.explored[idx]) {
        st.explored[idx] = 1;
        if (maze.grid[idx] !== TILE.WALL) st.exploredCount++;
      }
    }
}

function passable(x, y) {
  const { maze } = st;
  if (x < 0 || y < 0 || x >= maze.W || y >= maze.H) return false;
  const t = maze.grid[y * maze.W + x];
  if (t === TILE.WALL) return false;
  if (t === TILE.TIDE && !st.tideOpen) return false;
  return true;
}

function burst(x, y, color, n = 16, size = 4) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
    st.particles.push({
      x: x + Math.cos(a) * 0.3, y: y + Math.sin(a) * 0.3,
      vx: Math.cos(a) * (0.6 + Math.random()), vy: Math.sin(a) * (0.6 + Math.random()) - 0.4,
      age: 0, life: 0.55 + Math.random() * 0.4, size, color,
    });
  }
}

// Try to step onto a neighbouring tile; returns true if the step began.
function stepTo(nx, ny) {
  if (st.moving || st.screen !== "play") return false;
  if (nx !== st.tx) st.facing = nx > st.tx ? 1 : -1;
  const { maze } = st;
  const isExit = nx === maze.exit.x && ny === maze.exit.y;
  if (isExit && st.keysGot < maze.depth.keys) {
    if (performance.now() > st.bumpCooldown) {
      sfx.gateLocked(); st.bumpCooldown = performance.now() + 700;
      toast(`🔒 The Dawn Gate needs ${maze.depth.keys - st.keysGot} more ember key${maze.depth.keys - st.keysGot > 1 ? "s" : ""}`);
    }
    return false;
  }
  if (!passable(nx, ny)) {
    if (performance.now() > st.bumpCooldown) { sfx.bump(); st.bumpCooldown = performance.now() + 250; }
    st.path = [];
    return false;
  }
  st.fromX = st.tx; st.fromY = st.ty;
  st.tx = nx; st.ty = ny;
  st.moving = true; st.moveT = 0;
  st.steps++;
  sfx.step();
  return true;
}

function arrive() {
  const { maze } = st;
  revealAround(st.tx, st.ty, st.oil > 25 ? 4 : 3);
  const grab = (list) => {
    const i = list.findIndex((p) => p.x === st.tx && p.y === st.ty);
    return i === -1 ? null : list.splice(i, 1)[0];
  };
  if (grab(st.embersLeft)) {
    st.embersGot++; st.score += 25;
    sfx.ember(st.embersGot);
    burst(st.tx, st.ty, "rgba(255,190,90,A)", 10, 3.4);
  }
  if (grab(st.flasksLeft)) {
    st.oil = Math.min(100, st.oil + 34); st.score += 40;
    sfx.flask(); toast("🏮 Oil flask — lantern refilled +34%");
    burst(st.tx, st.ty, "rgba(255,170,70,A)", 18, 4);
  }
  if (grab(st.keysLeft)) {
    st.keysGot++; st.score += 300;
    sfx.key();
    burst(st.tx, st.ty, "rgba(255,207,92,A)", 26, 5);
    if (st.keysGot >= maze.depth.keys) {
      sfx.gateOpen();
      toast("☀ All ember keys found — the Dawn Gate is OPEN!", 3800);
      announce("All keys found. The Dawn Gate is open — escape!");
    } else {
      toast(`🗝 Ember key ${st.keysGot} of ${maze.depth.keys}`);
    }
  }
  if (st.tx === maze.exit.x && st.ty === maze.exit.y && st.keysGot >= maze.depth.keys) winRun();
}

function winRun() {
  const timeBonus = Math.max(0, 900 - Math.floor(st.time) * 2);
  const stepBonus = Math.max(0, (st.maze.par * 2 - st.steps)) * 2;
  st.score += 1000 + timeBonus + stepBonus + Math.ceil(st.oil) * 4;
  st.screen = "win";
  saveBest();
  sfx.win();
  burst(st.tx, st.ty, "rgba(255,230,160,A)", 46, 5.5);
  announce(`Escaped in ${fmtTime(st.time)} with score ${st.score}.`);
}

function loseRun() {
  st.screen = "lose";
  saveBest();
  sfx.lose();
  announce("The lantern went out.");
}

// ---------- Simulation ----------

function update(dt) {
  for (const p of st.particles) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 1.6 * dt; }
  st.particles = st.particles.filter((p) => p.age < p.life);
  if (st.flash > 0) st.flash = Math.max(0, st.flash - dt * 2.2);
  if (st.screen !== "play") return;

  st.time += dt;
  const hurrying = keysDown.has("shift");
  st.oil -= OIL_DRAIN * (hurrying && st.moving ? 2.1 : 1) * dt;
  if (st.oil <= 0) { st.oil = 0; loseRun(); return; }

  // Tide gates breathe: warn 2s before each shift so it never feels unfair.
  st.tideWarn = st.tideNext - st.time < 2;
  if (st.time >= st.tideNext) {
    st.tideOpen = !st.tideOpen;
    st.tideNext = st.time + TIDE_PERIOD;
    sfx.tideShift();
    toast(st.tideOpen ? "≋ Tide gates swing OPEN" : "≋ Tide gates grind SHUT", 1700);
    // Never trap the player inside a closing gate tile.
    if (!st.tideOpen && st.maze.grid[st.ty * st.maze.W + st.tx] === TILE.TIDE) st.tideOpen = true;
    st.path = st.path.filter((p) => passable(p.x, p.y));
  }

  // Movement: smooth tile-to-tile glide, keyboard first, then click-path.
  if (st.moving) {
    const speed = hurrying ? 9.5 : 6.2; // tiles per second
    st.moveT += dt * speed;
    const t = Math.min(1, st.moveT);
    const ease = t * t * (3 - 2 * t);
    st.px = st.fromX + (st.tx - st.fromX) * ease;
    st.py = st.fromY + (st.ty - st.fromY) * ease;
    if (t >= 1) { st.moving = false; st.px = st.tx; st.py = st.ty; arrive(); }
  } else {
    const dir = heldDirection();
    if (dir) { st.path = []; stepTo(st.tx + dir[0], st.ty + dir[1]); }
    else if (st.path.length) {
      const next = st.path[0];
      if (Math.abs(next.x - st.tx) + Math.abs(next.y - st.ty) === 1 && stepTo(next.x, next.y)) st.path.shift();
      else st.path = [];
    }
  }

  updateWraith(dt);
}

function heldDirection() {
  if (keysDown.has("arrowup") || keysDown.has("w")) return [0, -1];
  if (keysDown.has("arrowdown") || keysDown.has("s")) return [0, 1];
  if (keysDown.has("arrowleft") || keysDown.has("a")) return [-1, 0];
  if (keysDown.has("arrowright") || keysDown.has("d")) return [1, 0];
  return null;
}

// The Wraith: a shadow that pathfinds toward you a beat slower than you
// walk. It cannot cross shut tide gates. If it touches you it drinks your
// oil and dissolves back to the far dark — a wrong turn costs something.
function updateWraith(dt) {
  const { maze } = st;
  if (!st.wraith) {
    if (st.time > maze.depth.wraithDelay) {
      st.wraith = { x: maze.exit.x, y: maze.exit.y };
      st.wraithTimer = 0;
      toast("👁 Something wakes in the dark…", 3000);
      sfx.wraithNear();
    }
    return;
  }
  st.wraithTimer += dt;
  const dist = Math.abs(st.wraith.x - st.tx) + Math.abs(st.wraith.y - st.ty);
  if (dist <= 6 && !st.wraithWarned) { sfx.wraithNear(); st.wraithWarned = true; }
  if (dist > 9) st.wraithWarned = false;
  if (st.wraithTimer < WRAITH_STEP) return;
  st.wraithTimer = 0;
  const path = findPath(maze.grid, maze.W, maze.H,
    { x: Math.round(st.wraith.x), y: Math.round(st.wraith.y) },
    { x: st.tx, y: st.ty }, st.tideOpen);
  if (path && path.length) { st.wraith.x = path[0].x; st.wraith.y = path[0].y; }
  if (Math.round(st.wraith.x) === st.tx && Math.round(st.wraith.y) === st.ty) {
    st.oil = Math.max(1, st.oil - 22);
    st.flash = 1;
    sfx.wraithCatch();
    burst(st.tx, st.ty, "rgba(170,110,255,A)", 30, 5);
    toast("👁 The Wraith drank your oil! −22%", 3000);
    st.wraith = { x: maze.exit.x, y: maze.exit.y };
    if (st.oil <= 1) { /* next drain tick ends it unless a flask is near */ }
  }
}

// ---------- Input (keyboard + mouse) ----------

function startOrAdvance() {
  ensureAudio();
  if (st.screen === "title") { st.screen = "play"; toast("Find the ember keys 🗝 — the chart fills as you explore"); }
  else if (st.screen === "win") {
    if (st.depthIndex < 2) newRun(st.depthIndex + 1, st.maze.seed, "play");
    else newRun(0, st.maze.seed + 1, "play");
    toast(st.maze.depth.name);
  } else if (st.screen === "lose") {
    newRun(st.depthIndex, st.maze.seed, "play");
  }
}

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  ensureAudio();
  if (k === "enter" || k === " ") { startOrAdvance(); return; }
  if (k === "m") { toast(toggleMute() ? "🔇 Sound off" : "🔊 Sound on", 1200); return; }
  if (k === "r") { newRun(st.depthIndex, st.maze.seed, "play"); return; }
  if (k === "n") { newRun(st.depthIndex, st.maze.seed + 1, "play"); toast(`New labyrinth — seed ${st.maze.seed}`); return; }
  if (["1", "2", "3"].includes(k)) { newRun(Number(k) - 1, st.maze.seed, "play"); toast(st.maze.depth.name); return; }
  keysDown.add(k);
});
window.addEventListener("keyup", (e) => keysDown.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => keysDown.clear());

canvas.addEventListener("pointerdown", (e) => {
  ensureAudio();
  if (st.screen !== "play") { startOrAdvance(); return; }
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / VIEW_W, rect.height / VIEW_H);
  const ox = (rect.width - VIEW_W * scale) / 2, oy = (rect.height - VIEW_H * scale) / 2;
  const vx = (e.clientX - rect.left - ox) / scale;
  const vy = (e.clientY - rect.top - oy) / scale;
  if (vx >= 892) return; // panel clicks do nothing
  const { cx, cy } = cameraFor(st);
  const tx = Math.floor((vx - cx) / TILE_PX), ty = Math.floor((vy - cy) / TILE_PX);
  if (!passable(tx, ty) && !(tx === st.maze.exit.x && ty === st.maze.exit.y)) return;
  const path = findPath(st.maze.grid, st.maze.W, st.maze.H, { x: st.tx, y: st.ty }, { x: tx, y: ty }, st.tideOpen);
  if (path) { st.path = path; burst(tx, ty, "rgba(63,217,194,A)", 8, 3); }
});

// ---------- Screenshot staging (?shot=cover|title|gate|win&seed=N) ----------
// Real game states, arranged deterministically so screenshots show the game
// at its most complete: chart partly filled, keys in hand, wraith near.

function stageShot(kind) {
  const seed = Number(params.get("seed")) || 7;
  if (kind === "title") { newRun(1, seed, "title"); revealPathTowardExit(0.35); return; }
  if (kind === "win") {
    newRun(0, seed, "play");
    walkSolution(1);
    st.keysGot = st.maze.depth.keys; st.keysLeft = [];
    st.time = 96; st.oil = 58;
    winRun();
    return;
  }
  // cover / gate: mid-run on Depth II, deep into the maze.
  newRun(1, seed, "play");
  walkSolution(kind === "gate" ? 0.86 : 0.55);
  st.keysGot = kind === "gate" ? st.maze.depth.keys : 2;
  st.keysLeft = st.keysLeft.slice(st.keysGot);
  st.time = kind === "gate" ? 148 : 83;
  st.oil = kind === "gate" ? 44 : 67;
  st.score = kind === "gate" ? 1180 : 760;
  st.tideOpen = kind !== "gate";
  st.tideNext = st.time + (kind === "gate" ? 1.4 : 8);
  st.wraith = { x: Math.max(1, st.tx - 5), y: st.ty };
  if (!passable(st.wraith.x, st.wraith.y)) st.wraith = { x: st.maze.start.x, y: st.maze.start.y };
  toast(kind === "gate" ? "☀ All ember keys found — the Dawn Gate is OPEN!" : "🗝 Ember key 2 of 3", 60000);
}

// Teleport-walk along the true solution so the chart fills honestly.
function walkSolution(fraction) {
  const { maze } = st;
  const path = findPath(maze.grid, maze.W, maze.H, maze.start, maze.exit, true) || [];
  const upto = Math.floor(path.length * fraction);
  for (let i = 0; i < upto; i++) {
    st.tx = path[i].x; st.ty = path[i].y;
    st.steps++;
    revealAround(st.tx, st.ty, 4);
    st.embersLeft = st.embersLeft.filter((e) => !(e.x === st.tx && e.y === st.ty));
    st.flasksLeft = st.flasksLeft.filter((f) => !(f.x === st.tx && f.y === st.ty));
  }
  st.px = st.tx; st.py = st.ty;
  st.embersGot = maze.embers.length - st.embersLeft.length;
}
function revealPathTowardExit(fraction) { walkSolution(fraction); st.steps = 0; }

// ---------- Boot + loop ----------

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
}
window.addEventListener("resize", resize);
resize();

const shot = params.get("shot");
if (shot) stageShot(shot);
else newRun(0, Number(params.get("seed")) || (1 + Math.floor(Math.random() * 9999)), "title");

function frame(ts) {
  const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  if (!shot) update(dt);
  else { // keep particles/flash alive in staged shots, freeze the clock
    for (const p of st.particles) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    st.particles = st.particles.filter((p) => p.age < p.life);
  }
  const scale = Math.min(canvas.width / VIEW_W, canvas.height / VIEW_H);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = "#070a16";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(scale, 0, 0, scale, (canvas.width - VIEW_W * scale) / 2, (canvas.height - VIEW_H * scale) / 2);
  drawGame(g, st, ts);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Test hook: lets a headless check read state without reaching into closures.
window.__lantern = { get state() { return st; }, newRun, stepTo };

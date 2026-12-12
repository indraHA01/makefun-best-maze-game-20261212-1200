// render.js — all drawing for Lantern of the Shifting Labyrinth.
// A flooded stone labyrinth seen by lantern light: deep indigo water-stone,
// warm amber lantern glow, a gold Dawn Gate, teal tide gates that breathe
// open and shut. The right panel is the cartographer's chart — a minimap
// that fills in tile by tile as you explore, beside the run's timer,
// step count, keys, oil and score.

import { TILE } from "./maze-gen.js";

export const VIEW_W = 1280, VIEW_H = 800;
const PANEL_X = 892, PANEL_W = VIEW_W - PANEL_X;
export const TILE_PX = 44;

const INK = "#e8e4d8", DIM = "#9aa3c0", GOLD = "#ffcf5c", AMBER = "#ffb84d";
const TEAL = "#3fd9c2", ROSE = "#ff7a8a";

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
export function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function drawGame(g, st, now) {
  g.fillStyle = "#0a0e1d";
  g.fillRect(0, 0, VIEW_W, VIEW_H);
  drawMaze(g, st, now);
  drawPanel(g, st, now);
  if (st.flash > 0) {
    g.fillStyle = `rgba(255,70,90,${(st.flash * 0.35).toFixed(3)})`;
    g.fillRect(0, 0, PANEL_X, VIEW_H);
  }
  if (st.screen === "title") drawTitle(g, st, now);
  if (st.screen === "win") drawWin(g, st, now);
  if (st.screen === "lose") drawLose(g, st, now);
  if (st.toast && now < st.toast.until) drawToast(g, st.toast.text);
}

// Camera: centre the player in the playfield, clamped to the maze.
export function cameraFor(st) {
  const mw = st.maze.W * TILE_PX, mh = st.maze.H * TILE_PX;
  const px = (st.px + 0.5) * TILE_PX, py = (st.py + 0.5) * TILE_PX;
  const cx = mw <= PANEL_X ? (PANEL_X - mw) / 2 : Math.min(0, Math.max(PANEL_X - mw, PANEL_X / 2 - px));
  const cy = mh <= VIEW_H ? (VIEW_H - mh) / 2 : Math.min(0, Math.max(VIEW_H - mh, VIEW_H / 2 - py));
  return { cx, cy };
}

function drawMaze(g, st, now) {
  const { maze } = st;
  const { cx, cy } = cameraFor(st);
  g.save();
  g.beginPath(); g.rect(0, 0, PANEL_X, VIEW_H); g.clip();
  // Flooded floor base.
  const grad = g.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, "#141b36"); grad.addColorStop(1, "#0d1226");
  g.fillStyle = grad; g.fillRect(0, 0, PANEL_X, VIEW_H);

  const x0 = Math.max(0, Math.floor(-cx / TILE_PX)), x1 = Math.min(maze.W - 1, Math.ceil((PANEL_X - cx) / TILE_PX));
  const y0 = Math.max(0, Math.floor(-cy / TILE_PX)), y1 = Math.min(maze.H - 1, Math.ceil((VIEW_H - cy) / TILE_PX));

  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = maze.grid[y * maze.W + x];
    const sx = cx + x * TILE_PX, sy = cy + y * TILE_PX;
    if (t === TILE.WALL) drawWall(g, x, y, sx, sy);
    else drawFloor(g, x, y, sx, sy, now);
  }
  // Tide gates on top of their floor.
  for (const idx of maze.tide) {
    const x = idx % maze.W, y = (idx / maze.W) | 0;
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    drawTideGate(g, cx + x * TILE_PX, cy + y * TILE_PX, st.tideOpen, st.tideWarn, now);
  }
  drawExitGate(g, st, cx + maze.exit.x * TILE_PX, cy + maze.exit.y * TILE_PX, now);
  for (const e of st.embersLeft) drawEmber(g, cx + (e.x + 0.5) * TILE_PX, cy + (e.y + 0.5) * TILE_PX, now, e.x + e.y);
  for (const f of st.flasksLeft) drawFlask(g, cx + (f.x + 0.5) * TILE_PX, cy + (f.y + 0.5) * TILE_PX, now);
  for (const k of st.keysLeft) drawKey(g, cx + (k.x + 0.5) * TILE_PX, cy + (k.y + 0.5) * TILE_PX, now);
  if (st.wraith) drawWraith(g, cx + (st.wraith.x + 0.5) * TILE_PX, cy + (st.wraith.y + 0.5) * TILE_PX, now);
  drawPlayer(g, st, cx + (st.px + 0.5) * TILE_PX, cy + (st.py + 0.5) * TILE_PX, now);
  drawParticles(g, st, cx, cy);
  drawDarkness(g, st, cx, cy, now);
  // Exit beacon: a soft gold column of light, findable through the dark.
  const ex = cx + (maze.exit.x + 0.5) * TILE_PX, ey = cy + (maze.exit.y + 0.5) * TILE_PX;
  const pulse = 0.55 + 0.25 * Math.sin(now / 420);
  const bg = g.createRadialGradient(ex, ey, 4, ex, ey, 120);
  bg.addColorStop(0, `rgba(255,207,92,${(0.5 * pulse).toFixed(3)})`);
  bg.addColorStop(1, "rgba(255,207,92,0)");
  g.fillStyle = bg;
  g.fillRect(ex - 120, ey - 120, 240, 240);
  g.restore();
}

function drawWall(g, x, y, sx, sy) {
  const v = hash2(x, y);
  g.fillStyle = v > 0.5 ? "#46538c" : "#3d4a82";
  g.fillRect(sx, sy, TILE_PX, TILE_PX);
  g.fillStyle = "rgba(255,255,255,0.16)";
  g.fillRect(sx, sy, TILE_PX, 6);
  g.fillStyle = "rgba(160,190,255,0.10)";
  g.fillRect(sx + 4, sy + 8, TILE_PX - 8, TILE_PX - 16);
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.fillRect(sx, sy + TILE_PX - 6, TILE_PX, 6);
  g.strokeStyle = "rgba(10,14,29,0.8)";
  g.lineWidth = 1;
  g.strokeRect(sx + 0.5, sy + 0.5, TILE_PX - 1, TILE_PX - 1);
  // Carved rune flecks on some blocks.
  if (v > 0.72) {
    g.strokeStyle = "rgba(63,217,194,0.35)";
    g.lineWidth = 2;
    g.beginPath();
    const cxp = sx + TILE_PX / 2, cyp = sy + TILE_PX / 2;
    g.moveTo(cxp - 6, cyp + 7); g.lineTo(cxp, cyp - 8); g.lineTo(cxp + 6, cyp + 7);
    g.stroke();
  }
  if (v < 0.18) { // mossy drip
    g.fillStyle = "rgba(64,160,130,0.35)";
    g.beginPath(); g.ellipse(sx + 10 + v * 80, sy + TILE_PX - 8, 9, 4, 0, 0, Math.PI * 2); g.fill();
  }
}

function drawFloor(g, x, y, sx, sy, now) {
  const v = hash2(x * 3 + 1, y * 5 + 2);
  g.fillStyle = (x + y) % 2 ? "#232c52" : "#1f2749";
  g.fillRect(sx, sy, TILE_PX, TILE_PX);
  // Shallow water sheen drifting over the flagstones.
  g.strokeStyle = "rgba(120,150,220,0.14)";
  g.lineWidth = 1;
  g.strokeRect(sx + 0.5, sy + 0.5, TILE_PX - 1, TILE_PX - 1);
  const sheen = 0.07 + 0.04 * Math.sin(now / 900 + x * 0.7 + y * 1.1);
  g.fillStyle = `rgba(110,180,255,${sheen.toFixed(3)})`;
  g.fillRect(sx + 3, sy + TILE_PX - 12, TILE_PX - 6, 5);
  if (v > 0.8) {
    g.fillStyle = "rgba(255,255,255,0.10)";
    g.beginPath(); g.arc(sx + 8 + v * 24, sy + 10 + v * 18, 2, 0, Math.PI * 2); g.fill();
  }
}

function drawTideGate(g, sx, sy, open, warn, now) {
  const slide = open ? 1 : 0;
  g.fillStyle = "rgba(16,84,80,0.95)";
  g.fillRect(sx + 1, sy + 1, TILE_PX - 2, TILE_PX - 2);
  g.strokeStyle = TEAL; g.lineWidth = 2;
  g.strokeRect(sx + 2, sy + 2, TILE_PX - 4, TILE_PX - 4);
  const barH = (TILE_PX - 12) * (1 - slide * 0.62);
  g.fillStyle = warn ? (Math.sin(now / 90) > 0 ? "#ffe08a" : TEAL) : TEAL;
  for (let i = 0; i < 3; i++) {
    const bx = sx + 8 + i * 13;
    roundRect(g, bx, sy + 5 + (TILE_PX - 10 - barH), 6, barH, 3); g.fill();
  }
  g.fillStyle = "rgba(232,228,216,0.9)";
  g.font = "bold 9px system-ui, sans-serif";
  g.textAlign = "center";
  g.fillText("TIDE", sx + TILE_PX / 2, sy + TILE_PX - 3);
}

function drawExitGate(g, st, sx, sy, now) {
  const unlocked = st.keysGot >= st.maze.depth.keys;
  const cxp = sx + TILE_PX / 2;
  // Stone arch with a sunrise inside.
  g.fillStyle = "#3a4470";
  roundRect(g, sx - 4, sy - 14, TILE_PX + 8, TILE_PX + 16, 10); g.fill();
  const inner = g.createLinearGradient(0, sy - 8, 0, sy + TILE_PX);
  if (unlocked) { inner.addColorStop(0, "#fff3c4"); inner.addColorStop(0.6, GOLD); inner.addColorStop(1, "#ff9a3d"); }
  else { inner.addColorStop(0, "#5a4a72"); inner.addColorStop(1, "#33294d"); }
  g.fillStyle = inner;
  g.beginPath();
  g.moveTo(sx + 5, sy + TILE_PX + 2);
  g.lineTo(sx + 5, sy + 8);
  g.quadraticCurveTo(cxp, sy - 12, sx + TILE_PX - 5, sy + 8);
  g.lineTo(sx + TILE_PX - 5, sy + TILE_PX + 2);
  g.closePath(); g.fill();
  if (unlocked) { // sun disc + rays
    g.fillStyle = "#fffbe8";
    g.beginPath(); g.arc(cxp, sy + 20, 8 + Math.sin(now / 300) * 1.2, 0, Math.PI * 2); g.fill();
  } else { // padlock
    g.strokeStyle = GOLD; g.lineWidth = 3;
    g.beginPath(); g.arc(cxp, sy + 14, 6, Math.PI, 0); g.stroke();
    g.fillStyle = GOLD;
    roundRect(g, cxp - 8, sy + 14, 16, 13, 3); g.fill();
    g.fillStyle = "#33294d";
    g.beginPath(); g.arc(cxp, sy + 20, 2.6, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = unlocked ? "#fff3c4" : INK;
  g.font = "bold 11px system-ui, sans-serif";
  g.textAlign = "center";
  g.fillText(unlocked ? "DAWN GATE — OPEN!" : "DAWN GATE", cxp, sy - 20);
}

function drawKey(g, x, y, now) {
  const bob = Math.sin(now / 380 + x) * 3;
  const glow = g.createRadialGradient(x, y + bob, 2, x, y + bob, 30);
  glow.addColorStop(0, "rgba(255,184,77,0.55)"); glow.addColorStop(1, "rgba(255,184,77,0)");
  g.fillStyle = glow; g.fillRect(x - 30, y + bob - 30, 60, 60);
  g.strokeStyle = GOLD; g.lineWidth = 4; g.lineCap = "round";
  g.beginPath(); g.arc(x - 7, y + bob - 4, 7, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(x - 2, y + bob + 1); g.lineTo(x + 13, y + bob + 13); g.stroke();
  g.beginPath(); g.moveTo(x + 8, y + bob + 8); g.lineTo(x + 13, y + bob + 4); g.stroke();
  g.beginPath(); g.moveTo(x + 12, y + bob + 12); g.lineTo(x + 17, y + bob + 8); g.stroke();
}

function drawFlask(g, x, y, now) {
  const bob = Math.sin(now / 450 + y) * 2;
  g.fillStyle = "#7a4a21";
  roundRect(g, x - 4, y + bob - 14, 8, 6, 2); g.fill();
  const body = g.createLinearGradient(0, y - 10, 0, y + 14);
  body.addColorStop(0, "#ffd98a"); body.addColorStop(1, "#e07b2a");
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(x - 3, y + bob - 9); g.lineTo(x + 3, y + bob - 9);
  g.quadraticCurveTo(x + 11, y + bob + 2, x + 9, y + bob + 10);
  g.quadraticCurveTo(x, y + bob + 16, x - 9, y + bob + 10);
  g.quadraticCurveTo(x - 11, y + bob + 2, x - 3, y + bob - 9);
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.55)";
  g.beginPath(); g.ellipse(x - 4, y + bob + 2, 2.4, 5, 0.4, 0, Math.PI * 2); g.fill();
}

function drawEmber(g, x, y, now, phase) {
  const tw = 0.7 + 0.3 * Math.sin(now / 260 + phase * 1.7);
  g.fillStyle = `rgba(255,170,80,${(0.25 * tw).toFixed(3)})`;
  g.beginPath(); g.arc(x, y, 11 * tw, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#ffcf5c";
  g.save(); g.translate(x, y); g.rotate(Math.PI / 4);
  const s = 5.5 * tw; g.fillRect(-s / 2, -s / 2, s, s);
  g.restore();
}

function drawWraith(g, x, y, now) {
  const sway = Math.sin(now / 300) * 3;
  const glow = g.createRadialGradient(x, y, 2, x, y, 44);
  glow.addColorStop(0, "rgba(40,10,60,0.75)"); glow.addColorStop(1, "rgba(40,10,60,0)");
  g.fillStyle = glow; g.fillRect(x - 44, y - 44, 88, 88);
  g.fillStyle = "#160b26";
  g.beginPath();
  g.moveTo(x - 13, y + 16);
  g.quadraticCurveTo(x - 16, y - 12, x + sway * 0.4, y - 17);
  g.quadraticCurveTo(x + 16, y - 12, x + 13, y + 16);
  for (let i = 0; i < 4; i++) {
    const fx = x + 13 - i * 8.6;
    g.lineTo(fx - 4, y + 10 + Math.sin(now / 180 + i * 1.6) * 4);
    g.lineTo(fx - 8.6, y + 16);
  }
  g.closePath(); g.fill();
  g.strokeStyle = "rgba(150,90,255,0.6)"; g.lineWidth = 1.6; g.stroke();
  g.fillStyle = ROSE;
  for (const dx of [-5.5, 5.5]) {
    g.beginPath(); g.ellipse(x + dx + sway * 0.3, y - 6, 2.6, 3.6, 0, 0, Math.PI * 2); g.fill();
  }
}

function drawPlayer(g, st, x, y, now) {
  const bob = st.moving ? Math.abs(Math.sin(now / 90)) * 3 : Math.sin(now / 600) * 1.2;
  // Shadow + cloak (a small hooded lantern-bearer, teal cloak, amber scarf).
  g.fillStyle = "rgba(0,0,0,0.4)";
  g.beginPath(); g.ellipse(x, y + 17, 13, 5, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#1f7a72";
  g.beginPath();
  g.moveTo(x - 12, y + 16 - bob);
  g.quadraticCurveTo(x - 13, y - 8 - bob, x, y - 15 - bob);
  g.quadraticCurveTo(x + 13, y - 8 - bob, x + 12, y + 16 - bob);
  g.quadraticCurveTo(x, y + 20 - bob, x - 12, y + 16 - bob);
  g.fill();
  g.fillStyle = "#2a9d8f";
  g.beginPath(); g.arc(x, y - 9 - bob, 9.5, Math.PI, 0); g.quadraticCurveTo(x + 9, y - 1 - bob, x, y - 1 - bob);
  g.quadraticCurveTo(x - 9, y - 1 - bob, x - 9.5, y - 9 - bob); g.fill();
  g.fillStyle = "#f2c99a";
  g.beginPath(); g.arc(x, y - 6 - bob, 6.4, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#24304f";
  const look = st.facing * 2.2;
  for (const dx of [-2.6, 2.6]) { g.beginPath(); g.arc(x + dx + look, y - 6.5 - bob, 1.15, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = AMBER; g.lineWidth = 4; g.lineCap = "round";
  g.beginPath(); g.moveTo(x - 7, y + 1 - bob); g.quadraticCurveTo(x, y + 5 - bob, x + 7, y + 1 - bob); g.stroke();
  // Lantern held out toward facing.
  const lx = x + st.facing * 17, ly = y + 6 - bob + Math.sin(now / 240) * 1.6;
  const glow = g.createRadialGradient(lx, ly, 2, lx, ly, 46);
  glow.addColorStop(0, "rgba(255,200,100,0.8)"); glow.addColorStop(1, "rgba(255,200,100,0)");
  g.fillStyle = glow; g.fillRect(lx - 46, ly - 46, 92, 92);
  g.strokeStyle = "#5a4020"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(x + st.facing * 8, y + 3 - bob); g.lineTo(lx, ly - 8); g.stroke();
  g.fillStyle = "#3a2c14"; roundRect(g, lx - 6, ly - 9, 12, 4, 2); g.fill();
  g.fillStyle = "#ffe6a8"; roundRect(g, lx - 5, ly - 5, 10, 12, 3); g.fill();
  g.fillStyle = "#ff9a3d";
  g.beginPath(); g.ellipse(lx, ly + 2, 2.6, 4.2 + Math.sin(now / 110) * 0.8, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#3a2c14"; roundRect(g, lx - 6, ly + 7, 12, 3.4, 2); g.fill();
}

function drawParticles(g, st, cx, cy) {
  for (const p of st.particles) {
    const a = Math.max(0, 1 - p.age / p.life);
    g.fillStyle = p.color.replace("A", a.toFixed(3));
    g.beginPath();
    g.arc(cx + (p.x + 0.5) * TILE_PX, cy + (p.y + 0.5) * TILE_PX, p.size * a + 0.6, 0, Math.PI * 2);
    g.fill();
  }
}

// Lantern darkness: the maze fades beyond the light. Oil sets the radius —
// a full lantern sees far, a dry one barely past your feet. Explored tiles
// stay faintly visible (you remember the way), unexplored ones are black.
function drawDarkness(g, st, cx, cy, now) {
  const px = cx + (st.px + 0.5) * TILE_PX, py = cy + (st.py + 0.5) * TILE_PX;
  const flicker = 1 + Math.sin(now / 130) * 0.015 + Math.sin(now / 47) * 0.01;
  const radius = (190 + 330 * (st.oil / 100)) * flicker;
  const dark = g.createRadialGradient(px, py, radius * 0.32, px, py, radius);
  dark.addColorStop(0, "rgba(4,6,16,0)");
  dark.addColorStop(0.72, "rgba(4,6,16,0.28)");
  dark.addColorStop(1, "rgba(4,6,16,0.80)");
  g.fillStyle = dark;
  g.fillRect(0, 0, PANEL_X, VIEW_H);
  // Warm tint inside the light.
  const warm = g.createRadialGradient(px, py, 6, px, py, radius * 0.8);
  warm.addColorStop(0, "rgba(255,190,90,0.16)");
  warm.addColorStop(1, "rgba(255,190,90,0)");
  g.fillStyle = warm;
  g.fillRect(px - radius, py - radius, radius * 2, radius * 2);
}

// ---------- Right panel: chart (minimap) + run counters ----------

function drawPanel(g, st, now) {
  g.fillStyle = "#10162e";
  g.fillRect(PANEL_X, 0, PANEL_W, VIEW_H);
  g.fillStyle = "#2b3560";
  g.fillRect(PANEL_X, 0, 3, VIEW_H);
  const x = PANEL_X + 26, w = PANEL_W - 52;
  let y = 30;
  g.textAlign = "left";
  g.fillStyle = GOLD;
  g.font = "bold 25px Georgia, serif";
  g.fillText("LANTERN OF THE", x, y + 8);
  g.fillText("SHIFTING LABYRINTH", x, y + 38);
  g.fillStyle = DIM;
  g.font = "15px system-ui, sans-serif";
  g.fillText(st.maze.depth.name, x, y + 64);
  g.fillText(`Seed ${st.maze.seed} · par ${st.maze.par} steps`, x, y + 86);
  y += 104;

  drawMinimap(g, st, x, y, w, now);
  const mapH = Math.min(238, w * st.maze.H / st.maze.W);
  y += mapH + 62;

  // Objective, always readable.
  const need = st.maze.depth.keys;
  g.fillStyle = st.keysGot >= need ? "#8affc1" : INK;
  g.font = "bold 18px system-ui, sans-serif";
  g.fillText(st.keysGot >= need ? "☀ Dawn Gate OPEN — escape!" : `Find ${need} ember keys → open Dawn Gate`, x, y);
  y += 14;

  // Counters: the run is timed and counted, big enough to read shrunk.
  const rows = [
    ["⏱ TIME", fmtTime(st.time), INK],
    ["👣 STEPS", String(st.steps), INK],
    ["🗝 KEYS", `${st.keysGot} / ${need}`, GOLD],
    ["✦ SCORE", String(st.score), "#8affc1"],
  ];
  y += 22;
  for (const [label, value, color] of rows) {
    g.fillStyle = DIM; g.font = "bold 16px system-ui, sans-serif";
    g.fillText(label, x, y + 20);
    g.fillStyle = color; g.font = "bold 30px system-ui, sans-serif";
    g.textAlign = "right"; g.fillText(value, x + w, y + 24); g.textAlign = "left";
    y += 37;
  }

  // Lantern oil bar.
  g.fillStyle = DIM; g.font = "bold 16px system-ui, sans-serif";
  g.fillText("🏮 LANTERN OIL", x, y + 16);
  g.fillStyle = st.oil < 25 ? ROSE : INK;
  g.textAlign = "right"; g.fillText(`${Math.ceil(st.oil)}%`, x + w, y + 16); g.textAlign = "left";
  g.fillStyle = "#232c52"; roundRect(g, x, y + 24, w, 16, 8); g.fill();
  const oilGrad = g.createLinearGradient(x, 0, x + w, 0);
  oilGrad.addColorStop(0, "#ff9a3d"); oilGrad.addColorStop(1, GOLD);
  g.fillStyle = st.oil < 25 && Math.sin(now / 160) > 0 ? ROSE : oilGrad;
  if (st.oil > 0.5) { roundRect(g, x, y + 24, Math.max(16, w * st.oil / 100), 16, 8); g.fill(); }
  y += 58;

  // Tide clock: when the teal gates next breathe.
  g.fillStyle = TEAL; g.font = "bold 16px system-ui, sans-serif";
  const tideIn = Math.max(0, st.tideNext - st.time);
  g.fillText(st.tideWarn ? "≋ TIDE GATES SHIFTING…" : `≋ Tide gates ${st.tideOpen ? "open" : "shut"} · shift in ${tideIn.toFixed(0)}s`, x, y + 14);
  y += 34;
  if (st.wraith) {
    g.fillStyle = ROSE; g.font = "bold 16px system-ui, sans-serif";
    g.fillText("👁 The Wraith hunts you — keep moving!", x, y + 12);
    y += 30;
  }
  g.fillStyle = DIM; g.font = "14.5px system-ui, sans-serif";
  const help = [
    "WASD / arrows — walk      Click — pathfind there",
    "Shift — hurry (burns oil)   R — restart depth",
    "1/2/3 — depth   N — new seed   M — sound",
  ];
  for (const line of help) { g.fillText(line, x, VIEW_H - 46 + help.indexOf(line) * 18); }
}

function drawMinimap(g, st, x, y, w, now) {
  const { maze } = st;
  const scale = Math.min(w / maze.W, 238 / maze.H);
  const mw = maze.W * scale, mh = maze.H * scale;
  const ox = x + (w - mw) / 2;
  g.fillStyle = "#0a0e1d";
  roundRect(g, ox - 8, y - 8, mw + 16, mh + 16, 10); g.fill();
  g.strokeStyle = "#2b3560"; g.lineWidth = 2;
  roundRect(g, ox - 8, y - 8, mw + 16, mh + 16, 10); g.stroke();
  for (let ty = 0; ty < maze.H; ty++) for (let tx = 0; tx < maze.W; tx++) {
    const idx = ty * maze.W + tx;
    if (!st.explored[idx]) continue;
    const t = maze.grid[idx];
    g.fillStyle = t === TILE.WALL ? "#39447a" : t === TILE.TIDE ? (st.tideOpen ? "#1f8a7a" : "#14524a") : "#c9b98a";
    g.fillRect(ox + tx * scale, y + ty * scale, Math.max(1, scale - 0.4), Math.max(1, scale - 0.4));
  }
  // Chart pins: keys and gate appear once charted; the gate always glimmers.
  const pin = (tx, ty, color, r) => {
    g.fillStyle = color;
    g.beginPath(); g.arc(ox + (tx + 0.5) * scale, y + (ty + 0.5) * scale, r, 0, Math.PI * 2); g.fill();
  };
  for (const k of st.keysLeft) if (st.explored[k.y * maze.W + k.x]) pin(k.x, k.y, GOLD, 4);
  const gatePulse = 4.5 + Math.sin(now / 300) * 1.4;
  pin(maze.exit.x, maze.exit.y, "#fff3c4", gatePulse);
  pin(maze.exit.x, maze.exit.y, GOLD, 3);
  if (st.wraith && st.explored[Math.round(st.wraith.y) * maze.W + Math.round(st.wraith.x)]) pin(st.wraith.x, st.wraith.y, ROSE, 3.6);
  // Player arrow.
  const pxp = ox + (st.px + 0.5) * scale, pyp = y + (st.py + 0.5) * scale;
  g.fillStyle = "#ffffff";
  g.beginPath(); g.arc(pxp, pyp, 4.6, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#1f7a72"; g.lineWidth = 2.4;
  g.beginPath(); g.arc(pxp, pyp, 4.6, 0, Math.PI * 2); g.stroke();
  const pct = Math.floor(100 * st.exploredCount / st.floorCount);
  g.fillStyle = INK; g.font = "bold 16px system-ui, sans-serif"; g.textAlign = "left";
  g.fillText(`🗺 CHART fills as you explore · ${pct}%`, x, y + mh + 30);
}

// ---------- Screens ----------

function overlayCard(g, title, lines, accent) {
  g.fillStyle = "rgba(6,8,20,0.62)";
  g.fillRect(0, 0, PANEL_X, VIEW_H);
  const w = 640, h = 118 + lines.length * 34, x = (PANEL_X - w) / 2, y = (VIEW_H - h) / 2;
  g.fillStyle = "rgba(16,22,46,0.96)";
  roundRect(g, x, y, w, h, 20); g.fill();
  g.strokeStyle = accent; g.lineWidth = 3;
  roundRect(g, x, y, w, h, 20); g.stroke();
  g.textAlign = "center";
  g.fillStyle = accent;
  let titleSize = 42;
  g.font = `bold ${titleSize}px Georgia, serif`;
  while (g.measureText(title).width > w - 48 && titleSize > 22) {
    titleSize -= 2;
    g.font = `bold ${titleSize}px Georgia, serif`;
  }
  g.fillText(title, PANEL_X / 2, y + 66);
  g.fillStyle = INK;
  g.font = "20px system-ui, sans-serif";
  lines.forEach((line, i) => g.fillText(line, PANEL_X / 2, y + 112 + i * 34));
}

function drawTitle(g, st) {
  overlayCard(g, "Lantern of the Shifting Labyrinth", [
    "The tide drowned the temple. Your lantern is the only dawn left.",
    `Find ${st.maze.depth.keys} ember keys, open the gold Dawn Gate, and escape.`,
    "Teal tide gates breathe open and shut — shortcuts, never traps.",
    "Oil burns as you walk. Flasks refill it. Something hunts in the dark…",
    "",
    "▶  Press ENTER or click to descend",
    "WASD / arrows / click to walk · Shift to hurry",
  ], GOLD);
}

function drawWin(g, st) {
  const last = st.depthIndex >= 2;
  overlayCard(g, last ? "☀ YOU BROUGHT THE DAWN" : "☀ ESCAPED THE LABYRINTH", [
    `${st.maze.depth.name} — cleared in ${fmtTime(st.time)}`,
    `${st.steps} steps (par ${st.maze.par}) · ${Math.floor(100 * st.exploredCount / st.floorCount)}% charted`,
    `Score ${st.score}${st.best ? ` · best ${st.best}` : ""} · oil left ${Math.ceil(st.oil)}%`,
    "",
    last ? "▶  ENTER — a new labyrinth, seed +1" : "▶  ENTER — descend to the next depth",
  ], "#8affc1");
}

function drawLose(g, st) {
  overlayCard(g, "The lantern went out", [
    `The dark kept you at ${fmtTime(st.time)}, ${st.steps} steps in.`,
    `Keys ${st.keysGot}/${st.maze.depth.keys} · score ${st.score} · ${Math.floor(100 * st.exploredCount / st.floorCount)}% charted`,
    "",
    "▶  ENTER — light it again, same labyrinth",
    "Tip: flasks refill oil; hurrying burns it twice as fast.",
  ], ROSE);
}

function drawToast(g, text) {
  g.font = "bold 24px system-ui, sans-serif";
  const w = g.measureText(text).width + 48;
  const x = (PANEL_X - w) / 2, y = 34;
  g.fillStyle = "rgba(16,22,46,0.92)";
  roundRect(g, x, y, w, 48, 24); g.fill();
  g.strokeStyle = GOLD; g.lineWidth = 2;
  roundRect(g, x, y, w, 48, 24); g.stroke();
  g.fillStyle = INK; g.textAlign = "center";
  g.fillText(text, PANEL_X / 2, y + 32);
}

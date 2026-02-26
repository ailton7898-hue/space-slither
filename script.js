/* =========================
   SPACE SLITHER ARENA (INFINITE WORLD) - FIXED
   - Mundo infinito (sem wall / sem wrap)
   - Câmera segue sem “piscada”
   - Spawns acontecem perto da cabeça (raio configurável)
   - Touch iPhone friendly (swipe)
   - ✅ Minhocas estilo "branca segmentada + neon forte" (cada uma com sua cor)
   - ✅ BOOST estilo Slither: Shift no PC + botão ⚡ no mobile, com perda de massa (drop de orbs)
   ========================= */

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const scoreEl = document.getElementById("score");
const bestEl  = document.getElementById("best");
const speedEl = document.getElementById("speed");
const levelEl = document.getElementById("level");

// overlay
const overlay      = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayText  = document.getElementById("overlayText");
const btnResume    = document.getElementById("btnResume");
const btnRestart   = document.getElementById("btnRestart");

// ===== Config =====
const box = 20;

// grid em células (ainda útil para UI / ajuste, mas o mundo é infinito)
let gridW = 20;
let gridH = 20;

// ✅ modo infinito
const EDGE_MODE = "infinite";

// ====== Spawn settings (mundo infinito) ======
const SPAWN_RADIUS_CELLS = 38;
const MIN_ORBS = 35;
const MAX_ORBS = 90;

// ========= utils =========
function rand(min, max) { return Math.random() * (max - min) + min; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t)  { return a + (b - a) * t; }
function samePos(a, b)  { return a && b && a.x === b.x && a.y === b.y; }

function updateGrid() {
  gridW = Math.max(10, Math.floor(canvas.width  / box));
  gridH = Math.max(10, Math.floor(canvas.height / box));
}

function wrapX(px) { return px; }
function wrapY(py) { return py; }

// ========= GAME STATE =========
let snake = [];
let prevSnake = [];
let direction = "RIGHT";
let food = null;

let score = 0;
let best = Number(localStorage.getItem("snake_best") || 0);

let intervalMs = 110;
let baseIntervalMs = 110;
let speedMultiplier = 1.0;
let paused = false;
let running = false;

let gameLoop = null;
let rafId = null;
let lastStepTime = performance.now();

let level = 1;
let obstacles = [];

let shield = false;
let powerUp = null;
let turboTimeout = null;

let goldenFood = null;
const GOLDEN_CHANCE   = 0.18;
const GOLDEN_DURATION = 6000;
const GOLDEN_POINTS   = 3;

let playerGrow = 0;

// ========= BOTS + ORBS =========
let bots = [];
const BOT_COUNT   = 4;
const BOT_MIN_LEN = 6;
const BOT_MAX_LEN = 14;

let orbs = [];
const MAX_SNAKE_LEN = 260;

// ========= NEON COLORS (cada minhoca com sua cor) =========
const NEON = {
  pink:   [255,  50, 140],
  red:    [255,  60,  70],
  orange: [255, 140,  40],
  yellow: [255, 240,  80],
  green:  [ 80, 255, 120],
  lime:   [170, 255,  70],
  cyan:   [ 60, 255, 255],
  blue:   [ 80, 140, 255],
  purple: [170,  80, 255],
  magenta:[255,  70, 255],
};

function neonRGB(key) {
  return NEON[key] || NEON.pink;
}
function rgba(rgb, a) {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
}

// player neon (você pode trocar aqui)
let playerNeonKey = "pink";

function getHeadPos() {
  return (snake && snake.length) ? snake[0] : { x: 0, y: 0 };
}

// ✅ spawn em volta da cabeça
function randomCellPxAround(center) {
  const r = SPAWN_RADIUS_CELLS;
  const dx = Math.floor(rand(-r, r + 1));
  const dy = Math.floor(rand(-r, r + 1));
  const x = (Math.floor((center.x / box)) + dx) * box;
  const y = (Math.floor((center.y / box)) + dy) * box;
  return { x, y };
}
function randomCellPx() {
  return randomCellPxAround(getHeadPos());
}

// ========= BOOST (turbo estilo slither) =========
let boosting = false;

// quantos movimentos por tick quando boost está ativo
const BOOST_MOVES_PER_TICK = 2;

// tamanho mínimo pra poder perder massa no boost (pra não ficar “morrendo” rápido)
const BOOST_MIN_LEN = 10;

function setBoost(on) {
  // não boosta no menu/overlay ou pausado
  if (!running || paused) {
    boosting = false;
    return;
  }
  // se overlay aberto, desliga
  if (!overlay.classList.contains("hidden")) {
    boosting = false;
    return;
  }
  boosting = !!on;
}

function dropMassOrb() {
  if (snake.length <= BOOST_MIN_LEN) return;

  const tail = snake[snake.length - 1];
  if (!tail) return;

  // remove massa
  snake.pop();

  // solta orb onde era a cauda
  spawnOrbAt({ x: tail.x, y: tail.y }, 1);
}

// ========= 🌌 FUNDO ESPACIAL =========
let starsNear = [];
let starsFar  = [];
const STAR_NEAR_COUNT = 55;
const STAR_FAR_COUNT  = 70;

let nebulaBlobs = [];
const NEBULA_COUNT = 9;

// ========= CAMERA (FOLLOW) =========
let camX = 0;
let camY = 0;
const CAMERA_SMOOTH = 0.18;

function updateCamera() {
  const head = getHeadPos();
  const targetX = (canvas.width  / 2) - (head.x + box / 2);
  const targetY = (canvas.height / 2) - (head.y + box / 2);
  camX = lerp(camX, targetX, CAMERA_SMOOTH);
  camY = lerp(camY, targetY, CAMERA_SMOOTH);
}

function createStars() {
  starsNear = [];
  starsFar  = [];
  nebulaBlobs = [];

  for (let i = 0; i < STAR_FAR_COUNT; i++) {
    starsFar.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      size: rand(0.6, 1.4),
      speed: rand(0.05, 0.18),
      a: rand(0.20, 0.70),
      tw: rand(0.002, 0.01)
    });
  }

  for (let i = 0; i < STAR_NEAR_COUNT; i++) {
    starsNear.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      size: rand(1.2, 2.6),
      speed: rand(0.18, 0.55),
      a: rand(0.35, 0.95),
      tw: rand(0.004, 0.016)
    });
  }

  const palette = [
    [120, 60, 255],
    [50, 180, 255],
    [255, 80, 160],
    [255, 180, 60],
    [80, 255, 200]
  ];

  for (let i = 0; i < NEBULA_COUNT; i++) {
    const c = palette[Math.floor(Math.random() * palette.length)];
    nebulaBlobs.push({
      x: rand(0.05, 0.95) * canvas.width,
      y: rand(0.05, 0.95) * canvas.height,
      r: rand(140, 320),
      r2: rand(80, 220),
      a: rand(0.06, 0.16),
      a2: rand(0.03, 0.11),
      phase: rand(0, Math.PI * 2),
      pulse: rand(0.6, 1.3),
      driftX: rand(-0.06, 0.06),
      driftY: rand(-0.06, 0.06),
      c1: c,
      c2: [
        clamp(c[0] + rand(-40, 40), 0, 255),
        clamp(c[1] + rand(-40, 40), 0, 255),
        clamp(c[2] + rand(-40, 40), 0, 255)
      ]
    });
  }
}

function drawGalaxy(time) {
  const base = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  base.addColorStop(0, "rgba(5, 8, 18, 1)");
  base.addColorStop(0.5, "rgba(2, 5, 12, 1)");
  base.addColorStop(1, "rgba(0, 0, 0, 1)");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const n of nebulaBlobs) {
    const t = time * 0.001;
    const breathe  = 0.5 + 0.5 * Math.sin(t * n.pulse + n.phase);
    const breathe2 = 0.5 + 0.5 * Math.sin(t * (n.pulse * 0.7) + n.phase * 1.7);

    const dx = n.driftX * (Math.sin(t * 0.35 + n.phase) * 18);
    const dy = n.driftY * (Math.cos(t * 0.32 + n.phase) * 18);

    const rMain = n.r  * (0.85 + 0.25 * breathe);
    const rSub  = n.r2 * (0.85 + 0.25 * breathe2);

    const x = n.x + dx;
    const y = n.y + dy;

    const g1 = ctx.createRadialGradient(x, y, 10, x, y, rMain);
    g1.addColorStop(0,    `rgba(${n.c1[0]}, ${n.c1[1]}, ${n.c1[2]}, ${n.a * (0.75 + 0.35 * breathe)})`);
    g1.addColorStop(0.55, `rgba(${n.c2[0]}, ${n.c2[1]}, ${n.c2[2]}, ${n.a2 * (0.7 + 0.4 * breathe2)})`);
    g1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const g2 = ctx.createRadialGradient(x + 30, y - 20, 6, x + 30, y - 20, rSub);
    g2.addColorStop(0, `rgba(${n.c2[0]}, ${n.c2[1]}, ${n.c2[2]}, ${n.a2 * (0.6 + 0.5 * breathe2)})`);
    g2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
}

function drawStarLayer(layer, time) {
  const t = time * 0.001;
  for (const s of layer) {
    const tw = 0.75 + 0.25 * Math.sin(t * 6 + s.x * 0.02 + s.y * 0.03);
    ctx.globalAlpha = s.a * tw;
    ctx.fillStyle = "white";
    ctx.fillRect(s.x, s.y, s.size, s.size);
    ctx.globalAlpha = 1;

    s.y += s.speed;
    if (s.y > canvas.height) {
      s.y = 0;
      s.x = Math.random() * canvas.width;
    }
  }
}

function drawBackground(time) {
  drawGalaxy(time);
  drawStarLayer(starsFar, time);
  drawStarLayer(starsNear, time);
}

// ========= Occupancy / Spawns =========
function botsSomeOccupy(pos) {
  return bots.some(b => b.alive && b.body.some(seg => samePos(seg, pos)));
}
function isOccupied(pos) {
  if (snake && snake.some(s => samePos(s, pos))) return true;
  if (botsSomeOccupy(pos)) return true;
  if (food && samePos(food, pos)) return true;
  if (goldenFood && samePos(goldenFood, pos)) return true;
  if (powerUp && samePos(powerUp, pos)) return true;
  if (obstacles && obstacles.some(o => samePos(o, pos))) return true;
  if (orbs && orbs.some(o => samePos(o, pos))) return true;
  return false;
}
function pickFreeCell() {
  const center = getHeadPos();
  let p = randomCellPxAround(center);
  let guard = 0;
  while (isOccupied(p)) {
    p = randomCellPxAround(center);
    guard++;
    if (guard > 1200) break;
  }
  return p;
}
function spawnFood() { return pickFreeCell(); }

function spawnPowerUp() {
  if (powerUp) return;
  if (Math.random() < 0.25) {
    const p = pickFreeCell();
    powerUp = { ...p, type: Math.random() < 0.5 ? "shield" : "turbo" };
  }
}
function spawnGoldenFood() {
  if (goldenFood) return;
  if (Math.random() > GOLDEN_CHANCE) return;
  const g = pickFreeCell();
  goldenFood = { ...g, expiresAt: Date.now() + GOLDEN_DURATION };
}
function addObstaclesForLevel(newLevel) {
  const addCount = 2 + Math.floor(newLevel / 3);
  for (let i = 0; i < addCount; i++) obstacles.push(pickFreeCell());
}

// ========= HUD =========
function updateHUD() {
  scoreEl.textContent = score;
  bestEl.textContent  = best;
  speedEl.textContent = `${speedMultiplier.toFixed(2)}x`;
  if (levelEl) levelEl.textContent = level;
}

// ========= overlay =========
function showOverlay(title, htmlText, showResume = true, showRestart = true) {
  overlayTitle.textContent = title;
  overlayText.innerHTML = htmlText;
  overlay.classList.remove("hidden");
  btnResume.style.display  = showResume  ? "inline-block" : "none";
  btnRestart.style.display = showRestart ? "inline-block" : "none";
  // overlay aberto = sem boost
  boosting = false;
}
function hideOverlay() {
  overlay.classList.add("hidden");
}

// ========= Render suave =========
function getAlpha(now) {
  if (!intervalMs) return 1;
  return clamp((now - lastStepTime) / intervalMs, 0, 1);
}
function interpPos(a, b, t) {
  if (!a) return b ? { ...b } : null;
  if (!b) return a ? { ...a } : null;
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}
function getRenderSnake(alpha, curBody, prevBody) {
  if (!curBody || !curBody.length) return [];
  const out = [];
  for (let i = 0; i < curBody.length; i++) {
    const cur  = curBody[i];
    const prev = (prevBody && prevBody[i]) ? prevBody[i] : cur;
    out.push(interpPos(prev, cur, alpha));
  }
  return out;
}

function startRender() {
  if (rafId) return;
  const render = () => {
    drawFrameSmooth(performance.now());
    rafId = requestAnimationFrame(render);
  };
  rafId = requestAnimationFrame(render);
}
function stopRender() {
  if (!rafId) return;
  cancelAnimationFrame(rafId);
  rafId = null;
}

// ========= loop do jogo =========
function startLoop() {
  if (gameLoop) clearInterval(gameLoop);
  lastStepTime = performance.now();
  gameLoop = setInterval(step, intervalMs);
  startRender();
}
function stopLoop() {
  if (gameLoop) clearInterval(gameLoop);
  gameLoop = null;
}

// ========= RASTRO =========
let trail = [];
const TRAIL_MAX  = 22;
const TRAIL_FADE = 0.86;

function resetTrail() { trail = []; }
function addTrailPoint(head) {
  if (!head) return;
  trail.unshift({ x: head.x, y: head.y, a: 1 });
  if (trail.length > TRAIL_MAX) trail.length = TRAIL_MAX;
  for (let i = 0; i < trail.length; i++) trail[i].a *= TRAIL_FADE;
}

function drawTrail() {
  if (!trail.length) return;

  const neonKey = shield ? "cyan" : playerNeonKey;
  const rgb = neonRGB(neonKey);

  for (let i = trail.length - 1; i >= 0; i--) {
    const p = trail[i];
    const alpha = clamp(p.a, 0, 1);

    const cx = p.x + box / 2;
    const cy = p.y + box / 2;
    const r  = box * 0.46;

    // glow forte
    ctx.globalAlpha = alpha * 0.22;
    ctx.fillStyle = rgba(rgb, 1);
    ctx.beginPath();
    ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = alpha * 0.18;
    ctx.fillStyle = rgba(rgb, 1);
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;
  }
}

// ========= ORBS =========
function spawnOrbAt(pos, value = 1) {
  const o = { x: pos.x, y: pos.y, value };
  if (!isOccupied(o)) orbs.push(o);
}
function scatterOrbsFromBody(body) {
  for (let i = 0; i < body.length; i++) {
    if (Math.random() < 0.70) {
      const v = Math.random() < 0.18 ? 3 : (Math.random() < 0.52 ? 2 : 1);
      spawnOrbAt(body[i], v);
    }
  }
}
function eatOrbAt(head) {
  const idx = orbs.findIndex(o => samePos(o, head));
  if (idx < 0) return 0;
  const v = orbs[idx].value || 1;
  orbs.splice(idx, 1);
  return v;
}
function drawOrbs() {
  for (const o of orbs) {
    const cx = o.x + box / 2;
    const cy = o.y + box / 2;
    const r = box * 0.18 + (o.value * 0.75);

    ctx.globalAlpha = 0.22;
    ctx.fillStyle = "rgba(255,180,80,1)";
    ctx.beginPath();
    ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.85;
    ctx.fillStyle = "rgba(255,240,200,1)";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;
  }
}

// ✅ mantém o “ambiente” povoado perto do player
function maintainAmbient() {
  if (!running) return;
  const head = getHeadPos();
  const maxDist = (SPAWN_RADIUS_CELLS * box) * 2.2;

  orbs = orbs.filter(o => Math.abs(o.x - head.x) < maxDist && Math.abs(o.y - head.y) < maxDist);

  if (orbs.length < MIN_ORBS) {
    const add = MIN_ORBS - orbs.length + Math.floor(Math.random() * 6);
    for (let i = 0; i < add; i++) spawnOrbAt(pickFreeCell(), Math.random() < 0.2 ? 2 : 1);
  }
  if (orbs.length > MAX_ORBS) orbs.length = MAX_ORBS;

  if (!food) food = spawnFood();
  if (goldenFood && Date.now() > goldenFood.expiresAt) goldenFood = null;
  if (!goldenFood) spawnGoldenFood();
  spawnPowerUp();

  obstacles = obstacles.filter(o => Math.abs(o.x - head.x) < maxDist && Math.abs(o.y - head.y) < maxDist);
}

// ========= BOTS =========
function newBot(id) {
  const start = pickFreeCell();
  const len = Math.floor(rand(BOT_MIN_LEN, BOT_MAX_LEN));
  const dirs = ["UP", "DOWN", "LEFT", "RIGHT"];
  const dir  = dirs[Math.floor(Math.random() * dirs.length)];

  // ✅ cada bot tem sua cor neon
  const palette = ["cyan", "lime", "magenta", "yellow", "blue", "purple", "orange", "red", "green"];
  const neonKey = palette[(id - 1) % palette.length];

  const body = [{ x: start.x, y: start.y }];
  for (let i = 1; i < len; i++) body.push({ x: start.x, y: start.y });

  return {
    id, body,
    prevBody: body.map(s => ({ ...s })),
    dir,
    neonKey,
    alive: true,
    grow: 0
  };
}
function resetBots() {
  bots = [];
  for (let i = 0; i < BOT_COUNT; i++) bots.push(newBot(i + 1));
}

function simulateMove(head, dir) {
  let x = head.x, y = head.y;
  if (dir === "UP")    y -= box;
  if (dir === "DOWN")  y += box;
  if (dir === "LEFT")  x -= box;
  if (dir === "RIGHT") x += box;
  return { x, y };
}

function oppositeDir(d) {
  return ({ UP: "DOWN", DOWN: "UP", LEFT: "RIGHT", RIGHT: "LEFT" })[d];
}

function findNearestTarget(head) {
  let bestT = null;
  let bestDist = Infinity;

  for (const o of orbs) {
    const dist = Math.abs(o.x - head.x) + Math.abs(o.y - head.y);
    if (dist < bestDist) { bestDist = dist; bestT = { x: o.x, y: o.y }; }
  }
  if (bestT) return bestT;
  if (goldenFood) return { x: goldenFood.x, y: goldenFood.y };
  if (food) return { x: food.x, y: food.y };

  return { x: head.x + box, y: head.y };
}

function chooseDirToward(head, target) {
  const dx = target.x - head.x;
  const dy = target.y - head.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "RIGHT" : "LEFT";
  return dy > 0 ? "DOWN" : "UP";
}

function orderDirs(primary, current) {
  const all = ["UP", "DOWN", "LEFT", "RIGHT"];
  const opp = oppositeDir(current);
  const allowed = all.filter(d => d !== opp);

  const perps = {
    UP: ["LEFT", "RIGHT"],
    DOWN: ["LEFT", "RIGHT"],
    LEFT: ["UP", "DOWN"],
    RIGHT: ["UP", "DOWN"]
  };

  const ordered = [];
  if (allowed.includes(primary)) ordered.push(primary);
  for (const p of (perps[primary] || [])) if (allowed.includes(p) && !ordered.includes(p)) ordered.push(p);
  for (const d of allowed) if (!ordered.includes(d)) ordered.push(d);
  return ordered;
}

function botWouldDie(bot, next) {
  if (obstacles.some(o => samePos(o, next))) return true;
  if (snake.some(seg => samePos(seg, next))) return true;

  for (const b of bots) {
    if (!b.alive) continue;
    if (b.body.some(seg => samePos(seg, next))) return true;
  }
  return false;
}

function botPickDir(bot) {
  const head = bot.body[0];
  const target  = findNearestTarget(head);
  const desired = chooseDirToward(head, target);

  const candidates = orderDirs(desired, bot.dir);
  for (const d of candidates) {
    const next = simulateMove(head, d);
    if (!botWouldDie(bot, next)) return d;
  }
  return bot.dir;
}

// ========= DESENHO SLITHER (BRANCA + NEON FORTE) =========
function drawSlitherBody(points, neonKey = "pink", isPlayer = false) {
  if (!points || !points.length) return;

  // se estiver com shield e for o player, neon vira ciano elétrico
  const effectiveNeon = (isPlayer && shield) ? "cyan" : neonKey;
  const rgb = neonRGB(effectiveNeon);

  const headR = box * 0.56;
  const tailR = box * 0.42;

  // neon mais forte (glow em 3 camadas)
  const glow1 = rgba(rgb, 0.30);
  const glow2 = rgba(rgb, 0.20);
  const glow3 = rgba(rgb, 0.12);
  const outline = rgba(rgb, 0.75);

  // corpo branco
  const bodyBase = "rgba(248,248,248,1)";
  const bodyShade = "rgba(200,200,200,1)";

  // 1) glow atrás
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i];
    const t = i / Math.max(1, points.length - 1);
    const r = lerp(headR, tailR, t);

    const cx = p.x + box / 2;
    const cy = p.y + box / 2;

    ctx.globalAlpha = 1;

    ctx.fillStyle = glow3;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 14, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = glow2;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = glow1;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2) corpo branco + contorno neon + gominhos
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i];
    const t = i / Math.max(1, points.length - 1);
    const r = lerp(headR, tailR, t);

    const cx = p.x + box / 2;
    const cy = p.y + box / 2;

    // contorno neon
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = outline;
    ctx.fillStyle = bodyBase;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // sombra 3D
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, 2, cx, cy, r);
    g.addColorStop(0.0, "rgba(255,255,255,1)");
    g.addColorStop(0.58, bodyBase);
    g.addColorStop(1.0, bodyShade);

    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.8, 0, Math.PI * 2);
    ctx.fill();

    // gominho
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = "rgba(120,120,120,1)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, 0.15, Math.PI * 2 - 0.15);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // 3) carinha na cabeça do player (só no player)
  if (!isPlayer) return;

  const head = points[0];
  if (!head) return;

  let dx = 1, dy = 0;
  if (direction === "LEFT")  { dx = -1; dy = 0; }
  if (direction === "RIGHT") { dx =  1; dy = 0; }
  if (direction === "UP")    { dx = 0; dy = -1; }
  if (direction === "DOWN")  { dx = 0; dy =  1; }

  const cx = head.x + box / 2;
  const cy = head.y + box / 2;

  // highlight brilhante
  ctx.globalAlpha = 0.20;
  ctx.fillStyle = "rgba(255,255,255,1)";
  ctx.beginPath();
  ctx.arc(cx - dx * headR * 0.35 - dy * 2, cy - dy * headR * 0.35 + dx * 2, headR * 0.60, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // olhos
  const eyeSep = headR * 0.62;
  const ex1 = cx - dy * eyeSep;
  const ey1 = cy - dx * eyeSep;
  const ex2 = cx + dy * eyeSep;
  const ey2 = cy + dx * eyeSep;

  ctx.fillStyle = "rgba(255,255,255,1)";
  ctx.beginPath();
  ctx.arc(ex1 + dx * 2.8, ey1 + dy * 2.8, headR * 0.23, 0, Math.PI * 2);
  ctx.arc(ex2 + dx * 2.8, ey2 + dy * 2.8, headR * 0.23, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(0,0,0,1)";
  ctx.beginPath();
  ctx.arc(ex1 + dx * 4.6, ey1 + dy * 4.6, headR * 0.12, 0, Math.PI * 2);
  ctx.arc(ex2 + dx * 4.6, ey2 + dy * 4.6, headR * 0.12, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath();
  ctx.arc(ex1 + dx * 3.6 + 1, ey1 + dy * 3.6 - 1, headR * 0.05, 0, Math.PI * 2);
  ctx.arc(ex2 + dx * 3.6 + 1, ey2 + dy * 3.6 - 1, headR * 0.05, 0, Math.PI * 2);
  ctx.fill();

  // boca
  const mx = cx + dx * headR * 0.22;
  const my = cy + dy * headR * 0.22;
  ctx.strokeStyle = "rgba(70,70,70,0.95)";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(mx, my, headR * 0.22, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();

  // blush
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = rgba(rgb, 1);
  ctx.beginPath();
  ctx.arc(cx - dy * headR * 0.58 - dx * 1, cy - dx * headR * 0.58 - dy * 1, headR * 0.16, 0, Math.PI * 2);
  ctx.arc(cx + dy * headR * 0.58 - dx * 1, cy + dx * headR * 0.58 - dy * 1, headR * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

// ========= DRAW =========
function drawFrameSmooth(now) {
  drawBackground(now);

  updateCamera();
  ctx.save();
  ctx.translate(camX, camY);

  drawTrail();
  drawOrbs();

  ctx.fillStyle = "#777";
  obstacles.forEach(o => ctx.fillRect(o.x, o.y, box, box));

  if (food) {
    ctx.fillStyle = "red";
    ctx.fillRect(food.x, food.y, box, box);
  }

  if (goldenFood) {
    const msLeft = goldenFood.expiresAt - Date.now();
    const blinking = msLeft <= 2000;
    const visible  = !blinking || (Math.floor(msLeft / 120) % 2 === 0);
    if (visible) {
      ctx.fillStyle = "#ffd54a";
      ctx.fillRect(goldenFood.x, goldenFood.y, box, box);
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = "#fff2b0";
      ctx.fillRect(goldenFood.x + 5, goldenFood.y + 5, box - 10, box - 10);
      ctx.globalAlpha = 1;
    }
  }

  if (powerUp) {
    ctx.fillStyle = powerUp.type === "shield" ? "cyan" : "yellow";
    ctx.fillRect(powerUp.x, powerUp.y, box, box);
  }

  const alpha = (running && !paused) ? getAlpha(now) : 1;

  for (const bot of bots) {
    if (!bot.alive) continue;
    const pts = getRenderSnake(alpha, bot.body, bot.prevBody);
    drawSlitherBody(pts, bot.neonKey, false);
  }

  const playerPts = getRenderSnake(alpha, snake, prevSnake);
  drawSlitherBody(playerPts, playerNeonKey, true);

  ctx.restore();
}

// ========= Resize =========
function resizeCanvas() {
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;

  updateGrid();
  createStars();

  drawFrameSmooth(performance.now());
}
window.addEventListener("resize", resizeCanvas);

// ========= GAME FLOW =========
function levelUpIfNeeded() {
  const targetLevel = 1 + Math.floor(score / 5);
  if (targetLevel > level) {
    level = targetLevel;
    addObstaclesForLevel(level);

    intervalMs = Math.max(45, Math.floor(intervalMs * 0.95));
    startLoop();
  }
}

function activateTurbo() {
  const before = intervalMs;
  intervalMs = Math.max(35, Math.floor(intervalMs * 0.6));
  startLoop();

  clearTimeout(turboTimeout);
  turboTimeout = setTimeout(() => {
    intervalMs = Math.max(45, Math.min(before, intervalMs * 2));
    startLoop();
  }, 5000);
}

function resetGame() {
  createStars();
  resetTrail();

  const sx = 0;
  const sy = 0;

  snake = [{ x: sx, y: sy }];
  prevSnake = snake.map(s => ({ ...s }));
  direction = "RIGHT";

  score = 0;
  level = 1;
  obstacles = [];

  shield = false;
  powerUp = null;
  goldenFood = null;

  orbs = [];
  playerGrow = 0;

  intervalMs = Math.round(baseIntervalMs / speedMultiplier);

  paused = false;
  running = true;
  boosting = false;

  food = spawnFood();
  resetBots();

  for (let i = 0; i < MIN_ORBS; i++) spawnOrbAt(pickFreeCell(), Math.random() < 0.2 ? 2 : 1);

  updateHUD();
  hideOverlay();
  startLoop();
}

function gameOver() {
  running = false;
  stopLoop();
  boosting = false;

  if (score > best) {
    best = score;
    localStorage.setItem("snake_best", String(best));
  }
  updateHUD();

  showOverlay(
    "💀 Game Over",
    `Você fez <b>${score}</b> ponto(s) no <b>nível ${level}</b>.<br>Enter ou Reiniciar pra tentar de novo.`,
    true,
    true
  );
}

function showStartScreen() {
  running = false;
  paused = false;
  stopLoop();
  startRender();

  best = Number(localStorage.getItem("snake_best") || 0);

  showOverlay(
    "🐍 Space Slither (Infinito)",
    `
      <div style="margin-bottom:10px; opacity:.9">
        Mundo infinito: sem parede, sem teleport.
      </div>

      <div style="display:flex; gap:10px; justify-content:center; align-items:center; flex-wrap:wrap; margin-bottom:10px;">
        <label for="difficulty" style="opacity:.9">Dificuldade:</label>
        <select id="difficulty" style="padding:8px 10px; border-radius:10px; border:0; font-weight:700;">
          <option value="140">Fácil</option>
          <option value="110" selected>Normal</option>
          <option value="85">Difícil</option>
          <option value="65">Insano</option>
        </select>
      </div>

      <div style="display:flex; gap:10px; justify-content:center; align-items:center; flex-wrap:wrap; margin-bottom:10px;">
        <label for="speedMul" style="opacity:.9">Velocidade:</label>
        <select id="speedMul" style="padding:8px 10px; border-radius:10px; border:0; font-weight:700;">
          <option value="0.75">0.75x</option>
          <option value="0.9">0.90x</option>
          <option value="1.0" selected>1.00x</option>
          <option value="1.1">1.10x</option>
          <option value="1.25">1.25x</option>
        </select>
      </div>

      <div style="opacity:.85; font-size:14px;">
        Orbs = absorção • ⭐ vale <b>3</b> • Espaço = pausar • Enter = reiniciar
        <br><span style="opacity:.75">No celular: deslize (swipe) para mudar direção</span>
        <br><span style="opacity:.75">Boost: segure <b>Shift</b> (PC) ou <b>⚡</b> (celular)</span>
      </div>
    `,
    true,
    false
  );

  drawFrameSmooth(performance.now());
}

function applyDifficultyFromSelect() {
  const sel = document.getElementById("difficulty");
  if (!sel) return;
  baseIntervalMs = Number(sel.value) || 110;
}
function applySpeedFromSelect() {
  const sel = document.getElementById("speedMul");
  if (!sel) return;
  speedMultiplier = Number(sel.value) || 1.0;
  updateHUD();
}

function togglePause() {
  if (!running) return;
  paused = !paused;

  if (paused) {
    boosting = false;
    showOverlay("⏸️ Pausado", "Aperte <b>Espaço</b> para continuar.", true, true);
  } else {
    hideOverlay();
    lastStepTime = performance.now();
  }
}

// ========= COLISÕES =========
function headHitsAnyBody(head, body) {
  return body.some(seg => samePos(seg, head));
}

// ========= STEP (com BOOST) =========
function step() {
  if (!running || paused) return;

  lastStepTime = performance.now();

  prevSnake = snake.map(s => ({ ...s }));
  for (const b of bots) if (b.alive) b.prevBody = b.body.map(s => ({ ...s }));

  maintainAmbient();

  const moves = boosting ? BOOST_MOVES_PER_TICK : 1;

  // ----- MOVE PLAYER (pode mover 2x no boost) -----
  for (let m = 0; m < moves; m++) {
    const head = snake[0];
    let headX = head.x;
    let headY = head.y;

    if (direction === "UP")    headY -= box;
    if (direction === "DOWN")  headY += box;
    if (direction === "LEFT")  headX -= box;
    if (direction === "RIGHT") headX += box;

    const newHead = { x: headX, y: headY };

    if (headHitsAnyBody(newHead, snake)) return gameOver();

    if (obstacles.some(o => samePos(o, newHead))) {
      if (shield) shield = false;
      else return gameOver();
    }

    if (powerUp && samePos(newHead, powerUp)) {
      if (powerUp.type === "shield") shield = true;
      if (powerUp.type === "turbo") activateTurbo();
      powerUp = null;
    }

    for (const bot of bots) {
      if (!bot.alive) continue;
      if (headHitsAnyBody(newHead, bot.body)) {
        scatterOrbsFromBody(snake);
        return gameOver();
      }
    }

    const orbGain = eatOrbAt(newHead);
    if (orbGain) playerGrow += orbGain;

    if (goldenFood && samePos(newHead, goldenFood)) {
      playerGrow += GOLDEN_POINTS;
      goldenFood = null;
      score += GOLDEN_POINTS;
      levelUpIfNeeded();
      updateHUD();
    }

    if (food && samePos(newHead, food)) {
      score += 1;
      playerGrow += 1;
      spawnGoldenFood();
      levelUpIfNeeded();
      spawnPowerUp();
      food = spawnFood();
      updateHUD();
    }

    snake.unshift(newHead);
    addTrailPoint(newHead);

    if (playerGrow > 0) playerGrow--;
    else snake.pop();

    // ✅ custo do boost: perde massa e solta orb atrás
    if (boosting) {
      dropMassOrb();
    }

    if (snake.length > MAX_SNAKE_LEN) snake.length = MAX_SNAKE_LEN;
  }

  // ----- MOVE BOTS -----
  for (const bot of bots) {
    if (!bot.alive) continue;

    bot.dir = botPickDir(bot);
    const bHead = bot.body[0];
    const bNext = simulateMove(bHead, bot.dir);

    if (headHitsAnyBody(bNext, bot.body)) {
      bot.alive = false;
      scatterOrbsFromBody(bot.body);
      continue;
    }

    if (obstacles.some(o => samePos(o, bNext))) {
      bot.alive = false;
      scatterOrbsFromBody(bot.body);
      continue;
    }

    let botDied = false;
    for (const other of bots) {
      if (!other.alive) continue;
      if (other === bot) continue;
      if (headHitsAnyBody(bNext, other.body)) {
        bot.alive = false;
        scatterOrbsFromBody(bot.body);
        botDied = true;
        break;
      }
    }
    if (botDied) continue;

    if (headHitsAnyBody(bNext, snake)) {
      bot.alive = false;
      scatterOrbsFromBody(bot.body);
      playerGrow += 2;
      continue;
    }

    const g = eatOrbAt(bNext);
    if (g) bot.grow += g;

    if (food && samePos(bNext, food)) {
      bot.grow += 1;
      food = spawnFood();
    }
    if (goldenFood && samePos(bNext, goldenFood)) {
      bot.grow += GOLDEN_POINTS;
      goldenFood = null;
    }

    bot.body.unshift(bNext);
    if (bot.grow > 0) bot.grow--;
    else bot.body.pop();

    if (bot.body.length > MAX_SNAKE_LEN) bot.body.length = MAX_SNAKE_LEN;
  }

  for (let i = 0; i < bots.length; i++) {
    if (!bots[i].alive) {
      if (Math.random() < 0.06) bots[i] = newBot(i + 1);
    }
  }
}

// ========= INPUT =========
document.addEventListener("keydown", (event) => {
  const k = event.key;

  if (k === "Shift") {
    setBoost(true);
    return;
  }

  if (k === " ") {
    togglePause();
    return;
  }

  if (k === "Enter") {
    if (!running) {
      applyDifficultyFromSelect();
      applySpeedFromSelect();
      resetGame();
    } else {
      resetGame();
    }
    return;
  }

  if (k === "ArrowUp"    && direction !== "DOWN") direction = "UP";
  if (k === "ArrowDown"  && direction !== "UP")   direction = "DOWN";
  if (k === "ArrowLeft"  && direction !== "RIGHT")direction = "LEFT";
  if (k === "ArrowRight" && direction !== "LEFT") direction = "RIGHT";
});

document.addEventListener("keyup", (event) => {
  if (event.key === "Shift") setBoost(false);
});

// ======== TOUCH INPUT (SWIPE - iPhone friendly) ========
const SWIPE_MIN = 18;
let touchStartX = 0;
let touchStartY = 0;

function setDirection(newDir) {
  const opposite =
    (direction === "UP" && newDir === "DOWN") ||
    (direction === "DOWN" && newDir === "UP") ||
    (direction === "LEFT" && newDir === "RIGHT") ||
    (direction === "RIGHT" && newDir === "LEFT");

  if (!opposite) direction = newDir;
}

const TOUCH_TARGET = document;

TOUCH_TARGET.addEventListener("touchstart", (e) => {
  if (!overlay.classList.contains("hidden")) return;
  if (!e.touches || !e.touches.length) return;

  const t = e.touches[0];
  touchStartX = t.clientX;
  touchStartY = t.clientY;

  e.preventDefault();
}, { passive: false });

TOUCH_TARGET.addEventListener("touchmove", (e) => {
  if (!overlay.classList.contains("hidden")) return;
  e.preventDefault();
}, { passive: false });

TOUCH_TARGET.addEventListener("touchend", (e) => {
  if (!overlay.classList.contains("hidden")) return;
  if (!e.changedTouches || !e.changedTouches.length) return;

  const t = e.changedTouches[0];
  const dx = t.clientX - touchStartX;
  const dy = t.clientY - touchStartY;

  if (Math.abs(dx) < SWIPE_MIN && Math.abs(dy) < SWIPE_MIN) return;

  if (Math.abs(dx) > Math.abs(dy)) {
    setDirection(dx > 0 ? "RIGHT" : "LEFT");
  } else {
    setDirection(dy > 0 ? "DOWN" : "UP");
  }
}, { passive: true });

// botões
btnResume.addEventListener("click", () => {
  if (paused) return togglePause();
  if (!running) {
    applyDifficultyFromSelect();
    applySpeedFromSelect();
    return resetGame();
  }
});
btnRestart.addEventListener("click", () => resetGame());

// ========= BOTÃO BOOST (mobile / PWA) =========
let boostBtn = null;

function createBoostButton() {
  if (boostBtn) return;

  boostBtn = document.createElement("button");
  boostBtn.textContent = "⚡";
  boostBtn.setAttribute("aria-label", "Boost");
  document.body.appendChild(boostBtn);

  Object.assign(boostBtn.style, {
    position: "fixed",
    right: "14px",
    bottom: "18px",
    zIndex: 99999,
    width: "56px",
    height: "56px",
    borderRadius: "16px",
    border: "0",
    fontWeight: "900",
    fontSize: "20px",
    background: "rgba(255,255,255,0.14)",
    color: "white",
    backdropFilter: "blur(6px)",
    WebkitBackdropFilter: "blur(6px)",
    boxShadow: "0 10px 22px rgba(0,0,0,0.35)",
    userSelect: "none",
    touchAction: "none",
  });

  // segurar = boost
  boostBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    setBoost(true);
  }, { passive: false });

  const end = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setBoost(false);
  };
  boostBtn.addEventListener("pointerup", end, { passive: false });
  boostBtn.addEventListener("pointercancel", end, { passive: false });
  boostBtn.addEventListener("pointerleave", end, { passive: false });

  // evita que o swipe do jogo capture o botão
  boostBtn.addEventListener("touchstart", (e) => e.stopPropagation(), { passive: true });
  boostBtn.addEventListener("touchmove", (e) => e.stopPropagation(), { passive: true });
  boostBtn.addEventListener("touchend", (e) => e.stopPropagation(), { passive: true });
}

// ========= BOOT =========
resizeCanvas();
updateHUD();
showStartScreen();
startRender();
createBoostButton();
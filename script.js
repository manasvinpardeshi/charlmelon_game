// ─────────────────────────────────────────────────────────────
//  BUBBLE DROP — script.js
// ─────────────────────────────────────────────────────────────

// ── Game constants (fixed logical size — scaled to screen) ───
const GAME_W      = 420;
const GAME_H      = 700;
const UI_H        = 80;        // height of the top bar
const GAME_OVER_Y = 80;       // danger line Y (logical px)
const GRAVITY     = 0.35;
const BOUNCE      = 0.4;
const BASE_GAP = 60; // space below game area floor
const SCREEN_PADDING_X = 25;   // space from left/right screen edges
const SCALE_SHRINK     = 0.90; // makes whole game slightly smaller
const levels      = ["A","B","C","D","E","F","G","H","I","J"];
const spawnLevels = levels.slice(0, 5);

const colors = {
  A: "#ff6b6b", B: "#4dabf7", C: "#69db7c", D: "#ffd43b",
  E: "#b197fc", F: "#ff922b", G: "#20c997", H: "#845ef7",
  I: "#f06595", J: "#339af0"
};

// ── Bubble images ────────────────────────────────────────────
//   Replace the null values with image paths/URLs when ready.
//   e.g.  A: "images/bubble_a.png"
//   Images are drawn clipped to the circle, filling it.
const bubbleImageSrcs = {
  A: "public/images/baby_charles.jpeg", B: "public/images/karting_charles_1.jpeg", C: "public/images/karting_charles_2.jpeg", D: "public/images/f2_charles.jpeg", E: "public/images/sauber_charles.jpeg",
  F: "public/images/monza19_charles.jpeg", G: "public/images/austria22_charles.jpeg", H: "public/images/monaco_charles.jpeg", I: "public/images/monza_charles.jpeg", J: "public/images/2026_charles.jpeg"
};

// Pre-load images into Image objects
const bubbleImgs = {};
for (const [key, src] of Object.entries(bubbleImageSrcs)) {
  if (src) {
    const img = new Image();
    img.src = src;
    bubbleImgs[key] = img;
  } else {
    bubbleImgs[key] = null;
  }
}

// ── DOM refs ─────────────────────────────────────────────────
const canvas        = document.getElementById("game");
const ctx           = canvas.getContext("2d");
const previewCanvas = document.getElementById("preview");
const pctx          = previewCanvas.getContext("2d");
const aimLine       = document.getElementById("aimLine");
const gameOverScreen= document.getElementById("gameOverScreen");
const finalScoreEl  = document.getElementById("finalScore");
const restartBtn    = document.getElementById("restartBtn");
const scoreEl       = document.getElementById("score");
const popSound = new Audio("public/audio/pop.mp3");

// ── Scaling state ─────────────────────────────────────────────
let scale   = 1;   // logical → physical pixel ratio
let offsetX = 0;   // left edge of game area on canvas (physical)
let offsetY = 0;   // top  edge of game area on canvas (physical)

/**function computeLayout() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  canvas.width  = vw;
  canvas.height = vh;

  // Available space below the UI bar
  const availW = vw;
  const availH = vh - UI_H;

  // Uniform scale so the logical 420×700 fits inside availW × availH
  scale = Math.min(availW / GAME_W, availH / GAME_H);

  offsetX = Math.round((vw  - GAME_W * scale) / 2);
  offsetY = Math.round(UI_H + (availH - GAME_H * scale) / 2);
}**/

function computeLayout() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  canvas.width  = vw;
  canvas.height = vh;

  const availW = vw - SCREEN_PADDING_X * 2; // 👈 left/right padding applied
  const availH = vh - UI_H;

  // base scale
  const baseScale = Math.min(availW / GAME_W, availH / GAME_H);

  // shrink everything a bit
  scale = baseScale * SCALE_SHRINK;

  // center with padding
  offsetX = Math.round((vw - GAME_W * scale) / 2);
  offsetY = Math.round(UI_H + (availH - GAME_H * scale) / 2);
}

// Convert a physical (screen) X to a logical game X
function toLogicalX(px) { return (px - offsetX) / scale; }

// ── Game state ────────────────────────────────────────────────
let score        = 0;
let bubbles      = [];
let toRemove     = new Set();
let mergeEffects = [];
let particles    = [];
let bubbleQueue  = [];
let dangerTimer  = 0;
let animationId  = null;
let gameOver     = false;

function randomLevel() {
  return spawnLevels[Math.floor(Math.random() * spawnLevels.length)];
}

function initState() {
  score        = 0;
  bubbles      = [];
  toRemove     = new Set();
  mergeEffects = [];
  particles    = [];
  bubbleQueue  = [randomLevel(), randomLevel()];
  dangerTimer  = 0;
  gameOver     = false;
  scoreEl.innerText = "Score: 0";
}

// ── Bubble class ──────────────────────────────────────────────
class Bubble {
  constructor(x, y, level) {
    this.x     = x;
    this.y     = y;
    this.level = level;
    this.r     = 20 + levels.indexOf(level) * 10;  // logical px
    this.vx    = (Math.random() - 0.5) * 2;
    this.vy    = 0;
  }

  update() {
    this.vy += GRAVITY;
    this.x  += this.vx;
    this.y  += this.vy;

    // Floor
    if (this.y + this.r > GAME_H- BASE_GAP) {
      this.y  = GAME_H - BASE_GAP - this.r;
      this.vy *= -BOUNCE;
      this.vx *= 0.98;
    }
    // Walls
    if (this.x - this.r < 0)      { this.x = this.r;          this.vx *= -BOUNCE; }
    if (this.x + this.r > GAME_W)  { this.x = GAME_W - this.r; this.vx *= -BOUNCE; }
  }

  draw() {
    // Map logical coords → physical canvas coords
    const sx = this.x * scale + offsetX;
    const sy = this.y * scale + offsetY;
    const sr = this.r * scale;

    ctx.save();

    // Clip to circle
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.clip();

    // Fill: image if loaded, else flat colour
    const img = bubbleImgs[this.level];
    if (img && img.complete && img.naturalWidth > 0) {
      //ctx.drawImage(img, sx - sr, sy - sr, sr * 2, sr * 2);
      const size = sr * 2;

// compute crop (center-crop like object-fit: cover)
const imgRatio = img.width / img.height;
const boxRatio = 1;

let sw, sh, sxImg, syImg;

if (imgRatio > boxRatio) {
  // image is wider
  sh = img.height;
  sw = img.height;
  sxImg = (img.width - sw) / 2;
  syImg = 0;
} else {
  // image is taller
  sw = img.width;
  sh = img.width;
  sxImg = 0;
  syImg = (img.height - sh) / 2;
}

ctx.drawImage(img, sxImg, syImg, sw, sh, sx - sr, sy - sr, size, size);
    } else {
      ctx.fillStyle = colors[this.level];
      ctx.fill();
    }

    ctx.restore();

    // Border ring
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(0,0,0,0.12)";
    ctx.lineWidth   = Math.max(1, sr * 0.05);
    ctx.stroke();

    // Shine
    //ctx.beginPath();
    //ctx.arc(sx - sr * 0.3, sy - sr * 0.32, sr * 0.26, 0, Math.PI * 2);
    //ctx.fillStyle = "rgba(255,255,255,0.38)";
    //ctx.fill();

    // Label (shown when no image, or always — comment out if using images)
    if (!img || !img.complete) {
      ctx.fillStyle    = "rgba(0,0,0,0.7)";
      ctx.font         = `bold ${Math.round(sr * 0.8)}px Segoe UI`;
      ctx.textAlign    = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.level, sx, sy);
    }
  }
}


// ── Preview ───────────────────────────────────────────────────
function drawPreview(level) {
  const r  = 20 + levels.indexOf(level) * 10;  // logical radius
  // Preview canvas is fixed 60×60 CSS px; draw proportionally
  const pw = previewCanvas.width  = 60;
  const ph = previewCanvas.height = 60;
  const pr = Math.min(pw, ph) / 2 - 4;

  pctx.clearRect(0, 0, pw, ph);

  const cx = pw / 2, cy = ph / 2;

  pctx.save();
  pctx.beginPath();
  pctx.arc(cx, cy, pr, 0, Math.PI * 2);
  pctx.clip();

  const img = bubbleImgs[level];
  if (img && img.complete && img.naturalWidth > 0) {
    //pctx.drawImage(img, cx - pr, cy - pr, pr * 2, pr * 2);
    const size = pr * 2;

const imgRatio = img.width / img.height;

let sw, sh, sxImg, syImg;

if (imgRatio > 1) {
  sh = img.height;
  sw = img.height;
  sxImg = (img.width - sw) / 2;
  syImg = 0;
} else {
  sw = img.width;
  sh = img.width;
  sxImg = 0;
  syImg = (img.height - sh) / 2;
}

pctx.drawImage(img, sxImg, syImg, sw, sh, cx - pr, cy - pr, size, size);
  } else {
    pctx.fillStyle = colors[level];
    pctx.fill();
  }
  pctx.restore();

  // Border
  pctx.beginPath();
  pctx.arc(cx, cy, pr, 0, Math.PI * 2);
  pctx.strokeStyle = "rgba(0,0,0,0.15)";
  pctx.lineWidth   = 2;
  pctx.stroke();

  // Shine
  pctx.beginPath();
  pctx.arc(cx - pr * 0.3, cy - pr * 0.32, pr * 0.26, 0, Math.PI * 2);
  pctx.fillStyle = "rgba(255,255,255,0.4)";
  pctx.fill();

  if (!img || !img.complete) {
    pctx.fillStyle    = "rgba(0,0,0,0.7)";
    pctx.font         = `bold ${Math.round(pr * 0.85)}px Segoe UI`;
    pctx.textAlign    = "center";
    pctx.textBaseline = "middle";
    pctx.fillText(level, cx, cy);
  }
}

// ── Particles ─────────────────────────────────────────────────
function spawnParticles(lx, ly, color) {
  const count = 20;
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 / count) * i + Math.random() * 0.4;
    const speed = 2 + Math.random() * 3.5;
    particles.push({
      // store in physical coords so they don't shift on resize
      x:     lx * scale + offsetX,
      y:     ly * scale + offsetY,
      vx:    Math.cos(angle) * speed,
      vy:    Math.sin(angle) * speed - 2,
      r:     3 + Math.random() * 5,
      color,
      alpha: 1,
      decay: 0.03 + Math.random() * 0.02
    });
  }
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x    += p.vx;
    p.y    += p.vy;
    p.vy   += 0.15;
    p.alpha -= p.decay;
    p.r    *= 0.97;
    if (p.alpha <= 0) { particles.splice(i, 1); continue; }

    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.restore();
  }
}

// ── Merge ─────────────────────────────────────────────────────
function mergeBubbles(a, b) {
  if (a.level !== b.level) return;
  const idx = levels.indexOf(a.level);
  if (idx === levels.length - 1) return;

  // 🔊 play pop sound on merge
  const sound = popSound.cloneNode(); 
  sound.volume = 0.6;
  sound.play();

  const newLevel = levels[idx + 1];
  const newX = (a.x + b.x) / 2;
  const newY = (a.y + b.y) / 2;

  toRemove.add(a);
  toRemove.add(b);

  score += (idx + 1) * 2;
  scoreEl.innerText = "Score: " + score;

  mergeEffects.push({ x: newX, y: newY, level: newLevel, timer: 5 });
  spawnParticles(newX, newY, colors[newLevel]);
}

// ── Collision ─────────────────────────────────────────────────
function resolveCollision(a, b) {
  const dx   = b.x - a.x, dy = b.y - a.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist === 0) return;
  const minDist = a.r + b.r;

  if (dist < minDist) {
    mergeBubbles(a, b);
    if (toRemove.has(a) || toRemove.has(b)) return;

    const overlap = (minDist - dist) / 2;
    const nx = dx / dist, ny = dy / dist;
    a.x -= nx * overlap;  a.y -= ny * overlap;
    b.x += nx * overlap;  b.y += ny * overlap;

    const tvx = a.vx, tvy = a.vy;
    a.vx = b.vx * 0.8;  a.vy = b.vy * 0.8;
    b.vx = tvx  * 0.8;  b.vy = tvy  * 0.8;
  }
}

// ── Spawn ─────────────────────────────────────────────────────
function spawnBubble(clientX) {
  if (gameOver) return;
  const current = bubbleQueue[0];
  const r       = 20 + levels.indexOf(current) * 10;
  const logicalX = Math.max(r, Math.min(GAME_W - r, toLogicalX(clientX)));

  // Start just above the top of the game area (logical -r)
  bubbles.push(new Bubble(logicalX, -r - 2, current));

  bubbleQueue.shift();
  bubbleQueue.push(randomLevel());
  drawPreview(bubbleQueue[0]);
}

// ── Aim line ─────────────────────────────────────────────────
function showAimLine(clientX) {
  if (gameOver) return;
  // Keep aim line inside the game area
  const clampedPhysX = Math.max(offsetX, Math.min(offsetX + GAME_W * scale, clientX));
  aimLine.style.display = "block";
  aimLine.style.left    = clampedPhysX + "px";
  aimLine.style.top     = offsetY + "px";
  aimLine.style.height  = (GAME_H * scale) + "px";
}

function hideAimLine() { aimLine.style.display = "none"; }

// ── Background ────────────────────────────────────────────────
function drawBackground() {
  const px = offsetX, py = offsetY;
  const pw = GAME_W * scale, ph = GAME_H * scale;

  const grad = ctx.createLinearGradient(px, py, px, py + ph);
  grad.addColorStop(0, "#d6eef8");
  grad.addColorStop(1, "#eaf6fb");
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, pw, ph);

  // Subtle vertical guide lines
  ctx.strokeStyle = "rgba(170,205,225,0.3)";
  ctx.lineWidth   = 1;
  const cols = 6;
  for (let i = 1; i < cols; i++) {
    const x = px + (pw / cols) * i;
    ctx.beginPath();
    ctx.moveTo(x, py);
    ctx.lineTo(x, py + ph);
    ctx.stroke();
  }

  // Border
  ctx.strokeStyle = "rgba(100,160,200,0.45)";
  ctx.lineWidth   = 2;
  ctx.strokeRect(px, py, pw, ph);

  // addition
  ctx.fillStyle = "rgba(120,160,180,0.25)";
ctx.fillRect(
  offsetX,
  offsetY + (GAME_H - BASE_GAP) * scale,
  GAME_W * scale,
  BASE_GAP * scale
);

// top edge of platform
ctx.strokeStyle = "rgba(80,120,150,0.5)";
ctx.lineWidth = 2;
ctx.beginPath();
ctx.moveTo(offsetX, offsetY + (GAME_H - BASE_GAP) * scale);
ctx.lineTo(offsetX + GAME_W * scale, offsetY + (GAME_H - BASE_GAP) * scale);
ctx.stroke();
}

// ── Danger line ───────────────────────────────────────────────
function drawDangerLine() {
  const px = offsetX;
  const py = offsetY + GAME_OVER_Y * scale;
  const pw = GAME_W * scale;

  // Pulsing red when danger is active
  const pulse = dangerTimer > 0
    ? `rgba(220,30,30,${0.55 + 0.45 * Math.sin(Date.now() / 70)})`
    : "rgba(220,50,50,0.55)";

  // Filled danger band from top of game to the line
  ctx.fillStyle = `rgba(255,60,60,${dangerTimer > 0 ? 0.08 + 0.06 * Math.sin(Date.now() / 100) : 0.04})`;
  ctx.fillRect(px, offsetY, pw, GAME_OVER_Y * scale);

  // The line itself — thick and clear
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px + pw, py);
  ctx.strokeStyle = pulse;
  ctx.lineWidth   = Math.max(3, 4 * scale);
  ctx.setLineDash([12 * scale, 6 * scale]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Label
  ctx.fillStyle    = "rgba(200,40,40,0.75)";
  ctx.font         = `bold ${Math.round(12 * scale)}px Segoe UI`;
  ctx.textAlign    = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText("⚠ DANGER ZONE", px + 8 * scale, py - 4 * scale);
}

// ── Game Over ─────────────────────────────────────────────────
function showGameOver() {
  gameOver = true;
  hideAimLine();
  cancelAnimationFrame(animationId);
  finalScoreEl.textContent = "Score: " + score;
  gameOverScreen.classList.add("visible");
}

function restartGame() {
  gameOverScreen.classList.remove("visible");
  if (animationId) cancelAnimationFrame(animationId);
  initState();
  drawPreview(bubbleQueue[0]);
  loop();
}

restartBtn.addEventListener("click",      restartGame);
restartBtn.addEventListener("touchstart", (e) => { e.stopPropagation(); restartGame(); }, { passive: true });

// ── Input ─────────────────────────────────────────────────────
canvas.addEventListener("mousemove",  (e) => showAimLine(e.clientX));
canvas.addEventListener("mouseleave", hideAimLine);

canvas.addEventListener("click", (e) => {
  if (!gameOver) spawnBubble(e.clientX);
});

canvas.addEventListener("touchstart", (e) => {
  e.preventDefault();
  if (gameOver) return;
  const t = e.touches[0];
  showAimLine(t.clientX);
  spawnBubble(t.clientX);
}, { passive: false });

canvas.addEventListener("touchmove", (e) => {
  e.preventDefault();
  if (!gameOver) showAimLine(e.touches[0].clientX);
}, { passive: false });

canvas.addEventListener("touchend", hideAimLine);

// ── Main loop ─────────────────────────────────────────────────
function loop() {
  if (gameOver) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  drawBackground();
  drawDangerLine();

  // Physics
  for (const b of bubbles) b.update();

  for (let i = 0; i < bubbles.length; i++)
    for (let j = i + 1; j < bubbles.length; j++)
      resolveCollision(bubbles[i], bubbles[j]);

  // Resolve merges
  for (let i = mergeEffects.length - 1; i >= 0; i--) {
    if (--mergeEffects[i].timer <= 0) {
      bubbles.push(new Bubble(mergeEffects[i].x, mergeEffects[i].y, mergeEffects[i].level));
      mergeEffects.splice(i, 1);
    }
  }

  // Purge merged bubbles
  bubbles = bubbles.filter(b => !toRemove.has(b));
  toRemove.clear();

  // Draw
  for (const b of bubbles) b.draw();
  updateParticles();

  // Danger / game-over check
  const touching = bubbles.some(b => b.y - b.r < GAME_OVER_Y);
  dangerTimer = touching ? dangerTimer + 1 : 0;
  if (dangerTimer > 45) { showGameOver(); return; }

  animationId = requestAnimationFrame(loop);
}

// ── Resize ────────────────────────────────────────────────────
window.addEventListener("resize", computeLayout);

// ── Boot ──────────────────────────────────────────────────────
computeLayout();
initState();
drawPreview(bubbleQueue[0]);
loop();

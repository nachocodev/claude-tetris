'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

// ---- Skins ----
// Cada skin define su paleta (índices 1–8) y su función de dibujo de bloque.
// Las funciones reciben coordenadas en píxeles; globalAlpha ya viene aplicado.

function roundRectPath(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function drawRetro(c, px, py, s, color) {
  c.fillStyle = color;
  c.fillRect(px + 1, py + 1, s - 2, s - 2);
  c.fillStyle = 'rgba(255,255,255,0.12)';
  c.fillRect(px + 1, py + 1, s - 2, 4);
}

function drawNeon(c, px, py, s, color) {
  const a = c.globalAlpha;
  c.shadowColor = color;
  c.shadowBlur = 14;
  c.globalAlpha = a * 0.25;
  c.fillStyle = color;
  c.fillRect(px + 3, py + 3, s - 6, s - 6);
  c.globalAlpha = a;
  c.strokeStyle = color;
  c.lineWidth = 2;
  c.strokeRect(px + 3, py + 3, s - 6, s - 6);
  c.shadowBlur = 0;
  c.fillStyle = 'rgba(255,255,255,0.7)';
  c.fillRect(px + s / 2 - 2, py + s / 2 - 2, 4, 4);
}

function drawPastel(c, px, py, s, color) {
  roundRectPath(c, px + 2, py + 2, s - 4, s - 4, 7);
  c.fillStyle = color;
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.55)';
  c.lineWidth = 1.5;
  c.stroke();
  roundRectPath(c, px + 6, py + 5, s / 2 - 4, 5, 2.5);
  c.fillStyle = 'rgba(255,255,255,0.45)';
  c.fill();
}

function drawPixel(c, px, py, s, color) {
  const p = s / 6; // rejilla 6×6 de "píxeles"
  const cell = (i, j, style) => { c.fillStyle = style; c.fillRect(px + i * p, py + j * p, p, p); };
  c.fillStyle = color;
  c.fillRect(px, py, s, s);
  for (let k = 0; k < 6; k++) {
    if (k < 5) { cell(k, 0, 'rgba(255,255,255,0.4)'); cell(0, k, 'rgba(255,255,255,0.4)'); }
    if (k > 0) { cell(k, 5, 'rgba(0,0,0,0.35)'); cell(5, k, 'rgba(0,0,0,0.35)'); }
  }
  // textura interior: dithering + brillo
  for (let j = 1; j < 5; j++)
    for (let i = 1; i < 5; i++)
      if ((i + j) % 2 === 0 && i + j > 3) cell(i, j, 'rgba(0,0,0,0.12)');
  cell(1, 1, 'rgba(255,255,255,0.6)');
  c.strokeStyle = 'rgba(0,0,0,0.5)';
  c.lineWidth = 1;
  c.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);
}

const SKINS = {
  retro: {
    label: 'Retro',
    draw: drawRetro,
    colors: [null, '#4dd0e1', '#ffd54f', '#ba68c8', '#81c784', '#e57373', '#90caf9', '#ffb74d', '#9e9e9e'],
  },
  neon: {
    label: 'Neon',
    draw: drawNeon,
    colors: [null, '#00f5ff', '#fff200', '#d400ff', '#39ff14', '#ff1744', '#2979ff', '#ff9100', '#e0e0e0'],
  },
  pastel: {
    label: 'Pastel',
    draw: drawPastel,
    colors: [null, '#a8e6ef', '#fdf1a7', '#d7b8f3', '#b9e8c4', '#f6b5c0', '#b8cff5', '#fdd2a8', '#cfc8d6'],
  },
  pixel: {
    label: 'Pixel art',
    draw: drawPixel,
    colors: [null, '#3cbcfc', '#f8b800', '#9878f8', '#58d854', '#f83800', '#0058f8', '#fc7460', '#7c7c7c'],
  },
};

const DEFAULT_SKIN = 'retro';
let skin = SKINS[DEFAULT_SKIN];
// Índices: I cyan, O amarillo, T púrpura, S verde, Z rojo, J azul, L naranja, N tuerca (gris)

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // N (tuerca)
];

const LINE_SCORES = [0, 100, 300, 500, 800];
const MIN_START_LEVEL = 1;
const MAX_START_LEVEL = 10;
const START_LEVEL_KEY = 'tetris-start-level';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const pauseMenu = document.getElementById('pause-menu');
const pauseMain = document.getElementById('pause-main');
const pauseControls = document.getElementById('pause-controls');
const startLevelEl = document.getElementById('start-level');
const startLevelValueEl = document.getElementById('start-level-value');

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
// Nivel elegido en el menú (se aplica en la próxima partida) y nivel con que arrancó la partida actual
let startLevel = loadStartLevel();
let baseLevel = startLevel;

// Teclas pulsadas ahora mismo y teclas ignoradas hasta que se suelten (evita movimientos al reanudar)
const heldKeys = new Set();
const blockedKeys = new Set();

function speedFor(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

function clampLevel(n) {
  return Math.min(MAX_START_LEVEL, Math.max(MIN_START_LEVEL, n));
}

function loadStartLevel() {
  const n = parseInt(localStorage.getItem(START_LEVEL_KEY), 10);
  return Number.isNaN(n) ? MIN_START_LEVEL : clampLevel(n);
}

const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const recordsSection = document.getElementById('records');
const recordsList = document.getElementById('records-list');
const bestComboEl = document.getElementById('best-combo');
const bestLinesEl = document.getElementById('best-lines');
const bestComboStat = document.getElementById('best-combo-stat');
const bestLinesStat = document.getElementById('best-lines-stat');
const resetRecordsBtn = document.getElementById('reset-records-btn');

let started = false;
let combo = 0, maxCombo = 0;

// ---- Récords (localStorage) ----
const RECORDS_KEY = 'tetris-records';
const PLAYER_NAME_KEY = 'tetris-player-name';
const MAX_RECORDS = 5;

function emptyRecords() {
  return { scores: [], bestCombo: 0, maxLines: 0 };
}

function toCount(v) {
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

function loadRecords() {
  try {
    const data = JSON.parse(localStorage.getItem(RECORDS_KEY));
    if (!data || typeof data !== 'object') return emptyRecords();
    const scores = Array.isArray(data.scores) ? data.scores : [];
    return {
      scores: scores
        .filter(e => e && typeof e.name === 'string' && Number.isFinite(e.score))
        .map(e => ({ name: e.name.slice(0, 12), score: toCount(e.score), lines: toCount(e.lines) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX_RECORDS),
      bestCombo: toCount(data.bestCombo),
      maxLines: toCount(data.maxLines),
    };
  } catch {
    return emptyRecords();
  }
}

function saveRecords(records) {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch {
    // almacenamiento lleno o bloqueado: los récords no persisten
  }
}

function qualifiesForTop(records, value) {
  if (value <= 0) return false;
  return records.scores.length < MAX_RECORDS || value > records.scores[records.scores.length - 1].score;
}

// Inserta la entrada y devuelve su posición en el top (o -1 si no entra)
function addScore(records, entry) {
  records.scores.push(entry);
  records.scores.sort((a, b) => b.score - a.score);
  records.scores = records.scores.slice(0, MAX_RECORDS);
  return records.scores.indexOf(entry);
}

function renderRecords(records, highlightIndex = -1, newCombo = false, newLines = false) {
  recordsList.replaceChildren();
  if (!records.scores.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Sin récords todavía';
    recordsList.appendChild(li);
  }
  records.scores.forEach((e, i) => {
    const li = document.createElement('li');
    if (i === highlightIndex) li.classList.add('current');
    const name = document.createElement('span');
    name.className = 'rec-name';
    name.textContent = `${i + 1}. ${e.name}`;
    const pts = document.createElement('span');
    pts.className = 'rec-score';
    pts.textContent = e.score.toLocaleString();
    li.append(name, pts);
    recordsList.appendChild(li);
  });
  bestComboEl.textContent = records.bestCombo;
  bestLinesEl.textContent = records.maxLines;
  bestComboStat.classList.toggle('new-best', newCombo);
  bestLinesStat.classList.toggle('new-best', newLines);
}

function showStartScreen() {
  overlayTitle.textContent = 'TETRIS';
  overlayScore.textContent = '';
  nameForm.classList.add('hidden');
  renderRecords(loadRecords());
  recordsSection.classList.remove('hidden');
  restartBtn.textContent = 'Jugar';
  restartBtn.classList.remove('hidden');
  overlay.classList.remove('hidden');
  restartBtn.focus();
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 8) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    combo++;
    maxCombo = Math.max(maxCombo, combo);
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = baseLevel + Math.floor(lines / 10);
    dropInterval = speedFor(level);
    updateHUD();
  } else {
    combo = 0;
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  context.save();
  context.globalAlpha = alpha ?? 1;
  skin.draw(context, x * size, y * size, size, skin.colors[colorIndex]);
  context.restore();
}

function drawGrid() {
  ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--grid-line').trim();
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);

  const records = loadRecords();
  const newCombo = maxCombo > records.bestCombo;
  const newLines = lines > records.maxLines;
  records.bestCombo = Math.max(records.bestCombo, maxCombo);
  records.maxLines = Math.max(records.maxLines, lines);
  saveRecords(records);

  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent =
    `Puntuación: ${score.toLocaleString()} · Líneas: ${lines} · Combo: ${maxCombo}`;
  restartBtn.textContent = 'Reiniciar';
  renderRecords(records, -1, newCombo, newLines);
  recordsSection.classList.remove('hidden');
  overlay.classList.remove('hidden');

  if (qualifiesForTop(records, score)) {
    // Pide el nombre antes de permitir reiniciar
    nameForm.classList.remove('hidden');
    restartBtn.classList.add('hidden');
    nameInput.value = localStorage.getItem(PLAYER_NAME_KEY) || '';
    nameInput.focus();
    nameInput.select();
    nameForm.onsubmit = e => {
      e.preventDefault();
      const name = nameInput.value.trim().slice(0, 12) || 'Jugador';
      try { localStorage.setItem(PLAYER_NAME_KEY, name); } catch { /* ignorar */ }
      const fresh = loadRecords();
      const pos = addScore(fresh, { name, score, lines });
      saveRecords(fresh);
      nameForm.onsubmit = null;
      nameForm.classList.add('hidden');
      restartBtn.classList.remove('hidden');
      renderRecords(fresh, pos, newCombo, newLines);
      restartBtn.focus();
    };
  } else {
    nameForm.classList.add('hidden');
    restartBtn.classList.remove('hidden');
    restartBtn.focus();
  }
}

// ---- Menú de pausa ----

function blockHeldKeys() {
  heldKeys.forEach(k => blockedKeys.add(k));
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

function pauseGame() {
  if (gameOver || paused) return;
  paused = true;
  cancelAnimationFrame(animId);
  pauseMenu.classList.remove('hidden');
  showControlsPanel(false); // tras mostrar el menú, para que el foco se aplique
}

function resumeGame() {
  if (!paused) return;
  paused = false;
  pauseMenu.classList.add('hidden');
  blockHeldKeys();
  lastTime = performance.now();
  animId = requestAnimationFrame(loop);
}

function togglePause() {
  paused ? resumeGame() : pauseGame();
}

function showControlsPanel(show) {
  pauseMain.classList.toggle('hidden', show);
  pauseControls.classList.toggle('hidden', !show);
  menuItems()[0].focus();
}

function controlsPanelOpen() {
  return !pauseControls.classList.contains('hidden');
}

function menuItems() {
  const panel = controlsPanelOpen() ? pauseControls : pauseMain;
  return [...panel.querySelectorAll('.menu-btn, #start-level')];
}

function setStartLevel(n) {
  startLevel = clampLevel(n);
  localStorage.setItem(START_LEVEL_KEY, String(startLevel));
  renderStartLevel();
}

function renderStartLevel() {
  startLevelValueEl.textContent = startLevel;
  startLevelEl.setAttribute('aria-valuenow', String(startLevel));
  startLevelEl.querySelector('[data-step="-1"]').disabled = startLevel <= MIN_START_LEVEL;
  startLevelEl.querySelector('[data-step="1"]').disabled = startLevel >= MAX_START_LEVEL;
}

function handleMenuKey(e) {
  const items = menuItems();
  const idx = items.indexOf(document.activeElement);
  switch (e.code) {
    case 'ArrowDown':
    case 'ArrowUp': {
      e.preventDefault();
      const dir = e.code === 'ArrowDown' ? 1 : -1;
      const nextIdx = idx === -1 ? 0 : (idx + dir + items.length) % items.length;
      items[nextIdx].focus();
      break;
    }
    case 'ArrowLeft':
    case 'ArrowRight':
      if (document.activeElement === startLevelEl) {
        e.preventDefault();
        setStartLevel(startLevel + (e.code === 'ArrowRight' ? 1 : -1));
      }
      break;
    case 'Space':
    case 'Enter':
      // Los botones gestionan Enter/Espacio de forma nativa; fuera de ellos no hacer nada
      if (!(document.activeElement instanceof HTMLButtonElement)) e.preventDefault();
      break;
  }
}

pauseMenu.addEventListener('click', e => {
  const stepBtn = e.target.closest('.level-btn');
  if (stepBtn) {
    setStartLevel(startLevel + Number(stepBtn.dataset.step));
    startLevelEl.focus();
    return;
  }
  const btn = e.target.closest('.menu-btn');
  if (!btn) return;
  switch (btn.dataset.action) {
    case 'resume':   resumeGame(); break;
    case 'restart':  init(); break;
    case 'controls': showControlsPanel(true); break;
    case 'back':     showControlsPanel(false); break;
  }
});

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  if (gameOver) return;
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  baseLevel = startLevel;
  level = baseLevel;
  paused = false;
  gameOver = false;
  started = true;
  combo = 0;
  maxCombo = 0;
  dropInterval = speedFor(level);
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  pauseMenu.classList.add('hidden');
  blockHeldKeys();
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  heldKeys.add(e.code);
  // Sin partida en curso o escribiendo el nombre: no interceptar teclas
  if (!started || e.target instanceof HTMLInputElement) return;
  if (e.target.tagName === 'SELECT') return; // no mover piezas al navegar el selector
  if (e.code === 'KeyP' || e.code === 'Escape') {
    e.preventDefault();
    if (e.repeat) return;
    if (paused && e.code === 'Escape' && controlsPanelOpen()) showControlsPanel(false);
    else togglePause();
    return;
  }
  if (paused) { handleMenuKey(e); return; }
  if (gameOver) return;
  if (blockedKeys.has(e.code)) {
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    return;
  }
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

document.addEventListener('keyup', e => {
  heldKeys.delete(e.code);
  blockedKeys.delete(e.code);
});

// Si la ventana pierde el foco no recibimos keyup: limpiar estado de teclas
window.addEventListener('blur', () => {
  heldKeys.clear();
  blockedKeys.clear();
});

restartBtn.addEventListener('click', init);

resetRecordsBtn.addEventListener('click', () => {
  if (!confirm('¿Borrar todos los récords?')) return;
  try { localStorage.removeItem(RECORDS_KEY); } catch { /* ignorar */ }
  renderRecords(emptyRecords());
});

const themeToggle = document.getElementById('theme-toggle');
const toggleIcon = themeToggle.querySelector('.toggle-icon');
const toggleLabel = themeToggle.querySelector('.toggle-label');

function applyTheme(isLight) {
  if (isLight) {
    document.body.classList.add('light-mode');
    toggleIcon.textContent = '☀';
    toggleLabel.textContent = 'DARK';
  } else {
    document.body.classList.remove('light-mode');
    toggleIcon.textContent = '☾';
    toggleLabel.textContent = 'LIGHT';
  }
}

const savedTheme = localStorage.getItem('tetris-theme');
applyTheme(savedTheme === 'light');

themeToggle.addEventListener('click', () => {
  const isLight = !document.body.classList.contains('light-mode');
  applyTheme(isLight);
  localStorage.setItem('tetris-theme', isLight ? 'light' : 'dark');
  redraw();
});

// ---- Selector de skin ----
const skinSelect = document.getElementById('skin-select');

for (const [key, def] of Object.entries(SKINS)) {
  const opt = document.createElement('option');
  opt.value = key;
  opt.textContent = def.label;
  skinSelect.appendChild(opt);
}

function redraw() {
  if (!board) return;
  if (!current) { // pantalla de inicio: solo la cuadrícula
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawGrid();
    return;
  }
  draw();
  drawNext();
}

function applySkin(name) {
  if (!SKINS[name]) name = DEFAULT_SKIN;
  skin = SKINS[name];
  for (const key of Object.keys(SKINS)) document.body.classList.toggle(`skin-${key}`, key === name);
  skinSelect.value = name;
  redraw();
}

applySkin(localStorage.getItem('tetris-skin'));

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  localStorage.setItem('tetris-skin', skinSelect.value);
  skinSelect.blur(); // devolver el teclado al juego
});

renderStartLevel();
board = createBoard();
drawGrid();
showStartScreen();

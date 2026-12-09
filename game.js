'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - pale blue
  '#ffb74d', // L - orange
  '#9e9e9e', // N - tuerca (gris metálico)
];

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

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
// Récords: combo = bloqueos consecutivos que limpian ≥1 línea
let combo = 0, maxCombo = 0, startScreenVisible = true, pendingRecord = null, recordSavedThisGame = false;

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
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = initialLevel + Math.floor(lines / 10);
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    combo++;
    if (combo > maxCombo) maxCombo = combo;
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
  activeSkin.drawBlock(context, x, y, activeSkin.colors[colorIndex], size, alpha ?? 1);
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

  // En game over la pieza recién generada colisiona: solo se muestra el tablero
  if (gameOver) return;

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
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  showGameOverRecords();
  overlay.classList.remove('hidden');
}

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
  initialLevel = startLevel;
  level = initialLevel;
  paused = false;
  gameOver = false;
  resumeGuardUntil = 0;
  guardedKeys.clear();
  dropInterval = Math.max(100, 1000 - (level - 1) * 90);
  dropAccum = 0;
  // Reiniciar sin pulsar "Guardar" no pierde el récord: se guarda con el nombre escrito
  if (pendingRecord) savePendingRecord();
  combo = 0;
  maxCombo = 0;
  pendingRecord = null;
  recordSavedThisGame = false;
  hideStartScreen();
  gameoverRecordsEl.classList.add('hidden');
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  hidePauseMenu();
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  // Si el selector de skin tiene el foco, las teclas son para el juego, no para el <select>
  if (e.target === skinSelect) {
    e.preventDefault();
    skinSelect.blur();
  }
  // Ignorar teclas de juego en la pantalla de inicio o al escribir el nombre
  if (startScreenVisible || isTypingTarget(e.target)) return;
  if ((e.code === 'KeyP' || e.code === 'Escape') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    if (!e.repeat) togglePause();
    return;
  }
  if (paused) { handlePauseMenuKey(e); return; }
  if (gameOver || isInputGuarded(e)) return;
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

restartBtn.addEventListener('click', () => {
  restartBtn.blur(); // evita que Enter/Espacio vuelvan a reiniciar durante la partida
  init();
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
});

// ---- Skins ----

// Trazado de rectángulo con esquinas redondeadas (sin depender de ctx.roundRect)
function roundedRectPath(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

const SKINS = {
  retro: {
    label: 'Retro',
    colors: COLORS,
    drawBlock(context, x, y, color, size, alpha) {
      context.globalAlpha = alpha;
      context.fillStyle = color;
      context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
      // highlight
      context.fillStyle = 'rgba(255,255,255,0.12)';
      context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
      context.globalAlpha = 1;
    },
  },
  neon: {
    label: 'Neón',
    colors: [null, '#00f0ff', '#fff200', '#e040ff', '#39ff14', '#ff2d55', '#4d8cff', '#ff9100', '#d0d0e0'],
    drawBlock(context, x, y, color, size, alpha) {
      const px = x * size, py = y * size;
      // La pieza fantasma usa alpha bajo: se refuerza el contorno para que siga legible
      const strokeAlpha = alpha < 1 ? Math.min(1, alpha * 2.5) : 1;
      context.shadowColor = color;
      context.shadowBlur = size * 0.5;
      context.globalAlpha = alpha * 0.3;
      context.fillStyle = color;
      context.fillRect(px + 3, py + 3, size - 6, size - 6);
      context.globalAlpha = strokeAlpha;
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(px + 3, py + 3, size - 6, size - 6);
      context.shadowBlur = 0;
      context.shadowColor = 'transparent';
      context.globalAlpha = 1;
    },
  },
  pastel: {
    label: 'Pastel',
    colors: [null, '#a8e6ef', '#fff1a8', '#dcb8ec', '#bde5bf', '#f6b8b8', '#c6dcf7', '#ffd6a5', '#d4d4dc'],
    drawBlock(context, x, y, color, size, alpha) {
      const px = x * size + 1.5, py = y * size + 1.5, s = size - 3;
      const r = size * 0.25;
      context.globalAlpha = alpha;
      roundedRectPath(context, px, py, s, s, r);
      context.fillStyle = color;
      context.fill();
      context.strokeStyle = 'rgba(0,0,0,0.12)';
      context.lineWidth = 1;
      context.stroke();
      // brillo suave
      roundedRectPath(context, px + s * 0.2, py + s * 0.15, s * 0.6, s * 0.2, s * 0.1);
      context.fillStyle = 'rgba(255,255,255,0.45)';
      context.fill();
      context.globalAlpha = 1;
    },
  },
  pixel: {
    label: 'Pixel art',
    colors: COLORS,
    drawBlock(context, x, y, color, size, alpha) {
      const px = x * size, py = y * size;
      const u = Math.max(2, Math.round(size / 10)); // tamaño del "píxel" (3px a 30px)
      context.globalAlpha = alpha;
      context.fillStyle = color;
      context.fillRect(px, py, size, size);
      // textura de tramado determinista
      context.fillStyle = 'rgba(0,0,0,0.13)';
      for (let i = u; i < size - u; i += u)
        for (let j = u; j < size - u; j += u)
          if (((i + j) / u) % 2 === 0) context.fillRect(px + i, py + j, u, u);
      // bisel: luz arriba-izquierda, sombra abajo-derecha
      context.fillStyle = 'rgba(255,255,255,0.4)';
      context.fillRect(px, py, size, u);
      context.fillRect(px, py, u, size);
      context.fillStyle = 'rgba(0,0,0,0.35)';
      context.fillRect(px, py + size - u, size, u);
      context.fillRect(px + size - u, py, u, size);
      context.globalAlpha = 1;
    },
  },
};

const skinSelect = document.getElementById('skin-select');
let activeSkin = SKINS.retro;

function applySkin(id) {
  if (!Object.prototype.hasOwnProperty.call(SKINS, id)) id = 'retro';
  activeSkin = SKINS[id];
  for (const key of Object.keys(SKINS)) document.body.classList.toggle(`skin-${key}`, key === id);
  skinSelect.value = id;
  // Redibujar al instante (también en pausa o game over)
  if (current) draw();
  else { ctx.clearRect(0, 0, canvas.width, canvas.height); drawGrid(); } // pantalla de inicio
  if (next) drawNext();
}

applySkin(localStorage.getItem('tetris-skin'));

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  localStorage.setItem('tetris-skin', skinSelect.value);
  skinSelect.blur();
});

// ---- Menú de pausa ----
const START_LEVEL_KEY = 'tetris-start-level';
const MIN_START_LEVEL = 1;
const MAX_START_LEVEL = 10;
const RESUME_GUARD_MS = 150;

const pauseMenu = document.getElementById('pause-menu');
const pauseResumeBtn = document.getElementById('pause-resume');
const pauseRestartBtn = document.getElementById('pause-restart');
const pauseControlsBtn = document.getElementById('pause-controls-btn');
const pauseControlsList = document.getElementById('pause-controls');
const startLevelRow = document.getElementById('start-level-row');
const startLevelValue = document.getElementById('start-level-value');
const startLevelDec = document.getElementById('start-level-dec');
const startLevelInc = document.getElementById('start-level-inc');

// startLevel es la preferencia (persistida); initialLevel es el nivel con el
// que empezó la partida en curso y no cambia hasta el siguiente init().
let startLevel = loadStartLevel();
let initialLevel = startLevel;
// Tras reanudar se ignoran las teclas de juego durante RESUME_GUARD_MS, y las
// auto-repeticiones de las teclas que ya estaban pulsadas al reanudar hasta
// que se sueltan, para que una tecla mantenida no mueva la pieza.
let resumeGuardUntil = 0;
const heldKeys = new Set();
const guardedKeys = new Set();

function loadStartLevel() {
  const n = parseInt(localStorage.getItem(START_LEVEL_KEY), 10);
  return Number.isInteger(n) && n >= MIN_START_LEVEL && n <= MAX_START_LEVEL ? n : MIN_START_LEVEL;
}

function setStartLevel(n) {
  startLevel = Math.min(MAX_START_LEVEL, Math.max(MIN_START_LEVEL, n));
  localStorage.setItem(START_LEVEL_KEY, String(startLevel));
  renderStartLevel();
}

function renderStartLevel() {
  startLevelValue.textContent = startLevel;
  startLevelDec.disabled = startLevel <= MIN_START_LEVEL;
  startLevelInc.disabled = startLevel >= MAX_START_LEVEL;
}

function armResumeGuard() {
  resumeGuardUntil = performance.now() + RESUME_GUARD_MS;
  guardedKeys.clear();
  heldKeys.forEach(code => guardedKeys.add(code));
}

function isInputGuarded(e) {
  if (performance.now() < resumeGuardUntil) return true;
  if (!guardedKeys.has(e.code)) return false;
  // Una pulsación nueva (no auto-repetición) significa que la tecla se soltó.
  if (!e.repeat) { guardedKeys.delete(e.code); return false; }
  return true;
}

function showPauseMenu() {
  pauseControlsList.classList.add('hidden');
  pauseControlsBtn.setAttribute('aria-expanded', 'false');
  renderStartLevel();
  pauseMenu.classList.remove('hidden');
  pauseResumeBtn.focus();
}

function hidePauseMenu() {
  if (pauseMenu.contains(document.activeElement)) document.activeElement.blur();
  pauseMenu.classList.add('hidden');
}

function togglePause() {
  if (gameOver) return;
  if (paused) resumeGame();
  else pauseGame();
}

function pauseGame() {
  if (paused || gameOver) return;
  paused = true;
  cancelAnimationFrame(animId);
  showPauseMenu();
}

function resumeGame() {
  if (!paused) return;
  paused = false;
  hidePauseMenu();
  // dropAccum se conserva (no se reinicia) para que pausar repetidamente no
  // impida que la pieza caiga; basta con descontar el tiempo en pausa.
  lastTime = performance.now();
  armResumeGuard();
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

function restartFromMenu() {
  init();
  armResumeGuard();
}

function handlePauseMenuKey(e) {
  const items = [...pauseMenu.querySelectorAll('.pause-item')];
  const idx = items.indexOf(document.activeElement);
  switch (e.code) {
    case 'ArrowDown':
    case 'ArrowUp': {
      e.preventDefault();
      const step = e.code === 'ArrowDown' ? 1 : -1;
      const nextIdx = idx === -1 ? 0 : (idx + step + items.length) % items.length;
      items[nextIdx].focus();
      break;
    }
    case 'Tab': {
      // Mantener el foco dentro del menú (diálogo modal).
      e.preventDefault();
      const step = e.shiftKey ? -1 : 1;
      const nextIdx = idx === -1 ? 0 : (idx + step + items.length) % items.length;
      items[nextIdx].focus();
      break;
    }
    case 'ArrowLeft':
    case 'ArrowRight':
      if (startLevelRow.contains(document.activeElement)) {
        e.preventDefault();
        setStartLevel(startLevel + (e.code === 'ArrowRight' ? 1 : -1));
      }
      break;
  }
}

document.addEventListener('keydown', e => heldKeys.add(e.code), true);
document.addEventListener('keyup', e => {
  heldKeys.delete(e.code);
  guardedKeys.delete(e.code);
}, true);
window.addEventListener('blur', () => heldKeys.clear());

pauseResumeBtn.addEventListener('click', resumeGame);
pauseRestartBtn.addEventListener('click', restartFromMenu);
pauseControlsBtn.addEventListener('click', () => {
  const hidden = pauseControlsList.classList.toggle('hidden');
  pauseControlsBtn.setAttribute('aria-expanded', String(!hidden));
});
startLevelDec.addEventListener('click', () => { setStartLevel(startLevel - 1); startLevelRow.focus(); });
startLevelInc.addEventListener('click', () => { setStartLevel(startLevel + 1); startLevelRow.focus(); });

// ---- Tabla de récords (localStorage) ----
const RECORDS_KEY = 'tetris-records';
const PLAYER_NAME_KEY = 'tetris-player-name';
const MAX_RECORDS = 5;
const MAX_NAME_LENGTH = 12;

const startScreen = document.getElementById('start-screen');
const playBtn = document.getElementById('play-btn');
const startRecordsBody = document.getElementById('start-records-body');
const startRecordsStats = document.getElementById('start-records-stats');
const gameoverRecordsEl = document.getElementById('gameover-records');
const gameoverRecordsBody = document.getElementById('gameover-records-body');
const gameoverRecordsStats = document.getElementById('gameover-records-stats');
const recordsMessage = document.getElementById('records-message');
const nameForm = document.getElementById('name-form');
const playerNameInput = document.getElementById('player-name');

function defaultRecords() {
  return { top: [], bestCombo: 0, maxLines: 0 };
}

// Recorta por code points para no partir emojis (maxlength cuenta unidades UTF-16)
function clampName(name) {
  return Array.from(name).slice(0, MAX_NAME_LENGTH).join('');
}

function toCount(v) {
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function loadRecords() {
  let data;
  try {
    data = JSON.parse(localStorage.getItem(RECORDS_KEY));
  } catch {
    return defaultRecords();
  }
  if (!data || typeof data !== 'object') return defaultRecords();
  const top = (Array.isArray(data.top) ? data.top : [])
    .filter(r => r && typeof r === 'object' && typeof r.name === 'string' && Number.isFinite(r.score))
    .map(r => ({
      name: clampName(r.name),
      score: toCount(r.score),
      lines: toCount(r.lines),
      combo: toCount(r.combo),
      date: typeof r.date === 'string' ? r.date : '',
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RECORDS);
  return { top, bestCombo: toCount(data.bestCombo), maxLines: toCount(data.maxLines) };
}

function saveRecords(records) {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch {
    // localStorage no disponible (modo privado, file://...): se ignora
  }
}

function qualifiesForTop(records, value) {
  if (value <= 0) return false;
  return records.top.length < MAX_RECORDS || value > records.top[records.top.length - 1].score;
}

// Inserta el récord manteniendo el orden; en empate, el más antiguo queda arriba.
function insertRecord(records, entry) {
  let idx = records.top.findIndex(r => entry.score > r.score);
  if (idx === -1) idx = records.top.length;
  records.top.splice(idx, 0, entry);
  records.top = records.top.slice(0, MAX_RECORDS);
  return idx < MAX_RECORDS ? idx : -1;
}

function renderRecordsTable(tbody, records, highlightIdx = -1) {
  tbody.replaceChildren();
  if (!records.top.length) {
    const tr = document.createElement('tr');
    tr.className = 'records-empty';
    const td = document.createElement('td');
    td.colSpan = 5;
    td.textContent = 'Sin récords todavía';
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }
  records.top.forEach((r, i) => {
    const tr = document.createElement('tr');
    if (i === highlightIdx) tr.classList.add('highlight');
    [i + 1, r.name, r.score.toLocaleString(), r.lines, r.combo].forEach(value => {
      const td = document.createElement('td');
      td.textContent = value; // textContent: el nombre nunca se interpreta como HTML
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

function renderRecordsStats(el, records) {
  el.textContent = `Mejor combo: ${records.bestCombo} · Líneas máximas: ${records.maxLines}`;
}

function renderStartScreen() {
  const records = loadRecords();
  renderRecordsTable(startRecordsBody, records);
  renderRecordsStats(startRecordsStats, records);
}

function showStartScreen() {
  startScreenVisible = true;
  renderStartScreen();
  startScreen.classList.remove('hidden');
}

function hideStartScreen() {
  startScreenVisible = false;
  startScreen.classList.add('hidden');
}

function isTypingTarget(target) {
  return !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
}

// Llamada desde endGame(): actualiza mejor combo / líneas máximas y
// pide el nombre si la puntuación entra en el top 5.
function showGameOverRecords() {
  const records = loadRecords();
  records.bestCombo = Math.max(records.bestCombo, maxCombo);
  records.maxLines = Math.max(records.maxLines, lines);
  saveRecords(records);

  if (qualifiesForTop(records, score)) {
    pendingRecord = { score, lines, combo: maxCombo };
    const position = records.top.filter(r => r.score >= score).length + 1;
    recordsMessage.textContent = position === 1
      ? '¡Nuevo récord! Escribe tu nombre'
      : `¡Entraste al top ${MAX_RECORDS}! (puesto ${position})`;
    nameForm.classList.remove('hidden');
    playerNameInput.value = readPlayerName();
  } else {
    pendingRecord = null;
    recordsMessage.textContent = '';
    nameForm.classList.add('hidden');
  }

  renderRecordsTable(gameoverRecordsBody, records);
  renderRecordsStats(gameoverRecordsStats, records);
  gameoverRecordsEl.classList.remove('hidden');
  if (pendingRecord) playerNameInput.focus();
}

function readPlayerName() {
  try {
    return localStorage.getItem(PLAYER_NAME_KEY) || '';
  } catch {
    return '';
  }
}

function savePendingRecord() {
  if (!pendingRecord) return;
  const name = clampName(playerNameInput.value.trim()) || 'Anónimo';
  try {
    localStorage.setItem(PLAYER_NAME_KEY, name);
  } catch {
    // ignorar
  }
  const records = loadRecords();
  const idx = insertRecord(records, { name, ...pendingRecord, date: new Date().toISOString() });
  saveRecords(records);
  pendingRecord = null;
  recordSavedThisGame = true;

  nameForm.classList.add('hidden');
  playerNameInput.blur();
  recordsMessage.textContent = idx === 0
    ? '¡Nuevo récord!'
    : idx > 0 ? `¡Entraste al top ${MAX_RECORDS}! (puesto ${idx + 1})` : '';
  renderRecordsTable(gameoverRecordsBody, records, idx);
  renderRecordsStats(gameoverRecordsStats, records);
}

function resetRecords() {
  if (!confirm('¿Seguro que quieres borrar todos los récords? Esta acción no se puede deshacer.')) return;
  try {
    localStorage.removeItem(RECORDS_KEY);
  } catch {
    // ignorar
  }
  const records = defaultRecords();
  renderRecordsTable(startRecordsBody, records);
  renderRecordsStats(startRecordsStats, records);
  if (gameOver && !gameoverRecordsEl.classList.contains('hidden')) {
    if (!recordSavedThisGame) {
      // La partida recién terminada vuelve a evaluarse contra la tabla vacía
      showGameOverRecords();
      return;
    }
    // Conservar las estadísticas de la partida recién terminada
    records.bestCombo = maxCombo;
    records.maxLines = lines;
    saveRecords(records);
    recordsMessage.textContent = '';
  }
  renderRecordsTable(gameoverRecordsBody, records);
  renderRecordsStats(gameoverRecordsStats, records);
}

// Si se cierra o recarga la página con el nombre a medio escribir, guardar igualmente
window.addEventListener('pagehide', savePendingRecord);

// Al mantener pulsado Espacio hasta el game over, las repeticiones no deben escribir en el nombre
playerNameInput.addEventListener('keydown', e => {
  if (e.repeat && e.code === 'Space') e.preventDefault();
});

// Redibujar la cuadrícula vacía al cambiar de tema en la pantalla de inicio
themeToggle.addEventListener('click', () => {
  if (startScreenVisible) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawGrid();
  }
});

nameForm.addEventListener('submit', e => {
  e.preventDefault(); // Enter en el input también envía el formulario
  savePendingRecord();
});

document.querySelectorAll('[data-reset-records]').forEach(btn => {
  btn.addEventListener('click', () => {
    resetRecords();
    btn.blur();
  });
});

playBtn.addEventListener('click', () => {
  playBtn.blur(); // evita que Espacio vuelva a pulsar el botón durante la partida
  init();
});

// Arranque: tablero vacío detrás de la pantalla de inicio, sin bucle de gravedad
board = createBoard();
drawGrid();
showStartScreen();

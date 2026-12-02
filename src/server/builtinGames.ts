import type { GameCategory } from '../types';

export interface BuiltinGameRecord {
  id: string;
  title: string;
  slug: string;
  category: GameCategory;
  description: string;
  controls: string;
  accentColor: string;
  artVariant: 'prism' | 'grid' | 'mines' | 'orbit' | 'bricks' | 'hexa' | 'custom';
  coverUrl?: string;
  playUrl?: string;
  author?: string;
  featured?: boolean;
  sizeBytes?: number;
  html: string;
}

const PRISM_DRIFT_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Prism Drift</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:100%;height:100%;background:#0b1120;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;overflow:hidden;user-select:none}
  #wrap{position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center}
  canvas{display:block;width:100%;height:100%;background:#0b1120}
  .hud{position:absolute;top:16px;left:20px;right:20px;display:flex;justify-content:space-between;align-items:center;pointer-events:none}
  .stat{background:rgba(15,23,42,.75);border:1px solid rgba(148,163,184,.22);padding:8px 14px;border-radius:10px;font-variant-numeric:tabular-nums}
  .stat small{display:block;font-size:11px;color:#94a3b8;letter-spacing:.04em}
  .stat strong{font-size:20px;font-weight:700;color:#f8fafc}
  .overlay{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(11,17,32,.78)}
  .card{width:min(380px,90vw);background:#111c33;border:1px solid #263552;border-radius:14px;padding:28px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.45)}
  h1{font-size:28px;margin-bottom:8px;letter-spacing:-.02em}
  p{font-size:14px;color:#94a3b8;line-height:1.5;margin-bottom:20px}
  button{background:#3b82f6;color:#fff;border:none;border-radius:8px;padding:12px 24px;font-size:15px;font-weight:600;cursor:pointer;width:100%;transition:background .15s}
  button:hover{background:#2563eb}
  .hint{margin-top:14px;font-size:12px;color:#64748b}
  .hidden{display:none!important}
</style>
</head>
<body>
<div id="wrap">
  <canvas id="c"></canvas>
  <div class="hud">
    <div class="stat"><small>SCORE</small><strong id="sc">0</strong></div>
    <div class="stat"><small>BEST</small><strong id="bs">0</strong></div>
  </div>
  <div class="overlay" id="ov">
    <div class="card">
      <h1 id="ovTitle">Prism Drift</h1>
      <p id="ovDesc">Steer through oncoming barrier gates and collect energy shards. Speed increases every sector.</p>
      <button id="startBtn">Start Run</button>
      <div class="hint">Move: Arrow Keys / A D / Mouse · Pause: Esc</div>
    </div>
  </div>
</div>
<script>
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const scEl = document.getElementById('sc');
const bsEl = document.getElementById('bs');
const ov = document.getElementById('ov');
const ovTitle = document.getElementById('ovTitle');
const ovDesc = document.getElementById('ovDesc');
const startBtn = document.getElementById('startBtn');

let W = 800, H = 600;
function resize(){
  W = canvas.width = canvas.clientWidth * devicePixelRatio;
  H = canvas.height = canvas.clientHeight * devicePixelRatio;
}
window.addEventListener('resize', resize);
resize();

let best = Number(localStorage.getItem('kestrel_prism_best') || 0);
bsEl.textContent = best;

let state = 'title';
let player = { x: 0.5, y: 0.8, vx: 0, r: 16 };
let keys = {};
let pointerX = null;
let obstacles = [];
let shards = [];
let particles = [];
let score = 0;
let speed = 260;
let spawnTimer = 0;
let grace = 1.6;
let last = performance.now();

function beep(freq, dur){
  try {
    const a = new (window.AudioContext || window.webkitAudioContext)();
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.08, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
    o.connect(g); g.connect(a.destination);
    o.start(); o.stop(a.currentTime + dur);
  } catch {}
}

function reset(){
  player = { x: W * 0.5, y: H * 0.82, vx: 0, r: Math.max(12, Math.min(W, H) * 0.022) };
  obstacles = [];
  shards = [];
  particles = [];
  score = 0;
  speed = H * 0.34;
  spawnTimer = 0.7;
  grace = 1.5;
  scEl.textContent = '0';
}

function start(){
  reset();
  state = 'playing';
  ov.classList.add('hidden');
  beep(520, 0.09);
}

function gameOver(){
  state = 'gameover';
  if (Math.floor(score) > best) {
    best = Math.floor(score);
    localStorage.setItem('kestrel_prism_best', best);
    bsEl.textContent = best;
  }
  ovTitle.textContent = 'Run Complete';
  ovDesc.textContent = 'Final Score: ' + Math.floor(score) + ' · Best: ' + best;
  startBtn.textContent = 'Play Again';
  ov.classList.remove('hidden');
  beep(170, 0.25);
}

startBtn.onclick = start;
window.addEventListener('keydown', e => {
  keys[e.key.toLowerCase()] = true;
  if (e.key === 'Escape' && state === 'playing') {
    state = 'paused';
    ovTitle.textContent = 'Paused';
    ovDesc.textContent = 'Current Score: ' + Math.floor(score);
    startBtn.textContent = 'Resume';
    ov.classList.remove('hidden');
  } else if (e.key === 'Escape' && state === 'paused') {
    state = 'playing';
    ov.classList.add('hidden');
  } else if ((e.key === 'Enter' || e.key === ' ') && state !== 'playing') {
    e.preventDefault();
    if (state === 'paused') { state = 'playing'; ov.classList.add('hidden'); }
    else start();
  }
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('pointermove', e => {
  const rect = canvas.getBoundingClientRect();
  pointerX = (e.clientX - rect.left) * devicePixelRatio;
});
canvas.addEventListener('pointerleave', () => { pointerX = null; });

function spawnRow(){
  const gapW = Math.max(player.r * 5.2, W * 0.22);
  const gapX = Math.random() * (W - gapW - 40) + 20;
  const h = Math.max(18, H * 0.032);
  obstacles.push({ y: -h, h, gapX, gapW, passed: false });
  if (Math.random() < 0.7) {
    shards.push({ x: gapX + gapW * (0.2 + Math.random() * 0.6), y: -h - 60, r: player.r * 0.65 });
  }
}

function loop(now){
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  ctx.fillStyle = '#0b1120';
  ctx.fillRect(0, 0, W, H);

  // Subtle vertical lanes
  ctx.strokeStyle = 'rgba(148,163,184,0.07)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    const x = (W / 6) * i;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }

  if (state === 'playing') {
    grace = Math.max(0, grace - dt);
    const moveSpeed = W * 0.85;
    let dir = 0;
    if (keys['arrowleft'] || keys['a']) dir -= 1;
    if (keys['arrowright'] || keys['d']) dir += 1;
    if (dir !== 0) {
      pointerX = null;
      player.vx = dir * moveSpeed;
      player.x += player.vx * dt;
    } else if (pointerX !== null) {
      player.x += (pointerX - player.x) * Math.min(1, dt * 14);
    }
    player.x = Math.max(player.r + 8, Math.min(W - player.r - 8, player.x));

    speed += dt * 7;
    score += dt * 15;
    scEl.textContent = Math.floor(score);

    spawnTimer -= dt;
    if (spawnTimer <= 0 && grace <= 0) {
      spawnRow();
      spawnTimer = Math.max(0.58, 1.35 - (speed / (H * 1.1)));
    }

    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      o.y += speed * dt;
      if (!o.passed && o.y > player.y) { o.passed = true; score += 10; }
      // Collision check against left & right segments
      if (player.y + player.r * 0.78 > o.y && player.y - player.r * 0.78 < o.y + o.h) {
        if (player.x - player.r * 0.78 < o.gapX || player.x + player.r * 0.78 > o.gapX + o.gapW) {
          gameOver();
        }
      }
      if (o.y > H + 40) obstacles.splice(i, 1);
    }

    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i];
      s.y += speed * dt;
      const dx = s.x - player.x, dy = s.y - player.y;
      if (dx * dx + dy * dy < (s.r + player.r) * (s.r + player.r)) {
        score += 35;
        beep(740, 0.08);
        for (let p = 0; p < 8; p++) {
          particles.push({ x: s.x, y: s.y, vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.5) * 260, life: 0.4 });
        }
        shards.splice(i, 1);
      } else if (s.y > H + 30) {
        shards.splice(i, 1);
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  // Draw obstacles
  for (const o of obstacles) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, o.y, o.gapX, o.h);
    ctx.fillRect(o.gapX + o.gapW, o.y, W - (o.gapX + o.gapW), o.h);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(o.gapX - 4, o.y, 4, o.h);
    ctx.fillRect(o.gapX + o.gapW, o.y, 4, o.h);
  }

  // Draw shards
  for (const s of shards) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(now * 0.004);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(-s.r, -s.r, s.r * 2, s.r * 2);
    ctx.restore();
  }

  // Draw particles
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life * 2.5);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
  }
  ctx.globalAlpha = 1;

  // Draw player prism
  if (state !== 'title') {
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.moveTo(player.x, player.y - player.r);
    ctx.lineTo(player.x + player.r * 0.9, player.y + player.r * 0.85);
    ctx.lineTo(player.x - player.r * 0.9, player.y + player.r * 0.85);
    ctx.closePath();
    ctx.fill();
  }

  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
</script>
</body>
</html>`;

const GAME_2048_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>2048 Classic</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:100%;height:100%;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:flex;align-items:center;justify-content:center}
  .app{width:min(420px,94vw);padding:16px}
  .top{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}
  h1{font-size:32px;font-weight:800;letter-spacing:-.03em}
  .scores{display:flex;gap:8px}
  .box{background:#e2e8f0;padding:6px 12px;border-radius:8px;text-align:center;font-variant-numeric:tabular-nums}
  .box small{display:block;font-size:10px;font-weight:700;color:#475569}
  .box strong{font-size:18px}
  .bar{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;gap:8px}
  .bar p{font-size:13px;color:#475569}
  button{background:#0f172a;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-size:13px;font-weight:600;cursor:pointer}
  button:hover{background:#1e293b}
  .board{background:#cbd5e1;padding:10px;border-radius:12px;display:grid;grid-template-columns:repeat(4,1fr);gap:10px;position:relative;aspect-ratio:1/1}
  .cell{background:#e2e8f0;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:800;font-variant-numeric:tabular-nums;transition:transform .1s}
  .msg{position:absolute;inset:0;background:rgba(248,250,252,.88);border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:20px}
  .hidden{display:none!important}
</style>
</head>
<body>
<div class="app">
  <div class="top">
    <h1>2048</h1>
    <div class="scores">
      <div class="box"><small>SCORE</small><strong id="sc">0</strong></div>
      <div class="box"><small>BEST</small><strong id="bs">0</strong></div>
    </div>
  </div>
  <div class="bar">
    <p>Combine matching tiles with Arrow keys or WASD.</p>
    <button id="newBtn">New Game</button>
  </div>
  <div class="board" id="board">
    <div class="msg hidden" id="msg"><h2 id="msgTitle">Game Over</h2><button id="retryBtn">Try Again</button></div>
  </div>
</div>
<script>
const COLORS = {
  0:['#e2e8f0','#0f172a'],2:['#f8fafc','#0f172a'],4:['#dbeafe','#1e3a8a'],
  8:['#fed7aa','#9a3412'],16:['#fdba74','#7c2d12'],32:['#fca5a5','#7f1d1d'],
  64:['#ef4444','#ffffff'],128:['#fde047','#713f12'],256:['#facc15','#713f12'],
  512:['#10b981','#ffffff'],1024:['#0ea5e9','#ffffff'],2048:['#2563eb','#ffffff']
};
let grid = [], score = 0, best = Number(localStorage.getItem('kestrel_2048_best') || 0);
const board = document.getElementById('board');
const scEl = document.getElementById('sc');
const bsEl = document.getElementById('bs');
const msg = document.getElementById('msg');
const msgTitle = document.getElementById('msgTitle');
bsEl.textContent = best;

function init(){
  grid = Array.from({length:4},()=>[0,0,0,0]);
  score = 0;
  msg.classList.add('hidden');
  addTile(); addTile();
  render();
}
function addTile(){
  const empty = [];
  for(let r=0;r<4;r++) for(let c=0;c<4;c++) if(grid[r][c]===0) empty.push([r,c]);
  if(!empty.length) return;
  const [r,c] = empty[Math.floor(Math.random()*empty.length)];
  grid[r][c] = Math.random()<0.9?2:4;
}
function slide(row){
  const arr = row.filter(v=>v!==0);
  for(let i=0;i<arr.length-1;i++){
    if(arr[i]===arr[i+1]){ arr[i]*=2; score+=arr[i]; arr[i+1]=0; }
  }
  const res = arr.filter(v=>v!==0);
  while(res.length<4) res.push(0);
  return res;
}
function move(dir){
  const prev = JSON.stringify(grid);
  if(dir==='left') for(let r=0;r<4;r++) grid[r]=slide(grid[r]);
  if(dir==='right') for(let r=0;r<4;r++) grid[r]=slide([...grid[r]].reverse()).reverse();
  if(dir==='up'){
    for(let c=0;c<4;c++){
      const col = slide([grid[0][c],grid[1][c],grid[2][c],grid[3][c]]);
      for(let r=0;r<4;r++) grid[r][c]=col[r];
    }
  }
  if(dir==='down'){
    for(let c=0;c<4;c++){
      const col = slide([grid[3][c],grid[2][c],grid[1][c],grid[0][c]]).reverse();
      for(let r=0;r<4;r++) grid[r][c]=col[r];
    }
  }
  if(JSON.stringify(grid)!==prev){
    addTile();
    if(score>best){ best=score; localStorage.setItem('kestrel_2048_best',best); bsEl.textContent=best; }
    render();
    if(isGameOver()){ msgTitle.textContent='No Moves Left'; msg.classList.remove('hidden'); }
  }
}
function isGameOver(){
  for(let r=0;r<4;r++) for(let c=0;c<4;c++){
    if(grid[r][c]===0) return false;
    if(r<3 && grid[r][c]===grid[r+1][c]) return false;
    if(c<3 && grid[r][c]===grid[r][c+1]) return false;
  }
  return true;
}
function render(){
  scEl.textContent = score;
  Array.from(board.querySelectorAll('.cell')).forEach(el=>el.remove());
  for(let r=0;r<4;r++) for(let c=0;c<4;c++){
    const v = grid[r][c];
    const d = document.createElement('div');
    d.className = 'cell';
    const [bg,fg] = COLORS[v] || ['#0f172a','#ffffff'];
    d.style.background = bg;
    d.style.color = fg;
    if(v>=1024) d.style.fontSize = '20px';
    d.textContent = v || '';
    board.insertBefore(d, msg);
  }
}
document.getElementById('newBtn').onclick = init;
document.getElementById('retryBtn').onclick = init;
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if(['arrowleft','a'].includes(k)){ e.preventDefault(); move('left'); }
  if(['arrowright','d'].includes(k)){ e.preventDefault(); move('right'); }
  if(['arrowup','w'].includes(k)){ e.preventDefault(); move('up'); }
  if(['arrowdown','s'].includes(k)){ e.preventDefault(); move('down'); }
});
let sx=0,sy=0;
board.addEventListener('touchstart',e=>{sx=e.touches[0].clientX;sy=e.touches[0].clientY;},{passive:true});
board.addEventListener('touchend',e=>{
  const dx=e.changedTouches[0].clientX-sx, dy=e.changedTouches[0].clientY-sy;
  if(Math.max(Math.abs(dx),Math.abs(dy))<24) return;
  if(Math.abs(dx)>Math.abs(dy)) move(dx>0?'right':'left'); else move(dy>0?'down':'up');
});
init();
</script>
</body>
</html>`;

const VOID_MINES_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Void Mines</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:100%;height:100%;background:#0f172a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:flex;align-items:center;justify-content:center}
  .wrap{display:flex;flex-direction:column;align-items:center;gap:14px;padding:16px}
  .bar{width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;background:#1e293b;border:1px solid #334155;padding:10px 14px;border-radius:10px;font-variant-numeric:tabular-nums}
  .controls{display:flex;gap:8px}
  button,select{background:#334155;color:#f8fafc;border:1px solid #475569;border-radius:6px;padding:6px 10px;font-size:13px;font-weight:600;cursor:pointer}
  button.primary{background:#2563eb;border-color:#2563eb}
  .grid{display:grid;gap:3px;background:#1e293b;padding:8px;border-radius:10px;border:1px solid #334155}
  .tile{width:32px;height:32px;border:none;border-radius:5px;background:#334155;color:#f8fafc;font-weight:700;font-size:14px;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}
  .tile:hover{background:#475569}
  .tile.open{background:#0f172a;cursor:default}
  .tile.mine{background:#dc2626}
  .tile.flag{background:#b45309}
  .status{font-size:13px;color:#94a3b8}
</style>
</head>
<body>
<div class="wrap">
  <div class="bar">
    <div><strong>Void Mines</strong> · <span id="minesLeft">10</span> mines · <span id="timer">0</span>s</div>
    <div class="controls">
      <select id="diff"><option value="9,9,10">9×9</option><option value="12,12,22">12×12</option></select>
      <button id="flagMode">Flag: Off</button>
      <button id="resetBtn" class="primary">Reset</button>
    </div>
  </div>
  <div class="grid" id="grid"></div>
  <div class="status" id="status">Left-click to reveal · Right-click (or toggle Flag) to mark mines</div>
</div>
<script>
const NUM_COLORS = ['','#60a5fa','#34d399','#f87171','#a78bfa','#fbbf24','#2dd4bf','#f472b6','#e2e8f0'];
let rows=9,cols=9,mines=10,board=[],firstClick=true,over=false,flagMode=false,sec=0,iv=null;
const gridEl = document.getElementById('grid');
const minesLeftEl = document.getElementById('minesLeft');
const timerEl = document.getElementById('timer');
const statusEl = document.getElementById('status');
const flagBtn = document.getElementById('flagMode');

function init(){
  clearInterval(iv); iv=null; sec=0; timerEl.textContent='0';
  const parts = document.getElementById('diff').value.split(',').map(Number);
  rows=parts[0]; cols=parts[1]; mines=parts[2];
  firstClick=true; over=false;
  board = Array.from({length:rows},()=>Array.from({length:cols},()=>({m:false,o:false,f:false,n:0})));
  minesLeftEl.textContent = mines;
  statusEl.textContent = 'Left-click to reveal · Right-click to flag';
  gridEl.style.gridTemplateColumns = 'repeat('+cols+',32px)';
  render();
}
function placeMines(sr,sc){
  let placed=0;
  while(placed<mines){
    const r=Math.floor(Math.random()*rows), c=Math.floor(Math.random()*cols);
    if(board[r][c].m || (Math.abs(r-sr)<=1 && Math.abs(c-sc)<=1)) continue;
    board[r][c].m=true; placed++;
  }
  for(let r=0;r<rows;r++) for(let c=0;c<cols;c++){
    if(board[r][c].m) continue;
    let n=0;
    for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++){
      const nr=r+dr,nc=c+dc;
      if(nr>=0&&nr<rows&&nc>=0&&nc<cols&&board[nr][nc].m) n++;
    }
    board[r][c].n=n;
  }
}
function reveal(r,c){
  if(over || board[r][c].o || board[r][c].f) return;
  if(firstClick){
    firstClick=false; placeMines(r,c);
    iv=setInterval(()=>{sec++;timerEl.textContent=sec;},1000);
  }
  const cell=board[r][c]; cell.o=true;
  if(cell.m){
    over=true; clearInterval(iv);
    for(let i=0;i<rows;i++) for(let j=0;j<cols;j++) if(board[i][j].m) board[i][j].o=true;
    statusEl.textContent='Detonated! Click Reset to try again.';
    render(); return;
  }
  if(cell.n===0){
    for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++){
      const nr=r+dr,nc=c+dc;
      if(nr>=0&&nr<rows&&nc>=0&&nc<cols&&!board[nr][nc].o) reveal(nr,nc);
    }
  }
  checkWin(); render();
}
function checkWin(){
  let closed=0;
  for(let r=0;r<rows;r++) for(let c=0;c<cols;c++) if(!board[r][c].o) closed++;
  if(closed===mines){
    over=true; clearInterval(iv);
    statusEl.textContent='Sector cleared in '+sec+'s!';
  }
}
function toggleFlag(r,c){
  if(over||board[r][c].o) return;
  board[r][c].f=!board[r][c].f;
  let flags=0;
  for(let i=0;i<rows;i++) for(let j=0;j<cols;j++) if(board[i][j].f) flags++;
  minesLeftEl.textContent = mines - flags;
  render();
}
function render(){
  gridEl.innerHTML='';
  for(let r=0;r<rows;r++) for(let c=0;c<cols;c++){
    const cell=board[r][c];
    const b=document.createElement('button');
    b.className='tile'+(cell.o?(cell.m?' open mine':' open'):cell.f?' flag':'');
    if(cell.o && !cell.m && cell.n>0){ b.textContent=cell.n; b.style.color=NUM_COLORS[cell.n]; }
    else if(cell.o && cell.m) b.textContent='*';
    else if(cell.f) b.textContent='F';
    b.onclick=()=>flagMode?toggleFlag(r,c):reveal(r,c);
    b.oncontextmenu=e=>{e.preventDefault();toggleFlag(r,c);};
    gridEl.appendChild(b);
  }
}
flagBtn.onclick=()=>{flagMode=!flagMode; flagBtn.textContent='Flag: '+(flagMode?'On':'Off');};
document.getElementById('resetBtn').onclick=init;
document.getElementById('diff').onchange=init;
init();
</script>
</body>
</html>`;

const ORBIT_SNAKE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Orbit Snake</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:100%;height:100%;background:#09090b;color:#fafafa;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px}
  .top{width:min(480px,92vw);display:flex;justify-content:space-between;align-items:center;font-variant-numeric:tabular-nums}
  .top strong{font-size:20px}
  button{background:#10b981;color:#052e16;border:none;border-radius:8px;padding:8px 16px;font-weight:700;cursor:pointer}
  canvas{width:min(480px,92vw);height:min(480px,92vw);background:#18181b;border:1px solid #27272a;border-radius:12px}
  p{font-size:12px;color:#a1a1aa}
</style>
</head>
<body>
<div class="top">
  <div><strong>Orbit Snake</strong> · Score: <span id="sc">0</span> · Best: <span id="bs">0</span></div>
  <button id="btn">Restart</button>
</div>
<canvas id="c" width="480" height="480"></canvas>
<p>Controls: Arrow keys or WASD · Space to Pause</p>
<script>
const c=document.getElementById('c'), ctx=c.getContext('2d');
const scEl=document.getElementById('sc'), bsEl=document.getElementById('bs');
const G=24, S=c.width/G;
let snake,dir,nextDir,food,score,best=Number(localStorage.getItem('kestrel_snake_best')||0),paused=false,dead=false,acc=0,last=performance.now();
bsEl.textContent=best;

function init(){
  snake=[{x:12,y:12},{x:11,y:12},{x:10,y:12}];
  dir={x:1,y:0}; nextDir={x:1,y:0};
  score=0; paused=false; dead=false;
  scEl.textContent=0;
  spawnFood();
}
function spawnFood(){
  do { food={x:Math.floor(Math.random()*G),y:Math.floor(Math.random()*G)}; }
  while(snake.some(s=>s.x===food.x&&s.y===food.y));
}
function step(){
  if(paused||dead) return;
  dir=nextDir;
  const head={x:snake[0].x+dir.x,y:snake[0].y+dir.y};
  if(head.x<0||head.x>=G||head.y<0||head.y>=G||snake.some(s=>s.x===head.x&&s.y===head.y)){
    dead=true;
    if(score>best){best=score;localStorage.setItem('kestrel_snake_best',best);bsEl.textContent=best;}
    return;
  }
  snake.unshift(head);
  if(head.x===food.x&&head.y===food.y){ score+=10; scEl.textContent=score; spawnFood(); }
  else snake.pop();
}
function draw(){
  ctx.fillStyle='#18181b'; ctx.fillRect(0,0,c.width,c.height);
  ctx.fillStyle='#f59e0b';
  ctx.fillRect(food.x*S+3,food.y*S+3,S-6,S-6);
  snake.forEach((p,i)=>{
    ctx.fillStyle=i===0?'#34d399':'#10b981';
    ctx.fillRect(p.x*S+2,p.y*S+2,S-4,S-4);
  });
  if(dead||paused){
    ctx.fillStyle='rgba(9,9,11,0.75)'; ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle='#fafafa'; ctx.font='700 24px sans-serif'; ctx.textAlign='center';
    ctx.fillText(dead?'Game Over — Press Enter':'Paused',c.width/2,c.height/2);
  }
}
function loop(now){
  const dt=Math.min(0.05,(now-last)/1000); last=now;
  acc+=dt;
  const interval=Math.max(0.065,0.125-score*0.0005);
  while(acc>=interval){ acc-=interval; step(); }
  draw();
  requestAnimationFrame(loop);
}
window.addEventListener('keydown',e=>{
  const k=e.key.toLowerCase();
  if((k==='arrowup'||k==='w')&&dir.y!==1){e.preventDefault();nextDir={x:0,y:-1};}
  if((k==='arrowdown'||k==='s')&&dir.y!==-1){e.preventDefault();nextDir={x:0,y:1};}
  if((k==='arrowleft'||k==='a')&&dir.x!==1){e.preventDefault();nextDir={x:-1,y:0};}
  if((k==='arrowright'||k==='d')&&dir.x!==-1){e.preventDefault();nextDir={x:1,y:0};}
  if(k===' '){e.preventDefault();paused=!paused;}
  if(k==='enter'&&dead) init();
});
document.getElementById('btn').onclick=init;
init(); requestAnimationFrame(loop);
</script>
</body>
</html>`;

const BRICK_BREAKER_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Brick Breaker</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:100%;height:100%;background:#11161f;color:#eef2f7;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px}
  .bar{width:min(640px,94vw);display:flex;justify-content:space-between;align-items:center;font-variant-numeric:tabular-nums}
  button{background:#0ea5e9;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-weight:600;cursor:pointer}
  canvas{width:min(640px,94vw);aspect-ratio:4/3;background:#19212e;border:1px solid #283447;border-radius:12px}
  p{font-size:12px;color:#8897ad}
</style>
</head>
<body>
<div class="bar">
  <div><strong>Brick Breaker</strong> · Score: <span id="sc">0</span> · Lives: <span id="lv">3</span></div>
  <button id="btn">Restart</button>
</div>
<canvas id="c" width="640" height="480"></canvas>
<p>Move paddle with Mouse or Left/Right Arrows · Space to launch/pause</p>
<script>
const c=document.getElementById('c'), ctx=c.getContext('2d');
const scEl=document.getElementById('sc'), lvEl=document.getElementById('lv');
let paddle,ball,bricks,score,lives,launched,over,keys={},last=performance.now();
const ROWS=5, COLS=9, COLORS=['#38bdf8','#34d399','#fbbf24','#fb7185','#a78bfa'];

function init(){
  score=0; lives=3; over=false; launched=false;
  scEl.textContent=0; lvEl.textContent=3;
  paddle={x:270,w:100,h:12};
  resetBall();
  bricks=[];
  for(let r=0;r<ROWS;r++) for(let col=0;col<COLS;col++){
    bricks.push({x:26+col*66,y:44+r*28,w:58,h:18,alive:true,color:COLORS[r%COLORS.length]});
  }
}
function resetBall(){
  launched=false;
  ball={x:paddle.x+paddle.w/2,y:434,vx:220,vy:-250,r:7};
}
c.addEventListener('mousemove',e=>{
  const rect=c.getBoundingClientRect();
  const mx=(e.clientX-rect.left)*(c.width/rect.width);
  paddle.x=Math.max(8,Math.min(c.width-paddle.w-8,mx-paddle.w/2));
});
c.addEventListener('click',()=>{if(!over) launched=true; else init();});
window.addEventListener('keydown',e=>{
  keys[e.key]=true;
  if(e.key===' '){e.preventDefault(); if(!over) launched=true; else init();}
});
window.addEventListener('keyup',e=>{keys[e.key]=false;});
document.getElementById('btn').onclick=init;

function loop(now){
  const dt=Math.min(0.05,(now-last)/1000); last=now;
  if(keys['ArrowLeft']||keys['a']) paddle.x=Math.max(8,paddle.x-420*dt);
  if(keys['ArrowRight']||keys['d']) paddle.x=Math.min(c.width-paddle.w-8,paddle.x+420*dt);

  if(!launched){ ball.x=paddle.x+paddle.w/2; ball.y=434; }
  else if(!over){
    ball.x+=ball.vx*dt; ball.y+=ball.vy*dt;
    if(ball.x<ball.r||ball.x>c.width-ball.r) ball.vx*=-1;
    if(ball.y<ball.r) ball.vy*=-1;
    if(ball.y>436 && ball.y<452 && ball.x>paddle.x && ball.x<paddle.x+paddle.w && ball.vy>0){
      const hit=(ball.x-(paddle.x+paddle.w/2))/(paddle.w/2);
      ball.vx=hit*300; ball.vy=-Math.abs(ball.vy);
    }
    for(const b of bricks){
      if(!b.alive) continue;
      if(ball.x+ball.r>b.x && ball.x-ball.r<b.x+b.w && ball.y+ball.r>b.y && ball.y-ball.r<b.y+b.h){
        b.alive=false; ball.vy*=-1; score+=20; scEl.textContent=score; break;
      }
    }
    if(bricks.every(b=>!b.alive)){ over=true; }
    if(ball.y>c.height+16){
      lives--; lvEl.textContent=lives;
      if(lives<=0) over=true; else resetBall();
    }
  }

  ctx.fillStyle='#19212e'; ctx.fillRect(0,0,c.width,c.height);
  for(const b of bricks) if(b.alive){ ctx.fillStyle=b.color; ctx.fillRect(b.x,b.y,b.w,b.h); }
  ctx.fillStyle='#eef2f7'; ctx.fillRect(paddle.x,446,paddle.w,paddle.h);
  ctx.beginPath(); ctx.arc(ball.x,ball.y,ball.r,0,Math.PI*2); ctx.fill();
  if(!launched&&!over){
    ctx.fillStyle='#8897ad'; ctx.font='600 16px sans-serif'; ctx.textAlign='center';
    ctx.fillText('Click or Press Space to Launch',c.width/2,320);
  }
  if(over){
    ctx.fillStyle='rgba(17,22,31,0.78)'; ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle='#eef2f7'; ctx.font='700 24px sans-serif'; ctx.textAlign='center';
    ctx.fillText(lives>0?'Stage Cleared! Score: '+score:'Game Over — Click to Retry',c.width/2,c.height/2);
  }
  requestAnimationFrame(loop);
}
init(); requestAnimationFrame(loop);
</script>
</body>
</html>`;

const HEXA_MEMORY_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Hexa Memory</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:100%;height:100%;background:#f6f7f4;color:#1a241b;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px}
  .top{display:flex;align-items:center;gap:20px;font-variant-numeric:tabular-nums}
  .pads{display:grid;grid-template-columns:repeat(2,140px);gap:14px}
  .pad{height:140px;border:none;border-radius:16px;cursor:pointer;opacity:.78;transition:transform .1s,opacity .1s}
  .pad.lit{opacity:1;transform:scale(1.04);box-shadow:0 0 0 4px rgba(0,0,0,.12)}
  button.start{background:#15803d;color:#fff;border:none;border-radius:8px;padding:10px 20px;font-weight:600;cursor:pointer}
  p{font-size:14px;color:#425244}
</style>
</head>
<body>
<div class="top">
  <strong>Hexa Memory</strong>
  <span>Round: <strong id="rd">0</strong></span>
  <span>Best: <strong id="bs">0</strong></span>
  <button class="start" id="startBtn">Start</button>
</div>
<div class="pads">
  <button class="pad" data-i="0" style="background:#2563eb"></button>
  <button class="pad" data-i="1" style="background:#16a34a"></button>
  <button class="pad" data-i="2" style="background:#d97706"></button>
  <button class="pad" data-i="3" style="background:#dc2626"></button>
</div>
<p id="msg">Press Start and repeat the sequence.</p>
<script>
const FREQS=[330,392,494,587];
const pads=[...document.querySelectorAll('.pad')];
const rdEl=document.getElementById('rd'), bsEl=document.getElementById('bs'), msgEl=document.getElementById('msg');
let seq=[], userIdx=0, locked=true, best=Number(localStorage.getItem('kestrel_hexa_best')||0);
bsEl.textContent=best;

function tone(i){
  try{
    const a=new (window.AudioContext||window.webkitAudioContext)();
    const o=a.createOscillator(), g=a.createGain();
    o.type='sine'; o.frequency.value=FREQS[i];
    g.gain.setValueAtTime(0.1,a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001,a.currentTime+0.25);
    o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime+0.25);
  }catch{}
}
function flash(i){
  pads[i].classList.add('lit'); tone(i);
  setTimeout(()=>pads[i].classList.remove('lit'),260);
}
function playSeq(){
  locked=true; msgEl.textContent='Watch the sequence...';
  seq.forEach((v,idx)=>setTimeout(()=>{
    flash(v);
    if(idx===seq.length-1) setTimeout(()=>{locked=false; userIdx=0; msgEl.textContent='Your turn!';},320);
  }, (idx+1)*460));
}
function nextRound(){
  seq.push(Math.floor(Math.random()*4));
  rdEl.textContent=seq.length;
  if(seq.length-1>best){best=seq.length-1;localStorage.setItem('kestrel_hexa_best',best);bsEl.textContent=best;}
  playSeq();
}
pads.forEach(p=>p.onclick=()=>{
  if(locked) return;
  const i=Number(p.dataset.i);
  flash(i);
  if(i!==seq[userIdx]){
    locked=true; msgEl.textContent='Wrong tile! Reached round '+seq.length+'. Press Start to retry.';
    return;
  }
  userIdx++;
  if(userIdx===seq.length){ locked=true; setTimeout(nextRound,550); }
});
document.getElementById('startBtn').onclick=()=>{seq=[]; nextRound();};
</script>
</body>
</html>`;

const TCG_CARD_SHOP_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>TCG Card Shop Simulator</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:100%;height:100%;overflow:hidden;background:#0d0d10;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
  iframe{display:block;width:100%;height:100%;border:0;background:#0d0d10}
</style>
</head>
<body>
  <iframe
    src="https://iordbeerus.github.io/TGC-CARD-GAME/"
    title="TCG Card Shop Simulator"
    allow="fullscreen; autoplay; gamepad"
    allowfullscreen
  ></iframe>
</body>
</html>`;

export const BUILTIN_GAMES: BuiltinGameRecord[] = [
  {
    id: 'tcg-card-shop-simulator',
    title: 'TCG Card Shop Simulator',
    slug: 'tcg-card-shop-simulator',
    category: 'Ports',
    description:
      'Run your own local trading card shop: stock shelves, crack booster packs for rare pulls, set prices, and host card game tables in WebGL.',
    controls: 'WASD Move · Mouse Look · Left Click Interact · Esc Pause',
    accentColor: '#ff8a1f',
    artVariant: 'custom',
    coverUrl: '/covers/tcg-card-shop-simulator.jpg',
    playUrl: 'https://iordbeerus.github.io/TGC-CARD-GAME/',
    author: 'IordBeerus',
    featured: true,
    sizeBytes: 0,
    html: TCG_CARD_SHOP_HTML,
  },
  {
    id: 'prism-drift',
    title: 'Prism Drift',
    slug: 'prism-drift',
    category: 'Arcade',
    description: 'High-speed geometric lane dodger with energy shards and progressive speed scaling.',
    controls: 'Arrow Keys / A D / Mouse · Esc to Pause',
    accentColor: '#3b82f6',
    artVariant: 'prism',
    html: PRISM_DRIFT_HTML,
  },
  {
    id: '2048-classic',
    title: '2048 Classic',
    slug: '2048-classic',
    category: 'Puzzle',
    description: 'Clean sliding tile puzzle with keyboard and touch swipe controls.',
    controls: 'Arrow Keys / WASD / Swipe',
    accentColor: '#d97706',
    artVariant: 'grid',
    html: GAME_2048_HTML,
  },
  {
    id: 'void-mines',
    title: 'Void Mines',
    slug: 'void-mines',
    category: 'Strategy',
    description: 'First-click-safe Minesweeper with multiple board sizes and quick flag toggle.',
    controls: 'Left-click Reveal · Right-click Flag',
    accentColor: '#dc2626',
    artVariant: 'mines',
    html: VOID_MINES_HTML,
  },
  {
    id: 'orbit-snake',
    title: 'Orbit Snake',
    slug: 'orbit-snake',
    category: 'Arcade',
    description: 'Precision grid snake with dynamic speed acceleration and local high-score tracking.',
    controls: 'Arrow Keys / WASD · Space to Pause',
    accentColor: '#10b981',
    artVariant: 'orbit',
    html: ORBIT_SNAKE_HTML,
  },
  {
    id: 'brick-breaker',
    title: 'Brick Breaker',
    slug: 'brick-breaker',
    category: 'Action',
    description: 'Responsive paddle-and-ball arcade breaker with 5-tier brick formations.',
    controls: 'Mouse or Arrow Keys · Space to Launch',
    accentColor: '#0ea5e9',
    artVariant: 'bricks',
    html: BRICK_BREAKER_HTML,
  },
  {
    id: 'hexa-memory',
    title: 'Hexa Memory',
    slug: 'hexa-memory',
    category: 'Puzzle',
    description: 'Audio-visual pattern recall trainer synthesized with Web Audio tones.',
    controls: 'Mouse / Touch Pads',
    accentColor: '#15803d',
    artVariant: 'hexa',
    html: HEXA_MEMORY_HTML,
  },
];

import { Evolution } from '../src/evolution.js';
import { isValid } from '../src/genome.js';
import { DT, Sim, TASKS, terrainFor } from '../src/sim.js';
import { Pool } from './pool.js';

const $ = (id) => document.getElementById(id);
const STORE = 'evolving-creatures:saved';
const GHOSTS = 40;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  pool: new Pool(),
  ev: null,
  settings: null,
  running: false,
  looping: false,
  bestScore: -Infinity,
  records: [],
  latest: null, // { generation, ranked, champion, best }
  replay: null,
  camX: 0,
  camY: 0,
};

// ---------- settings and evolution loop

function readSettings() {
  return {
    task: document.querySelector('input[name="task"]:checked').value,
    popSize: Math.max(20, Math.min(500, Number($('pop').value) || 150)),
    seed: Math.max(1, Math.floor(Number($('seed').value) || 1)),
    sensors: $('sensors').checked,
    structural: $('structural').checked,
  };
}

function reset() {
  state.settings = readSettings();
  state.ev = new Evolution(state.settings);
  state.bestScore = -Infinity;
  state.records = [];
  state.latest = null;
  renderRecords();
  drawChart();
  // before any evolution: show a few of the random starting creatures
  playGeneration({ generation: null, ranked: state.ev.population.slice(0, 12) });
}

async function loop() {
  if (state.looping) return;
  state.looping = true;
  while (state.running) {
    const ev = state.ev;
    const record = await ev.step(state.pool.evaluate);
    if (ev !== state.ev) continue; // started over while this generation was running
    onGeneration(record, ev.lastRanked);
    await new Promise((r) => setTimeout(r, 0));
  }
  state.looping = false;
}

function onGeneration(record, ranked) {
  state.latest = { generation: record.generation, ranked: ranked.slice(0, GHOSTS), best: record.best };
  if (record.best > state.bestScore + 1e-9) {
    state.bestScore = record.best;
    state.records.unshift({ genome: record.champion, generation: record.generation, score: record.best });
    if (state.records.length > 60) state.records.pop();
    renderRecords();
  }
  drawChart();
  const r = state.replay;
  if (!r || (r.source === 'generation' && r.generation === null)) playGeneration(state.latest);
}

function setRunning(on) {
  state.running = on;
  $('evolve').textContent = on ? 'Pause' : 'Evolve';
  if (on) loop();
}

// ---------- replays

function playGeneration(gen) {
  const task = state.settings.task;
  const terrain = terrainFor(task);
  const sims = gen.ranked.map((g) => new Sim(g, { terrain, sensors: state.settings.sensors }));
  startReplay({ source: 'generation', generation: gen.generation, task, sims, genome: gen.ranked[0] });
}

function playOne(genome, task, sensors, source, label) {
  const sim = new Sim(genome, { terrain: terrainFor(task), sensors });
  startReplay({ source, task, sims: [sim], genome, label });
}

function startReplay(r) {
  state.replay = { ...r, main: r.sims[0], acc: 0, done: false, holdUntil: 0, peak: 0 };
  state.camX = r.sims[0].centroidX();
  state.camY = 0;
  markPressed();
}

function advanceReplay(dtReal) {
  const r = state.replay;
  if (!r) return;
  const seconds = TASKS[r.task].seconds;
  if (r.done) {
    if (performance.now() < r.holdUntil) return;
    if (r.source === 'generation' && state.latest && state.latest.generation !== r.generation) {
      playGeneration(state.latest);
    } else {
      startReplay({ ...r, sims: r.sims.map((s) => new Sim(s.genome, { terrain: s.terrain, sensors: s.sensors })) });
    }
    return;
  }
  const speed = Number($('speed').value);
  r.acc += Math.min(dtReal, 0.1) * speed;
  const ghosts = $('ghosts').checked;
  while (r.acc >= DT) {
    r.acc -= DT;
    for (let k = 0; k < r.sims.length; k++) if (k === 0 || ghosts) r.sims[k].step();
    if (r.task === 'jump' && r.main.t >= 1) r.peak = Math.max(r.peak, r.main.clearance());
    if (r.main.t >= seconds) {
      r.done = true;
      r.holdUntil = performance.now() + 1500;
      break;
    }
  }
}

// ---------- drawing the world

const world = $('world');
const wctx = world.getContext('2d');

function fitCanvas(c) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(c.clientWidth * dpr);
  const h = Math.round(c.clientHeight * dpr);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return dpr;
}

function hsl(h, s, l, a = 1) {
  return `hsla(${h.toFixed(0)}, ${s}%, ${l}%, ${a})`;
}

function drawWorld() {
  const dpr = fitCanvas(world);
  const W = world.width;
  const H = world.height;
  const ctx = wctx;
  const r = state.replay;
  const terrain = r ? r.sims[0].terrain : terrainFor('walk');
  const ppm = H / 3.4;
  const main = r?.main;
  if (main) {
    const k = reduceMotion ? 1 : 0.08;
    state.camX += (main.centroidX() - state.camX) * k;
    state.camY += (terrain.height(state.camX) - state.camY) * k;
  }
  const originX = W * 0.42;
  const originY = H * 0.8;
  const sx = (x) => originX + (x - state.camX) * ppm;
  const sy = (y) => originY - (y - state.camY) * ppm;

  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#bcd9e4');
  sky.addColorStop(1, '#eef4f1');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // jump: the best height reached so far in this replay
  if (r && r.task === 'jump' && r.peak > 0.02) {
    const y = sy(r.peak);
    ctx.strokeStyle = 'rgba(38, 50, 63, 0.35)';
    ctx.setLineDash([6 * dpr, 6 * dpr]);
    ctx.lineWidth = dpr;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#26323f';
    ctx.font = `${13 * dpr}px "Atkinson Hyperlegible", sans-serif`;
    ctx.fillText(`highest: ${r.peak.toFixed(2)} m off the ground`, 12 * dpr, y - 6 * dpr);
  }

  // ground
  const x0 = state.camX - originX / ppm;
  const x1 = state.camX + (W - originX) / ppm;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let px = 0; px <= W + 4; px += 4) {
    const x = x0 + (px / W) * (x1 - x0);
    ctx.lineTo(px, sy(terrain.height(x)));
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = '#c9a46a';
  ctx.fill();
  ctx.strokeStyle = '#7d5f33';
  ctx.lineWidth = 2 * dpr;
  ctx.beginPath();
  for (let px = 0; px <= W + 4; px += 4) {
    const x = x0 + (px / W) * (x1 - x0);
    const y = sy(terrain.height(x));
    if (px === 0) ctx.moveTo(px, y);
    else ctx.lineTo(px, y);
  }
  ctx.stroke();

  // distance stakes
  ctx.font = `${12 * dpr}px "Atkinson Hyperlegible", sans-serif`;
  ctx.textAlign = 'center';
  for (let m = Math.ceil(x0); m <= x1; m++) {
    const gx = sx(m);
    const gy = sy(terrain.height(m));
    const big = m % 5 === 0;
    ctx.strokeStyle = big ? '#26323f' : 'rgba(38, 50, 63, 0.45)';
    ctx.lineWidth = (big ? 2 : 1) * dpr;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx, gy - (big ? 26 : 8) * dpr);
    ctx.stroke();
    if (big) {
      ctx.fillStyle = '#26323f';
      ctx.fillText(m === 0 ? 'start' : `${m} m`, gx, gy - 31 * dpr);
    }
  }
  ctx.textAlign = 'left';

  if (!r) return;
  const ghosts = $('ghosts').checked;
  for (let k = r.sims.length - 1; k >= 0; k--) {
    if (k > 0 && !ghosts) continue;
    drawCreature(ctx, r.sims[k], sx, sy, ppm, dpr, k === 0);
  }
}

function drawCreature(ctx, sim, sx, sy, ppm, dpr, isMain) {
  const g = sim.genome;
  const alpha = isMain ? 1 : 0.16;
  ctx.lineCap = 'round';
  for (let j = 0; j < sim.m; j++) {
    const a = sim.ea[j];
    const b = sim.eb[j];
    ctx.beginPath();
    ctx.moveTo(sx(sim.x[a]), sy(sim.y[a]));
    ctx.lineTo(sx(sim.x[b]), sy(sim.y[b]));
    if (sim.isMuscle[j]) {
      // a contracting muscle bulges: thicker and darker
      const squeeze = Math.max(0, Math.min(1, 0.5 - 0.5 * sim.activation[j]));
      ctx.strokeStyle = hsl(g.hue, 62, 62 - 18 * squeeze, alpha);
      ctx.lineWidth = Math.max(2 * dpr, (0.035 + 0.045 * squeeze) * ppm);
    } else {
      ctx.strokeStyle = `rgba(38, 50, 63, ${alpha})`;
      ctx.lineWidth = Math.max(1.5 * dpr, 0.022 * ppm);
    }
    ctx.stroke();
  }
  for (let i = 0; i < sim.n; i++) {
    ctx.beginPath();
    ctx.arc(sx(sim.x[i]), sy(sim.y[i]), Math.max(3 * dpr, 0.04 * ppm), 0, 2 * Math.PI);
    // grippy feet are darker
    ctx.fillStyle = hsl(g.hue, 35, 52 - 32 * g.nodes[i].friction, alpha);
    ctx.fill();
  }
}

function caption() {
  const r = state.replay;
  if (!r) return '';
  const unit = TASKS[r.task].unit;
  const t = r.main.t.toFixed(1);
  const score = r.task === 'jump' ? `${r.peak.toFixed(2)} ${unit} high`
    : `${(r.main.centroidX() - r.sims[0].startX).toFixed(1)} ${unit}`;
  const name = r.genome.name;
  if (r.source === 'generation') {
    if (r.generation === null) return `Random starting creatures. Press Evolve. ${t} s`;
    return `Generation ${r.generation + 1}: ${name} leads. ${score} after ${t} s`;
  }
  return `${r.label ?? name}: ${score} after ${t} s`;
}

let lastCaption = 0;
let lastFrame = performance.now();
function frame(now) {
  advanceReplay((now - lastFrame) / 1000);
  lastFrame = now;
  drawWorld();
  if (now - lastCaption > 150) {
    $('caption').textContent = caption();
    lastCaption = now;
  }
  requestAnimationFrame(frame);
}

// ---------- progress chart

function drawChart() {
  const c = $('chart');
  const dpr = fitCanvas(c);
  const ctx = c.getContext('2d');
  const W = c.width;
  const H = c.height;
  ctx.clearRect(0, 0, W, H);
  const hist = state.ev ? state.ev.history : [];
  const unit = state.settings ? TASKS[state.settings.task].unit : 'm';
  const padL = 44 * dpr;
  const padB = 28 * dpr;
  const padT = 10 * dpr;
  const padR = 10 * dpr;
  ctx.font = `${12 * dpr}px "Atkinson Hyperlegible", sans-serif`;
  ctx.fillStyle = '#5b6877';
  if (hist.length === 0) {
    ctx.fillText('Scores appear here once the first generation is done.', padL, H / 2);
    return;
  }
  const ys = hist.flatMap((h) => [h.best, Math.max(h.median, -1)]);
  const lo = Math.min(0, ...ys);
  const hi = Math.max(...ys) * 1.05 || 1;
  const n = Math.max(hist.length - 1, 1);
  const px = (i) => padL + (i / n) * (W - padL - padR);
  const py = (v) => H - padB - ((v - lo) / (hi - lo)) * (H - padB - padT);
  ctx.strokeStyle = '#cfd8da';
  ctx.lineWidth = dpr;
  for (let k = 0; k <= 4; k++) {
    const v = lo + ((hi - lo) * k) / 4;
    ctx.beginPath();
    ctx.moveTo(padL, py(v));
    ctx.lineTo(W - padR, py(v));
    ctx.stroke();
    ctx.fillText(`${v.toFixed(hi - lo < 4 ? 1 : 0)} ${unit}`, 2 * dpr, py(v) + 4 * dpr);
  }
  ctx.fillText('generation', padL, H - 6 * dpr);
  ctx.textAlign = 'right';
  ctx.fillText(String(hist.length), W - padR, H - 6 * dpr);
  ctx.textAlign = 'left';
  const line = (key, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width * dpr;
    ctx.beginPath();
    hist.forEach((h, i) => {
      const v = Math.max(h[key], lo);
      if (i === 0) ctx.moveTo(px(i), py(v));
      else ctx.lineTo(px(i), py(v));
    });
    ctx.stroke();
  };
  line('median', '#9aa8b4', 1.5);
  line('best', '#26323f', 2.5);
}

// ---------- record holders and saved creatures

function creatureItem({ genome, title, score, unit, onPlay, extra = [] }) {
  const li = document.createElement('li');
  const play = document.createElement('button');
  play.className = 'play';
  play.setAttribute('aria-pressed', 'false');
  play.genome = genome;
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.style.background = hsl(genome.hue, 60, 50);
  const who = document.createElement('span');
  who.className = 'who';
  who.textContent = title;
  const sc = document.createElement('span');
  sc.className = 'score';
  sc.textContent = `${score.toFixed(2)} ${unit}`;
  play.append(dot, who, sc);
  play.addEventListener('click', onPlay);
  li.append(play, ...extra);
  return li;
}

function renderRecords() {
  const ol = $('records');
  ol.replaceChildren();
  $('records-empty').hidden = state.records.length > 0;
  const { task, sensors } = state.settings;
  for (const rec of state.records) {
    const title = `${rec.genome.name}, generation ${rec.generation + 1}`;
    ol.append(creatureItem({
      genome: rec.genome, title, score: rec.score, unit: TASKS[task].unit,
      onPlay: () => playOne(rec.genome, task, sensors, 'record', title),
    }));
  }
  markPressed();
}

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(STORE)) || [];
  } catch {
    return [];
  }
}

function storeSaved(list) {
  localStorage.setItem(STORE, JSON.stringify(list));
  renderSaved();
}

function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function smallButton(text, label, onClick) {
  const b = document.createElement('button');
  b.className = 'small';
  b.textContent = text;
  b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}

function renderSaved() {
  const ol = $('saved');
  ol.replaceChildren();
  const list = loadSaved();
  list.forEach((s, idx) => {
    const title = `${s.genome.name} (${TASKS[s.task].label.toLowerCase()})`;
    ol.append(creatureItem({
      genome: s.genome, title, score: s.score, unit: TASKS[s.task].unit,
      onPlay: () => playOne(s.genome, s.task, s.sensors, 'saved', title),
      extra: [
        smallButton('Export', `Export ${s.genome.name}`, () => download(`${s.genome.name.toLowerCase()}.json`, s)),
        smallButton('Delete', `Delete ${s.genome.name}`, () => storeSaved(loadSaved().filter((_, k) => k !== idx))),
      ],
    }));
  });
  markPressed();
}

function markPressed() {
  const g = state.replay?.genome;
  for (const b of document.querySelectorAll('.creature-list button.play')) {
    b.setAttribute('aria-pressed', String(state.replay?.source !== 'generation' && b.genome === g));
  }
}

$('save').addEventListener('click', () => {
  const r = state.replay;
  if (!r) return;
  const sensors = r.main.sensors;
  const sim = new Sim(r.genome, { terrain: terrainFor(r.task), sensors });
  // score it the same way evolution does
  const steps = Math.round(TASKS[r.task].seconds / DT);
  let peak = 0;
  for (let s = 0; s < steps; s++) {
    sim.step();
    if (r.task === 'jump' && sim.t >= 1) peak = Math.max(peak, sim.clearance());
  }
  const score = r.task === 'jump' ? peak : sim.centroidX() - sim.startX;
  storeSaved([...loadSaved(), { genome: r.genome, task: r.task, sensors, score, savedAt: Date.now() }]);
});

$('import').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const s = JSON.parse(await file.text());
    if (!s.genome || !TASKS[s.task] || !isValid(s.genome)) throw new Error('not a creature');
    storeSaved([...loadSaved(), { ...s, score: Number(s.score) || 0 }]);
  } catch {
    $('caption').textContent = 'That file is not a saved creature. Use a file made with Export.';
  }
});

// ---------- wiring

$('evolve').addEventListener('click', () => setRunning(!state.running));
$('reset').addEventListener('click', reset);
for (const el of document.querySelectorAll('input[name="task"], #sensors, #structural, #pop, #seed')) {
  el.addEventListener('change', reset);
}
window.addEventListener('resize', drawChart);

reset();
renderSaved();
requestAnimationFrame(frame);

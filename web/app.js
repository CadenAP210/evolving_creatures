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
  updateStats();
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
  updateStats();
  const r = state.replay;
  if (!r || (r.source === 'generation' && r.generation === null)) playGeneration(state.latest);
}

function setRunning(on) {
  state.running = on;
  const b = $('evolve');
  b.classList.toggle('running', on);
  b.querySelector('span').textContent = on ? 'Pause' : 'Evolve';
  if (on) loop();
}

function updateStats() {
  const hist = state.ev ? state.ev.history : [];
  $('stat-gen').textContent = String(hist.length);
  const unit = TASKS[state.settings.task].unit;
  $('stat-best').textContent = hist.length ? `${state.bestScore.toFixed(2)} ${unit}` : '–';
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
  const speed = Number(document.querySelector('input[name="speed"]:checked').value);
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
// A dark measuring field: a faint metre grid fixed to the world, the ground as
// a filled profile, and the creatures in light bones and warm muscles. Joints
// fill green while they grip the ground. The rest of the generation is faint
// behind the leader.

const C = {
  bg: '#0d1117',
  gridMinor: 'rgba(230, 237, 243, 0.035)',
  gridMajor: 'rgba(230, 237, 243, 0.08)',
  ground: '#161c24',
  groundLine: '#4a5563',
  text: '#e6edf3',
  muted: '#8b96a3',
  faint: '#808b99',
  ghost: 'rgba(201, 209, 217, 0.16)',
  bone: '#d7dee6',
  outline: '#0d1117',
  muscle: '#f2755f',
  muscleDeep: '#9c3b2c',
  grip: '#3fb950',
  best: '#3fb950',
  median: '#6ca4f8',
};
const UI_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const uiFont = (px, dpr, weight = 500) => `${weight} ${px * dpr}px ${UI_FONT}`;
const numFont = (px, dpr, weight = 500) => `${weight} ${px * dpr}px ${UI_FONT}`; // tabular data in the UI face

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
  const ppm = H / 2.7;
  const main = r?.main;
  if (main) {
    const k = reduceMotion ? 1 : 0.08;
    state.camX += (main.centroidX() - state.camX) * k;
    state.camY += (terrain.height(state.camX) - state.camY) * k;
  }
  const originX = W * 0.42;
  const originY = H * 0.76;
  const sx = (x) => originX + (x - state.camX) * ppm;
  const sy = (y) => originY - (y - state.camY) * ppm;
  const x0 = state.camX - originX / ppm;
  const x1 = state.camX + (W - originX) / ppm;
  const yTop = state.camY + originY / ppm;
  const yBot = state.camY - (H - originY) / ppm;

  // measuring grid, fixed to the world so it slides past as the camera follows
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  const step = 0.2;
  ctx.lineWidth = dpr;
  for (let i = Math.floor(x0 / step); i * step <= x1; i++) {
    const px = Math.round(sx(i * step)) + 0.5;
    ctx.strokeStyle = i % 5 === 0 ? C.gridMajor : C.gridMinor;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, H);
    ctx.stroke();
  }
  for (let i = Math.floor(yBot / step); i * step <= yTop; i++) {
    const py = Math.round(sy(i * step)) + 0.5;
    ctx.strokeStyle = i % 5 === 0 ? C.gridMajor : C.gridMinor;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(W, py);
    ctx.stroke();
  }

  // ground: a filled profile under a single line
  const surface = [];
  for (let px = -4; px <= W + 4; px += 4) {
    const x = x0 + (px / W) * (x1 - x0);
    surface.push([px, sy(terrain.height(x))]);
  }
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-4, H);
  for (const [px, py] of surface) ctx.lineTo(px, py);
  ctx.lineTo(W + 4, H);
  ctx.closePath();
  ctx.fillStyle = C.ground;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = C.groundLine;
  ctx.lineWidth = 1.5 * dpr;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  surface.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
  ctx.stroke();

  // distance scale along the ground: a tick every metre, a label every five
  ctx.textAlign = 'center';
  ctx.font = numFont(11, dpr);
  for (let m = Math.ceil(x0); m <= x1; m++) {
    const gx = Math.round(sx(m)) + 0.5;
    const gy = sy(terrain.height(m));
    const big = m % 5 === 0;
    ctx.strokeStyle = big ? C.muted : C.groundLine;
    ctx.lineWidth = dpr;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx, gy + (big ? 10 : 5) * dpr);
    ctx.stroke();
    if (big) {
      ctx.fillStyle = m === 0 ? C.text : C.faint;
      ctx.fillText(m === 0 ? 'start' : `${m} m`, gx, gy + 24 * dpr);
    }
  }
  ctx.textAlign = 'left';

  // jump: the best height reached so far in this replay
  if (r && r.task === 'jump' && r.peak > 0.02) {
    const y = sy(r.peak + terrain.height(r.main.centroidX()));
    ctx.strokeStyle = C.best;
    ctx.setLineDash([6 * dpr, 5 * dpr]);
    ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = C.best;
    ctx.font = numFont(12, dpr);
    ctx.textAlign = 'right';
    ctx.fillText(`highest so far ${r.peak.toFixed(2)} m`, W - 14 * dpr, y - 7 * dpr);
    ctx.textAlign = 'left';
  }

  if (!r) return;
  if ($('ghosts').checked) {
    for (let k = r.sims.length - 1; k >= 1; k--) drawGhost(ctx, r.sims[k], sx, sy, dpr);
  }
  drawCreature(ctx, r.main, sx, sy, ppm, dpr);
  drawNameTag(ctx, r.main, sx, sy, dpr);
}

function drawGhost(ctx, sim, sx, sy, dpr) {
  ctx.strokeStyle = C.ghost;
  ctx.lineWidth = 1.5 * dpr;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let j = 0; j < sim.m; j++) {
    ctx.moveTo(sx(sim.x[sim.ea[j]]), sy(sim.y[sim.ea[j]]));
    ctx.lineTo(sx(sim.x[sim.eb[j]]), sy(sim.y[sim.eb[j]]));
  }
  ctx.stroke();
}

function drawCreature(ctx, sim, sx, sy, ppm, dpr) {
  const g = sim.genome;
  const seg = (j) => {
    ctx.beginPath();
    ctx.moveTo(sx(sim.x[sim.ea[j]]), sy(sim.y[sim.ea[j]]));
    ctx.lineTo(sx(sim.x[sim.eb[j]]), sy(sim.y[sim.eb[j]]));
  };
  ctx.lineCap = 'round';
  const outline = 2.5 * dpr;
  // muscles first, under the bones; a contracting muscle bulges
  for (let j = 0; j < sim.m; j++) {
    if (!sim.isMuscle[j]) continue;
    const squeeze = Math.max(0, Math.min(1, 0.5 - 0.5 * sim.activation[j]));
    const w = Math.max(4 * dpr, (0.04 + 0.05 * squeeze) * ppm);
    seg(j);
    ctx.strokeStyle = C.muscleDeep;
    ctx.lineWidth = w + outline;
    ctx.stroke();
    ctx.strokeStyle = C.muscle;
    ctx.lineWidth = w;
    ctx.stroke();
  }
  for (let j = 0; j < sim.m; j++) {
    if (sim.isMuscle[j]) continue;
    const w = Math.max(4 * dpr, 0.035 * ppm);
    seg(j);
    ctx.strokeStyle = C.outline;
    ctx.lineWidth = w + outline;
    ctx.stroke();
    ctx.strokeStyle = C.bone;
    ctx.lineWidth = w;
    ctx.stroke();
  }
  // joints: the centre's colour is the lineage; a joint gripping the ground fills green
  const rad = Math.max(4 * dpr, 0.045 * ppm);
  for (let i = 0; i < sim.n; i++) {
    ctx.beginPath();
    ctx.arc(sx(sim.x[i]), sy(sim.y[i]), rad, 0, 2 * Math.PI);
    ctx.fillStyle = sim.contact[i] ? C.grip : C.bone;
    ctx.fill();
    ctx.lineWidth = outline;
    ctx.strokeStyle = C.outline;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sx(sim.x[i]), sy(sim.y[i]), rad * 0.42, 0, 2 * Math.PI);
    ctx.fillStyle = hsl(g.hue, 60, 55);
    ctx.fill();
  }
}

function drawNameTag(ctx, sim, sx, sy, dpr) {
  let top = -Infinity;
  let cx = 0;
  for (let i = 0; i < sim.n; i++) {
    top = Math.max(top, sim.y[i]);
    cx += sim.x[i] / sim.n;
  }
  const x = sx(cx);
  const y = sy(top) - 22 * dpr;
  ctx.strokeStyle = C.faint;
  ctx.lineWidth = dpr;
  ctx.beginPath();
  ctx.moveTo(x, y + 5 * dpr);
  ctx.lineTo(x, y + 14 * dpr);
  ctx.stroke();
  ctx.font = uiFont(12, dpr, 600);
  ctx.textAlign = 'center';
  ctx.fillStyle = C.text;
  ctx.fillText(sim.genome.name, x, y);
  ctx.textAlign = 'left';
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
  ctx.font = uiFont(12, dpr, 400);
  ctx.fillStyle = C.faint;
  if (hist.length === 0) {
    ctx.fillText('Scores appear after the first generation.', 0, H / 2);
    return;
  }
  ctx.font = numFont(11, dpr, 400);
  const ys = hist.flatMap((h) => [h.best, Math.max(h.median, -1)]);
  const lo0 = Math.min(0, ...ys);
  // round tick spacing (1, 2 or 5 times a power of ten) and a top that lands on a tick
  const raw = (Math.max(...ys) - lo0) / 5 || 0.2;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const tick = [1, 2, 5, 10].map((f) => f * mag).find((t) => t >= raw);
  const lo = Math.floor(lo0 / tick) * tick;
  const hi = lo + Math.max(1, Math.ceil((Math.max(...ys) - lo) / tick)) * tick;
  const n = Math.max(hist.length - 1, 1);
  const px = (i) => padL + (i / n) * (W - padL - padR);
  const py = (v) => H - padB - ((v - lo) / (hi - lo)) * (H - padB - padT);
  ctx.strokeStyle = '#222a34';
  ctx.lineWidth = dpr;
  for (let v = lo; v <= hi + 1e-9; v += tick) {
    ctx.beginPath();
    ctx.moveTo(padL, py(v));
    ctx.lineTo(W - padR, py(v));
    ctx.stroke();
    ctx.fillText(`${v.toFixed(tick < 1 ? (tick < 0.1 ? 2 : 1) : 0)} ${unit}`, 2 * dpr, py(v) + 4 * dpr);
  }
  ctx.font = uiFont(11, dpr, 400);
  ctx.fillText('generation', padL, H - 6 * dpr);
  ctx.font = numFont(11, dpr, 400);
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
  line('median', C.median, 1.5);
  line('best', C.best, 2);

  // hover readout: a rule at the nearest generation and its numbers
  if (chartHover !== null) {
    const i = Math.max(0, Math.min(hist.length - 1, Math.round(((chartHover * dpr - padL) / (W - padL - padR)) * n)));
    const h = hist[i];
    const x = Math.round(px(i)) + 0.5;
    ctx.strokeStyle = C.faint;
    ctx.lineWidth = dpr;
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, H - padB);
    ctx.stroke();
    for (const [v, col] of [[h.median, C.median], [h.best, C.best]]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, py(Math.max(v, lo)), 3 * dpr, 0, 2 * Math.PI);
      ctx.fill();
    }
    const label = `gen ${i + 1}   best ${h.best.toFixed(2)}   median ${h.median.toFixed(2)} ${unit}`;
    ctx.font = numFont(11, dpr, 500);
    const tw = ctx.measureText(label).width + 12 * dpr;
    const bx = Math.min(Math.max(x - tw / 2, padL), W - padR - tw);
    ctx.fillStyle = '#1c232d';
    ctx.fillRect(bx, padT, tw, 18 * dpr);
    ctx.fillStyle = C.text;
    ctx.fillText(label, bx + 6 * dpr, padT + 13 * dpr);
  }
}

let chartHover = null;
$('chart').addEventListener('pointermove', (e) => {
  chartHover = e.offsetX;
  drawChart();
});
$('chart').addEventListener('pointerleave', () => {
  chartHover = null;
  drawChart();
});

// ---------- record holders and saved creatures

function creatureItem({ genome, title, detail, score, unit, onPlay, extra = [] }) {
  const li = document.createElement('li');
  const play = document.createElement('button');
  play.className = 'play';
  play.setAttribute('aria-pressed', 'false');
  play.genome = genome;
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.style.background = hsl(genome.hue, 55, 45);
  const who = document.createElement('span');
  who.className = 'who';
  who.textContent = title;
  if (detail) {
    const d = document.createElement('small');
    d.textContent = ` ${detail}`;
    who.append(d);
  }
  play.setAttribute('aria-label', detail ? `Replay ${title}, ${detail}` : `Replay ${title}`);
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
      genome: rec.genome, title: rec.genome.name, detail: `gen ${rec.generation + 1}`, score: rec.score, unit: TASKS[task].unit,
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
  $('saved-empty').hidden = list.length > 0;
  list.forEach((s, idx) => {
    const title = `${s.genome.name} (${TASKS[s.task].label.toLowerCase()})`;
    ol.append(creatureItem({
      genome: s.genome, title: s.genome.name, detail: TASKS[s.task].label.toLowerCase(), score: s.score, unit: TASKS[s.task].unit,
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
document.fonts?.ready.then(drawChart);

reset();
renderSaved();
requestAnimationFrame(frame);

// Reproduces every number and figure in the README:
//   node experiments/run.js     -> results/results.json and results/*.svg   (~10 minutes, all cores)

import fs from 'node:fs';
import { Evolution } from '../src/evolution.js';
import { DT, Sim, TASKS, evaluate, terrainFor } from '../src/sim.js';
import { Pool } from './pool.js';
import { panel, pose, svgDoc, text } from './svg.js';

const OUT = new URL('../results/', import.meta.url);
const SEEDS = [1, 2, 3, 4, 5];
const GENERATIONS = 200;
const POP = 150;
const UNSEEN_HILLS = Array.from({ length: 20 }, (_, i) => i + 2);

const CONFIGS = {
  walk: { task: 'walk' },
  hills: { task: 'hills' },
  jump: { task: 'jump' },
  'walk, no senses': { task: 'walk', sensors: false },
  'walk, fixed bodies': { task: 'walk', structural: false },
  'walk, equal grip': { task: 'walk', uniformFriction: 0.5 },
};

const median = (a) => {
  const s = [...a].sort((p, q) => p - q);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

function body(g) {
  return { nodes: g.nodes.length, bones: g.edges.filter((e) => !e.muscle).length,
    muscles: g.edges.filter((e) => e.muscle).length };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const pool = new Pool();
  const t0 = Date.now();
  const runs = {};
  for (const [name, cfg] of Object.entries(CONFIGS)) {
    runs[name] = [];
    for (const seed of SEEDS) {
      const ev = new Evolution({ ...cfg, popSize: POP, seed });
      for (let g = 0; g < GENERATIONS; g++) await ev.step(pool.evaluate);
      const champ = ev.history.reduce((a, b) => (b.best > a.best ? b : a));
      runs[name].push({
        seed,
        best: ev.history.map((h) => h.best),
        median: ev.history.map((h) => h.median),
        champion: champ.champion,
        championGeneration: champ.generation,
        score: champ.best,
        body: body(champ.champion),
      });
      console.log(`${name.padEnd(20)} seed ${seed}: best ${champ.best.toFixed(2)} ${TASKS[cfg.task].unit} ` +
        `(generation ${champ.generation + 1}), body ${JSON.stringify(body(champ.champion))}`);
    }
  }
  pool.close();

  // do champions cope with ground they never saw?
  const transfer = {};
  for (const name of ['walk', 'hills']) {
    transfer[name] = runs[name].map((r) => ({
      seed: r.seed,
      flat: evaluate(r.champion, 'walk'),
      trainingHills: evaluate(r.champion, 'hills'),
      unseenHills: UNSEEN_HILLS.map((s) => evaluate(r.champion, 'hills', { terrainSeed: s })),
    }));
  }
  for (const [name, list] of Object.entries(transfer)) {
    for (const t of list) {
      console.log(`${name} champion seed ${t.seed}: flat ${t.flat.toFixed(1)}  training hills ${t.trainingHills.toFixed(1)}  ` +
        `unseen hills median ${median(t.unseenHills).toFixed(1)} (min ${Math.min(...t.unseenHills).toFixed(1)})`);
    }
  }

  const summary = {};
  for (const [name, list] of Object.entries(runs)) {
    summary[name] = {
      task: CONFIGS[name].task,
      final_best: list.map((r) => r.score),
      median_final_best: median(list.map((r) => r.score)),
      bodies: list.map((r) => r.body),
    };
  }
  const results = { generations: GENERATIONS, population: POP, seeds: SEEDS, summary, transfer, runs,
    seconds: (Date.now() - t0) / 1000 };
  fs.writeFileSync(new URL('results.json', OUT), JSON.stringify(results, null, 1));
  figures(results);
  console.log(`done in ${results.seconds.toFixed(0)} s`);
}

function curves(list, key) {
  return list[0][key].map((_, g) => {
    const vals = list.map((r) => r[key][g]);
    return [g + 1, median(vals), Math.min(...vals), Math.max(...vals)];
  });
}

export function figures(res) {
  const ink = '#26323f';
  const blue = '#2f7fa3';
  const red = '#c4476b';
  const gold = '#b07d1e';
  // 1. learning curves for the three goals
  let body = '';
  const goals = [['walk', 'Walk: distance in 15 s', 'metres'], ['hills', 'Hills: distance in 15 s', 'metres'],
    ['jump', 'Jump: height of the lowest joint', 'metres']];
  goals.forEach(([name, title, unit], k) => {
    const best = curves(res.runs[name], 'best');
    const med = curves(res.runs[name], 'median');
    body += panel({ x: k * 330, y: 0, w: 330, h: 260, title, xlabel: 'generation', ylabel: unit, series: [
      { points: best.map((c) => [c[0], c[1]]), band: best.map((c) => [c[0], c[2], c[3]]), color: ink, label: 'best' },
      { points: med.map((c) => [c[0], c[1]]), color: '#8c9aa6', width: 1.5, label: 'population median' },
    ] });
  });
  fs.writeFileSync(new URL('progress.svg', OUT), svgDoc(990, 260, body));

  // 2. walking ablations
  const ab = [['walk', ink, null], ['walk, no senses', blue, '6 3'], ['walk, fixed bodies', red, null],
    ['walk, equal grip', gold, '2 3']];
  body = panel({ x: 0, y: 0, w: 640, h: 300, title: 'Walking: what each ingredient is worth (best, median of 5 runs)',
    xlabel: 'generation', ylabel: 'metres in 15 s',
    series: ab.map(([name, color, dash]) => ({ points: curves(res.runs[name], 'best').map((c) => [c[0], c[1]]),
      color, dash, label: name === 'walk' ? 'everything evolves' : name.replace('walk, ', '') })) });
  fs.writeFileSync(new URL('ablations.svg', OUT), svgDoc(640, 300, body));

  // 3. champions in motion
  const W = 980;
  const strips = [['walk', 'Walk champion, one pose per second', 160], ['hills', 'Hills champion on its training course, one pose per second', 170],
    ['jump', 'Jump champion around its highest jump, poses 0.1 s apart and spread out left to right', 260]];
  body = '';
  let y0 = 0;
  for (const [name, title, H] of strips) {
    const best = res.runs[name].reduce((a, b) => (b.score > a.score ? b : a));
    const terrain = terrainFor(name);
    const sim = new Sim(best.champion, { terrain });
    const all = [];
    let peakT = 0;
    let peak = -1;
    for (let s = 0; s <= Math.round(TASKS[name].seconds / DT); s++) {
      if (s % 12 === 0) all.push({ t: sim.t, x: Float64Array.from(sim.x), y: Float64Array.from(sim.y) });
      if (name === 'jump' && sim.t >= 1 && sim.clearance() > peak) {
        peak = sim.clearance();
        peakT = sim.t;
      }
      sim.step();
    }
    let frames;
    let spread = 0;
    if (name === 'jump') {
      frames = all.filter((f) => f.t >= peakT - 1.3 && f.t <= peakT + 0.25);
      spread = 0.8;
    } else {
      frames = all.filter((_, i) => i % 10 === 0);
    }
    const shift = (f, i) => f.x.map((v) => v - (spread ? f.x.reduce((a, b) => a + b, 0) / f.x.length : 0) + i * spread);
    const xs = frames.flatMap((f, i) => Array.from(shift(f, i)));
    const ys = frames.flatMap((f) => Array.from(f.y));
    const xmin = Math.min(...xs) - 0.3;
    const xmax = Math.max(...xs) + 0.3;
    const ppm = Math.min((W - 40) / (xmax - xmin), (H - 60) / (Math.max(...ys) + 0.2));
    const groundY = y0 + H - 30;
    const tx = (x) => 20 + (x - xmin) * ppm;
    const ty = (y) => groundY - y * ppm;
    let ground = '';
    for (let x = xmin; x <= xmax; x += 0.1) ground += `${tx(x).toFixed(1)},${ty(spread ? 0 : terrain.height(x)).toFixed(1)} `;
    body += `<polyline points="${ground}" fill="none" stroke="#7d5f33" stroke-width="2"/>`;
    body += text(20, y0 + 18, `${title}: ${best.champion.name}, ${best.score.toFixed(2)} m`, { size: 14, weight: 700 });
    frames.forEach((f, i) => {
      const shown = { x: shift(f, i), y: f.y, genome: sim.genome, m: sim.m, n: sim.n, ea: sim.ea, eb: sim.eb,
        isMuscle: sim.isMuscle };
      body += pose(shown, tx, ty, ppm, 0.3 + 0.7 * (i / Math.max(1, frames.length - 1)));
    });
    if (!spread) {
      for (let m = 0; m <= xmax; m += 5) {
        const gy = ty(terrain.height(m));
        body += `<line x1="${tx(m)}" x2="${tx(m)}" y1="${gy}" y2="${gy + 8}" stroke="${ink}"/>`;
        body += text(tx(m), gy + 20, `${m} m`, { anchor: 'middle', color: '#5b6877' });
      }
    } else {
      body += `<line x1="20" x2="${W - 20}" y1="${ty(peak)}" y2="${ty(peak)}" stroke="${ink}" stroke-dasharray="4 4" opacity="0.5"/>`;
      body += text(20, ty(peak) - 5, `lowest joint ${peak.toFixed(2)} m off the ground`, { color: '#5b6877' });
    }
    y0 += H;
  }
  fs.writeFileSync(new URL('champions.svg', OUT), svgDoc(W, y0, body));

  // 4. transfer to unseen hills
  const rows = [['walk', 'walk champions (trained on flat ground)'], ['hills', 'hills champions (trained on one course)']];
  body = text(10, 18, 'Metres covered on 20 hill courses never seen in training', { size: 14, weight: 700 });
  const all = rows.flatMap(([n]) => res.transfer[n].flatMap((t) => [...t.unseenHills, t.trainingHills, t.flat]));
  const lo = Math.min(0, ...all);
  const hi = Math.max(...all) * 1.05;
  const L = 300;
  const R = 760;
  const px = (v) => L + ((v - lo) / (hi - lo)) * (R - L);
  let y = 40;
  for (const [name, label] of rows) {
    body += text(10, y + 6, label, { color: ink, weight: 700 });
    y += 16;
    res.transfer[name].forEach((t) => {
      body += text(20, y + 4, `run ${t.seed}`, { color: '#5b6877' });
      for (const v of t.unseenHills) body += `<circle cx="${px(v).toFixed(1)}" cy="${y}" r="3.2" fill="${blue}" opacity="0.55"/>`;
      body += `<path d="M${px(t.trainingHills).toFixed(1)},${y - 6}l5,6l-5,6l-5,-6z" fill="${red}"/>`;
      body += `<rect x="${(px(t.flat) - 4).toFixed(1)}" y="${y - 4}" width="8" height="8" fill="none" stroke="${ink}" stroke-width="1.5"/>`;
      y += 18;
    });
    y += 10;
  }
  for (const v of [0, 5, 10, 15, 20, 25, 30, 35, 40, 45].filter((q) => q >= lo && q <= hi)) {
    body += `<line x1="${px(v)}" x2="${px(v)}" y1="34" y2="${y - 10}" stroke="#e3e8ea"/>`;
    body += text(px(v), y + 4, v, { anchor: 'middle', color: '#5b6877' });
  }
  body += text((L + R) / 2, y + 20, 'metres in 15 s', { anchor: 'middle', color: '#5b6877' });
  y += 40;
  body += `<circle cx="${L}" cy="${y}" r="3.2" fill="${blue}" opacity="0.55"/>` + text(L + 8, y + 4, 'an unseen hill course');
  body += `<path d="M${L + 170},${y - 6}l5,6l-5,6l-5,-6z" fill="${red}"/>` + text(L + 180, y + 4, 'the training course');
  body += `<rect x="${L + 326}" y="${y - 4}" width="8" height="8" fill="none" stroke="${ink}" stroke-width="1.5"/>` +
    text(L + 340, y + 4, 'flat ground');
  fs.writeFileSync(new URL('transfer.svg', OUT), svgDoc(780, y + 16, body));
}

if (process.argv.includes('--figures')) {
  figures(JSON.parse(fs.readFileSync(new URL('results.json', OUT))));
} else {
  main();
}

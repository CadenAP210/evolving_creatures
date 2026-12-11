import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Evolution } from '../src/evolution.js';
import { HIDDEN, clone, isValid, mutate, randomGenome } from '../src/genome.js';
import { rng } from '../src/rng.js';
import { DT, GRAVITY, MUSCLE_MAX_FORCE, Sim, evaluate } from '../src/sim.js';
import { makeTerrain } from '../src/terrain.js';

const zeros = (n) => new Array(n).fill(0);
function triangle({ muscle = false, y = 1 } = {}) {
  const node = (x, yy) => ({ x, y: yy, friction: 0.5, w: zeros(HIDDEN) });
  const edge = (a, b, m) => ({ a, b, muscle: m, amp: 0.3, w: zeros(HIDDEN + 1) });
  return {
    name: 'Tri', hue: 0, freq: 1, wIn: Array.from({ length: HIDDEN }, () => zeros(6)),
    nodes: [node(0, y), node(0.6, y), node(0.3, y + 0.5)],
    edges: [edge(0, 1, false), edge(1, 2, false), edge(0, 2, muscle)],
  };
}

test('random numbers repeat for a seed', () => {
  const a = rng(42);
  const b = rng(42);
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
  const r = rng(7);
  const xs = Array.from({ length: 20000 }, () => r.normal());
  const mean = xs.reduce((s, v) => s + v, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((s, v) => s + (v - mean) ** 2, 0) / xs.length);
  assert.ok(Math.abs(mean) < 0.03 && Math.abs(sd - 1) < 0.03);
});

test('a rigid triangle falls, lands, keeps its shape and does not bounce or slide away', () => {
  const sim = new Sim(triangle({ muscle: false }));
  for (let k = 0; k < 600; k++) sim.step();
  const len = (a, b) => Math.hypot(sim.x[a] - sim.x[b], sim.y[a] - sim.y[b]);
  assert.ok(Math.abs(len(0, 1) - 0.6) < 1e-3);
  assert.ok(Math.abs(len(1, 2) - Math.hypot(0.3, 0.5)) < 1e-3);
  assert.ok(Math.abs(sim.centroidX()) < 1e-3);
  assert.ok(Math.min(...sim.y) >= -1e-9);
  assert.ok(Math.abs(sim.y[0]) < 1e-3 && Math.abs(sim.y[1]) < 1e-3);
});

test('free fall matches g t^2 / 2', () => {
  const g = triangle();
  const sim = new Sim(g);
  sim.terrain = { kind: 'none', height: () => -1e9 }; // remove the ground after placing the creature
  const y0 = sim.centroidY();
  const steps = 60;
  for (let k = 0; k < steps; k++) sim.step();
  const t = steps * DT;
  // Verlet starting from rest drops g dt^2 n(n+1)/2: within one step of g t^2 / 2
  const fell = y0 - sim.centroidY();
  assert.ok(Math.abs(fell - 0.5 * GRAVITY * t * t) < 0.03 * fell, `fell ${fell}`);
});

test('muscles cannot create energy: mechanical energy never exceeds the work they did', () => {
  const ev = new Evolution({ task: 'walk', popSize: 40, seed: 3 });
  for (let g = 0; g < 10; g++) ev.stepSync();
  const sim = new Sim(ev.history.at(-1).champion);
  const energy = () => {
    let e = 0;
    for (let i = 0; i < sim.n; i++) {
      const vx = (sim.x[i] - sim.ox[i]) / DT;
      const vy = (sim.y[i] - sim.oy[i]) / DT;
      e += 0.5 * (vx * vx + vy * vy) + GRAVITY * sim.y[i];
    }
    return e;
  };
  const e0 = energy();
  let bound = 0; // the most work muscles could have done: max force times total length change
  for (let k = 0; k < 1200; k++) {
    const before = Array.from({ length: sim.m }, (_, j) => Math.hypot(sim.x[sim.eb[j]] - sim.x[sim.ea[j]], sim.y[sim.eb[j]] - sim.y[sim.ea[j]]));
    sim.step();
    for (let j = 0; j < sim.m; j++) {
      if (!sim.isMuscle[j]) continue;
      const after = Math.hypot(sim.x[sim.eb[j]] - sim.x[sim.ea[j]], sim.y[sim.eb[j]] - sim.y[sim.ea[j]]);
      bound += MUSCLE_MAX_FORCE * Math.abs(after - before[j]);
    }
    assert.ok(energy() - e0 <= bound + 1e-6, `energy gain ${energy() - e0} > muscle work bound ${bound}`);
  }
});

test('scores are deterministic and survive a JSON round trip', () => {
  const g = randomGenome(rng(5));
  const a = evaluate(g, 'walk');
  assert.equal(evaluate(g, 'walk'), a);
  assert.equal(evaluate(JSON.parse(JSON.stringify(g)), 'walk'), a);
});

test('random and mutated genomes are always valid', () => {
  const r = rng(11);
  let g = randomGenome(r);
  for (let k = 0; k < 2000; k++) {
    assert.ok(isValid(g));
    for (const nd of g.nodes) assert.equal(nd.w.length, HIDDEN);
    for (const e of g.edges) assert.equal(e.w.length, HIDDEN + 1);
    g = mutate(g, r);
    if (k % 200 === 0) g = randomGenome(r);
  }
});

test('mutation leaves the parent untouched; fixed-body mutation keeps the body', () => {
  const r = rng(2);
  const p = randomGenome(r);
  const copy = clone(p);
  const child = mutate(p, r, { structural: false });
  assert.deepEqual(p, copy);
  assert.equal(child.nodes.length, p.nodes.length);
  assert.deepEqual(child.edges.map((e) => [e.a, e.b, e.muscle]), p.edges.map((e) => [e.a, e.b, e.muscle]));
  child.nodes.forEach((nd, i) => assert.deepEqual([nd.x, nd.y], [p.nodes[i].x, p.nodes[i].y]));
});

test('hills start flat and differ by seed', () => {
  const a = makeTerrain('hills', 1);
  const b = makeTerrain('hills', 2);
  assert.equal(a.height(0), 0);
  assert.equal(a.height(1.9), 0);
  assert.notEqual(a.height(10), b.height(10));
  assert.ok(Math.abs(a.height(20)) < 1.5);
});

test('evolution improves walking', () => {
  const ev = new Evolution({ task: 'walk', popSize: 60, seed: 1 });
  for (let g = 0; g < 25; g++) ev.stepSync();
  const h = ev.history;
  assert.ok(h.at(-1).best > h[0].best + 2, `best went from ${h[0].best} to ${h.at(-1).best}`);
  assert.ok(h.at(-1).best >= Math.max(...h.slice(0, -1).map((x) => x.best)) - 1e-9, 'elitism keeps the best');
});

test('without senses, brain inputs other than the clock are zero', () => {
  const sim = new Sim(randomGenome(rng(9)), { sensors: false });
  for (let k = 0; k < 200; k++) sim.step();
  assert.deepEqual(Array.from(sim.inputs.slice(2, 5)), [0, 0, 0]);
  assert.ok(sim.inputs.slice(6).every((v) => v === 0));
});

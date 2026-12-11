// 2D physics for one creature and the neural network that drives it. Every node is a 1 kg point
// mass, moved by Verlet integration. Bones are rigid: distance constraints, solved iteratively.
// Muscles are damped springs whose rest length the brain sets, with a capped force, a capped
// rate of change, and hard stops at half and 1.6 times their rest length. (An earlier version made muscles rigid constraints too. Muscles in a stiff
// mesh then fight each other, the solver turns that fight into free energy, and evolution found
// it at once: random creatures "walked" at 6 m/s by bouncing through the air.) Everything here runs identically in the browser, in Web
// Workers and in Node, so a creature's score can be replayed exactly.

import { FIXED_INPUTS, HIDDEN } from './genome.js';
import { makeTerrain } from './terrain.js';

export const DT = 1 / 120;
export const ITERATIONS = 8;
export const GRAVITY = 9.81;
const DAMPING = 0.999;
const MUSCLE_K = 300; // N/m
const MUSCLE_DAMPING = 10; // N s/m
export const MUSCLE_MAX_FORCE = 30; // N; each node weighs 9.8 N
const MUSCLE_SPEED = 1.2; // fastest change of a muscle's rest length, in rest lengths per second
const MUSCLE_MIN = 0.5; // hard limits on a muscle's length, in rest lengths
const MUSCLE_MAX = 1.6;
const FRICTION_SCALE = 1.5; // a node's friction gene (0.05-0.95) times this is its friction coefficient
const MAX_SPEED = 40; // m/s; anything faster is the physics blowing up, not a creature moving
export const DEAD = -10; // the score of a creature whose physics blew up

export const TASKS = {
  walk: { terrain: 'flat', seconds: 15, label: 'Walk', unit: 'm' },
  hills: { terrain: 'hills', terrainSeed: 1, seconds: 15, label: 'Hills', unit: 'm' },
  jump: { terrain: 'flat', seconds: 8, label: 'Jump', unit: 'm' },
};

export class Sim {
  constructor(genome, { terrain = makeTerrain('flat'), sensors = true, uniformFriction = null } = {}) {
    this.genome = genome;
    this.terrain = terrain;
    this.sensors = sensors;
    const nodes = genome.nodes;
    const n = nodes.length;
    this.n = n;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.ox = new Float64Array(n);
    this.oy = new Float64Array(n);
    this.contact = new Uint8Array(n);
    this.push = new Float64Array(n);
    this.ax = new Float64Array(n);
    this.ay = new Float64Array(n);
    this.friction = Float64Array.from(nodes, (nd) => uniformFriction ?? nd.friction);
    // start with the centroid at x = 0 and the lowest node just above the ground
    const cx = nodes.reduce((s, nd) => s + nd.x, 0) / n;
    const miny = Math.min(...nodes.map((nd) => nd.y));
    for (let i = 0; i < n; i++) {
      this.x[i] = this.ox[i] = nodes[i].x - cx;
      this.y[i] = this.oy[i] = nodes[i].y - miny + 0.02 + terrain.height(nodes[i].x - cx);
    }
    const edges = genome.edges;
    this.m = edges.length;
    this.ea = Int32Array.from(edges, (e) => e.a);
    this.eb = Int32Array.from(edges, (e) => e.b);
    this.rest = Float64Array.from(edges, (e) => Math.hypot(nodes[e.a].x - nodes[e.b].x, nodes[e.a].y - nodes[e.b].y));
    this.target = Float64Array.from(this.rest);
    this.isMuscle = Uint8Array.from(edges, (e) => (e.muscle ? 1 : 0));
    this.activation = new Float64Array(this.m);
    this.inputs = new Float64Array(FIXED_INPUTS + n);
    this.hidden = new Float64Array(HIDDEN);
    this.startAngle = this.angle();
    this.startX = this.centroidX();
    this.prevCx = this.startX;
    this.prevCy = this.centroidY();
    this.t = 0;
    this.dead = false;
  }

  centroidX() {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.x[i];
    return s / this.n;
  }

  centroidY() {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.y[i];
    return s / this.n;
  }

  angle() {
    return Math.atan2(this.y[1] - this.y[0], this.x[1] - this.x[0]);
  }

  /** Height of the lowest node above the ground beneath it. */
  clearance() {
    let c = Infinity;
    for (let i = 0; i < this.n; i++) c = Math.min(c, this.y[i] - this.terrain.height(this.x[i]));
    return c;
  }

  think() {
    const g = this.genome;
    const inp = this.inputs;
    const phase = 2 * Math.PI * g.freq * this.t;
    inp[0] = Math.sin(phase);
    inp[1] = Math.cos(phase);
    inp[5] = 1;
    if (this.sensors) {
      let tilt = this.angle() - this.startAngle;
      tilt = Math.atan2(Math.sin(tilt), Math.cos(tilt));
      const cx = this.centroidX();
      const cy = this.centroidY();
      inp[2] = tilt / Math.PI;
      inp[3] = Math.max(-1, Math.min(1, (cx - this.prevCx) / DT / 3));
      inp[4] = Math.max(-1, Math.min(1, (cy - this.prevCy) / DT / 3));
      this.prevCx = cx;
      this.prevCy = cy;
      for (let i = 0; i < this.n; i++) inp[FIXED_INPUTS + i] = this.contact[i] ? 1 : -1;
    } else {
      inp[2] = inp[3] = inp[4] = 0;
      for (let i = 0; i < this.n; i++) inp[FIXED_INPUTS + i] = 0;
    }
    for (let h = 0; h < HIDDEN; h++) {
      const w = g.wIn[h];
      let s = 0;
      for (let k = 0; k < FIXED_INPUTS; k++) s += w[k] * inp[k];
      for (let i = 0; i < this.n; i++) s += g.nodes[i].w[h] * inp[FIXED_INPUTS + i];
      this.hidden[h] = Math.tanh(s);
    }
    for (let j = 0; j < this.m; j++) {
      if (!this.isMuscle[j]) continue;
      const w = g.edges[j].w;
      let s = w[HIDDEN];
      for (let h = 0; h < HIDDEN; h++) s += w[h] * this.hidden[h];
      const a = Math.tanh(s);
      this.activation[j] = a;
      const want = this.rest[j] * (1 + g.edges[j].amp * a);
      const maxStep = MUSCLE_SPEED * this.rest[j] * DT;
      this.target[j] += Math.max(-maxStep, Math.min(maxStep, want - this.target[j]));
    }
  }

  step() {
    if (this.dead) return;
    this.think();
    const { x, y, ox, oy, n, ax, ay } = this;
    ax.fill(0);
    ay.fill(-GRAVITY);
    for (let j = 0; j < this.m; j++) {
      if (!this.isMuscle[j]) continue;
      const a = this.ea[j];
      const b = this.eb[j];
      const dx = x[b] - x[a];
      const dy = y[b] - y[a];
      const d = Math.hypot(dx, dy) || 1e-9;
      const ux = dx / d;
      const uy = dy / d;
      const stretchRate = ((x[b] - ox[b] - x[a] + ox[a]) * ux + (y[b] - oy[b] - y[a] + oy[a]) * uy) / DT;
      let f = MUSCLE_K * (d - this.target[j]) + MUSCLE_DAMPING * stretchRate; // > 0 pulls together
      f = Math.max(-MUSCLE_MAX_FORCE, Math.min(MUSCLE_MAX_FORCE, f));
      ax[a] += f * ux;
      ay[a] += f * uy;
      ax[b] -= f * ux;
      ay[b] -= f * uy;
    }
    const dt2 = DT * DT;
    for (let i = 0; i < n; i++) {
      const vx = (x[i] - ox[i]) * DAMPING;
      const vy = (y[i] - oy[i]) * DAMPING;
      ox[i] = x[i];
      oy[i] = y[i];
      x[i] += vx + ax[i] * dt2;
      y[i] += vy + ay[i] * dt2;
    }
    const h = this.terrain.height;
    const push = this.push;
    push.fill(0);
    for (let it = 0; it < ITERATIONS; it++) {
      for (let j = 0; j < this.m; j++) {
        const a = this.ea[j];
        const b = this.eb[j];
        const dx = x[b] - x[a];
        const dy = y[b] - y[a];
        const d = Math.hypot(dx, dy) || 1e-9;
        let goal = this.rest[j];
        if (this.isMuscle[j]) {
          // muscles are springs, but tendons stop them stretching or shrinking too far
          const lo = MUSCLE_MIN * this.rest[j];
          const hi = MUSCLE_MAX * this.rest[j];
          if (d >= lo && d <= hi) continue;
          goal = d < lo ? lo : hi;
        }
        const c = ((d - goal) / d) * 0.5;
        x[a] += dx * c;
        y[a] += dy * c;
        x[b] -= dx * c;
        y[b] -= dy * c;
      }
      for (let i = 0; i < n; i++) {
        const gy = h(x[i]);
        if (y[i] < gy) {
          push[i] += gy - y[i];
          y[i] = gy;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const touching = push[i] > 0 || y[i] <= h(x[i]) + 1e-4;
      this.contact[i] = touching ? 1 : 0;
      if (push[i] > 0) {
        // Coulomb friction: the ground can stop at most mu x (how hard it pushed up) of sliding
        const slide = x[i] - ox[i];
        const stop = Math.min(Math.abs(slide), FRICTION_SCALE * this.friction[i] * push[i]);
        x[i] -= Math.sign(slide) * stop;
      }
      const speed = Math.hypot(x[i] - ox[i], y[i] - oy[i]) / DT;
      if (!(speed < MAX_SPEED)) this.dead = true; // also catches NaN
    }
    this.t += DT;
  }
}

export function terrainFor(task, terrainSeed) {
  const spec = TASKS[task];
  return makeTerrain(spec.terrain, terrainSeed ?? spec.terrainSeed ?? 1);
}

/** Score one genome on a task: metres travelled to the right (walk, hills), or the greatest
 * height the lowest point of the body reaches after the first second (jump). */
export function evaluate(genome, task = 'walk', { sensors = true, terrainSeed, uniformFriction = null } = {}) {
  const spec = TASKS[task];
  const sim = new Sim(genome, { terrain: terrainFor(task, terrainSeed), sensors, uniformFriction });
  const steps = Math.round(spec.seconds / DT);
  let best = 0;
  for (let s = 0; s < steps; s++) {
    sim.step();
    if (sim.dead) return DEAD;
    if (task === 'jump' && sim.t >= 1) best = Math.max(best, sim.clearance());
  }
  return task === 'jump' ? best : sim.centroidX() - sim.startX;
}

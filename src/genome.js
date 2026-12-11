// A creature's genome: a body (point masses joined by rigid bones and contracting muscles) and a
// brain (a small neural network that sets every muscle's length, many times a second).
//
// Weights live on the parts they belong to: each node carries the weights of its touch sensor,
// each edge carries the weights of its muscle output. Adding or removing a node or a muscle
// therefore never scrambles the rest of the brain.

export const HIDDEN = 8;
export const FIXED_INPUTS = 6; // clock sin, clock cos, tilt, velocity x, velocity y, bias
const BOX = { x0: -0.2, x1: 1.6, y0: 0, y1: 1.2 };
const SYLLABLES = ['ba', 'zu', 'mo', 'ki', 'lo', 'pe', 'ra', 'nu', 'vi', 'go', 'shi', 'ta', 'bo', 'ri',
  'mu', 'fe', 'dra', 'po', 'wi', 'ze', 'qua', 'lu', 'ny', 'tor'];

const vec = (r, n, s) => Array.from({ length: n }, () => r.normal() * s);

export function makeName(r) {
  const n = 2 + r.int(2);
  let s = '';
  for (let i = 0; i < n; i++) s += r.pick(SYLLABLES);
  return s[0].toUpperCase() + s.slice(1);
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function makeEdge(r, a, b, muscle) {
  return { a, b, muscle, amp: r.range(0.1, 0.35), w: vec(r, HIDDEN + 1, 0.8) };
}

function hasEdge(g, a, b) {
  return g.edges.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
}

function components(n, edges) {
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const e of edges) parent[find(e.a)] = find(e.b);
  return Array.from({ length: n }, (_, i) => find(i));
}

export function isValid(g) {
  const n = g.nodes.length;
  if (n < 3 || n > 12) return false;
  if (!g.edges.some((e) => e.muscle)) return false;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) if (dist(g.nodes[i], g.nodes[j]) < 0.15) return false;
  }
  const degree = new Array(n).fill(0);
  for (const e of g.edges) {
    if (e.a === e.b || e.a >= n || e.b >= n) return false;
    const L = dist(g.nodes[e.a], g.nodes[e.b]);
    if (L < 0.15 || L > 1.6) return false;
    degree[e.a]++;
    degree[e.b]++;
  }
  if (degree.some((d) => d < 2)) return false;
  const c = components(n, g.edges);
  return c.every((x) => x === c[0]);
}

function connectNearest(g, r, i, k) {
  const others = g.nodes.map((nd, j) => [dist(g.nodes[i], nd), j]).filter(([, j]) => j !== i)
    .sort((a, b) => a[0] - b[0]);
  let added = 0;
  for (const [, j] of others) {
    if (added >= k) break;
    if (!hasEdge(g, i, j)) {
      g.edges.push(makeEdge(r, i, j, r.chance(0.5)));
      added++;
    }
  }
}

export function randomGenome(r, { hue } = {}) {
  for (;;) {
    const g = {
      name: makeName(r),
      hue: hue ?? r.range(0, 360),
      freq: r.range(0.5, 2.0),
      wIn: Array.from({ length: HIDDEN }, () => vec(r, FIXED_INPUTS, 0.8)),
      nodes: [],
      edges: [],
    };
    const n = 3 + r.int(4);
    let tries = 0;
    while (g.nodes.length < n && tries++ < 200) {
      const p = { x: r.range(0, 1.2), y: r.range(0, 0.9) };
      if (g.nodes.every((q) => dist(p, q) > 0.3)) {
        g.nodes.push({ ...p, friction: r.range(0.1, 0.9), w: vec(r, HIDDEN, 0.8) });
      }
    }
    for (let i = 0; i < g.nodes.length; i++) connectNearest(g, r, i, 2);
    // join separate pieces through their closest pair of nodes
    for (let guard = 0; guard < 20; guard++) {
      const c = components(g.nodes.length, g.edges);
      if (c.every((x) => x === c[0])) break;
      let best = null;
      for (let i = 0; i < g.nodes.length; i++) {
        for (let j = 0; j < g.nodes.length; j++) {
          if (c[i] !== c[j] && (!best || dist(g.nodes[i], g.nodes[j]) < best[0])) best = [dist(g.nodes[i], g.nodes[j]), i, j];
        }
      }
      g.edges.push(makeEdge(r, best[1], best[2], r.chance(0.5)));
    }
    if (!g.edges.some((e) => e.muscle)) g.edges[r.int(g.edges.length)].muscle = true;
    if (isValid(g)) return g;
  }
}

export function clone(g) {
  return JSON.parse(JSON.stringify(g));
}

function jiggle(arr, r, rate, size) {
  for (let i = 0; i < arr.length; i++) {
    if (r.chance(rate)) arr[i] += r.normal() * size;
    if (r.chance(rate * 0.1)) arr[i] = r.normal() * 0.8;
  }
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function mutateWeights(g, r) {
  for (const row of g.wIn) jiggle(row, r, 0.1, 0.4);
  for (const nd of g.nodes) jiggle(nd.w, r, 0.1, 0.4);
  for (const e of g.edges) jiggle(e.w, r, 0.1, 0.4);
  if (r.chance(0.2)) g.freq = clamp(g.freq * Math.exp(r.normal() * 0.15), 0.25, 3);
  for (const e of g.edges) if (r.chance(0.1)) e.amp = clamp(e.amp + r.normal() * 0.05, 0.05, 0.45);
  for (const nd of g.nodes) if (r.chance(0.1)) nd.friction = clamp(nd.friction + r.normal() * 0.1, 0.05, 0.95);
  g.hue = (g.hue + r.normal() * 3 + 360) % 360; // lineages keep their colour, slowly drifting
}

function mutateBody(g, r) {
  for (const nd of g.nodes) {
    if (r.chance(0.1)) {
      nd.x = clamp(nd.x + r.normal() * 0.06, BOX.x0, BOX.x1);
      nd.y = clamp(nd.y + r.normal() * 0.06, BOX.y0, BOX.y1);
    }
  }
  if (r.chance(0.04)) { // add a node, wired to its nearest neighbours
    g.nodes.push({ x: r.range(BOX.x0, BOX.x1), y: r.range(BOX.y0, BOX.y1), friction: r.range(0.1, 0.9),
      w: vec(r, HIDDEN, 0.3) });
    connectNearest(g, r, g.nodes.length - 1, 2 + r.int(2));
  }
  if (r.chance(0.04) && g.nodes.length > 3) { // remove a node and its edges
    const k = r.int(g.nodes.length);
    g.nodes.splice(k, 1);
    g.edges = g.edges.filter((e) => e.a !== k && e.b !== k)
      .map((e) => ({ ...e, a: e.a > k ? e.a - 1 : e.a, b: e.b > k ? e.b - 1 : e.b }));
  }
  if (r.chance(0.05)) { // add an edge
    const a = r.int(g.nodes.length);
    const b = r.int(g.nodes.length);
    if (a !== b && !hasEdge(g, a, b)) g.edges.push(makeEdge(r, a, b, r.chance(0.5)));
  }
  if (r.chance(0.05) && g.edges.length > 3) g.edges.splice(r.int(g.edges.length), 1);
  if (r.chance(0.05)) { // a bone becomes a muscle or the reverse
    const e = r.pick(g.edges);
    e.muscle = !e.muscle;
  }
}

/** A mutated copy. Body changes that break the creature (disconnected parts, a node held by
 * one edge, overlapping nodes, no muscles) are thrown away and only the brain change is kept. */
export function mutate(parent, r, { structural = true } = {}) {
  const g = clone(parent);
  mutateWeights(g, r);
  if (!structural) return g;
  const backup = clone(g);
  mutateBody(g, r);
  return isValid(g) ? g : backup;
}

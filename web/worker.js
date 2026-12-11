// Scores a batch of genomes off the main thread.
import { evaluate } from '../src/sim.js';

self.onmessage = (e) => {
  const { id, genomes, task, opts } = e.data;
  self.postMessage({ id, scores: genomes.map((g) => evaluate(g, task, opts)) });
};

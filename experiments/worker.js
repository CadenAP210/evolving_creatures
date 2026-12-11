import { parentPort } from 'node:worker_threads';
import { evaluate } from '../src/sim.js';

parentPort.on('message', ({ id, genomes, task, opts }) => {
  parentPort.postMessage({ id, scores: genomes.map((g) => evaluate(g, task, opts)) });
});

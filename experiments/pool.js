import { Worker } from 'node:worker_threads';
import os from 'node:os';

export class Pool {
  constructor(size = os.cpus().length) {
    this.workers = Array.from({ length: size }, () => new Worker(new URL('./worker.js', import.meta.url)));
    this.nextId = 0;
    this.evaluate = this.evaluate.bind(this);
  }

  run(w, msg) {
    return new Promise((resolve) => {
      const id = this.nextId++;
      const on = (m) => {
        if (m.id !== id) return;
        w.off('message', on);
        resolve(m.scores);
      };
      w.on('message', on);
      w.postMessage({ ...msg, id });
    });
  }

  async evaluate(genomes, task, opts) {
    const k = this.workers.length;
    const size = Math.ceil(genomes.length / k);
    const parts = await Promise.all(this.workers.map((w, i) =>
      this.run(w, { genomes: genomes.slice(i * size, (i + 1) * size), task, opts })));
    return parts.flat();
  }

  close() {
    for (const w of this.workers) w.terminate();
  }
}

// A pool of module workers. Falls back to the main thread if workers are unavailable
// (for example when the page is opened from a file:// URL).
import { evaluateAll } from '../src/evolution.js';

export class Pool {
  constructor(size = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1))) {
    this.workers = [];
    this.nextId = 0;
    try {
      for (let i = 0; i < size; i++) {
        this.workers.push(new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }));
      }
    } catch {
      this.workers = [];
    }
    this.evaluate = this.evaluate.bind(this);
  }

  run(worker, msg) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const onMessage = (e) => {
        if (e.data.id !== id) return;
        worker.removeEventListener('message', onMessage);
        resolve(e.data.scores);
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', reject, { once: true });
      worker.postMessage({ ...msg, id });
    });
  }

  async evaluate(genomes, task, opts) {
    if (this.workers.length === 0) return evaluateAll(genomes, task, opts);
    const k = this.workers.length;
    const size = Math.ceil(genomes.length / k);
    const parts = await Promise.all(this.workers.map((w, i) =>
      this.run(w, { genomes: genomes.slice(i * size, (i + 1) * size), task, opts })));
    return parts.flat();
  }
}

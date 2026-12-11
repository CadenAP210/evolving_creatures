// The evolutionary loop: score everyone, keep the best few unchanged, and fill the rest of the
// next generation with mutated children of tournament winners. There is no crossover: bodies
// differ too much for two parents to combine meaningfully.

import { mutate, randomGenome } from './genome.js';
import { DEAD, evaluate } from './sim.js';
import { rng } from './rng.js';

export function evaluateAll(genomes, task, opts) {
  return genomes.map((g) => evaluate(g, task, opts));
}

export class Evolution {
  constructor({ task = 'walk', popSize = 150, seed = 1, sensors = true, structural = true, elite = 0.05,
    tournament = 3, uniformFriction = null } = {}) {
    Object.assign(this, { task, popSize, seed, sensors, structural, elite, tournament, uniformFriction });
    this.r = rng(seed);
    this.population = Array.from({ length: popSize }, () => randomGenome(this.r));
    this.generation = 0;
    this.history = []; // per generation: { generation, best, median, alive, champion }
  }

  /** Run one generation. `evaluate(genomes, task, opts)` may return numbers or a Promise. */
  async step(evaluator = evaluateAll) {
    const scores = await evaluator(this.population, this.task, this.simOptions());
    return this.advance(scores);
  }

  stepSync(evaluator = evaluateAll) {
    return this.advance(evaluator(this.population, this.task, this.simOptions()));
  }

  simOptions() {
    return { sensors: this.sensors, uniformFriction: this.uniformFriction };
  }

  advance(scores) {
    const n = this.population.length;
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => scores[b] - scores[a]);
    const sorted = order.map((i) => scores[i]);
    const champion = this.population[order[0]];
    const record = {
      generation: this.generation,
      best: sorted[0],
      median: sorted[Math.floor(n / 2)],
      alive: scores.filter((s) => s !== DEAD).length / n,
      champion,
      scores: sorted,
    };
    this.history.push(record);
    this.lastRanked = order.map((i) => this.population[i]); // the generation just scored, best first
    const next = [];
    const nElite = Math.max(1, Math.round(this.elite * this.popSize));
    for (let k = 0; k < nElite; k++) next.push(this.population[order[k]]);
    while (next.length < this.popSize) {
      let winner = this.r.int(n);
      for (let k = 1; k < this.tournament; k++) {
        const c = this.r.int(n);
        if (scores[c] > scores[winner]) winner = c;
      }
      next.push(mutate(this.population[winner], this.r, { structural: this.structural }));
    }
    this.population = next;
    this.generation++;
    return record;
  }
}

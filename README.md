# evolving_creatures

Little 2D creatures made of joints, rigid bones and springy muscles, each run by a tiny neural network, evolve to walk, cross hills and jump. Everything runs in the browser in plain JavaScript, with no libraries and no build step.

**Play it: https://cadenap210.github.io/evolving_creatures/**

![the app](results/app.jpg)

*Generation 305 of a walking run at the end of its 15 seconds, while evolution has already reached generation 446. The leader is drawn solid, and the rest of its generation's top 40 are faint lines behind it, all replaying the same 15 seconds.*

## Play with it

```
git clone https://github.com/CadenAP210/evolving_creatures
cd evolving_creatures
python3 -m http.server 8000      # or any static file server
# open http://localhost:8000
```

1. Pick a goal: **walk**, **hills** or **jump**.
2. Press **Evolve**. Each generation is scored on every CPU core using Web Workers.
3. The stage replays the latest generation, with the leader drawn solid and the rest faintly behind.

You can also:
- **Replay record holders:** select any creature in the record holders list.
- **Save creatures:** keep ones you like in the browser, and export or import them as JSON.
- **Change the rules:** turn off the brains' senses or freeze body evolution, and see what changes.

A page opened straight from the file system can't start Web Workers. It still works, but evolves on the main thread, more slowly.

## How a creature works

**Body:**
- 3 to 12 joints, each a 1 kg point mass with its own foot friction. Darker joints grip harder.
- **Bones** are rigid distance constraints.
- **Muscles** are damped springs. The brain sets each muscle's rest length within ±5–45% (the range is evolved per muscle).
- Muscles have three physical limits: force (30 N, about three body weights per joint), how fast their length can change (1.2 rest lengths per second), and hard stops at 0.5× and 1.6× rest length.

**Brain:** 8 hidden neurons. The inputs are:
- a sine and cosine clock at an evolved frequency;
- a touch sensor on every joint;
- body tilt;
- horizontal and vertical speed.

There is one output per muscle. Weights are stored on the parts they belong to (touch weights on joints, output weights on muscles), so adding or removing a limb never scrambles the rest of the brain.

**Evolution:**
- 150 creatures per generation.
- The best 5% pass on unchanged.
- Everyone else in the next generation is a mutated child of a 3-way tournament winner.
- Mutations change weights, muscle ranges, foot grip and the clock. They also change the body: moving joints, adding or removing joints and edges, and turning a bone into a muscle or back.
- Mutations that would break the body (a disconnected piece, a joint held by one edge, no muscles) are thrown away.
- There is no crossover: bodies differ too much for two parents to combine meaningfully.

**Physics:**
- Verlet integration at 120 Hz with 8 constraint passes per step.
- Ground contact uses Coulomb friction: grip is proportional to how hard a foot presses down.

**Scores:**
- **Walk** and **hills:** metres the body's centre moves right in 15 s.
- **Jump:** the greatest height of the *lowest* joint after the first second, so the whole body has to leave the ground.

## Results

Every number here comes from `node experiments/run.js` (13 minutes on 8 cores). Each setup was run 5 times, with 5 random seeds, for 200 generations of 150 creatures. Medians are over the 5 runs.

![progress](results/progress.svg)

*Best score per generation (line: median of 5 runs; band: their range), and the population median.*

| goal | best after 200 generations, median of 5 runs | range | 3-joint winners |
|---|---:|---:|---:|
| walk | 38.6 m (2.6 m/s) | 36.5–42.4 m | 3 of 5 |
| hills | 33.6 m | 22.6–34.9 m | 2 of 5 |
| jump | 0.93 m off the ground | 0.73–1.66 m | 2 of 5 |

![champions](results/champions.svg)

**What evolved: mostly inchworms.**
- The most common winner is the simplest possible body: a triangle of three muscles.
- One foot grips and another slides. The creature pulls the slippery foot in and pushes the grippy one forward, many times a second. Real inchworms and snails use the same trick, differential friction.
- Bigger bodies did evolve (up to 7 joints) and sometimes won, but extra joints add mass without adding much thrust.

### What each ingredient is worth (walking)

![ablations](results/ablations.svg)

| setup | best after 200 generations, median of 5 runs |
|---|---:|
| everything evolves | 38.6 m |
| brains get only the clock (no touch, tilt or speed) | **42.7 m** |
| body fixed at its random starting shape | 16.0 m |
| every foot has the same grip | 23.4 m |

**Body evolution matters most.**
- Fixed random bodies reach well under half the distance.
- Most random bodies are simply bad at moving. Evolving the body is how the population finds a good one, and the brain can't make up for a bad one.

**Senses didn't help on flat ground.**
- Brains with nothing but a clock did as well as brains that could feel the ground, or slightly better. The difference is within run-to-run spread: open-loop runs ranged 30.0–46.5 m.
- On flat ground a fixed rhythm is a perfectly good gait. Extra inputs mostly add weights that mutation can break.
- I expected sensing to matter on hills. I didn't test that here; it's an obvious next experiment.

**Foot grip is part of how they move.**
- With every foot the same, they still walk 23 m, by pressing harder on one foot than the other.
- But evolvable grip is worth about 65% more distance (38.6 m against 23.4 m).

### Do champions handle ground they never saw?

Hill creatures are trained on a single hill course. Each champion was then tested on 20 other hill courses with the same roughness but different shapes.

![transfer](results/transfer.svg)

**Walkers trained on flat ground do badly on hills.**
- They keep only about 30% of their flat-ground distance: a median of 11.4 m on unseen hills against 38.6 m on the flat.
- The inchworm stroke stalls on uphill stretches.

**Hill training mostly carries over.**
- Hill champions keep most of their distance on courses they never saw: a median of 30.8 m on unseen courses against 33.6 m on the training course.
- Four of the five also walk about as well on flat ground.
- Not perfectly: two of the five get stuck on at least one unseen course, managing only 7–11 m there.

## Physics cheats found along the way

Evolution is very good at finding bugs in a physics engine. Each version below was caught because the creatures got suspiciously good:

1. **Muscles as hard constraints.**
   - In a stiff mesh, several muscles fight over the same joints. The constraint solver turns that fight into free energy.
   - Random creatures "walked" at 6 m/s by bouncing through the air, and evolution pushed them to 15 m/s.
   - Fix: muscles became force-limited springs.
2. **Perfect grip.**
   - Feet stopped dead whenever they touched the ground, however lightly.
   - Fix: Coulomb friction.
3. **Rubber-band muscles.**
   - With only a force limit, a muscle could be pulled out to 2.5× its length. Jumpers used that as a catapult, getting even their lowest joint 1.7 m off the ground.
   - Fix: hard stops at 0.5× and 1.6× rest length.

The current engine passes an energy audit: a creature's mechanical energy never exceeds the work its muscles did (`test/sim.test.js`).

## Code

| | |
|---|---|
| `src/sim.js` | physics, brain, tasks and scoring |
| `src/genome.js` | random bodies, mutation, validity checks |
| `src/evolution.js` | selection loop |
| `src/terrain.js` | flat ground and seeded hills |
| `src/rng.js` | seeded random numbers, so every run and replay repeats exactly |
| `index.html`, `web/` | the app: canvas renderer, chart, records, saving, Web Worker pool |
| `experiments/` | the results above (Node worker threads, hand-written SVG charts) |
| `test/` | `npm test`: physics checks (free fall, rigid bodies, the energy audit), determinism, mutation validity, that evolution improves |

Requires Node 20 or newer for the tests and experiments. The app needs only a modern browser.

## License

MIT

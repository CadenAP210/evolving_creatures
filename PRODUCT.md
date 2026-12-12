# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Portfolio viewers: college admissions readers, internship and job recruiters, and other engineers who open the link from Caden's GitHub or résumé, mostly on a laptop or desktop. They give it a few minutes to judge whether the work is real, interesting and well made.

## Product Purpose
An in-browser evolution sandbox: 2D creatures built from joints, rigid bones and force-limited muscles, each driven by an 8-neuron brain, evolve over generations to walk, cross hills or jump. Success is a visitor who presses Evolve, watches a population go from flailing to an inchworm gait within a minute, and comes away understanding that the body and brain both evolved, with the README's measured results behind it.

## Positioning
Everything is from scratch in plain JavaScript with no libraries: a Verlet physics engine that passes an energy audit, Coulomb friction, evolvable foot grip, and Web Worker parallel scoring. The project's results are honest and measured (5 seeds × 200 generations), including the physics cheats evolution found and how each was fixed.

## Operating Context
Opened as a GitHub Pages link (https://cadenap210.github.io/evolving_creatures/) next to the repository README, which holds the experiments, charts and write-up. Desktop browsers with mouse and keyboard first; phones should still work.

## Capabilities and Constraints
- Goals: walk, hills, jump. Controls: Evolve, replay speed (1×/2×/4×), show the whole generation, population size, random seed, brains-can-feel toggle, bodies-can-evolve toggle, start over.
- Progress chart (best and median score per generation), record holders list (select to replay), saved creatures with save, export and import as JSON (stored in the browser).
- Scoring runs on every CPU core through Web Workers; falls back to the main thread when opened from the file system.
- Static site: index.html, web/style.css, web/app.js, src/*.js. No build step, no dependencies. Tests run with `npm test` in Node and must keep passing.
- The stage replays the latest generation: the leader drawn solid, up to 39 others faintly behind.

## Brand Commitments
Author: Caden Pitcher (CadenAP210). Copy is plain and honest; no hype, no invented claims.

Standing preference (chosen 2026-12-12): the category standard, executed with full craft. For this project that is a clean dark simulation dashboard: the stage in the middle, tidy control panels around it. Quality bar: Observable / Distill (precise charts, calm explanatory UI) and Chrome DevTools (dense, technical, nothing decorative). The same conventional treatment applies across all of Caden's project front ends, each tuned to its own subject; no themed visual worlds.

## Evidence on Hand
README results and figures in results/ (progress.svg, champions.svg, ablations.svg, transfer.svg, app.jpg). Real measured numbers only; no testimonials or usage figures exist and none should be invented.

## Product Principles
- The simulation is the hero: the creatures should be on screen and moving within seconds.
- Show the mechanism, not just the result: generations, the leader against the pack, the score climbing.
- Honest science: every number shown is computed live or comes from the experiments.
- Plain words over jargon for the controls; the README holds the depth.

## Accessibility & Inclusion
Keyboard reachable controls with visible focus, readable contrast, respect prefers-reduced-motion. No formal standard set.

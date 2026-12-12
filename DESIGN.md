---
name: Evolving creatures
description: A clean dark simulation workbench for watching creatures evolve.
colors:
  bg: "#0d1117"
  panel: "#151b23"
  raised: "#1c232d"
  line: "#262e39"
  line-strong: "#353f4c"
  text: "#e6edf3"
  muted: "#8b96a3"
  faint: "#808b99"
  accent-green: "#3fb950"
  accent-green-strong: "#56d364"
  accent-ink: "#04260f"
  median-blue: "#6ca4f8"
  muscle-coral: "#f2755f"
  bone: "#d7dee6"
typography:
  title:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  readout:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.3
    fontFeature: "tnum"
  body:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  pane-heading:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "13px"
    fontWeight: 600
  label:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "12px"
    fontWeight: 400
rounded:
  control: "6px"
  segment: "4px"
spacing:
  pane-x: "16px"
  pane-y: "14px"
  bar-x: "20px"
  bar-y: "12px"
components:
  button-primary:
    backgroundColor: "{colors.accent-green}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.control}"
    padding: "9px 18px"
  button-primary-hover:
    backgroundColor: "{colors.accent-green-strong}"
  button-primary-running:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
  button-quiet:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  segmented:
    backgroundColor: "{colors.bg}"
    rounded: "{rounded.control}"
    padding: "3px"
  segment-selected:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.segment}"
    padding: "5px 14px"
  input-number:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "5px 8px"
    width: "96px"
---

# Design System: Evolving creatures

## Overview
**Creative North Star: "The Instrument Bench"**

The page is a workbench for one experiment. The simulation stage is the largest and darkest surface; everything else is a quiet instrument around it: a top bar with the goal and the one primary action, an inspector column of panes, and a slim replay bar. The craft bar is Observable and Chrome DevTools: precise, dense, labelled, nothing decorative. Colour carries data, not mood.

The previous themed looks (graph paper and ink, a field-guide plate) were rejected in favour of the category standard executed carefully.

**Key Characteristics:**
- One saturated colour, green, and it always means "best" or "go".
- Numbers are tabular and live; every number on screen is computed.
- Panes separated by hairlines, never cards.

## Colors
Near-neutral blue-greys with one green accent and two data colours.

### Primary
- **Signal Green** (#3fb950): the Evolve button, the best-score series, a joint gripping the ground, the selected record, switches when on.

### Secondary
- **Median Blue** (#6ca4f8): the median series and focus rings.
- **Muscle Coral** (#f2755f): creature muscles only, on the stage.

### Neutral
- **Stage Black** (#0d1117): page and stage ground, input wells.
- **Panel** (#151b23) and **Raised** (#1c232d): bars and inspector, then buttons and selected segments.
- **Hairline** (#262e39) and **Strong Hairline** (#353f4c): pane dividers and control borders.
- **Text** (#e6edf3), **Muted** (#8b96a3), **Faint** (#808b99): primary, secondary and hint text; Faint still clears 4.5:1 on Panel.

### Named Rules
**The Green Means Best Rule.** Green appears only for the primary action, the best series and success states; never decoration.

## Typography
**UI font:** the platform system stack for everything, with tabular figures wherever numbers sit in columns or update live.

### Hierarchy
- **Title** (600, 17px, -0.01em): the project name in the top bar.
- **Readout** (600, 17px, tabular): Generation and Best in the top bar.
- **Body** (400, 14px, 1.45): controls and lists.
- **Pane heading** (600, 13px): Progress, Record holders, Saved, Settings.
- **Label** (400, 12px): legends, hints, chart ticks, secondary record detail.

## Layout
A two-row app shell: top bar, then a workbench grid of stage (fluid) and inspector (360px). The inspector scrolls on its own. Under 1000px the inspector stacks below a 56vh stage; under 560px the goal control takes its own row. Panes use 14px/16px padding; the top bar 12px/20px.

## Elevation & Depth
Flat with tonal layering: Stage Black under Panel under Raised. The only shadow is a 1px drop under the selected segment (0 1px 2px rgba(0,0,0,0.4)).

## Shapes
6px radius on controls and the stage caption, 4px on segments inside a segmented control, full rounds on switches and lineage dots. Everything else is square and divided by 1px hairlines.

## Components
- **Primary button:** green fill, dark green text, play icon; while evolving it becomes a Raised neutral Pause button so the stage, not the button, holds attention.
- **Quiet button:** Raised fill with Strong Hairline border.
- **Segmented control:** goal and replay speed; a Stage Black well with the selected segment Raised.
- **Switch:** 28×16 track, green when on.
- **Record row:** lineage dot, name, muted "gen N", score right-aligned; selected row tinted green with a green hairline.
- **Progress chart:** canvas, green best and blue median, hairline grid, hover rule with a readout chip.

## Do's and Don'ts
### Do:
- **Do** keep the stage the largest surface and the first thing the eye lands on.
- **Do** use tabular figures for every live number.
- **Do** separate panes with 1px hairlines (#262e39).

### Don't:
- **Don't** add cards, gradients or glows around panes.
- **Don't** use green for anything that isn't best, go or on.
- **Don't** use a monospace face as decoration; the system face with tabular figures carries the data.

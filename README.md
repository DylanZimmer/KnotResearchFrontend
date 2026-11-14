# KnotResearch Frontend

The frontend for KnotResearch, an interactive research tool for exploring knots and studying the behavior of knot invariants.

## Overview

The KnotResearch frontend provides an interactive interface for exploring knots and their diagrams.

Knots are represented using structured data describing their crossings, strands, orientations, and connectivity. The frontend uses this data to render manipulatable knot diagrams rather than treating diagrams as static images.

Users can navigate through knots from the Rolfsen table and inspect their corresponding diagrams and invariant data.

The frontend communicates with a Spring Boot REST API that provides knot and diagram data and coordinates the application's backend operations.

## Current Features

### Knot Exploration

* Browse knots from the Rolfsen table up to 13 crossings
* Navigate between knots
* Generate and display oriented knot diagrams
* Inspect associated knot data and invariants

### Diagram Visualization

Knot diagrams are generated from structured crossing and strand data.

The frontend renders the diagram based on the mathematical representation provided by the backend, allowing the application to work with the diagram as an underlying data structure rather than simply displaying an image.

### Invariant Display

The application displays computed knot invariants associated with the knots being explored.

This provides the foundation for comparing invariants as knots and their diagrams are manipulated.

## Technology

* React
* TypeScript
* Vite

## Application Architecture

The frontend is responsible for the user interface and visualization layer. It communicates with the KnotResearch backend through REST APIs.

See the https://github.com/DylanZimmer/KnotResearchBackend repository for backend architecture, database design, and API documentation.

The frontend is deployed on Netlify.

## Visual Component

The Visual Component loads a knot's stored FullNotation (`GET /api/knots/full_notation?knotId=`)
and draws it with `buildSvg`, which lays the knot out from the FullNotation list
(`services/notationSvg.ts`). Strands are labelled `S#` and crossings `C#`, the same numbers the move
controls use. Knots without stored FullNotation fall back to rebuilding it from the stored drawing.
Until a move is made, "Show stored drawing" switches to the database drawing.

Every move sends the current FullNotation to `/api/moves/...`, then redraws the knot from the
FullNotation that comes back and recalculates its invariants (`/api/moves/calculate_invariants`):

| Move | Route | Arguments |
|---|---|---|
| Mirror | `mirror` | — |
| Flip orientation | `orientation_flip` | — |
| Crossing change | `switch_placement` | `cid` |
| Add twist | `addTwist` | `strand`, `sign` |
| Poke (R2) | `addPoke` | `underStrandOriented`, `overStrandOriented` as `strand,direction` |
| Slide (R3) | `Slide` | `{ fnList, boundary: [three strands] }` |
| Saddle | `saddle` | `strand1`, `strand2` |

Poke, slide and saddle choices come from `get_oriented_boundaries` and `slideableList`. The strands
or crossing being chosen are highlighted in the drawing, and every move can be undone.

## Run Experiment

Pick knots and a list of moves (each applied a chosen number of times, or everywhere at once).

* **Without a goal**, the moves run once, in order (`/api/exp/run_experiment_no_goal`).
* **With a goal**, choose one or more invariants (Alexander polynomial, determinant, writhe) and
  their target values. The list of moves repeats until every chosen invariant matches, or 1000
  passes have run (`/api/exp/run_experiment_with_goal`). With **Branch**, every place a move fits
  becomes its own branch, so every shortest way to the goal is found.

The results show the experiment status, the path of moves to each goal state, every saved state,
and a drawing of any state (`/api/exp/state_notation`).

## Development

```bash
npm install
npm run dev      # http://localhost:5173, talks to http://localhost:8080
npm test         # node --test on tests/*.test.mjs
npm run lint
npm run build
```

Set `VITE_API_BASE_URL` to point at a different backend.

**Live application:** https://knotresearch.netlify.app

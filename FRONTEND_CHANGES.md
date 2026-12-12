# Frontend changes: hooking up to the backend (2026-11-11)

This round connects the frontend to the backend as it is now. It adds every move to the Visual Component, adds goal-based experiments with results, and cleans up the frontend. Backend changes made for this are listed in `../knots_backend/EXPERIMENT_BRANCHING_CHANGES.md` (Round 3).

---

## Visual Component (`src/VisualComponent.tsx`, new `src/MovesPanel.tsx`)

- **The knot comes from its FullNotation.** On load it fetches the stored FullNotation (`GET /api/knots/full_notation`) and draws it with `buildSvg(notation)`.
  - Before, it rebuilt FullNotation from the stored drawing (`geometryToNotation`), which can't handle twist crossings. That is now only a fallback for knots with no stored FullNotation.
  - Strand (`S#`) and crossing (`C#`) labels in the drawing match the move controls.
- **Every move is offered.** Each one sends the current FullNotation to the backend, then redraws the knot from the FullNotation that comes back:
  - mirror
  - flip orientation
  - **crossing change** (new)
  - add twist
  - poke (R2)
  - slide (R3)
  - **saddle** (new)
- **Invariants follow the diagram.** The original knot shows its stored invariants. After any move they're recalculated for the current diagram (`POST /api/moves/calculate_invariants`), and the panel says which ones it's showing.
- **History with Undo and Reset** lists every move applied since the knot was loaded.
- **Highlighting.** The strand, crossing, triangle or pair being chosen is drawn in orange (CSS on the SVG's `data-strand` / `data-crossing` attributes, so the layout isn't recomputed).
- **Simpler pickers.**
  - Twist: pick a strand from a list such as `S3: C1 over → C2 under`, instead of entering two crossing ids and placements.
  - Slide: pick a triangle. The backend works out the slide from the triangle alone.
  - Saddle: offers only pairs that keep the diagram planar.
- **"Show stored drawing"** toggles to the database drawing (`buildSvg(geometry)`) until the first move.
- **Errors are shown instead of breaking the page.** A diagram that can't be drawn shows a message; failed moves and option lookups show the backend's error text and a retry.

## Drawing (`services/notationSvg.ts`)

- **Split diagrams are drawn.** A saddle can leave a link in two pieces that never cross. Each connected piece is now laid out in its own frame, where before the whole drawing failed.
- **Each crossing is a `<g data-crossing="…">` group,** so it can be highlighted.
- **Removed a duplicate draw:** the over-strand was drawn twice at every crossing.

## Run Experiment (`src/RunExperiment.tsx`, new `src/ExperimentResults.tsx`)

- **Goal section.** Tick "Repeat the moves until the knot reaches chosen invariants", choose one or more of Alexander polynomial / determinant / writhe, and enter target values.
  - The move list then repeats until every chosen invariant matches, or 1000 passes (`/run_experiment_with_goal`).
  - **Branch** tries every place each move fits, so every shortest way to the goal is found.
  - Without a goal, the moves run once (`/run_experiment_no_goal`).
- **"Times" now sends `numTimes`.** It used to send `until`, which the backend doesn't read. A new **Everywhere at once** checkbox sends `numTimes = 0`.
- **Results panel after a run:**
  - the experiment status
  - for each goal state, the path of moves from the start state (rebuilt from `parentSubStateNum`)
  - a table of every saved state with its move, location and invariants (goal states highlighted; first 300 per knot)
  - a **Draw** button for any state (`/state_notation`)
- **Knot names in results** are worked out from the chosen knot ranges, using the same "IDs are consecutive in Rolfsen order" assumption the ranges already make.
- **Goals and moves are checked before the experiment starts,** so a typo doesn't leave an empty experiment on the server.
- **Knot ranges can be removed** from "Knots to Experiment On"; before, the only way was reloading the page.

## API client (`services/api.ts`)

- **Every route now matches the backend controllers.** Old names that never existed are fixed:
  - `addR2` → `addPoke`
  - `r3Slide` → `Slide`
  - `r3ableList` → `slideableList`
  - `run_experiment` → `run_experiment_no_goal`
- **Removed calls to endpoints that are commented out** on the backend: `perform_move_single_instance` and `perform_move_for_state`.
- **One `request` helper** handles every call. It builds query strings, sends JSON, and turns Spring error responses into readable messages. Before, some calls read `res.json()` before checking `res.ok`, so an error page threw a JSON parse error instead.
- **Added** the new move and experiment endpoints and `describeNotationMove` (used for the history list).

## Types and experiment model

- **`services/types.ts`:**
  - `Invariants` now matches the backend's `InvariantsDto` (`{ values: { Alexander_Polynomial, Determinant, Writhe } }`). The old `{ determinant, alexander_polynomial, jones_polynomial }` shape no longer comes back from the backend.
  - Added types for experiment states and experiments.
  - Removed the old `FullNotationLine` types.
- **`services/experiment.ts`:**
  - `until` → `numTimes`, plus `allAtOnce`.
  - Mirror and flip send only `{ type }`.
  - Added the goal model (`GoalDraft`, `toGoal`, `invariantLabels`).
- **New `services/notationQueries.ts`:** pure helpers for the pickers (strand list, poke and saddle pairs, highlight CSS), so they can be unit-tested.

## Clean-up

- **Removed dead code** (all tracked in git, so recoverable):
  - `src/App.tsx` (entirely commented out)
  - `services/functions/*` (`moves_in_fn.ts`, `geometry_moves.ts`, empty `calculate_invariants.ts`)
  - `services/components/*`
  - `shared/fullNotation.ts`
  - unused `src/assets/*` and `public/icons.svg`
  - `update-experiment-backend.ps1` (an old patch script aimed at a backend path that no longer exists; its changes are already in the backend)
  - the empty `backend-patch/` folder
- **CSS:**
  - Removed rules for 38 classes nothing uses.
  - Added styles for the new controls in the app's dark theme.
  - Gave the drawing area a dark background: the SVGs draw light strands with dark gaps.
  - Fixed two dark-theme bugs: the selected R/L toggle was white text on white, and toggles turned white on hover.
- **Config:**
  - `tsconfig.app.json` now typechecks all of `services/`, not a hand-picked list that included deleted files.
  - Added `npm test`.
  - Fixed the remaining lint errors (unused variables in `buildSvg.ts`).
- **README:** removed Tailwind (not used), and documented the Visual Component routes, the experiment page and the dev commands.

## Tests (`npm test`, 19 passing)

- **`tests/visualApi.test.mjs` (rewritten):**
  - every move route and its parameters
  - move options
  - experiment routes and the goal body
  - Spring error messages
  - the picker helpers and highlight CSS
  - geometry fallbacks
- **`tests/experiment.test.mjs`:** `numTimes`, "everywhere at once", and goal validation.
- **`tests/notationSvg.test.mjs`:** split diagrams draw each piece.

Also checked: `npx tsc -b` clean, `npm run lint` clean, `vite build` succeeds.

### End-to-end check

I ran the real backend locally on an in-memory H2 database seeded with 3_1, 4_1 and 5_1 (nothing touched Supabase), with the SageMath container on port 8001 and `npm run dev`. In the browser:
- The trefoil loads and draws, with stored invariants matching SageMath's.
- Twist, crossing change, poke, slide and saddle each redraw the knot and recalculate invariants. For example, twist + crossing change on the trefoil gives Alexander 1 / determinant 1.
- Undo and reset work.
- Experiments run with and without a goal, including branching.

---

## Left alone, for you to decide

- **Deleted at your request:** `services/knots_backend/` (a nested copy of the backend repository, including its uncommitted changes) and `controllers/` (old copies of the backend controllers). Neither was tracked by the frontend repo, so they can't be recovered from git.
- **"Show stored drawing" goes through `switch_display`,** which overwrites one shared "current diagram" table on the backend, so two people viewing at once would clash. The stateless `diagram_info_rolf?diagramId=` route would avoid that, but I couldn't check that its drawings come out the same without your database.

---

## Removing twists and pokes (2026-11-12)

- **Visual Component** has three new controls:
  - **Remove twist (R1):** pick a twist crossing.
  - **Remove poke (R2):** pick the poke's pair of crossings.
  - **Remove all twists and pokes.**

  The choices come from the new `POST /api/moves/removable`, the crossings being chosen are highlighted, and each control is disabled when there's nothing to remove. After a removal, strands and crossings are renumbered so ids stay contiguous.
- **Run Experiment** offers *Remove Twist* (optionally limited by a built crossing's sign), *Remove Poke*, and *Remove All Twists and Pokes*. They're sent as the backend's `remTwist` / `remPoke` / `remPokesAndTwists` requests.
- **`services/api.ts`:** `performRemTwist`, `performRemPoke`, `performRemPokesAndTwists`, `fetchRemovable`. `fetchMoveOptions` now also returns `twists` and `pokes`.
- **Tests:** 20 passing, covering the new routes, the options shape and the request JSON.
- Not checked in the browser this time; unit and controller tests only.

---

## Switch Crossing Placement in experiments (2026-11-13)

- **Run Experiment** offers *Switch Crossing Placement*, sent as the backend's `switchPlacement` request: a crossing location (any, or a built crossing whose sign limits which crossings) and a repeat count or "everywhere at once".
- The Visual Component's crossing change was already there and is unchanged.
- **Tests:** 21 passing; tsc and lint clean.

---

## Loading notice (2026-11-15)

- The Visual Component's loading notice now says the site is on a free hosting plan that sleeps when inactive, and links to https://github.com/DylanZimmer/KnotResearch for running it locally (opens in a new tab). It replaces "Connecting to the database may take a minute...".
- The link is styled for the notice's dark-green background (`.database_notice a` in `src/App.css`).

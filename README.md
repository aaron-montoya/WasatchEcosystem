# Wasatch Ecosystem

A browser playtest version of the Wasatch Ecosystem stacking board game. 2–4 players share one computer (hotseat), and any seat can be a simple CPU.

**Play:** https://aaron-montoya.github.io/WasatchEcosystem/

## How it works

- Each round everyone gets 5 cards, secretly picks 1 and passes the rest (left in rounds 1 and 3, right in rounds 2 and 4). Keep going until every card is picked, so each player plays all 5 cards. 4 rounds, 20 picks each.
- When more than one human is playing, a "Pass to …" screen hides each hand until that player is ready.
- After everyone picks, picks are revealed and each player places on their own 4×4 board in 3D.
- Hover (or tap) a cell to preview, **R** rotates, **F** switches to Forage, click (or tap again) to place. Drag to orbit the camera.
- The game checks placement rules, claims Trail goals and scores automatically.

Add `?seed=123` to the URL to replay the same shuffle.

## Rules implemented

- Plants go on bare ground. Porcini can also go on any plant, including another Porcini.
- Herbivores eat plants, predators eat herbivores, omnivores eat any mix of plants and animals, the Golden Eagle eats any animal and nothing goes on top of it.
- Every cell under a piece must be valid food and at the same height.
- Forage: discard your pick and place a Sagebrush from the supply of 12 on bare ground.
- Scoring: plants 1, herbivores 2, omnivores 2, predators 3, Golden Eagle 5 per piece; +1 per different species; Trail goal points. Tiebreaker: fewer empty cells.
- "In a row" goals (Aspen Grove, Den Row) count 3 neighboring cells in a row or column.

Game data (species, counts, goals) lives in `js/data.js`, so balance changes are a one-file edit.

## Files

- `index.html`, `css/style.css` — page and layout
- `js/data.js` — species, card counts, goals
- `js/game.js` — rules, draft, scoring (no DOM; runs in Node)
- `js/ai.js` — simple greedy CPU
- `js/main.js` — three.js scene and hotseat UI
- `vendor/` — three.js r170 (MIT, see `vendor/THREE_LICENSE`)
- `tests/rules.test.js` — run with `npm test` (Node 18+)

## Block gallery

See every block up close, with its engraved art on all four sides: https://aaron-montoya.github.io/WasatchEcosystem/blocks.html

## Great Salt Lake & Wetlands expansion

Turn it on with the checkbox on the New game screen. It adds Cattail, Brine Shrimp, Beaver, American Avocet and Pelican, plus Water and Dam blocks:

- Water blocks go on bare ground. Only Cattail and Brine Shrimp go on Water, and only on Water. Water never stacks on Water.
- After placing a Beaver, build a Dam next to it, then add up to 2 Water next to the Dam. Nothing goes on a Dam.
- Flood: discard your pick to place 1 Water on bare ground, next to your other Water if you have any.
- Water and Dams score nothing but cover the ground. One of the 2 revealed goals is a Wetlands goal.

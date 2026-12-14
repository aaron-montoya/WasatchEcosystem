// Simple CPU player: greedy, looks one placement ahead.
import {
  SPECIES_BY_ID, GOALS_BY_ID, TIERS, GOAL_CHECKS,
  cloneBoard, placePiece, legalPlacements, emptyGroundCells, makeRng,
} from './game.js';

function goalBonus(state, board) {
  let bonus = 0;
  for (const g of state.goals) {
    if (state.claimed[g]) continue;
    if (GOAL_CHECKS[g](board)) bonus += GOALS_BY_ID[g].points;
  }
  return bonus;
}

function evaluate(state, board, spId, place, rng) {
  const b = cloneBoard(board);
  const had = new Set(board.pieces.map((p) => p.sp));
  placePiece(b, spId, place.x, place.z, place.rot || 0, place.forage);
  const sp = SPECIES_BY_ID[spId];
  let v = TIERS[sp.tier].points;
  if (!had.has(spId)) v += 1;
  v += goalBonus(state, b);
  // Keep future food options: plants are worth more while the board is empty.
  const ground = emptyGroundCells(b).length;
  if (sp.tier === 'Plant') v += ground * 0.05;
  v += rng() * 0.3;
  return v;
}

function bestForCard(state, pi, spId, rng) {
  const board = state.players[pi].board;
  let best = null;
  for (const pl of legalPlacements(board, spId)) {
    const v = evaluate(state, board, spId, pl, rng);
    if (!best || v > best.value) best = { value: v, action: { kind: 'place', x: pl.x, z: pl.z, rot: pl.rot } };
  }
  if (state.forageLeft > 0) {
    for (const c of emptyGroundCells(board)) {
      const v = evaluate(state, board, 'sagebrush', { x: c.x, z: c.z, rot: 0, forage: true }, rng) - 0.5;
      if (!best || v > best.value) best = { value: v, action: { kind: 'forage', x: c.x, z: c.z } };
    }
  }
  return best || { value: -1, action: { kind: 'discard' } };
}

export function cpuChoosePick(state, pi) {
  const rng = makeRng(state.rngState + pi * 7919 + state.pickNum * 104729 + state.round * 13);
  const hand = state.players[pi].hand;
  let bestIdx = 0;
  let bestVal = -Infinity;
  hand.forEach((spId, i) => {
    const r = bestForCard(state, pi, spId, rng);
    // Prefer cards that can actually be placed over Forage.
    const v = r.value + (r.action.kind === 'place' ? 0.75 : 0);
    if (v > bestVal) { bestVal = v; bestIdx = i; }
  });
  return bestIdx;
}

export function cpuChoosePlacement(state, pi) {
  const rng = makeRng(state.rngState + pi * 31 + state.pickNum * 977 + state.round * 7);
  return bestForCard(state, pi, state.players[pi].pick, rng).action;
}

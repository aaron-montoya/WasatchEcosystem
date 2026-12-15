// Simple CPU player: greedy, looks one placement ahead.
import {
  SPECIES_BY_ID, GOALS_BY_ID, TIERS, GOAL_CHECKS,
  cloneBoard, placePiece, legalPlacements, legalActions, emptyGroundCells, makeRng,
} from './game.js';

const WETLAND = new Set(['cattail', 'brine_shrimp']);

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
  if (!had.has(spId) && !sp.terrain) v += 1;
  v += goalBonus(state, b);
  // Keep future food options: plants are worth more while the board is empty.
  const ground = emptyGroundCells(b).length;
  if (sp.tier === 'Plant' && !sp.wetland) v += ground * 0.05;
  if (spId === 'beaver' && state.damsLeft > 0) v += 0.6; // the Dam and free Water that follow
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
  if (state.options && state.options.wetlands && state.waterLeft > 0) {
    // Flood is worth it when wetland cards are around to use the Water.
    const hand = state.players[pi].hand || [];
    const wants = hand.filter((c) => WETLAND.has(c)).length;
    for (const a of legalActions(state, pi, 'flood')) {
      const v = evaluate(state, board, 'water', a, rng) - 0.8 + Math.min(wants, 2) * 0.6;
      if (!best || v > best.value) best = { value: v, action: { kind: 'flood', x: a.x, z: a.z } };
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

// Follow-up for a Beaver: the Dam spot with the most room for Water, then Water.
function pendingAction(state, pi) {
  const p = state.players[pi];
  if (p.pending.stage === 'dam') {
    let best = null;
    for (const a of legalActions(state, pi, 'dam')) {
      const b = cloneBoard(p.board);
      placePiece(b, 'dam', a.x, a.z, a.rot);
      const s2 = { ...state, players: state.players.map((q, k) => (k === pi ? { ...q, board: b, pending: { stage: 'water', dam: b.pieces.length - 1, left: 2 } } : q)) };
      const room = legalActions(s2, pi, 'water').length;
      if (!best || room > best.room) best = { room, a };
    }
    return best ? { kind: 'dam', x: best.a.x, z: best.a.z, rot: best.a.rot } : { kind: 'skip' };
  }
  const w = legalActions(state, pi, 'water');
  return w.length ? { kind: 'water', x: w[0].x, z: w[0].z } : { kind: 'skip' };
}

export function cpuChoosePlacement(state, pi) {
  if (state.players[pi].pending) return pendingAction(state, pi);
  const rng = makeRng(state.rngState + pi * 31 + state.pickNum * 977 + state.round * 7);
  return bestForCard(state, pi, state.players[pi].pick, rng).action;
}

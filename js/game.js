// Pure game logic: no DOM, no three.js. Safe to run in Node for tests.
import {
  GRID, ROUNDS, HAND_SIZE, PICKS_PER_ROUND, FORAGE_SAGEBRUSH, GOALS_REVEALED,
  TIERS, SPECIES, SPECIES_BY_ID, GOALS, GOALS_BY_ID, EXPANSIONS,
} from './data.js';

// ---------- Random ----------
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---------- Board ----------
const idx = (x, z) => z * GRID + x;

export function newBoard() {
  return { pieces: [], cells: Array.from({ length: GRID * GRID }, () => []) };
}

export function cloneBoard(b) {
  return {
    pieces: b.pieces.map((p) => ({ ...p, cells: p.cells.map((c) => [...c]), below: [...p.below] })),
    cells: b.cells.map((c) => [...c]),
  };
}

export function topPiece(board, x, z) {
  const st = board.cells[idx(x, z)];
  return st.length ? board.pieces[st[st.length - 1]] : null;
}

export function heightAt(board, x, z) {
  const t = topPiece(board, x, z);
  return t ? t.base + t.h : 0;
}

/** Cells covered by a species placed with its corner at (x, z). rot 0: length runs along x. */
export function footprint(sp, x, z, rot) {
  const lx = rot ? sp.w : sp.l;
  const lz = rot ? sp.l : sp.w;
  const cells = [];
  for (let dz = 0; dz < lz; dz++) for (let dx = 0; dx < lx; dx++) cells.push([x + dx, z + dz]);
  return { cells, lx, lz };
}

const tierOf = (piece) => SPECIES_BY_ID[piece.sp].tier;
export const isAnimalTier = (t) => t === 'Herbivore' || t === 'Predator' || t === 'Omnivore' || t === 'Apex';

function eatsOk(sp, top) {
  if (!top) return false;
  const t = tierOf(top);
  switch (sp.tier) {
    case 'Herbivore': return t === 'Plant';
    case 'Predator': return t === 'Herbivore';
    case 'Omnivore': return t === 'Plant' || isAnimalTier(t);
    case 'Apex': return t === 'Herbivore' || t === 'Predator' || t === 'Omnivore';
    default: return false;
  }
}

/**
 * Check whether a species can be placed at (x, z) with rotation rot.
 * Returns { ok, reason, base, cells }.
 */
export function canPlace(board, spId, x, z, rot = 0) {
  const sp = SPECIES_BY_ID[spId];
  const { cells } = footprint(sp, x, z, rot);
  for (const [cx, cz] of cells) {
    if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID) {
      return { ok: false, reason: 'It has to fit inside your 4×4 area.', base: 0, cells };
    }
  }
  const heights = cells.map(([cx, cz]) => heightAt(board, cx, cz));
  const tops = cells.map(([cx, cz]) => topPiece(board, cx, cz));
  const base = heights[0];
  if (!heights.every((h) => h === base)) {
    return { ok: false, reason: 'Every cell under it must be the same height.', base, cells };
  }
  const isWater = (t) => t && t.sp === 'water';
  if (sp.terrain) {
    if (base !== 0) return { ok: false, reason: `${sp.name} goes on bare ground.`, base, cells };
    return { ok: true, reason: '', base, cells };
  }
  if (tops.some((t) => t && t.sp === 'dam')) {
    return { ok: false, reason: 'Nothing goes on top of a Dam.', base, cells };
  }
  if (sp.wetland) {
    if (!tops.every(isWater)) return { ok: false, reason: `${sp.name} only goes on Water.`, base, cells };
    return { ok: true, reason: '', base, cells };
  }
  if (tops.some(isWater)) {
    return { ok: false, reason: 'Only Cattail and Brine Shrimp go on Water.', base, cells };
  }
  if (spId === 'porcini') {
    const top = tops[0];
    if (top && tierOf(top) !== 'Plant') {
      return { ok: false, reason: 'Porcini goes on bare ground or on a plant.', base, cells };
    }
    return { ok: true, reason: '', base, cells };
  }
  if (sp.tier === 'Plant') {
    if (base !== 0) return { ok: false, reason: 'Plants go on bare ground.', base, cells };
    return { ok: true, reason: '', base, cells };
  }
  if (tops.some((t) => !t)) {
    return { ok: false, reason: `${sp.name} needs food under every cell: ${sp.eats}.`, base, cells };
  }
  if (tops.some((t) => tierOf(t) === 'Apex')) {
    return { ok: false, reason: 'Nothing goes on top of a Golden Eagle.', base, cells };
  }
  if (!tops.every((t) => eatsOk(sp, t))) {
    return { ok: false, reason: `${sp.name} eats: ${sp.eats}.`, base, cells };
  }
  return { ok: true, reason: '', base, cells };
}

export function placePiece(board, spId, x, z, rot = 0, forage = false) {
  const res = canPlace(board, spId, x, z, rot);
  if (!res.ok) throw new Error(res.reason);
  const sp = SPECIES_BY_ID[spId];
  const below = res.cells.map(([cx, cz]) => {
    const st = board.cells[idx(cx, cz)];
    return st.length ? st[st.length - 1] : null;
  });
  const pi = board.pieces.length;
  board.pieces.push({ sp: spId, x, z, rot, cells: res.cells, base: res.base, h: sp.h, below, forage });
  for (const [cx, cz] of res.cells) board.cells[idx(cx, cz)].push(pi);
  return board.pieces[pi];
}

export function legalPlacements(board, spId) {
  const sp = SPECIES_BY_ID[spId];
  const rots = sp.w === sp.l ? [0] : [0, 1];
  const out = [];
  for (const rot of rots) {
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const r = canPlace(board, spId, x, z, rot);
        if (r.ok) out.push({ x, z, rot, base: r.base });
      }
    }
  }
  return out;
}

export function emptyGroundCells(board) {
  const out = [];
  for (let z = 0; z < GRID; z++) for (let x = 0; x < GRID; x++) if (heightAt(board, x, z) === 0) out.push({ x, z });
  return out;
}

// ---------- Wetlands: Dam, Water and Flood ----------
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function touches(cellsA, cellsB) {
  const set = new Set(cellsB.map(([x, z]) => `${x},${z}`));
  return cellsA.some(([x, z]) => N4.some(([dx, dz]) => set.has(`${x + dx},${z + dz}`)));
}
const cellsOf = (board, test) => board.pieces.filter(test).flatMap((p) => p.cells);

/**
 * Check any placing action for the active player, including the Beaver's
 * follow-up Dam and Water. Returns { ok, reason, base }.
 */
export function checkAction(state, pi, action) {
  const p = state.players[pi];
  const board = p.board;
  const k = action.kind;
  if (p.pending) {
    if (k === 'skip') return { ok: true, reason: '', base: 0 };
    if (p.pending.stage === 'dam' && k === 'dam') {
      if (state.damsLeft <= 0) return { ok: false, reason: 'No Dams left in the supply.', base: 0 };
      const r = canPlace(board, 'dam', action.x, action.z, action.rot || 0);
      if (!r.ok) return r;
      if (!touches(r.cells, board.pieces[p.pending.beaver].cells)) return { ...r, ok: false, reason: 'The Dam has to go next to your Beaver.' };
      return r;
    }
    if (p.pending.stage === 'water' && k === 'water') {
      if (state.waterLeft <= 0) return { ok: false, reason: 'No Water left in the supply.', base: 0 };
      const r = canPlace(board, 'water', action.x, action.z, 0);
      if (!r.ok) return r;
      if (!touches(r.cells, board.pieces[p.pending.dam].cells)) return { ...r, ok: false, reason: 'Water from a Dam goes next to that Dam.' };
      return r;
    }
    return { ok: false, reason: 'Finish your Beaver\'s Dam first.', base: 0 };
  }
  if (k === 'place') return canPlace(board, p.pick, action.x, action.z, action.rot || 0);
  if (k === 'forage') {
    if (state.forageLeft <= 0) return { ok: false, reason: 'No Forage Sagebrush left.', base: 0 };
    const r = canPlace(board, 'sagebrush', action.x, action.z, 0);
    if (r.ok && r.base !== 0) return { ...r, ok: false, reason: 'Forage Sagebrush goes on bare ground.' };
    return r;
  }
  if (k === 'flood') {
    if (!state.options.wetlands) return { ok: false, reason: 'Flood is part of the Wetlands expansion.', base: 0 };
    if (state.waterLeft <= 0) return { ok: false, reason: 'No Water left in the supply.', base: 0 };
    const r = canPlace(board, 'water', action.x, action.z, 0);
    if (!r.ok) return r;
    const water = cellsOf(board, (q) => q.sp === 'water');
    if (water.length && !touches(r.cells, water)) return { ...r, ok: false, reason: 'New Water has to go next to your other Water.' };
    return r;
  }
  if (k === 'discard') return { ok: true, reason: '', base: 0 };
  return { ok: false, reason: 'Unknown action.', base: 0 };
}

/** All legal anchors for a placing action kind ('place', 'forage', 'flood', 'dam', 'water'). */
export function legalActions(state, pi, kind) {
  const p = state.players[pi];
  const spId = { place: p.pick, forage: 'sagebrush', flood: 'water', dam: 'dam', water: 'water' }[kind];
  const sp = SPECIES_BY_ID[spId];
  const rots = (kind === 'place' || kind === 'dam') && sp.w !== sp.l ? [0, 1] : [0];
  const out = [];
  for (const rot of rots) {
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const r = checkAction(state, pi, { kind, x, z, rot });
        if (r.ok) out.push({ kind, x, z, rot, base: r.base });
      }
    }
  }
  return out;
}

/** How many Dam spots a Beaver placed here would have (for the preview hint). */
export function damRoomAfter(state, pi, x, z, rot) {
  if (state.damsLeft <= 0) return 0;
  const p = state.players[pi];
  const board = cloneBoard(p.board);
  placePiece(board, 'beaver', x, z, rot);
  const players = state.players.map((q, k) => (k === pi ? { ...q, board, pending: { stage: 'dam', beaver: board.pieces.length - 1 } } : q));
  return legalActions({ ...state, players }, pi, 'dam').length;
}

// ---------- Goals ----------
function lineOfThree(flag) {
  for (let z = 0; z < GRID; z++) {
    for (let x = 0; x <= GRID - 3; x++) if (flag(x, z) && flag(x + 1, z) && flag(x + 2, z)) return true;
  }
  for (let x = 0; x < GRID; x++) {
    for (let z = 0; z <= GRID - 3; z++) if (flag(x, z) && flag(x, z + 1) && flag(x, z + 2)) return true;
  }
  return false;
}

const stackHas = (board, x, z, test) => board.cells[idx(x, z)].some((pi) => test(board.pieces[pi]));

export const GOAL_CHECKS = {
  aspen_grove: (b) => lineOfThree((x, z) => stackHas(b, x, z, (p) => p.sp === 'aspen')),
  big_game: (b) => b.pieces.some((p) => p.sp === 'cougar' && p.below.some((bi) => bi !== null && b.pieces[bi].sp === 'moose')),
  full_food_chain: (b) => b.cells.some((st) => {
    const tiers = new Set(st.map((pi) => tierOf(b.pieces[pi])));
    return tiers.has('Plant') && tiers.has('Herbivore') && tiers.has('Predator') && tiers.has('Apex');
  }),
  summit: (b) => {
    for (let z = 0; z < GRID; z++) for (let x = 0; x < GRID; x++) if (heightAt(b, x, z) >= 6) return true;
    return false;
  },
  herd: (b) => ['pika', 'mule_deer', 'moose'].every((id) => b.pieces.some((p) => p.sp === id)),
  den_row: (b) => lineOfThree((x, z) => stackHas(b, x, z, (p) => tierOf(p) === 'Predator')),
  no_bare_ground: (b) => [[0, 0], [GRID - 1, 0], [0, GRID - 1], [GRID - 1, GRID - 1]].every(([x, z]) => heightAt(b, x, z) > 0),
  wetland: (b) => lineOfThree((x, z) => stackHas(b, x, z, (p) => p.sp === 'water')),
  beaver_pond: (b) => b.pieces.some((d) => d.sp === 'dam'
    && b.pieces.filter((w) => w.sp === 'water' && touches(w.cells, d.cells)).length >= 2),
  shorebirds: (b) => ['avocet', 'pelican'].every((id) => b.pieces.some((p) => p.sp === id)),
  cattail_marsh: (b) => {
    const c = b.pieces.filter((p) => p.sp === 'cattail');
    return c.some((a, i) => c.some((d, j) => j !== i && touches(a.cells, d.cells)));
  },
  lake_food_chain: (b) => b.cells.some((st) => {
    const ids = new Set(st.map((pi) => b.pieces[pi].sp));
    return ids.has('water') && ids.has('brine_shrimp') && (ids.has('avocet') || ids.has('pelican')) && ids.has('golden_eagle');
  }),
  bear_country: (b) => b.pieces.some((p) => p.sp === 'black_bear' && p.below.some((bi) => bi !== null && isAnimalTier(tierOf(b.pieces[bi])))),
};

// ---------- Scoring ----------
export function scoreBoard(board, goalIds = []) {
  let food = 0;
  const species = new Set();
  for (const p of board.pieces) {
    food += TIERS[tierOf(p)].points;
    if (!SPECIES_BY_ID[p.sp].terrain) species.add(p.sp);
  }
  const goals = goalIds.reduce((s, g) => s + GOALS_BY_ID[g].points, 0);
  const empty = emptyGroundCells(board).length;
  return { food, variety: species.size, goals, total: food + species.size + goals, empty };
}

// ---------- Game flow ----------
const enabled = (item, options) => !item.expansion || !!(options && options[item.expansion]);

export function buildDeck(options = {}) {
  const deck = [];
  for (const sp of SPECIES) if (enabled(sp, options)) for (let i = 0; i < sp.count; i++) deck.push(sp.id);
  return deck;
}

function pickGoals(options, rng) {
  const base = shuffle(GOALS.filter((g) => !g.expansion).map((g) => g.id), rng);
  if (!options.wetlands) return base.slice(0, GOALS_REVEALED);
  // With the expansion: one base goal and one Wetlands goal, so the new pieces matter.
  const wet = shuffle(GOALS.filter((g) => g.expansion === 'wetlands').map((g) => g.id), rng);
  return [base[0], wet[0]];
}

/**
 * players: [{ name, type: 'human' | 'cpu' }]
 * options: { wetlands: boolean }
 */
export function newGame(players, seed = Date.now(), options = {}) {
  const rng = makeRng(seed);
  const opts = { wetlands: !!options.wetlands };
  const deck = shuffle(buildDeck(opts), rng);
  const goals = pickGoals(opts, rng);
  const state = {
    seed,
    options: opts,
    players: players.map((p, i) => ({
      name: p.name || `Player ${i + 1}`,
      type: p.type || 'human',
      board: newBoard(),
      hand: [],
      pick: null,
      placed: false,
      pending: null,
      goals: [],
      lastAction: null,
    })),
    deck,
    discard: [],
    round: 0,
    pickNum: 0,
    forageLeft: FORAGE_SAGEBRUSH,
    waterLeft: opts.wetlands ? EXPANSIONS.wetlands.water : 0,
    damsLeft: opts.wetlands ? EXPANSIONS.wetlands.dams : 0,
    goals,
    claimed: {}, // goalId -> [playerIndex]
    phase: 'pick',
    log: [],
    rngState: Math.floor(rng() * 1e9),
  };
  dealRound(state);
  return state;
}

function dealRound(state) {
  for (const p of state.players) {
    p.hand = state.deck.splice(0, HAND_SIZE);
    p.pick = null;
    p.placed = false;
  }
  state.pickNum = 0;
  state.phase = 'pick';
  state.log.push(`Round ${state.round + 1}: dealt ${HAND_SIZE} cards to each player.`);
}

export function passDirection(round) {
  // Left (to the next player) in rounds 1 and 3, right in rounds 2 and 4.
  return round % 2 === 0 ? 1 : -1;
}

export function choosePick(state, pi, handIndex) {
  if (state.phase !== 'pick') throw new Error('Not picking right now.');
  const p = state.players[pi];
  if (p.pick) throw new Error('Already picked.');
  if (handIndex < 0 || handIndex >= p.hand.length) throw new Error('Bad card.');
  p.pick = p.hand.splice(handIndex, 1)[0];
  if (state.players.every((pl) => pl.pick)) {
    state.phase = 'place';
    for (const pl of state.players) pl.placed = false;
  }
}

/**
 * action: { kind: 'place', x, z, rot } | { kind: 'forage', x, z } | { kind: 'flood', x, z }
 *       | { kind: 'discard' }
 * While a Beaver's follow-up is pending: { kind: 'dam', x, z, rot } | { kind: 'water', x, z } | { kind: 'skip' }
 */
export function resolvePlacement(state, pi, action) {
  if (state.phase !== 'place') throw new Error('Not placing right now.');
  const p = state.players[pi];
  if (p.placed) throw new Error('Already placed.');
  const chk = checkAction(state, pi, action);
  if (!chk.ok) throw new Error(chk.reason);
  const card = p.pick;
  const sp = SPECIES_BY_ID[card];

  if (p.pending) {
    if (action.kind === 'dam') {
      placePiece(p.board, 'dam', action.x, action.z, action.rot || 0);
      state.damsLeft -= 1;
      p.pending = { stage: 'water', dam: p.board.pieces.length - 1, left: 2 };
      state.log.push(`${p.name} built a Dam.`);
    } else if (action.kind === 'water') {
      placePiece(p.board, 'water', action.x, action.z, 0);
      state.waterLeft -= 1;
      p.pending.left -= 1;
      state.log.push(`${p.name} added Water next to the Dam.`);
    } else {
      p.pending = null;
    }
    // Water from the Dam ends after 2 blocks, or sooner if none can go anywhere.
    if (p.pending && p.pending.stage === 'water' && (p.pending.left <= 0 || !legalActions(state, pi, 'water').length)) p.pending = null;
    if (!p.pending) finishPlayer(state, p);
    return;
  }

  if (action.kind === 'place') {
    placePiece(p.board, card, action.x, action.z, action.rot || 0);
    p.lastAction = `placed ${sp.name}`;
    if (card === 'beaver' && state.options.wetlands) {
      if (state.damsLeft > 0) {
        p.pending = { stage: 'dam', beaver: p.board.pieces.length - 1 };
        if (legalActions(state, pi, 'dam').length) { state.log.push(`${p.name} ${p.lastAction}.`); return; }
        p.pending = null;
      }
      p.noDam = state.damsLeft > 0
        ? 'There was no room for a Dam: it needs 2 bare ground cells side by side, touching the Beaver.'
        : 'There are no Dams left in the supply.';
      p.lastAction += ` (no Dam: ${state.damsLeft > 0 ? 'no room' : 'none left'})`;
    }
  } else if (action.kind === 'forage') {
    placePiece(p.board, 'sagebrush', action.x, action.z, 0, true);
    state.forageLeft -= 1;
    state.discard.push(card);
    p.lastAction = `discarded ${sp.name} to Forage a Sagebrush`;
  } else if (action.kind === 'flood') {
    placePiece(p.board, 'water', action.x, action.z, 0);
    state.waterLeft -= 1;
    state.discard.push(card);
    p.lastAction = `discarded ${sp.name} to Flood a Water block`;
  } else {
    state.discard.push(card);
    p.lastAction = `discarded ${sp.name}`;
  }
  state.log.push(`${p.name} ${p.lastAction}.`);
  finishPlayer(state, p);
}

function finishPlayer(state, p) {
  p.placed = true;
  if (state.players.every((pl) => pl.placed)) finishPickStep(state);
}

function checkGoals(state) {
  const newly = [];
  for (const g of state.goals) {
    if (state.claimed[g]) continue;
    const winners = state.players.map((p, i) => (GOAL_CHECKS[g](p.board) ? i : -1)).filter((i) => i >= 0);
    if (winners.length) {
      state.claimed[g] = winners;
      for (const w of winners) state.players[w].goals.push(g);
      newly.push({ goal: g, winners });
      state.log.push(`${winners.map((w) => state.players[w].name).join(' and ')} claimed ${GOALS_BY_ID[g].name} (+${GOALS_BY_ID[g].points}).`);
    }
  }
  state.lastClaims = newly;
  return newly;
}

function finishPickStep(state) {
  checkGoals(state);
  for (const p of state.players) p.pick = null;
  state.pickNum += 1;
  if (state.pickNum < PICKS_PER_ROUND) {
    const n = state.players.length;
    const dir = passDirection(state.round);
    const hands = state.players.map((p) => p.hand);
    state.players.forEach((p, i) => { p.hand = hands[(i - dir + n) % n]; });
    state.phase = 'pick';
    return;
  }
  for (const p of state.players) {
    state.discard.push(...p.hand);
    p.hand = [];
  }
  state.round += 1;
  if (state.round < ROUNDS) {
    dealRound(state);
  } else {
    state.phase = 'gameover';
    state.log.push('Game over.');
  }
}

export function finalScores(state) {
  return state.players.map((p, i) => ({ index: i, name: p.name, ...scoreBoard(p.board, p.goals) }));
}

export function ranking(state) {
  return finalScores(state).sort((a, b) => b.total - a.total || a.empty - b.empty);
}

export { SPECIES, SPECIES_BY_ID, GOALS, GOALS_BY_ID, TIERS, GRID };

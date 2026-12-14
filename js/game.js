// Pure game logic: no DOM, no three.js. Safe to run in Node for tests.
import {
  GRID, ROUNDS, HAND_SIZE, PICKS_PER_ROUND, FORAGE_SAGEBRUSH, GOALS_REVEALED,
  TIERS, SPECIES, SPECIES_BY_ID, GOALS, GOALS_BY_ID,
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
const isAnimalTier = (t) => t === 'Herbivore' || t === 'Predator' || t === 'Omnivore' || t === 'Apex';

function eatsOk(sp, top) {
  if (!top) return false;
  const t = tierOf(top);
  switch (sp.tier) {
    case 'Herbivore': return t === 'Plant';
    case 'Predator': return t === 'Herbivore';
    case 'Omnivore': return t !== 'Apex';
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
  bear_country: (b) => b.pieces.some((p) => p.sp === 'black_bear' && p.below.some((bi) => bi !== null && isAnimalTier(tierOf(b.pieces[bi])))),
};

// ---------- Scoring ----------
export function scoreBoard(board, goalIds = []) {
  let food = 0;
  const species = new Set();
  for (const p of board.pieces) {
    food += TIERS[tierOf(p)].points;
    species.add(p.sp);
  }
  const goals = goalIds.reduce((s, g) => s + GOALS_BY_ID[g].points, 0);
  const empty = emptyGroundCells(board).length;
  return { food, variety: species.size, goals, total: food + species.size + goals, empty };
}

// ---------- Game flow ----------
export function buildDeck() {
  const deck = [];
  for (const sp of SPECIES) for (let i = 0; i < sp.count; i++) deck.push(sp.id);
  return deck;
}

/**
 * players: [{ name, type: 'human' | 'cpu' }]
 */
export function newGame(players, seed = Date.now()) {
  const rng = makeRng(seed);
  const deck = shuffle(buildDeck(), rng);
  const goals = shuffle(GOALS.map((g) => g.id), rng).slice(0, GOALS_REVEALED);
  const state = {
    seed,
    players: players.map((p, i) => ({
      name: p.name || `Player ${i + 1}`,
      type: p.type || 'human',
      board: newBoard(),
      hand: [],
      pick: null,
      placed: false,
      goals: [],
      lastAction: null,
    })),
    deck,
    discard: [],
    round: 0,
    pickNum: 0,
    forageLeft: FORAGE_SAGEBRUSH,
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
 * action: { kind: 'place', x, z, rot } | { kind: 'forage', x, z } | { kind: 'discard' }
 */
export function resolvePlacement(state, pi, action) {
  if (state.phase !== 'place') throw new Error('Not placing right now.');
  const p = state.players[pi];
  if (p.placed) throw new Error('Already placed.');
  const card = p.pick;
  const sp = SPECIES_BY_ID[card];
  if (action.kind === 'place') {
    placePiece(p.board, card, action.x, action.z, action.rot || 0);
    p.lastAction = `placed ${sp.name}`;
  } else if (action.kind === 'forage') {
    if (state.forageLeft <= 0) throw new Error('No Forage Sagebrush left.');
    placePiece(p.board, 'sagebrush', action.x, action.z, 0, true);
    state.forageLeft -= 1;
    state.discard.push(card);
    p.lastAction = `discarded ${sp.name} to Forage a Sagebrush`;
  } else {
    state.discard.push(card);
    p.lastAction = `discarded ${sp.name}`;
  }
  state.log.push(`${p.name} ${p.lastAction}.`);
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

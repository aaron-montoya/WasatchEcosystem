import assert from 'node:assert/strict';
import { newBoard, canPlace, placePiece, heightAt, GOAL_CHECKS, scoreBoard, newGame, choosePick, resolvePlacement, ranking, legalPlacements } from '../js/game.js';
import { cpuChoosePick, cpuChoosePlacement } from '../js/ai.js';
import { SPECIES } from '../js/data.js';

let n = 0; const t = (name, fn) => { fn(); n++; };

t('plants only on bare ground', () => {
  const b = newBoard();
  assert.ok(canPlace(b, 'sagebrush', 0, 0).ok);
  placePiece(b, 'sagebrush', 0, 0);
  assert.equal(canPlace(b, 'sagebrush', 0, 0).ok, false);
  assert.equal(canPlace(b, 'scrub_oak', 0, 0, 0).ok, false);
  assert.ok(canPlace(b, 'scrub_oak', 1, 0, 0).ok);
  assert.equal(canPlace(b, 'scrub_oak', 3, 0, 0).ok, false, 'out of bounds');
  assert.ok(canPlace(b, 'scrub_oak', 3, 0, 1).ok, 'rotated fits');
});

t('porcini on ground or any plant, incl porcini, not on animals', () => {
  const b = newBoard();
  placePiece(b, 'aspen', 0, 0);
  assert.ok(canPlace(b, 'porcini', 0, 0).ok);
  placePiece(b, 'porcini', 0, 0);
  assert.ok(canPlace(b, 'porcini', 0, 0).ok);
  assert.equal(heightAt(b, 0, 0), 4);
  placePiece(b, 'sagebrush', 1, 0);
  placePiece(b, 'pika', 1, 0);
  assert.equal(canPlace(b, 'porcini', 1, 0).ok, false);
  assert.ok(canPlace(b, 'porcini', 2, 2).ok);
});

t('animals need same-height food under every cell', () => {
  const b = newBoard();
  placePiece(b, 'sagebrush', 0, 0);
  assert.equal(canPlace(b, 'mule_deer', 0, 0, 0).ok, false, 'one cell bare');
  placePiece(b, 'aspen', 1, 0);
  assert.equal(canPlace(b, 'mule_deer', 0, 0, 0).ok, false, 'uneven');
  placePiece(b, 'sagebrush', 2, 0);
  placePiece(b, 'sagebrush', 3, 0);
  assert.ok(canPlace(b, 'mule_deer', 2, 0, 0).ok);
  placePiece(b, 'mule_deer', 2, 0, 0);
  assert.equal(heightAt(b, 3, 0), 3);
  assert.ok(canPlace(b, 'cougar', 2, 0, 0).ok, 'cougar on deer');
  assert.equal(canPlace(b, 'red_fox', 0, 0).ok, false, 'fox on plant');
  assert.ok(canPlace(b, 'pika', 0, 0).ok);
});

t('omnivores any mix, eagle any animal, nothing on eagle', () => {
  const b = newBoard();
  placePiece(b, 'sagebrush', 0, 0); placePiece(b, 'sagebrush', 1, 0);
  placePiece(b, 'pika', 1, 0);
  assert.equal(canPlace(b, 'raccoon', 0, 0, 0).ok, false, 'uneven heights');
  placePiece(b, 'porcini', 0, 0);
  assert.ok(canPlace(b, 'raccoon', 0, 0, 0).ok, 'plant + animal mix');
  placePiece(b, 'raccoon', 0, 0, 0);
  assert.ok(canPlace(b, 'golden_eagle', 0, 0).ok, 'eagle on omnivore');
  placePiece(b, 'golden_eagle', 0, 0);
  for (const s of SPECIES) assert.equal(canPlace(b, s.id, 0, 0, 0).ok, false, `${s.id} on eagle`);
  assert.equal(canPlace(b, 'golden_eagle', 2, 2).ok, false, 'eagle on ground');
});

t('goals', () => {
  const b = newBoard();
  placePiece(b, 'aspen', 0, 0); placePiece(b, 'aspen', 1, 0);
  assert.equal(GOAL_CHECKS.aspen_grove(b), false);
  placePiece(b, 'aspen', 2, 0);
  assert.ok(GOAL_CHECKS.aspen_grove(b));
  placePiece(b, 'pika', 0, 0); placePiece(b, 'red_fox', 0, 0);
  assert.equal(GOAL_CHECKS.full_food_chain(b), false);
  placePiece(b, 'golden_eagle', 0, 0);
  assert.ok(GOAL_CHECKS.full_food_chain(b));
  assert.ok(GOAL_CHECKS.summit(b), 'height 6');
  const c = newBoard();
  placePiece(c, 'sagebrush', 0, 1); placePiece(c, 'sagebrush', 1, 1); placePiece(c, 'sagebrush', 2, 1);
  placePiece(c, 'moose', 0, 1, 0);
  placePiece(c, 'cougar', 0, 1, 0);
  assert.ok(GOAL_CHECKS.big_game(c));
  const d = newBoard();
  for (const [x, z] of [[0,0],[1,0],[0,1],[1,1]]) placePiece(d, 'sagebrush', x, z);
  placePiece(d, 'pika', 0, 0);
  assert.equal(canPlace(d, 'black_bear', 0, 0).ok, false);
  placePiece(d, 'porcini', 1, 0); placePiece(d, 'porcini', 0, 1); placePiece(d, 'porcini', 1, 1);
  placePiece(d, 'black_bear', 0, 0);
  assert.ok(GOAL_CHECKS.bear_country(d));
  const s = scoreBoard(d, ['bear_country']);
  assert.equal(s.food, 4 + 2 + 3 + 2); assert.equal(s.variety, 4); assert.equal(s.goals, 6); assert.equal(s.empty, 12);
});

t('full CPU games run to completion for 2-4 players', () => {
  for (let np = 2; np <= 4; np++) {
    for (let seed = 1; seed <= 40; seed++) {
      const st = newGame(Array.from({ length: np }, (_, i) => ({ name: `CPU ${i + 1}`, type: 'cpu' })), seed);
      let guard = 0;
      while (st.phase !== 'gameover' && guard++ < 1000) {
        if (st.phase === 'pick') st.players.forEach((p, i) => { if (!p.pick) choosePick(st, i, cpuChoosePick(st, i)); });
        else if (st.phase === 'place') st.players.forEach((p, i) => { if (!p.placed) resolvePlacement(st, i, cpuChoosePlacement(st, i)); });
      }
      assert.equal(st.phase, 'gameover');
      assert.equal(st.deck.length, 88 - np * 20);
      const total = st.players.reduce((s, p) => s + p.board.pieces.length, 0) + st.discard.length;
      assert.ok(total >= np * 20, 'cards accounted');
      for (const p of st.players) assert.ok(p.board.pieces.length <= 20);
      const cardsUsed = st.players.reduce((s, p) => s + p.board.pieces.filter((pc) => !pc.forage).length, 0) + st.discard.length;
      assert.equal(cardsUsed, np * 20, "every dealt card is picked: placed, foraged, or discarded by choice");
      assert.ok(st.players.every((p) => p.hand.length === 0));
      const r = ranking(st);
      assert.equal(r.length, np);
    }
  }
});

console.log(`${n} test groups passed`);

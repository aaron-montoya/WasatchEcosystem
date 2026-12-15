import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import {
  newGame, choosePick, resolvePlacement, checkAction, legalActions, damRoomAfter, emptyGroundCells,
  footprint, scoreBoard, ranking, passDirection,
} from './game.js';
import { cpuChoosePick, cpuChoosePlacement } from './ai.js';
import { blockMaterials, ghostMaterials } from './blockArt.js';
import {
  GRID, ROUNDS, PICKS_PER_ROUND, TIERS, SPECIES, SPECIES_BY_ID, GOALS, GOALS_BY_ID, FORAGE_SAGEBRUSH, EXPANSIONS,
} from './data.js';

const PLAYER_COLORS = ['#34506A', '#A44A2A', '#5E7F47', '#7B3FA0'];
const BOARD_GAP = 2.6;
const CPU_DELAY = 450;

const $ = (id) => document.getElementById(id);
const panel = $('panel');
const overlay = $('overlay');
const hintEl = $('hint');

let state = null;
let setup = loadSetup();
const ui = {
  active: -1,
  rot: 0,
  mode: 'card', // card | forage | flood | dam | water
  selected: null,
  handoffFor: -1,
  revealShown: false,
  anchor: null,
  tapAnchor: null,
  waiting: false,
};

// ---------- Setup persistence ----------
function loadSetup() {
  try {
    const s = JSON.parse(localStorage.getItem('wasatch-setup'));
    if (s && Array.isArray(s.players) && s.players.length >= 2) return s;
  } catch (e) { /* ignore */ }
  return { players: [{ name: 'Player 1', type: 'human' }, { name: 'Player 2', type: 'human' }] };
}
function saveSetup() {
  try { localStorage.setItem('wasatch-setup', JSON.stringify(setup)); } catch (e) { /* ignore */ }
}

// ---------- three.js scene ----------
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#e9e4d8');
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
camera.position.set(0, 12, 16);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.46;
controls.minDistance = 4;
controls.maxDistance = 45;

scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f6a, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.position.set(8, 16, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 14, bottom: -14, near: 1, far: 60 });
scene.add(sun);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#ddd5c3', roughness: 1 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.35;
floor.receiveShadow = true;
scene.add(floor);

const world = new THREE.Group();
scene.add(world);
let boards = []; // { origin, group, slab, tiles, pieces, label }

// Placement preview: a see-through copy of the real block, green edges when it
// fits, red edges and a red X when it doesn't.
const ghost = new THREE.Group();
const ghostBlock = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
const ghostEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: '#43a047', transparent: true, opacity: 0.95, depthTest: false }));
ghostEdges.renderOrder = 10;
ghostBlock.add(ghostEdges);
const ghostX = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.lineCap = 'round';
  for (const [w, col] of [[44, 'rgba(255,255,255,0.9)'], [28, '#d32f2f']]) {
    g.strokeStyle = col; g.lineWidth = w;
    g.beginPath(); g.moveTo(60, 60); g.lineTo(196, 196); g.moveTo(196, 60); g.lineTo(60, 196); g.stroke();
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  sprite.renderOrder = 11;
  return sprite;
})();
ghost.add(ghostBlock, ghostX);
ghost.visible = false;
scene.add(ghost);
let ghostSpecies = null;

function boardOrigin(i, n) {
  return new THREE.Vector3((i - (n - 1) / 2) * (GRID + BOARD_GAP) - GRID / 2, 0, -GRID / 2);
}

function makeLabel(text, color) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(251,248,241,0.96)';
  g.beginPath();
  if (g.roundRect) g.roundRect(4, 4, 504, 120, 24); else g.rect(4, 4, 504, 120);
  g.fill();
  g.fillStyle = color;
  g.fillRect(24, 28, 16, 72);
  g.fillStyle = '#1f2620';
  g.font = 'bold 52px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text.slice(0, 16), 270, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  s.scale.set(2.4, 0.6, 1);
  s.renderOrder = 10;
  return s;
}

function buildBoards() {
  world.clear();
  boards = [];
  const n = state.players.length;
  state.players.forEach((p, i) => {
    const origin = boardOrigin(i, n);
    const group = new THREE.Group();
    group.position.copy(origin);
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(GRID + 0.4, 0.3, GRID + 0.4),
      new THREE.MeshStandardMaterial({ color: '#8b7355', roughness: 0.9 }),
    );
    slab.position.set(GRID / 2, -0.19, GRID / 2);
    slab.receiveShadow = true;
    group.add(slab);
    const tiles = [];
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const tile = new THREE.Mesh(
          new THREE.BoxGeometry(0.96, 0.04, 0.96),
          new THREE.MeshStandardMaterial({ color: (x + z) % 2 ? '#d9cfb8' : '#cfc3a8', roughness: 1 }),
        );
        tile.position.set(x + 0.5, -0.02, z + 0.5);
        tile.receiveShadow = true;
        tile.userData = { x, z };
        group.add(tile);
        tiles.push(tile);
      }
    }
    const pieces = new THREE.Group();
    group.add(pieces);
    const label = makeLabel(p.name, PLAYER_COLORS[i % PLAYER_COLORS.length]);
    label.position.set(GRID / 2, 0.2, GRID + 1.0);
    group.add(label);
    world.add(group);
    boards.push({ origin, group, slab, tiles, pieces, label });
    refreshPieces(i);
  });
  updateActiveHighlight();
}

const geoCache = new Map();
function pieceGeometry(sp) {
  if (!geoCache.has(sp.id)) {
    const geo = new THREE.BoxGeometry(sp.l - 0.06, sp.h - 0.02, sp.w - 0.06);
    geoCache.set(sp.id, { geo, edges: new THREE.EdgesGeometry(geo) });
  }
  return geoCache.get(sp.id);
}

function pieceMesh(spId, x, z, rot, base, forage) {
  const sp = SPECIES_BY_ID[spId];
  const { lx, lz } = footprint(sp, x, z, rot);
  const { geo, edges: edgeGeo } = pieceGeometry(sp);
  // Built with its length along local x; a quarter turn puts the length along z.
  const m = new THREE.Mesh(geo, blockMaterials(sp));
  m.rotation.y = rot ? -Math.PI / 2 : 0;
  m.position.set(x + lx / 2, base + sp.h / 2 + 0.01, z + lz / 2);
  m.castShadow = true;
  m.receiveShadow = true;
  const edgeColor = spId === 'black_bear' ? '#777777' : '#1f2620';
  m.add(new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.3 })));
  m.userData = { spId, forage };
  return m;
}

function refreshPieces(i) {
  const b = boards[i];
  if (!b) return;
  b.pieces.clear();
  for (const p of state.players[i].board.pieces) {
    b.pieces.add(pieceMesh(p.sp, p.x, p.z, p.rot, p.base, p.forage));
  }
}

function updateActiveHighlight() {
  boards.forEach((b, i) => {
    b.slab.material.color.set(i === ui.active ? '#34506a' : '#8b7355');
  });
}

// ---------- Camera ----------
let camAnim = null;
function moveCamera(target, pos) {
  camAnim = { t0: performance.now(), dur: 550, fromT: controls.target.clone(), toT: target, fromP: camera.position.clone(), toP: pos };
}
function focusBoard(i) {
  if (!boards[i]) return;
  const narrow = canvas.clientWidth < 520;
  const t = boards[i].origin.clone().add(new THREE.Vector3(GRID / 2, narrow ? -0.6 : 0.3, GRID / 2));
  moveCamera(t, t.clone().add(new THREE.Vector3(0, narrow ? 8.5 : 8.5, narrow ? 7 : 7)));
}
function overview() {
  const n = state ? state.players.length : 2;
  const t = new THREE.Vector3(0, 1.2, 0);
  const narrow = canvas.clientWidth < 520;
  const d = (narrow ? 9 : 5.5) * n + 4;
  moveCamera(t, new THREE.Vector3(0, d * 0.75, d * 0.85));
}

function resize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe($('canvaswrap'));

function animate(now) {
  if (camAnim) {
    const k = Math.min(1, (now - camAnim.t0) / camAnim.dur);
    const e = 1 - Math.pow(1 - k, 3);
    controls.target.lerpVectors(camAnim.fromT, camAnim.toT, e);
    camera.position.lerpVectors(camAnim.fromP, camAnim.toP, e);
    if (k >= 1) camAnim = null;
  }
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);

// ---------- Placement interaction ----------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downPos = null;

function placing() {
  return state && state.phase === 'place' && ui.active >= 0 && state.players[ui.active].type === 'human'
    && !state.players[ui.active].placed && overlay.classList.contains('hidden') && !ui.waiting;
}
const MODE_SPECIES = { forage: 'sagebrush', flood: 'water', dam: 'dam', water: 'water' };
function currentSpecies() {
  return MODE_SPECIES[ui.mode] || state.players[ui.active].pick;
}
const canRotate = () => ui.mode === 'card' || ui.mode === 'dam';
function actionFor(anchor) {
  const kind = ui.mode === 'card' ? 'place' : ui.mode;
  return { kind, x: anchor.x, z: anchor.z, rot: anchor.rot };
}

function cellFromEvent(ev) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const b = boards[ui.active];
  const hits = raycaster.intersectObjects([...b.tiles, ...b.pieces.children], false);
  if (!hits.length) return null;
  const h = hits[0];
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
  const p = h.point.clone().addScaledVector(n, -0.01).sub(b.origin);
  const x = Math.floor(p.x);
  const z = Math.floor(p.z);
  if (x < 0 || z < 0 || x >= GRID || z >= GRID) return null;
  return { x, z };
}

function anchorFor(cell) {
  const sp = SPECIES_BY_ID[currentSpecies()];
  const rot = canRotate() ? ui.rot : 0;
  const { lx, lz } = footprint(sp, 0, 0, rot);
  return { x: Math.min(cell.x, GRID - lx), z: Math.min(cell.z, GRID - lz), rot };
}

function showGhost(anchor) {
  ui.anchor = anchor;
  if (!anchor) { ghost.visible = false; setHint(placeHintDefault()); return null; }
  const p = state.players[ui.active];
  const spId = currentSpecies();
  const sp = SPECIES_BY_ID[spId];
  const res = checkAction(state, ui.active, actionFor(anchor));
  const ok = res.ok;
  const reason = res.reason;
  const { lx, lz } = footprint(sp, anchor.x, anchor.z, anchor.rot);
  if (ghostSpecies !== spId) {
    ghostSpecies = spId;
    const { geo, edges } = pieceGeometry(sp);
    ghostBlock.geometry = geo;
    ghostBlock.material = ghostMaterials(sp);
    ghostEdges.geometry = edges;
  }
  ghostBlock.rotation.y = anchor.rot ? -Math.PI / 2 : 0;
  ghost.position.copy(boards[ui.active].origin).add(new THREE.Vector3(anchor.x + lx / 2, (res.base || 0) + sp.h / 2 + 0.02, anchor.z + lz / 2));
  ghostEdges.material.color.set(ok ? '#43a047' : '#e53935');
  ghostBlock.material.forEach((m) => { m.opacity = ok ? 0.6 : 0.35; });
  ghostX.visible = !ok;
  const xs = Math.min(1.1, Math.max(0.8, Math.min(lx, lz, sp.h) * 0.9));
  ghostX.scale.set(xs, xs, 1);
  ghost.visible = true;
  const label = { forage: 'Forage Sagebrush', flood: 'Water', water: 'Water', dam: 'The Dam' }[ui.mode] || sp.name;
  let damNote = '';
  if (ok && ui.mode === 'card' && spId === 'beaver' && state.options.wetlands) {
    damNote = state.damsLeft <= 0 ? ' No Dams left, so no Dam this time.'
      : damRoomAfter(state, ui.active, anchor.x, anchor.z, anchor.rot) ? ' There\'s room for a Dam next to it.'
        : ' No room for a Dam here: it needs 2 bare cells side by side next to the Beaver.';
  }
  if (ok) setHint(`${label} fits here (sits at height ${res.base}). Click or tap again to place.${damNote}`, damNote.includes('No ') ? 'bad' : 'good');
  else setHint(reason, 'bad');
  return ok;
}

function setHint(text, kind = '') {
  hintEl.textContent = text || '';
  hintEl.className = 'hint' + (kind ? ' ' + kind : '');
}
function placeHintDefault() {
  if (!placing()) return '';
  return 'Hover or tap a cell to preview. Press R or use Rotate to turn the piece. Drag to orbit the camera.';
}

canvas.addEventListener('pointermove', (ev) => {
  if (!placing() || ev.pointerType === 'touch') return;
  if (downPos && (Math.abs(ev.clientX - downPos.x) > 5 || Math.abs(ev.clientY - downPos.y) > 5)) return;
  const cell = cellFromEvent(ev);
  showGhost(cell ? anchorFor(cell) : null);
});
canvas.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch' && placing()) { ghost.visible = false; ui.anchor = null; } });
canvas.addEventListener('pointerdown', (ev) => { downPos = { x: ev.clientX, y: ev.clientY }; });
canvas.addEventListener('pointerup', (ev) => {
  const moved = downPos && (Math.abs(ev.clientX - downPos.x) > 6 || Math.abs(ev.clientY - downPos.y) > 6);
  downPos = null;
  if (moved || !placing()) return;
  const cell = cellFromEvent(ev);
  if (!cell) return;
  const anchor = anchorFor(cell);
  const ok = showGhost(anchor);
  if (ev.pointerType === 'touch') {
    const same = ui.tapAnchor && ui.tapAnchor.x === anchor.x && ui.tapAnchor.z === anchor.z && ui.tapAnchor.rot === anchor.rot;
    ui.tapAnchor = anchor;
    if (!same || !ok) return;
  }
  if (ok) commitPlacement(anchor);
});

window.addEventListener('keydown', (ev) => {
  if (!placing()) return;
  if (ev.key === 'r' || ev.key === 'R') rotate();
  if (ev.key === 'f' || ev.key === 'F') toggleMode('forage');
  if (ev.key === 'w' || ev.key === 'W') toggleMode('flood');
});

function rotate() {
  ui.rot = ui.rot ? 0 : 1;
  ui.tapAnchor = null;
  if (ui.anchor) showGhost(anchorFor(ui.anchor));
  renderPlacePanel(ui.active);
}
function toggleMode(mode) {
  const p = state.players[ui.active];
  if (p.pending) return;
  if (ui.mode !== mode && !legalActions(state, ui.active, mode).length) return;
  ui.mode = ui.mode === mode ? 'card' : mode;
  ui.tapAnchor = null;
  ghost.visible = false;
  renderPlacePanel(ui.active);
  setHint(placeHintDefault());
}

function commitPlacement(anchor) {
  const i = ui.active;
  doResolve(i, actionFor(anchor));
}

function doResolve(i, action) {
  const before = `${state.round}-${state.pickNum}`;
  resolvePlacement(state, i, action);
  const pl = state.players[i];
  if (pl.noDam) {
    const note = pl.noDam;
    pl.noDam = null;
    if (pl.type === 'human') {
      // Say why the Dam step didn't happen, then carry on.
      showMessage('No Dam this time', `<p>Your Beaver is placed. ${note}</p>`, 'Continue', () => doResolveAfter(i, before));
      ghost.visible = false;
      return;
    }
  }
  doResolveAfter(i, before);
}

function doResolveAfter(i, before) {
  ghost.visible = false;
  ui.anchor = null;
  ui.tapAnchor = null;
  ui.mode = state.players[i].pending ? state.players[i].pending.stage : 'card';
  ui.rot = 0;
  setHint('');
  refreshPieces(i);
  const after = `${state.round}-${state.pickNum}`;
  if (before !== after || state.phase === 'gameover') stepFinished(before.split('-')[0] !== String(state.round));
  else advance();
}

// ---------- Flow ----------
function humans() { return state.players.filter((p) => p.type === 'human').length; }

function startGame(players) {
  const params = new URLSearchParams(location.search);
  const seed = params.has('seed') ? Number(params.get('seed')) : Math.floor(Math.random() * 1e9);
  state = newGame(players, seed, { wetlands: !!setup.wetlands });
  Object.assign(ui, { active: -1, rot: 0, mode: 'card', selected: null, handoffFor: -1, revealShown: false, anchor: null, tapAnchor: null, waiting: false });
  closeOverlay();
  buildBoards();
  overview();
  renderTop();
  setTimeout(advance, 300);
}

function advance() {
  renderTop();
  if (!state) return;
  if (state.phase === 'gameover') { ui.active = -1; updateActiveHighlight(); renderSidePanel(); showGameOver(); return; }

  if (state.phase === 'pick') {
    state.players.forEach((p, i) => { if (p.type === 'cpu' && !p.pick) choosePick(state, i, cpuChoosePick(state, i)); });
    if (state.phase !== 'pick') { advance(); return; }
    const next = state.players.findIndex((p) => p.type === 'human' && !p.pick);
    ui.active = next;
    ui.selected = null;
    updateActiveHighlight();
    focusBoard(next);
    if (humans() > 1 && ui.handoffFor !== next) { renderWaitingPanel(next); showHandoff(next); return; }
    renderPickPanel(next);
    return;
  }

  if (state.phase === 'place') {
    if (!ui.revealShown) {
      ui.revealShown = true;
      if (humans() > 0) { showReveal(); return; }
    }
    const next = state.players.findIndex((p) => !p.placed);
    ui.active = next;
    ui.rot = 0;
    ui.mode = state.players[next].pending ? state.players[next].pending.stage : 'card';
    updateActiveHighlight();
    focusBoard(next);
    if (state.players[next].type === 'cpu') {
      if (ui.waiting) return;
      ui.waiting = true;
      renderCpuPanel(next);
      const game = state;
      setTimeout(() => {
        if (state !== game) return;
        ui.waiting = false;
        doResolve(next, cpuChoosePlacement(state, next));
      }, humans() ? CPU_DELAY : 220);
      return;
    }
    renderPlacePanel(next);
    setHint(placeHintDefault());
  }
}

function stepFinished(newRound) {
  const game = state;
  ui.revealShown = false;
  ui.handoffFor = -1;
  renderTop();
  boards.forEach((_, i) => refreshPieces(i));
  const claims = state.lastClaims || [];
  const msgs = claims.map((c) => `${c.winners.map((w) => state.players[w].name).join(' and ')} claimed <b>${GOALS_BY_ID[c.goal].name}</b> (+${GOALS_BY_ID[c.goal].points}).`);
  if (newRound && state.phase !== 'gameover') msgs.push(`Round ${state.round + 1} of ${ROUNDS} begins. New hands are dealt, passing ${passDirection(state.round) > 0 ? 'left' : 'right'}.`);
  if (msgs.length && humans() > 0) {
    showMessage(claims.length ? 'Goal claimed!' : `Round ${state.round + 1}`, msgs.map((m) => `<p>${m}</p>`).join(''), 'Continue', advance);
  } else {
    setTimeout(() => { if (state === game) advance(); }, humans() ? 0 : 120);
  }
}

// ---------- Rendering: top bar & side panel ----------
function renderTop() {
  if (!state) { $('status').textContent = ''; $('goalbar').innerHTML = ''; return; }
  if (state.phase === 'gameover') {
    $('status').textContent = 'Game over';
  } else {
    const dir = passDirection(state.round) > 0 ? 'left' : 'right';
    const wet = state.options.wetlands ? ` · Water ${state.waterLeft} · Dams ${state.damsLeft}` : '';
    $('status').textContent = `Round ${state.round + 1}/${ROUNDS} · Pick ${state.pickNum + 1}/${PICKS_PER_ROUND} · Passing ${dir} · Forage Sagebrush left: ${state.forageLeft}/${FORAGE_SAGEBRUSH}${wet}`;
  }
  $('goalbar').innerHTML = state.goals.map((g) => {
    const goal = GOALS_BY_ID[g];
    const who = state.claimed[g];
    const tag = who ? ` — ${who.map((w) => esc(state.players[w].name)).join(', ')}` : '';
    return `<div class="goalchip${who ? ' claimed' : ''}" title="${esc(goal.condition)}"><b>${goal.points}</b> ${esc(goal.name)}: ${esc(goal.condition)}${tag}</div>`;
  }).join('');
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function cardHTML(spId, { selected = false, isStatic = false, attrs = '' } = {}) {
  const sp = SPECIES_BY_ID[spId];
  const tag = isStatic ? 'div' : 'button';
  return `<${tag} class="card${selected ? ' selected' : ''}${isStatic ? ' static' : ''}" ${isStatic ? '' : 'type="button"'} ${attrs}>
    <div class="stripe" style="background:${sp.color}"></div>
    <div class="body">
      <div class="tier">${sp.tier}</div>
      <div class="name">${esc(sp.name)}</div>
      <div class="meta">Size ${sp.w}×${sp.l}×${sp.h}</div>
      <div class="meta">Goes on: ${esc(sp.eats)}</div>
      <div class="pts">${sp.terrain ? 'No points' : `${TIERS[sp.tier].points} pt${TIERS[sp.tier].points > 1 ? 's' : ''}`}</div>
    </div>
  </${tag}>`;
}

function scoreboardHTML() {
  return `<div><h3>Players</h3><div class="scoreboard">${state.players.map((p, i) => {
    const s = scoreBoard(p.board, p.goals);
    let st = '';
    if (state.phase === 'pick') st = p.pick ? 'picked' : 'choosing';
    else if (state.phase === 'place') st = p.placed ? 'placed' : 'placing';
    return `<div class="prow${i === ui.active ? ' active' : ''}">
      <span class="dot" style="background:${PLAYER_COLORS[i % PLAYER_COLORS.length]}"></span>
      <div><div>${esc(p.name)}${p.type === 'cpu' ? ' (CPU)' : ''}</div>
      <div class="sub">Tier ${s.food} · Variety ${s.variety} · Goals ${s.goals}${st ? ' · ' + st : ''}</div></div>
      <div class="tot">${s.total}</div></div>`;
  }).join('')}</div></div>`;
}

function logHTML() {
  return `<div><h3>Log</h3><div class="log">${state.log.slice(-10).reverse().map((l) => `<div>${esc(l)}</div>`).join('')}</div></div>`;
}

function renderSidePanel(mainHTML = '') {
  panel.innerHTML = `${mainHTML}${state ? scoreboardHTML() + logHTML() : ''}`;
}

function renderWaitingPanel(i) {
  renderSidePanel(`<div><h2>Waiting for ${esc(state.players[i].name)}</h2><p class="muted">Pass the device so they can pick a card.</p></div>`);
}

function renderCpuPanel(i) {
  const p = state.players[i];
  renderSidePanel(`<div><h2>${esc(p.name)} is placing…</h2><div style="margin-top:8px">${cardHTML(p.pick, { isStatic: true })}</div></div>`);
}

function renderPickPanel(i) {
  const p = state.players[i];
  const dir = passDirection(state.round) > 0 ? 'left' : 'right';
  const html = `<div>
    <h2>${esc(p.name)}, pick a card</h2>
    <p class="muted" style="margin:6px 0 10px">Your board is highlighted. The rest of your hand passes ${dir} after everyone picks.</p>
    <div class="hand">${p.hand.map((c, k) => cardHTML(c, { selected: ui.selected === k, attrs: `data-k="${k}"` })).join('')}</div>
    <div class="btnrow" style="margin-top:10px">
      <button class="btn" id="btnPick" type="button" ${ui.selected === null ? 'disabled' : ''}>${ui.selected === null ? 'Choose a card' : 'Pick ' + esc(SPECIES_BY_ID[p.hand[ui.selected]].name)}</button>
    </div>
  </div>`;
  renderSidePanel(html);
  panel.querySelectorAll('.hand .card').forEach((el) => el.addEventListener('click', () => {
    ui.selected = Number(el.dataset.k);
    renderPickPanel(i);
  }));
  const btn = $('btnPick');
  btn.addEventListener('click', () => {
    if (ui.selected === null) return;
    choosePick(state, i, ui.selected);
    ui.selected = null;
    advance();
  });
}

function renderPlacePanel(i) {
  const p = state.players[i];
  if (p.pending) { renderPendingPanel(i); return; }
  const spId = p.pick;
  const sp = SPECIES_BY_ID[spId];
  const legal = legalActions(state, i, 'place').length;
  const canForage = legalActions(state, i, 'forage').length > 0;
  const wet = state.options.wetlands;
  const canFlood = wet && legalActions(state, i, 'flood').length > 0;
  const rotatable = sp.w !== sp.l;
  let note;
  if (ui.mode === 'forage') note = 'Forage: place a Sagebrush from the supply on any bare ground cell. Your card is discarded.';
  else if (ui.mode === 'flood') note = 'Flood: place a Water block on bare ground (next to your other Water, if you have any). Your card is discarded.';
  else if (legal) note = `${legal} legal spot${legal === 1 ? '' : 's'} on your board.`;
  else note = `There's nowhere ${esc(sp.name)} can go. ${wet ? 'Forage, Flood' : 'Forage'} or discard it.`;
  if (ui.mode === 'card' && spId === 'beaver' && wet && state.damsLeft > 0) note += ' After the Beaver, you build a Dam next to it (it needs 2 bare cells side by side) and add up to 2 Water.';
  const modeBtn = (mode, label, key, can) => (ui.mode === mode
    ? `<button class="btn secondary" data-mode="${mode}" type="button">Back to my card</button>`
    : `<button class="btn secondary" data-mode="${mode}" type="button" ${can ? '' : 'disabled'}>${label} (${key})</button>`);
  const html = `<div>
    <h2>${esc(p.name)}, place your card</h2>
    <div style="margin:8px 0">${cardHTML(spId, { isStatic: true })}</div>
    <p class="muted" style="margin:0 0 10px">${note}</p>
    <div class="btnrow">
      ${ui.mode === 'card' && rotatable ? '<button class="btn secondary" id="btnRotate" type="button">Rotate (R)</button>' : ''}
      ${ui.mode !== 'flood' ? modeBtn('forage', 'Forage instead', 'F', canForage) : ''}
      ${wet && ui.mode !== 'forage' ? modeBtn('flood', 'Flood instead', 'W', canFlood) : ''}
      <button class="btn danger" id="btnDiscard" type="button">Discard</button>
    </div>
  </div>`;
  renderSidePanel(html);
  const r = $('btnRotate');
  if (r) r.addEventListener('click', rotate);
  panel.querySelectorAll('[data-mode]').forEach((el) => el.addEventListener('click', () => toggleMode(el.dataset.mode)));
  $('btnDiscard').addEventListener('click', () => {
    if (legal && !confirm(`Discard ${sp.name} and place nothing?`)) return;
    doResolve(i, { kind: 'discard' });
  });
}

function renderPendingPanel(i) {
  const p = state.players[i];
  const dam = p.pending.stage === 'dam';
  ui.mode = p.pending.stage;
  const spots = legalActions(state, i, p.pending.stage).length;
  const title = dam ? 'Build a Dam' : `Add Water (${p.pending.left} left)`;
  const note = dam
    ? 'Place a Dam on bare ground next to your Beaver. Nothing can stack on a Dam.'
    : 'Place Water on bare ground next to the Dam. Only Cattail and Brine Shrimp can go on Water.';
  renderSidePanel(`<div>
    <h2>${esc(p.name)}: ${title}</h2>
    <div style="margin:8px 0">${cardHTML(dam ? 'dam' : 'water', { isStatic: true })}</div>
    <p class="muted" style="margin:0 0 10px">${note} ${spots} legal spot${spots === 1 ? '' : 's'}.</p>
    <div class="btnrow">
      ${dam ? '<button class="btn secondary" id="btnRotate" type="button">Rotate (R)</button>' : ''}
      <button class="btn secondary" id="btnSkip" type="button">${dam ? 'Skip the Dam' : 'Done'}</button>
    </div>
  </div>`);
  const r = $('btnRotate');
  if (r) r.addEventListener('click', rotate);
  $('btnSkip').addEventListener('click', () => doResolve(i, { kind: 'skip' }));
}

// ---------- Overlays ----------
function openOverlay(html) {
  overlay.innerHTML = `<div class="dialog">${html}</div>`;
  overlay.classList.remove('hidden');
  ghost.visible = false;
}
function closeOverlay() {
  overlay.classList.add('hidden');
  overlay.innerHTML = '';
}

function showMessage(title, bodyHTML, btn, onClose) {
  openOverlay(`<h2>${title}</h2>${bodyHTML}<div class="btnrow"><button class="btn" id="ovOk" type="button">${btn}</button></div>`);
  $('ovOk').addEventListener('click', () => { closeOverlay(); onClose && onClose(); });
  $('ovOk').focus();
}

function showHandoff(i) {
  const p = state.players[i];
  openOverlay(`<h2>Pass to ${esc(p.name)}</h2>
    <p>Everyone else, look away. ${esc(p.name)} is about to see their hand.</p>
    <div class="btnrow"><button class="btn" id="ovOk" type="button">I'm ${esc(p.name)}, show my hand</button></div>`);
  $('ovOk').addEventListener('click', () => {
    ui.handoffFor = i;
    closeOverlay();
    renderPickPanel(i);
  });
}

function showReveal() {
  const html = `<h2>Reveal</h2><p>Everyone picked. Here's what each player is placing:</p>
    <div class="reveal">${state.players.map((p) => `<div><div class="who">${esc(p.name)}</div>${cardHTML(p.pick, { isStatic: true })}</div>`).join('')}</div>
    <div class="btnrow"><button class="btn" id="ovOk" type="button">Start placing</button></div>`;
  openOverlay(html);
  $('ovOk').addEventListener('click', () => { closeOverlay(); advance(); });
}

function showGameOver() {
  const rank = ranking(state);
  const best = rank[0];
  const rows = rank.map((r, k) => `<tr class="${k === 0 ? 'win' : ''}"><td>${k + 1}. ${esc(r.name)}</td><td>${r.food}</td><td>${r.variety}</td><td>${r.goals}</td><td>${r.empty}</td><td>${r.total}</td></tr>`).join('');
  openOverlay(`<h2>${esc(best.name)} wins!</h2>
    <table class="scores"><thead><tr><th>Player</th><th>Tier</th><th>Variety</th><th>Goals</th><th>Empty</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted">Ties go to the player with fewer empty cells. Close this to look around the final boards.</p>
    <div class="btnrow">
      <button class="btn" id="ovAgain" type="button">Play again</button>
      <button class="btn secondary" id="ovSetup" type="button">Change players</button>
      <button class="btn secondary" id="ovClose" type="button">View boards</button>
    </div>`);
  $('ovAgain').addEventListener('click', () => startGame(setup.players));
  $('ovSetup').addEventListener('click', showSetup);
  $('ovClose').addEventListener('click', () => { closeOverlay(); overview(); });
}

function showSetup() {
  const n = setup.players.length;
  const rows = setup.players.map((p, i) => `<div class="setup-row">
      <input aria-label="Player ${i + 1} name" data-name="${i}" value="${esc(p.name)}" maxlength="16">
      <select aria-label="Player ${i + 1} type" data-type="${i}">
        <option value="human" ${p.type === 'human' ? 'selected' : ''}>Human</option>
        <option value="cpu" ${p.type === 'cpu' ? 'selected' : ''}>CPU</option>
      </select></div>`).join('');
  openOverlay(`<h2>New game</h2>
    <p>Everyone plays on this computer. Humans take turns picking in secret, then everyone places.</p>
    <label class="field">Players
      <select id="setupCount">${[2, 3, 4].map((k) => `<option value="${k}" ${k === n ? 'selected' : ''}>${k} players</option>`).join('')}</select>
    </label>
    <div style="display:flex;flex-direction:column;gap:8px">${rows}</div>
    <h3 style="margin:14px 0 6px">Expansions</h3>
    <label class="toggle"><input type="checkbox" id="setupWetlands" ${setup.wetlands ? 'checked' : ''}>
      <span><b>${EXPANSIONS.wetlands.name}</b><br><span class="muted">Cattail, Brine Shrimp, Beaver, American Avocet and Pelican, plus Water and Dam blocks.</span></span></label>
    <div class="btnrow"><button class="btn" id="ovStart" type="button">Start game</button>
    ${state ? '<button class="btn secondary" id="ovCancel" type="button">Cancel</button>' : ''}</div>`);
  const sync = () => {
    overlay.querySelectorAll('[data-name]').forEach((el) => { setup.players[+el.dataset.name].name = el.value.trim() || `Player ${+el.dataset.name + 1}`; });
    overlay.querySelectorAll('[data-type]').forEach((el) => { setup.players[+el.dataset.type].type = el.value; });
    setup.wetlands = $('setupWetlands').checked;
  };
  $('setupCount').addEventListener('change', (ev) => {
    sync();
    const k = Number(ev.target.value);
    while (setup.players.length < k) setup.players.push({ name: `Player ${setup.players.length + 1}`, type: 'cpu' });
    setup.players.length = k;
    showSetup();
  });
  $('ovStart').addEventListener('click', () => {
    sync();
    saveSetup();
    startGame(setup.players.map((p) => ({ ...p })));
  });
  const c = $('ovCancel');
  if (c) c.addEventListener('click', () => { closeOverlay(); advanceRefresh(); });
}

function showRules() {
  const wet = state ? state.options.wetlands : !!setup.wetlands;
  const species = SPECIES.filter((s) => !s.terrain && (!s.expansion || wet)).map((s) => `<li><b>${s.name}</b> (${s.tier}, ${s.w}×${s.l}×${s.h}, ${s.count} cards): ${esc(s.eats)}</li>`).join('');
  openOverlay(`<h2>How to play</h2><div class="rules">
    <p><b>Goal:</b> build the best Wasatch ecosystem in your 4×4 area. Every creature has to stand on the food it eats.</p>
    <h3>Each round (4 rounds)</h3>
    <ul><li>Everyone gets 5 cards. Pick 1 in secret, then pass the rest (left in rounds 1 and 3, right in rounds 2 and 4).</li>
    <li>After everyone picks, picks are revealed and each player places their piece.</li>
    <li>Keep picking and passing until every card is played: 5 picks per round, 20 in total.</li></ul>
    <h3>Placing</h3>
    <ul><li>Plants go on bare ground. Porcini can also go on top of any plant, including another Porcini.</li>
    <li>Herbivores go on plants. Predators go on herbivores. Omnivores go on any mix of plants and animals. The Golden Eagle goes on any animal, and nothing goes on top of it.</li>
    <li>Every cell under a piece must be valid food and the same height. Pieces can turn 90°.</li>
    <li><b>Forage:</b> instead of placing your pick, discard it and put a Sagebrush from the supply (12 total) on bare ground.</li></ul>
    <h3>Scoring</h3>
    <ul><li>Tier points: plants 1, herbivores 2, omnivores 2, predators 3, Golden Eagle 5 per piece (Forage Sagebrush count too).</li>
    <li>Variety: +1 per different species.</li>
    <li>Trail goals: 2 are revealed each game. The first to meet one claims its points; ties on the same placement both score.</li>
    <li>Tiebreaker: fewer empty cells.</li></ul>
    ${wet ? `<h3>${EXPANSIONS.wetlands.name}</h3>
    <ul><li><b>Water</b> blocks go on bare ground. Only Cattail and Brine Shrimp can go on Water, and they can only go on Water. Water never stacks on Water.</li>
    <li><b>Beaver:</b> after you place a Beaver, build a <b>Dam</b> on bare ground next to it, then add up to 2 Water next to the Dam. Nothing goes on top of a Dam.</li>
    <li><b>Flood:</b> instead of placing your pick, discard it to put 1 Water on bare ground, next to your other Water if you have any.</li>
    <li>Water and Dams score no points, but they cover the ground (they count for No Bare Ground).</li>
    <li>With the expansion on, the 2 revealed goals are 1 base goal and 1 Wetlands goal.</li></ul>` : ''}
    <h3>Species</h3><ul>${species}</ul>
  </div><div class="btnrow"><button class="btn" id="ovOk" type="button">Close</button></div>`);
  $('ovOk').addEventListener('click', () => { closeOverlay(); if (state) advanceRefresh(); });
}

// Re-render the current panel without changing game state (used after closing Rules or Cancel).
function advanceRefresh() {
  if (!state) return;
  if (state.phase === 'gameover') { showGameOver(); return; }
  if (ui.waiting) return;
  advance();
}

$('btnRules').addEventListener('click', showRules);
$('btnNew').addEventListener('click', showSetup);
$('btnOverview').addEventListener('click', () => { if (state) overview(); });

// Debug hook for automated tests.
window.__wasatch = {
  get state() { return state; },
  startGame,
  ui,
  cellToScreen(i, x, z) {
    const b = boards[i];
    const v = b.origin.clone().add(new THREE.Vector3(x + 0.5, heightOfCell(i, x, z), z + 0.5)).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  },
};
function heightOfCell(i, x, z) {
  const st = state.players[i].board;
  let h = 0;
  for (const p of st.pieces) if (p.cells.some(([cx, cz]) => cx === x && cz === z)) h = Math.max(h, p.base + p.h);
  return h;
}

resize();
showSetup();

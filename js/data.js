// Game data for the Wasatch Ecosystem Game.
// Sizes are w (width, depth) x l (length) x h (height) in grid units.
// Card counts match block counts; Forage Sagebrush are extra blocks with no cards.

export const GRID = 4;
export const ROUNDS = 4;
export const HAND_SIZE = 5;
export const PICKS_PER_ROUND = 5;
export const FORAGE_SAGEBRUSH = 12;
export const GOALS_REVEALED = 2;

export const TIERS = {
  Plant: { points: 1, label: 'Plant' },
  Herbivore: { points: 2, label: 'Herbivore' },
  Omnivore: { points: 2, label: 'Omnivore' },
  Predator: { points: 3, label: 'Predator' },
  Apex: { points: 5, label: 'Apex' },
  Terrain: { points: 0, label: 'Terrain' }, // Water and Dam blocks (expansion)
};

// Expansions that can be switched on from the setup screen.
export const EXPANSIONS = {
  wetlands: { name: 'Great Salt Lake & Wetlands', water: 16, dams: 4 },
};

export const SPECIES = [
  { id: 'sagebrush', name: 'Sagebrush', tier: 'Plant', w: 1, l: 1, h: 1, count: 14, color: '#6B7A2E', eats: 'Bare ground' },
  { id: 'scrub_oak', name: 'Scrub Oak', tier: 'Plant', w: 1, l: 2, h: 1, count: 12, color: '#1F5130', eats: 'Bare ground' },
  { id: 'aspen', name: 'Aspen', tier: 'Plant', w: 1, l: 1, h: 3, count: 6, color: '#F2C618', eats: 'Bare ground' },
  { id: 'porcini', name: 'Porcini', tier: 'Plant', w: 1, l: 1, h: 1, count: 8, color: '#7B3FA0', eats: 'Bare ground or any plant' },
  { id: 'pika', name: 'Pika', tier: 'Herbivore', w: 1, l: 1, h: 1, count: 8, color: '#BDBDBD', eats: '1 plant' },
  { id: 'raccoon', name: 'Raccoon', tier: 'Omnivore', w: 1, l: 2, h: 1, count: 7, color: '#FFFFFF', eats: '2 plants or animals, any mix' },
  { id: 'mule_deer', name: 'Mule Deer', tier: 'Herbivore', w: 1, l: 2, h: 2, count: 7, color: '#C8A77A', eats: '2 plants' },
  { id: 'moose', name: 'Moose', tier: 'Herbivore', w: 1, l: 3, h: 2, count: 4, color: '#5A3A22', eats: '3 plants' },
  { id: 'red_fox', name: 'Red Fox', tier: 'Predator', w: 1, l: 1, h: 1, count: 7, color: '#E8731C', eats: '1 herbivore' },
  { id: 'cougar', name: 'Cougar', tier: 'Predator', w: 1, l: 2, h: 1, count: 9, color: '#C62828', eats: '2 herbivores' },
  { id: 'black_bear', name: 'Black Bear', tier: 'Omnivore', w: 2, l: 2, h: 1, count: 3, color: '#111111', eats: '4 plants or animals, any mix' },
  { id: 'golden_eagle', name: 'Golden Eagle', tier: 'Apex', w: 1, l: 1, h: 1, count: 3, color: '#C9A227', eats: '1 animal; nothing goes on top' },
  // Great Salt Lake & Wetlands expansion
  { id: 'cattail', name: 'Cattail', tier: 'Plant', w: 1, l: 1, h: 2, count: 8, color: '#A0522D', eats: 'Water only', expansion: 'wetlands', wetland: true },
  { id: 'brine_shrimp', name: 'Brine Shrimp', tier: 'Herbivore', w: 1, l: 1, h: 1, count: 8, color: '#F28C8C', eats: 'Water only', expansion: 'wetlands', wetland: true },
  { id: 'beaver', name: 'Beaver', tier: 'Herbivore', w: 1, l: 2, h: 1, count: 4, color: '#8D6E63', eats: '2 plants; then build a Dam and Water', expansion: 'wetlands' },
  { id: 'avocet', name: 'American Avocet', tier: 'Predator', w: 1, l: 1, h: 1, count: 6, color: '#4DB6AC', eats: '1 herbivore', expansion: 'wetlands' },
  { id: 'pelican', name: 'Pelican', tier: 'Predator', w: 1, l: 2, h: 1, count: 4, color: '#5C6BC0', eats: '2 herbivores, any mix', expansion: 'wetlands' },
  // Terrain blocks: no cards, taken from a supply like Forage Sagebrush.
  { id: 'water', name: 'Water', tier: 'Terrain', w: 1, l: 1, h: 1, count: 0, color: '#2E86C1', eats: 'Bare ground', expansion: 'wetlands', terrain: true },
  { id: 'dam', name: 'Dam', tier: 'Terrain', w: 1, l: 1, h: 1, count: 0, color: '#3B2414', eats: 'Bare ground next to your Beaver', expansion: 'wetlands', terrain: true },
];

export const SPECIES_BY_ID = Object.fromEntries(SPECIES.map((s) => [s.id, s]));

export const GOALS = [
  { id: 'aspen_grove', name: 'Aspen Grove', condition: '3 Aspens in a row or column', points: 6 },
  { id: 'big_game', name: 'Big Game', condition: 'A Cougar standing on a Moose', points: 4 },
  { id: 'full_food_chain', name: 'Full Food Chain', condition: 'One column with a plant, an herbivore, a predator and an eagle', points: 6 },
  { id: 'summit', name: 'Summit', condition: 'Any column 6 or more units tall', points: 4 },
  { id: 'herd', name: 'Herd', condition: 'At least one of each herbivore (Pika, Mule Deer, Moose)', points: 4 },
  { id: 'den_row', name: 'Den Row', condition: '3 predators in a row', points: 2 },
  { id: 'no_bare_ground', name: 'No Bare Ground', condition: 'All 4 corner cells filled', points: 2 },
  { id: 'bear_country', name: 'Bear Country', condition: 'A Black Bear standing on at least one animal', points: 6 },
  // Great Salt Lake & Wetlands expansion
  { id: 'wetland', name: 'Wetland', condition: '3 Water blocks in a row or column', points: 2, expansion: 'wetlands' },
  { id: 'beaver_pond', name: 'Beaver Pond', condition: 'A Dam with Water on two of its sides', points: 4, expansion: 'wetlands' },
  { id: 'shorebirds', name: 'Shorebirds', condition: 'An American Avocet and a Pelican on your board', points: 4, expansion: 'wetlands' },
  { id: 'cattail_marsh', name: 'Cattail Marsh', condition: '2 Cattails next to each other', points: 4, expansion: 'wetlands' },
  { id: 'lake_food_chain', name: 'Lake Food Chain', condition: 'One stack with Water, Brine Shrimp, a shorebird and a Golden Eagle', points: 6, expansion: 'wetlands' },
];

export const GOALS_BY_ID = Object.fromEntries(GOALS.map((g) => [g.id, g]));

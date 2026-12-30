export const HAMSTER_W = 30;
export const HAMSTER_H = 22;

export const HAMSTER_PALETTE = {
  orange: '#f08a3c',
  orangeLight: '#f8ae5a',
  orangeDark: '#bd5c27',
  cream: '#ffe3ad',
  creamLight: '#fff2d0',
  creamDark: '#ddb77f',
  ink: '#2c2b47',
  pink: '#e77b6e',
  white: '#fffaf0',
} as const;

export type HamsterFrameName =
  | 'idle'
  | 'blink'
  | 'walkA'
  | 'walkB'
  | 'drink'
  | 'drinkBack'
  | 'eat'
  | 'eatBlink'
  | 'eatHappy'
  | 'sleep'
  | 'happy'
  | 'work'
  | 'workBlink'
  | 'workHappy';

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

type Feet = 'stand' | 'walkA' | 'walkB' | 'none';
type Eyes = 'open' | 'blink' | 'happy' | 'sleep';
type Mouth = 'normal' | 'eat' | 'smile' | 'drink';

interface HamsterOptions {
  feet?: Feet;
  eyes?: Eyes;
  mouth?: Mouth;
  dy?: number;
}

/**
 * Builds each hamster frame from integer pixel rectangles on a 30 x 20 grid.
 * The hamster faces right. The room flips it when it faces left.
 */
function buildHamster({ feet = 'stand', eyes = 'open', mouth = 'normal', dy = 0 }: HamsterOptions = {}): PixelRect[] {
  const P = HAMSTER_PALETTE;
  const rects: PixelRect[] = [];
  const add = (x: number, y: number, w: number, h: number, color: string) => {
    rects.push({ x, y: y + dy, w, h, color });
  };

  // Tail, tucked behind the back.
  add(1, 11, 2, 3, P.orangeDark);
  add(0, 12, 1, 2, P.orange);

  // Orange back and head silhouette.
  add(12, 3, 9, 1, P.orange);
  add(9, 4, 13, 1, P.orange);
  add(7, 5, 17, 1, P.orange);
  add(6, 6, 20, 1, P.orange);
  add(5, 7, 22, 1, P.orange);
  add(4, 8, 24, 1, P.orange);
  add(3, 9, 25, 1, P.orange);
  add(3, 10, 25, 2, P.orange);
  add(3, 12, 23, 1, P.orange);
  add(4, 13, 20, 1, P.orange);
  add(27, 7, 1, 2, P.orange);
  add(27, 9, 2, 2, P.orange);
  add(26, 11, 3, 1, P.orange);
  add(25, 12, 4, 1, P.orange);

  // Flat light block on the top of the back.
  add(10, 4, 8, 1, P.orangeLight);
  add(7, 5, 9, 1, P.orangeLight);

  // Tiny ear.
  add(22, 2, 3, 2, P.orangeDark);
  add(23, 2, 2, 2, P.orangeLight);
  add(23, 2, 1, 2, P.pink);

  // Cream belly and lower chest.
  add(8, 13, 14, 1, P.cream);
  add(6, 14, 18, 1, P.cream);
  add(4, 15, 21, 2, P.cream);
  add(5, 17, 20, 1, P.cream);
  add(7, 18, 15, 1, P.creamDark);
  add(9, 15, 10, 1, P.creamLight);

  // Cream muzzle and cheek on the right.
  add(22, 12, 6, 2, P.cream);
  add(22, 14, 7, 2, P.creamLight);
  add(23, 16, 5, 1, P.cream);
  add(25, 17, 3, 1, P.creamDark);

  // Nose at the far right tip.
  add(29, 13, 1, 2, P.orangeDark);
  add(28, 15, 1, 1, P.orangeDark);

  // Eye.
  if (eyes === 'open') {
    add(25, 9, 2, 2, P.ink);
    add(25, 9, 1, 1, P.white);
  } else if (eyes === 'blink') {
    add(25, 10, 2, 1, P.ink);
  } else if (eyes === 'happy') {
    add(24, 10, 1, 1, P.ink);
    add(25, 9, 1, 1, P.ink);
    add(26, 10, 1, 1, P.ink);
    add(23, 14, 2, 1, P.pink);
  } else {
    add(24, 10, 2, 1, P.ink);
  }

  // Mouth.
  if (mouth === 'eat') {
    add(28, 14, 1, 2, P.pink);
    add(27, 16, 2, 1, P.orangeDark);
  } else if (mouth === 'smile') {
    add(26, 15, 3, 1, P.orangeDark);
    add(25, 14, 1, 1, P.orangeDark);
  } else if (mouth === 'drink') {
    add(28, 15, 2, 1, P.pink);
  }

  // Paws. Walk frames step in opposite directions.
  if (feet === 'stand') {
    add(6, 18, 4, 2, P.creamLight);
    add(17, 18, 4, 2, P.creamLight);
    add(7, 19, 2, 1, P.creamDark);
    add(18, 19, 2, 1, P.creamDark);
  } else if (feet === 'walkA') {
    add(4, 18, 4, 2, P.creamLight);
    add(19, 18, 4, 2, P.creamLight);
    add(5, 19, 2, 1, P.creamDark);
    add(20, 19, 2, 1, P.creamDark);
  } else if (feet === 'walkB') {
    add(8, 18, 4, 2, P.creamLight);
    add(15, 18, 4, 2, P.creamLight);
    add(9, 19, 2, 1, P.creamDark);
    add(16, 19, 2, 1, P.creamDark);
  } else {
    add(8, 16, 3, 1, P.creamLight);
    add(18, 16, 3, 1, P.creamLight);
  }

  return rects;
}

/**
 * Sitting hamster seen from the front for the work table. The head and cream
 * belly face the viewer. The table is drawn over the lower rows, and one arm
 * is not drawn here because the room paints the writing arm and pencil.
 */
function buildFrontHamster({
  eyes = 'open',
  mouth = 'normal',
  arms = true,
}: { eyes?: Eyes; mouth?: 'normal' | 'smile' | 'eat'; arms?: boolean } = {}): PixelRect[] {
  const P = HAMSTER_PALETTE;
  const rects: PixelRect[] = [];
  const add = (x: number, y: number, w: number, h: number, color: string) => {
    rects.push({ x, y, w, h, color });
  };

  // Two round ears behind the top of the head.
  add(6, 2, 4, 4, P.orangeDark);
  add(7, 2, 3, 3, P.orange);
  add(8, 2, 2, 2, P.pink);
  add(20, 2, 4, 4, P.orangeDark);
  add(20, 2, 3, 3, P.orange);
  add(20, 2, 2, 2, P.pink);

  // Round orange head.
  add(10, 2, 10, 1, P.orange);
  add(8, 3, 14, 1, P.orange);
  add(7, 4, 16, 1, P.orange);
  add(6, 5, 18, 4, P.orange);
  add(7, 9, 16, 1, P.orange);
  add(9, 10, 12, 1, P.orange);
  // Flat light block on the top left of the head and dark shade on the right.
  add(10, 3, 8, 1, P.orangeLight);
  add(8, 4, 7, 1, P.orangeLight);
  add(22, 6, 2, 3, P.orangeDark);

  // Cream muzzle and cheeks lower on the face.
  add(8, 8, 3, 2, P.cream);
  add(19, 8, 3, 2, P.cream);
  add(10, 8, 10, 3, P.cream);
  add(11, 11, 8, 1, P.creamDark);

  // Eyes, a nose and a tiny mouth, all facing the viewer.
  if (eyes === 'open') {
    add(9, 6, 2, 2, P.ink);
    add(9, 6, 1, 1, P.white);
    add(19, 6, 2, 2, P.ink);
    add(19, 6, 1, 1, P.white);
  } else if (eyes === 'blink') {
    add(9, 7, 2, 1, P.ink);
    add(19, 7, 2, 1, P.ink);
  } else if (eyes === 'happy') {
    add(8, 7, 1, 1, P.ink);
    add(9, 6, 1, 1, P.ink);
    add(10, 7, 1, 1, P.ink);
    add(18, 7, 1, 1, P.ink);
    add(19, 6, 1, 1, P.ink);
    add(20, 7, 1, 1, P.ink);
    add(7, 8, 2, 2, P.pink);
    add(21, 8, 2, 2, P.pink);
  }
  add(14, 8, 2, 2, P.pink);
  if (mouth === 'smile') {
    add(12, 10, 1, 1, P.ink);
    add(13, 11, 2, 1, P.ink);
    add(15, 11, 2, 1, P.ink);
    add(17, 10, 1, 1, P.ink);
  } else if (mouth === 'eat') {
    add(13, 10, 4, 2, P.pink);
    add(14, 11, 2, 1, P.orangeDark);
  } else {
    add(13, 10, 1, 1, P.ink);
    add(15, 10, 1, 1, P.ink);
    add(14, 10, 1, 1, P.ink);
  }

  // Orange sitting body under the head.
  add(7, 10, 2, 1, P.orange);
  add(21, 10, 2, 1, P.orange);
  add(6, 11, 18, 1, P.orange);
  add(5, 12, 20, 2, P.orange);
  add(5, 14, 20, 1, P.orange);
  add(4, 15, 22, 4, P.orange);
  add(5, 19, 20, 1, P.orange);
  add(6, 20, 18, 1, P.orange);
  add(23, 14, 2, 4, P.orangeDark);

  // Cream belly facing the viewer, with a flat light patch.
  add(10, 11, 10, 1, P.cream);
  add(9, 12, 12, 1, P.cream);
  add(8, 13, 14, 2, P.cream);
  add(7, 15, 16, 2, P.cream);
  add(7, 17, 16, 1, P.cream);
  add(8, 18, 14, 1, P.cream);
  add(9, 19, 12, 1, P.creamDark);
  add(10, 13, 4, 4, P.creamLight);

  // Resting arm on the viewer's left. The right arm writes with the pencil.
  // The eating frames leave both arms to the room, which puts the paws on the bowl.
  if (arms) {
    add(4, 12, 4, 5, P.orange);
    add(4, 13, 1, 3, P.orangeLight);
    add(5, 16, 4, 2, P.creamLight);
    add(5, 18, 4, 1, P.creamDark);
  }

  return rects;
}

/**
 * Upright sitting hamster seen from behind for the water bottle. We see its
 * orange back and tiny tail. One small paw reaches left to hold the tube and
 * the room places him so the paw sits on the spout tip.
 */
function buildBackHamster(): PixelRect[] {
  const P = HAMSTER_PALETTE;
  const rects: PixelRect[] = [];
  const add = (x: number, y: number, w: number, h: number, color: string) => {
    rects.push({ x, y, w, h, color });
  };

  // Ear backs, one on each side of the head.
  add(7, 2, 4, 4, P.orangeDark);
  add(8, 2, 3, 3, P.orange);
  add(19, 2, 4, 4, P.orangeDark);
  add(19, 2, 3, 3, P.orange);

  // Round head and upright sitting back.
  add(11, 1, 8, 1, P.orange);
  add(9, 2, 12, 1, P.orange);
  add(8, 3, 14, 1, P.orange);
  add(7, 4, 16, 1, P.orange);
  add(6, 5, 18, 4, P.orange);
  add(7, 9, 16, 1, P.orange);
  add(8, 10, 14, 1, P.orange);
  add(7, 11, 16, 1, P.orange);
  add(6, 12, 18, 1, P.orange);
  add(5, 13, 20, 2, P.orange);
  add(4, 15, 22, 4, P.orange);
  add(5, 19, 20, 1, P.orange);
  add(6, 20, 18, 1, P.orangeDark);

  // Flat light block on the upper left back and dark shade on the right.
  add(10, 2, 6, 1, P.orangeLight);
  add(8, 4, 6, 1, P.orangeLight);
  add(7, 5, 5, 2, P.orangeLight);
  add(21, 6, 2, 3, P.orangeDark);
  add(22, 8, 2, 5, P.orangeDark);
  add(23, 13, 2, 6, P.orangeDark);

  // Small round tail low on the back.
  add(13, 17, 4, 4, P.creamDark);
  add(14, 17, 2, 3, P.cream);
  add(14, 18, 2, 1, P.creamLight);

  // One tiny arm and paw on the left, holding onto the drinking tube.
  add(6, 5, 3, 3, P.orange);
  add(5, 7, 4, 1, P.orangeDark);
  add(3, 4, 4, 3, P.creamLight);
  add(3, 6, 4, 1, P.creamDark);
  add(4, 4, 1, 2, P.creamDark);

  return rects;
}

export const HAMSTER_FRAMES: Record<HamsterFrameName, PixelRect[]> = {
  idle: buildHamster({ eyes: 'open' }),
  blink: buildHamster({ eyes: 'blink' }),
  walkA: buildHamster({ feet: 'walkA', eyes: 'open' }),
  walkB: buildHamster({ feet: 'walkB', eyes: 'open' }),
  drink: buildHamster({ eyes: 'blink', mouth: 'drink' }),
  drinkBack: buildBackHamster(),
  eat: buildFrontHamster({ eyes: 'open', mouth: 'eat', arms: false }),
  eatBlink: buildFrontHamster({ eyes: 'blink', mouth: 'normal', arms: false }),
  eatHappy: buildFrontHamster({ eyes: 'happy', mouth: 'smile', arms: false }),
  sleep: buildHamster({ eyes: 'sleep', feet: 'none', dy: 2 }),
  happy: buildHamster({ eyes: 'happy', mouth: 'smile' }),
  work: buildFrontHamster({ eyes: 'open' }),
  workBlink: buildFrontHamster({ eyes: 'blink' }),
  workHappy: buildFrontHamster({ eyes: 'happy', mouth: 'smile' }),
};

/** A 7 x 6 pixel heart, listed as [x, y] cells. */
export const HEART_PIXELS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [2, 0],
  [4, 0],
  [5, 0],
  [0, 1],
  [1, 1],
  [2, 1],
  [3, 1],
  [4, 1],
  [5, 1],
  [6, 1],
  [0, 2],
  [1, 2],
  [2, 2],
  [3, 2],
  [4, 2],
  [5, 2],
  [6, 2],
  [1, 3],
  [2, 3],
  [3, 3],
  [4, 3],
  [5, 3],
  [2, 4],
  [3, 4],
  [4, 4],
  [3, 5],
];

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

export type HamsterFrameName = 'idle' | 'blink' | 'walkA' | 'walkB' | 'drink' | 'eat' | 'sleep' | 'happy';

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

export const HAMSTER_FRAMES: Record<HamsterFrameName, PixelRect[]> = {
  idle: buildHamster({ eyes: 'open' }),
  blink: buildHamster({ eyes: 'blink' }),
  walkA: buildHamster({ feet: 'walkA', eyes: 'open' }),
  walkB: buildHamster({ feet: 'walkB', eyes: 'open' }),
  drink: buildHamster({ eyes: 'blink', mouth: 'drink' }),
  eat: buildHamster({ eyes: 'open', mouth: 'eat' }),
  sleep: buildHamster({ eyes: 'sleep', feet: 'none', dy: 2 }),
  happy: buildHamster({ eyes: 'happy', mouth: 'smile' }),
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

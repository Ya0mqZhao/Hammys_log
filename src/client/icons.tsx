import type { EntryType } from '../shared/types';
import { HAMSTER_FRAMES } from './pixelArt';

interface IconProps {
  type: EntryType;
  size?: number;
}

type Pixel = [x: number, y: number, w: number, h: number];

function PixelRects({ cells }: { cells: Pixel[] }) {
  return (
    <>
      {cells.map(([x, y, w, h], index) => (
        <rect key={index} x={x} y={y} width={w} height={h} fill="currentColor" />
      ))}
    </>
  );
}

function iconSvg(size: number) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'currentColor',
    shapeRendering: 'crispEdges' as const,
    'aria-hidden': true,
    focusable: 'false' as const,
  };
}

const WATER: Pixel[] = [
  [11, 2, 2, 1],
  [10, 3, 4, 2],
  [9, 5, 6, 2],
  [8, 7, 8, 2],
  [7, 9, 10, 2],
  [6, 11, 12, 2],
  [5, 13, 14, 3],
  [5, 16, 14, 2],
  [6, 18, 12, 2],
  [8, 20, 8, 2],
];

const WHEEL: Pixel[] = [
  [9, 2, 6, 1],
  [7, 3, 2, 1],
  [15, 3, 2, 1],
  [6, 4, 1, 1],
  [17, 4, 1, 1],
  [5, 5, 1, 1],
  [18, 5, 1, 1],
  [4, 6, 1, 2],
  [19, 6, 1, 2],
  [3, 8, 1, 8],
  [20, 8, 1, 8],
  [4, 16, 1, 2],
  [19, 16, 1, 2],
  [5, 18, 1, 1],
  [18, 18, 1, 1],
  [6, 19, 1, 1],
  [17, 19, 1, 1],
  [7, 20, 2, 1],
  [15, 20, 2, 1],
  [9, 21, 6, 1],
  [11, 4, 2, 6],
  [11, 14, 2, 6],
  [5, 11, 6, 2],
  [13, 11, 6, 2],
  [10, 10, 4, 4],
];

const FOOD: Pixel[] = [
  [7, 5, 3, 2],
  [11, 3, 3, 3],
  [15, 6, 3, 2],
  [3, 9, 18, 2],
  [5, 11, 14, 4],
  [6, 15, 12, 2],
  [9, 17, 6, 2],
  [10, 19, 4, 2],
];

const MOON: Pixel[] = [
  [13, 3, 4, 1],
  [10, 4, 4, 1],
  [8, 5, 4, 1],
  [7, 6, 4, 3],
  [6, 9, 4, 6],
  [7, 15, 4, 2],
  [8, 17, 4, 1],
  [10, 18, 4, 1],
  [13, 19, 4, 1],
  [18, 5, 2, 2],
  [19, 11, 2, 2],
];

const TABLE: Pixel[] = [
  [8, 4, 8, 4],
  [17, 5, 4, 2],
  [3, 8, 18, 3],
  [5, 11, 3, 9],
  [16, 11, 3, 9],
  [9, 13, 6, 2],
];

const HEART: Pixel[] = [
  [7, 4, 4, 1],
  [13, 4, 4, 1],
  [6, 5, 6, 2],
  [12, 5, 6, 2],
  [5, 7, 14, 2],
  [6, 9, 12, 2],
  [7, 11, 10, 1],
  [8, 12, 8, 1],
  [9, 13, 6, 1],
  [10, 14, 4, 1],
  [11, 15, 2, 1],
];

const SUN: Pixel[] = [
  [11, 2, 2, 4],
  [11, 18, 2, 4],
  [2, 11, 4, 2],
  [18, 11, 4, 2],
  [5, 5, 2, 2],
  [17, 5, 2, 2],
  [5, 17, 2, 2],
  [17, 17, 2, 2],
  [10, 8, 4, 1],
  [8, 9, 8, 6],
  [10, 15, 4, 1],
];

const PAW: Pixel[] = [
  [3, 8, 4, 5],
  [7, 3, 4, 5],
  [13, 3, 4, 5],
  [17, 8, 4, 5],
  [6, 12, 12, 6],
  [8, 11, 8, 1],
  [8, 18, 8, 2],
  [10, 20, 4, 1],
];

const STAR_ROWS: Pixel[] = [
  [4, 0, 3, 1],
  [3, 1, 5, 2],
  [0, 3, 11, 1],
  [1, 4, 9, 1],
  [2, 5, 7, 1],
  [1, 6, 3, 1],
  [7, 6, 3, 1],
  [0, 7, 3, 1],
  [8, 7, 3, 1],
];

export function TypeIcon({ type, size = 22 }: IconProps) {
  const cells =
    type === 'water' ? WATER : type === 'wheel' ? WHEEL : type === 'food' ? FOOD : type === 'sleep' ? MOON : type === 'work' ? TABLE : HEART;
  return (
    <svg {...iconSvg(size)}>
      <PixelRects cells={cells} />
    </svg>
  );
}

export function SunBurst({ size = 18 }: { size?: number }) {
  return (
    <svg {...iconSvg(size)}>
      <PixelRects cells={SUN} />
    </svg>
  );
}

export function PixelPaw({ size = 24 }: { size?: number }) {
  return (
    <svg {...iconSvg(size)}>
      <PixelRects cells={PAW} />
    </svg>
  );
}

export function PixelMoon({ size = 24 }: { size?: number }) {
  return (
    <svg {...iconSvg(size)}>
      <PixelRects cells={MOON} />
    </svg>
  );
}

export function PixelHeart({ size = 24 }: { size?: number }) {
  return (
    <svg {...iconSvg(size)}>
      <PixelRects cells={HEART} />
    </svg>
  );
}

export function PixelCamera({ size = 22 }: { size?: number }) {
  return (
    <svg {...iconSvg(size)}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M8 5h8v2h5v12H3V7h5V5zm1 6v5h6v-5H9z"
      />
      <rect x="5" y="9" width="2" height="2" fill="currentColor" />
    </svg>
  );
}

export function PixelMail({ size = 20 }: { size?: number }) {
  return (
    <svg {...iconSvg(size)}>
      <PixelRects
        cells={[
          [3, 5, 18, 2],
          [3, 7, 2, 12],
          [19, 7, 2, 12],
          [3, 17, 18, 2],
          [5, 8, 2, 2],
          [7, 10, 2, 2],
          [9, 12, 2, 2],
          [13, 12, 2, 2],
          [15, 10, 2, 2],
          [17, 8, 2, 2],
        ]}
      />
    </svg>
  );
}

export function PixelPencil({ size = 22 }: { size?: number }) {
  return (
    <svg {...iconSvg(size)}>
      <PixelRects
        cells={[
          [4, 17, 3, 3],
          [6, 14, 3, 3],
          [8, 11, 3, 3],
          [10, 8, 3, 3],
          [13, 5, 3, 3],
          [16, 3, 4, 4],
          [17, 8, 2, 2],
        ]}
      />
    </svg>
  );
}

export function PixelStar() {
  return (
    <svg
      viewBox="0 0 11 8"
      className="pixel-star"
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      <PixelRects cells={STAR_ROWS} />
    </svg>
  );
}

/** Small pixel hamster portrait used in the page headers. */
export function BrandMark() {
  return (
    <svg
      viewBox="12 2 18 16"
      className="pixel-svg brand-mark-svg"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      {HAMSTER_FRAMES.happy.map((rect, index) => (
        <rect key={index} x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill={rect.color} />
      ))}
    </svg>
  );
}

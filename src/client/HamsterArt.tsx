import { HAMSTER_FRAMES, type HamsterFrameName } from './pixelArt';

interface HamsterMascotProps {
  frame?: HamsterFrameName;
  className?: string;
}

/**
 * Pixel-grid hamster for the admin page. Each cell is a hard-edged SVG rect,
 * so it keeps the same square pixels as the room canvas.
 */
export function HamsterMascot({ frame = 'happy', className = '' }: HamsterMascotProps) {
  return (
    <svg
      viewBox="0 0 30 22"
      className={`mascot-svg${className ? ` ${className}` : ''}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      {HAMSTER_FRAMES[frame].map((rect, index) => (
        <rect key={index} x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill={rect.color} />
      ))}
    </svg>
  );
}

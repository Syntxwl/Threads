import React from 'react';

interface RingConfig {
  id: string;
  cx: number;
  cy: number;
  r: number;
  fontSize: number;
  letterSpacing: number;
  direction: 'cw' | 'ccw';
  durationSec: number;
  opacity: number;
  initialAngle: number;
  repeatCount: number;
}

/**
 * Overlapping circular typography rings composition faithfully matching VIDEO 1 (00:00–00:31):
 * - Large circular SVG textPath compositions repeating "THREADS" continuously around each circle
 * - Bleeding naturally beyond top, left, and right viewport boundaries
 * - Independent staggered CW & CCW smooth GPU-composited rotations
 * - Clean bottom fade mask preserving legibility of the centered login form
 */
const RINGS: RingConfig[] = [
  // Far-left outer ring bleeding off left edge
  {
    id: 'ring-left-outer',
    cx: 170,
    cy: 115,
    r: 235,
    fontSize: 42,
    letterSpacing: 4.5,
    direction: 'cw',
    durationSec: 88,
    opacity: 0.88,
    initialAngle: -18,
    repeatCount: 7,
  },
  // Lower-left secondary overlapping ring
  {
    id: 'ring-left-inner',
    cx: 105,
    cy: 230,
    r: 162,
    fontSize: 38,
    letterSpacing: 4,
    direction: 'ccw',
    durationSec: 70,
    opacity: 0.78,
    initialAngle: 24,
    repeatCount: 5,
  },
  // Upper left-center interlocking ring
  {
    id: 'ring-left-top',
    cx: 385,
    cy: 62,
    r: 184,
    fontSize: 40,
    letterSpacing: 4.2,
    direction: 'ccw',
    durationSec: 78,
    opacity: 0.86,
    initialAngle: 12,
    repeatCount: 6,
  },
  // Center-top hero ring directly above the login heading
  {
    id: 'ring-center-main',
    cx: 735,
    cy: 78,
    r: 172,
    fontSize: 39,
    letterSpacing: 4,
    direction: 'cw',
    durationSec: 66,
    opacity: 0.9,
    initialAngle: -8,
    repeatCount: 5,
  },
  // Center-right interlocking loop
  {
    id: 'ring-center-sub',
    cx: 880,
    cy: 158,
    r: 148,
    fontSize: 35,
    letterSpacing: 3.8,
    direction: 'ccw',
    durationSec: 74,
    opacity: 0.72,
    initialAngle: 35,
    repeatCount: 5,
  },
  // Upper-right large ring bleeding past top edge
  {
    id: 'ring-right-top',
    cx: 1255,
    cy: 42,
    r: 214,
    fontSize: 41,
    letterSpacing: 4.5,
    direction: 'cw',
    durationSec: 82,
    opacity: 0.84,
    initialAngle: -25,
    repeatCount: 6,
  },
  // Far-right sweeping monumental ring bleeding off right edge
  {
    id: 'ring-right-outer',
    cx: 1415,
    cy: 165,
    r: 268,
    fontSize: 44,
    letterSpacing: 4.8,
    direction: 'ccw',
    durationSec: 94,
    opacity: 0.9,
    initialAngle: 14,
    repeatCount: 8,
  },
  // Lower-right accent ring
  {
    id: 'ring-right-lower',
    cx: 1500,
    cy: 305,
    r: 156,
    fontSize: 37,
    letterSpacing: 4,
    direction: 'cw',
    durationSec: 64,
    opacity: 0.76,
    initialAngle: -40,
    repeatCount: 5,
  },
];

function describeCirclePath(cx: number, cy: number, r: number): string {
  // Complete 360-degree SVG circle path starting at top (12 o'clock)
  return [
    `M ${cx} ${cy - r}`,
    `A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r}`,
    'Z',
  ].join(' ');
}

export const AnimatedThreadsRings: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-x-0 top-0 h-[310px] sm:h-[390px] lg:h-[460px] overflow-hidden"
    >
      <svg
        viewBox="0 0 1600 500"
        preserveAspectRatio="xMidYMin slice"
        className="w-full h-full text-[var(--foreground)]"
      >
        <defs>
          {RINGS.map((ring) => (
            <path
              key={ring.id}
              id={ring.id}
              d={describeCirclePath(ring.cx, ring.cy, ring.r)}
              fill="none"
            />
          ))}
        </defs>

        {RINGS.map((ring) => {
          const phrase = Array.from({ length: ring.repeatCount }, () => 'THREADS').join('   ');
          return (
            <g
              key={ring.id}
              transform={`rotate(${ring.initialAngle} ${ring.cx} ${ring.cy})`}
              opacity={ring.opacity}
            >
              <g
                className={ring.direction === 'cw' ? 'threads-ring-cw' : 'threads-ring-ccw'}
                style={
                  {
                    transformOrigin: `${ring.cx}px ${ring.cy}px`,
                    '--ring-duration': `${ring.durationSec}s`,
                  } as React.CSSProperties
                }
              >
                <text
                  fill="currentColor"
                  fontSize={ring.fontSize}
                  fontWeight={700}
                  letterSpacing={ring.letterSpacing}
                  fontFamily="var(--font-sans)"
                >
                  <textPath
                    href={`#${ring.id}`}
                    startOffset="0%"
                    textLength={Math.round(2 * Math.PI * ring.r * 0.96)}
                    lengthAdjust="spacing"
                  >
                    {phrase}
                  </textPath>
                </text>
              </g>
            </g>
          );
        })}
      </svg>

      {/* Soft seamless fade into canvas so the central login form stays crisp and legible */}
      <div
        className="absolute inset-x-0 bottom-0 h-[140px] sm:h-[180px]"
        style={{
          background:
            'linear-gradient(to bottom, transparent 0%, color-mix(in srgb, var(--background) 65%, transparent) 58%, var(--background) 100%)',
        }}
      />
    </div>
  );
};

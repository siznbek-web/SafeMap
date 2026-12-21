import type { CSSProperties } from 'react';

interface SnowOverlayProps {
  enabled: boolean;
}

const FLAKES = Array.from({ length: 18 }, (_, i) => {
  const leftPct = (i * 5.7 + (i % 3) * 1.9 + 2) % 98;
  const sizePx = i % 4 === 0 ? 7 : i % 3 === 0 ? 5.5 : 4;
  const durationSec = 11 + (i % 5) * 2.8;
  const delaySec = -((i * 1.7) % 14);
  const driftPx = i % 2 === 0 ? 22 + (i % 4) * 8 : -(18 + (i % 3) * 10);
  const opacity = i % 3 === 0 ? 0.68 : 0.46;
  return { id: i, leftPct, sizePx, durationSec, delaySec, driftPx, opacity };
});

export function SnowOverlay({ enabled }: SnowOverlayProps) {
  if (!enabled) return null;
  return (
    <div
      className="snow-overlay pointer-events-none fixed inset-0 z-30 overflow-hidden"
      aria-hidden="true"
    >
      {FLAKES.map((flake) => {
        const style: CSSProperties = {
          left: `${flake.leftPct}%`,
          width: `${flake.sizePx}px`,
          height: `${flake.sizePx}px`,
          animationDuration: `${flake.durationSec}s`,
          animationDelay: `${flake.delaySec}s`,
          ['--flake-drift' as string]: `${flake.driftPx}px`,
          ['--flake-opacity' as string]: String(flake.opacity),
        };
        return <span key={flake.id} className="snow-flake" style={style} />;
      })}
    </div>
  );
}

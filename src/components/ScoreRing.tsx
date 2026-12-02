interface ScoreRingProps {
  score: number;
  color: string;
  level: string;
}

export function ScoreRing({ score, color, level }: ScoreRingProps) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const filled = Math.max(0, Math.min(100, score));

  return (
    <div className="relative h-[74px] w-[74px] shrink-0">
      <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="4"
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${(circumference * filled) / 100} ${circumference}`}
          className="transition-[stroke-dasharray] duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-[19px] font-semibold leading-none tabular-nums">
          {score}
        </span>
        <span className="mt-1 text-[7px] uppercase tracking-[0.18em] text-muted">
          {level}
        </span>
      </div>
    </div>
  );
}

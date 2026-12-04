import { MAX_TEMP } from '../config'

type Mood = 'idle' | 'rolling' | 'win' | 'lose' | 'cold'

interface Props {
  temp: number | null
  mood: Mood
}

/** Color de la lava según la temperatura: brasas → naranja → amarillo blanco. */
function lavaColor(temp: number): string {
  const t = Math.max(0, Math.min(1, temp / MAX_TEMP))
  const hue = 8 + t * 42 // 8 (rojo) → 50 (amarillo)
  const light = 38 + t * 22
  return `hsl(${hue} 100% ${light}%)`
}

export function Volcano({ temp, mood }: Props) {
  const level = temp == null ? 0 : temp / MAX_TEMP
  const color = mood === 'cold' || temp == null ? '#4b5563' : lavaColor(temp)
  // Interior del volcán: de y=200 (base) a y=70 (cráter).
  const lavaTop = 200 - level * 130

  return (
    <div className={`volcano volcano--${mood}`}>
      <svg viewBox="0 0 320 220" role="img" aria-label={`Temperatura ${temp ?? 'desconocida'}`}>
        <defs>
          <clipPath id="mountain">
            <path d="M20 210 L120 70 Q160 58 200 70 L300 210 Z" />
          </clipPath>
          <linearGradient id="rock" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#3b2a24" />
            <stop offset="1" stopColor="#140b08" />
          </linearGradient>
          <linearGradient id="lava" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} />
            <stop offset="1" stopColor="#7f1d1d" />
          </linearGradient>
        </defs>

        {/* humo */}
        <g className="smoke">
          <circle cx="150" cy="44" r="10" />
          <circle cx="168" cy="30" r="13" />
          <circle cx="158" cy="12" r="9" />
        </g>

        <path d="M20 210 L120 70 Q160 58 200 70 L300 210 Z" fill="url(#rock)" />
        <g clipPath="url(#mountain)">
          <rect
            className="lava-fill"
            x="0"
            y={lavaTop}
            width="320"
            height={220 - lavaTop}
            fill="url(#lava)"
            opacity="0.85"
          />
          <path
            className="lava-wave"
            d={`M0 ${lavaTop} q20 -6 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0`}
            stroke={color}
            strokeWidth="4"
            fill="none"
          />
        </g>
        <path
          d="M120 70 Q160 58 200 70"
          stroke={color}
          strokeWidth="5"
          fill="none"
          className="crater"
        />

        {/* chispas de erupción */}
        {mood === 'win' && (
          <g className="sparks" fill={color}>
            {Array.from({ length: 14 }).map((_, i) => (
              <circle
                key={i}
                cx={160}
                cy={66}
                r={3 + (i % 3)}
                style={{ '--dx': `${(i - 7) * 14}px`, '--dy': `${-60 - (i % 5) * 18}px` } as React.CSSProperties}
              />
            ))}
          </g>
        )}
      </svg>
      <div className="temp" style={{ color }}>
        {temp ?? '?'}
        <span className="temp-unit">°</span>
      </div>
    </div>
  )
}

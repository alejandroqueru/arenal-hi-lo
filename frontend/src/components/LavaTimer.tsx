import { SECONDS_PER_LEDGER } from '../config'

interface Props {
  expiresAt: number
  latestLedger: number
  /** ms transcurridos desde que se leyó `latestLedger` (para suavizar). */
  sinceFetchMs: number
  runTtl: number
}

/**
 * Muestra el TTL de la entrada temporal de la corrida como un termómetro:
 * cuando llega a cero la entrada expira on-chain y el botín se pierde.
 */
export function LavaTimer({ expiresAt, latestLedger, sinceFetchMs, runTtl }: Props) {
  const ledgersLeft = Math.max(0, expiresAt - latestLedger)
  const seconds = Math.max(0, ledgersLeft * SECONDS_PER_LEDGER - Math.floor(sinceFetchMs / 1000))
  const pct = Math.min(100, (seconds / (runTtl * SECONDS_PER_LEDGER)) * 100)
  const mm = Math.floor(seconds / 60)
  const ss = String(seconds % 60).padStart(2, '0')
  const danger = pct < 25

  return (
    <div className={`lava-timer ${danger ? 'lava-timer--danger' : ''}`}>
      <div className="lava-timer__label">
        <span>{danger ? '🥶 ¡La lava se está enfriando!' : '🌡️ Calor de la corrida'}</span>
        <strong>
          {mm}:{ss}
        </strong>
      </div>
      <div className="lava-timer__bar">
        <div className="lava-timer__fill" style={{ width: `${pct}%` }} />
      </div>
      <small className="muted">
        TTL on-chain: {ledgersLeft} ledgers (expira en el ledger #{expiresAt}). Cada jugada lo
        recarga a {runTtl}.
      </small>
    </div>
  )
}

import type { FameEntry } from '../stellar'
import { EXPLORER } from '../config'

export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

const MEDALS = ['🥇', '🥈', '🥉']

export function HallOfFame({ entries, me }: { entries: FameEntry[]; me: string | null }) {
  return (
    <section className="card">
      <h2>🏆 Salón de la Fama</h2>
      {entries.length === 0 ? (
        <p className="muted">Nadie ha asegurado puntos todavía. ¡Sé la primera persona!</p>
      ) : (
        <ol className="fame">
          {entries.map((e, i) => (
            <li key={e.player} className={e.player === me ? 'fame--me' : ''}>
              <span className="fame__pos">{MEDALS[i] ?? `#${i + 1}`}</span>
              <a
                href={`${EXPLORER}/account/${e.player}`}
                target="_blank"
                rel="noreferrer"
                className="mono"
              >
                {short(e.player)}
              </a>
              {e.player === me && <span className="tag">vos</span>}
              <strong>{e.score} pts</strong>
            </li>
          ))}
        </ol>
      )}
      <small className="muted">Mejor botín asegurado en una sola corrida. Top 10, guardado en storage persistente.</small>
    </section>
  )
}

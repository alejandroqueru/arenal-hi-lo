import type { GlobalStats, PlayerStats } from '../stellar'

export function PlayerPanel({ stats }: { stats: PlayerStats | null }) {
  if (!stats) return null
  const rows: [string, number][] = [
    ['Mejor botín', stats.best_run],
    ['Total asegurado', stats.total_banked],
    ['Mejor racha', stats.best_streak],
    ['Corridas', stats.runs],
    ['Predicciones', stats.rounds],
    ['Erupciones fallidas', stats.busts],
  ]
  return (
    <section className="card">
      <h2>📜 Tu historial</h2>
      <dl className="stats">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <small className="muted">Persistente: dura 60 días y se renueva cada vez que jugás.</small>
    </section>
  )
}

export function GlobalBar({ stats }: { stats: GlobalStats | null }) {
  if (!stats) return null
  return (
    <div className="global">
      <span>🌋 {stats.total_runs} corridas</span>
      <span>🎯 {stats.total_rounds} predicciones</span>
      <span>💰 {stats.total_banked} pts asegurados</span>
      <span>💥 {stats.total_busts} erupciones fallidas</span>
    </div>
  )
}

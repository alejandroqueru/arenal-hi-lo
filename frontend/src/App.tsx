import { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
import { CONTRACT_ID, EXPLORER, multiplier, riskPoints, winChance } from './config'
import {
  cashOut,
  getHallOfFame,
  getLatestLedger,
  getPlayer,
  getRun,
  getRunTtl,
  getStats,
  guess,
  startRun,
  type FameEntry,
  type GlobalStats,
  type GuessOutcome,
  type PlayerStats,
  type Run,
} from './stellar'
import { connectWallet, disconnectWallet, networkWarning, restoreWallet } from './wallet'
import { Volcano } from './components/Volcano'
import { LavaTimer } from './components/LavaTimer'
import { HallOfFame, short } from './components/HallOfFame'
import { HowToPlay } from './components/HowToPlay'
import { GlobalBar, PlayerPanel } from './components/Stats'

type Mood = 'idle' | 'rolling' | 'win' | 'lose' | 'cold'
type Toast = { kind: 'win' | 'lose' | 'info' | 'error'; text: string; hash?: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export default function App() {
  const [address, setAddress] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [run, setRun] = useState<Run | null>(null)
  const [player, setPlayer] = useState<PlayerStats | null>(null)
  const [fame, setFame] = useState<FameEntry[]>([])
  const [global, setGlobal] = useState<GlobalStats | null>(null)
  const [runTtl, setRunTtl] = useState(120)
  const [ledger, setLedger] = useState({ seq: 0, at: Date.now() })
  const [now, setNow] = useState(Date.now())
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [mood, setMood] = useState<Mood>('idle')
  const [shown, setShown] = useState<number | null>(null)
  const [history, setHistory] = useState<GuessOutcome[]>([])
  const [help, setHelp] = useState(() => !localStorage.getItem('arenal:seen-help'))
  const lastPot = useRef(0)

  // ------------------------------------------------------------ cargar datos

  const refreshPublic = useCallback(async () => {
    const [f, g] = await Promise.all([getHallOfFame(), getStats()])
    setFame(f ?? [])
    setGlobal(g)
  }, [])

  const refreshPlayer = useCallback(async (addr: string) => {
    const [r, p] = await Promise.all([getRun(addr), getPlayer(addr)])
    setRun(r)
    setPlayer(p)
    if (r) {
      setShown(r.current)
      setMood(r.alive ? 'idle' : 'cold')
      lastPot.current = r.alive ? r.pot : 0
    } else {
      setShown(null)
      setMood('idle')
    }
  }, [])

  useEffect(() => {
    getRunTtl().then(setRunTtl).catch(() => {})
    refreshPublic().catch(() => {})
    restoreWallet().then((a) => {
      if (a) onConnected(a)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Último ledger cada 5 s y reloj local cada 1 s para el termómetro TTL.
  useEffect(() => {
    const poll = () =>
      getLatestLedger()
        .then((seq) => setLedger({ seq, at: Date.now() }))
        .catch(() => {})
    poll()
    const a = setInterval(poll, 5000)
    const b = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      clearInterval(a)
      clearInterval(b)
    }
  }, [])

  // Detectar cuando la entrada temporal expira on-chain.
  useEffect(() => {
    if (!address || !run?.alive || !ledger.seq || busy) return
    if (ledger.seq > run.expires_at) {
      const lost = lastPot.current
      getRun(address).then((r) => {
        if (r === null) {
          setRun(null)
          setMood('cold')
          setToast({
            kind: 'lose',
            text:
              lost > 0
                ? `🧊 La lava se enfrió: la entrada temporal expiró y perdiste ${lost} pts sin asegurar.`
                : '🧊 La lava se enfrió: tu corrida expiró por inactividad.',
          })
          lastPot.current = 0
        }
      })
    }
  }, [address, run, ledger.seq, busy])

  // --------------------------------------------------------------- wallet

  async function onConnected(a: string) {
    setAddress(a)
    setWarning(await networkWarning())
    refreshPlayer(a).catch((e) => setToast({ kind: 'error', text: e.message }))
  }

  async function connect() {
    try {
      await onConnected(await connectWallet())
    } catch (e) {
      const msg = (e as Error)?.message
      if (msg) setToast({ kind: 'error', text: msg })
    }
  }

  async function disconnect() {
    await disconnectWallet()
    setAddress(null)
    setRun(null)
    setPlayer(null)
    setHistory([])
    setShown(null)
    setMood('idle')
  }

  // -------------------------------------------------------------- acciones

  async function action<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(label)
    setToast(null)
    try {
      return await fn()
    } catch (e) {
      setToast({ kind: 'error', text: (e as Error).message })
      if (address) refreshPlayer(address).catch(() => {})
    } finally {
      setBusy(null)
    }
  }

  async function onStart() {
    if (!address) return
    await action('Encendiendo el volcán…', async () => {
      const { value, hash } = await startRun(address, setBusy)
      setRun(value)
      setShown(value.current)
      setMood('idle')
      setHistory([])
      lastPot.current = 0
      setToast({ kind: 'info', text: `🌋 ¡Volcán encendido a ${value.current}°! ¿Mayor o menor?`, hash })
      getPlayer(address).then(setPlayer)
      getStats().then(setGlobal)
    })
  }

  async function onGuess(higher: boolean) {
    if (!address || !run) return
    await action(higher ? 'Apostando a mayor…' : 'Apostando a menor…', async () => {
      const { value: out, hash } = await guess(address, higher, setBusy)
      // Animación: la temperatura "rueda" antes de revelar el resultado.
      setMood('rolling')
      for (let i = 0; i < 14; i++) {
        setShown(1 + Math.floor(Math.random() * 100))
        await sleep(55 + i * 6)
      }
      setShown(out.next)
      setMood(out.won ? 'win' : 'lose')
      setHistory((h) => [out, ...h].slice(0, 12))
      setRun({
        ...run,
        current: out.next,
        streak: out.streak,
        pot: out.pot,
        alive: out.won,
        expires_at: out.expires_at,
      })
      lastPot.current = out.pot
      setToast(
        out.won
          ? {
              kind: 'win',
              text: `🔥 ¡${out.next}°! Acertaste: +${out.gained} pts${out.multiplier > 1 ? ` (x${out.multiplier})` : ''}.`,
              hash,
            }
          : {
              kind: 'lose',
              text: `💥 ${out.next}°… ¡Fallaste! ${out.lost > 0 ? `Se quemaron ${out.lost} pts.` : ''}`,
              hash,
            },
      )
      getPlayer(address).then(setPlayer)
      getStats().then(setGlobal)
    })
  }

  async function onCashOut() {
    if (!address || !run) return
    await action('Asegurando el botín…', async () => {
      const { value, hash } = await cashOut(address, setBusy)
      setRun({ ...run, alive: false })
      setMood('cold')
      lastPot.current = 0
      setToast({ kind: 'win', text: `💰 ¡Aseguraste ${value} pts! Quedan guardados en tu historial.`, hash })
      await Promise.all([refreshPublic(), getPlayer(address).then(setPlayer)])
    })
  }

  function closeHelp() {
    localStorage.setItem('arenal:seen-help', '1')
    setHelp(false)
  }

  // ---------------------------------------------------------------- render

  const alive = !!run?.alive
  const cur = run?.current ?? 50
  const mult = multiplier(run?.streak ?? 0)
  const options = [true, false].map((higher) => ({
    higher,
    pts: riskPoints(cur, higher) * mult,
    chance: Math.round(winChance(cur, higher) * 100),
  }))

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo">🌋</span>
          <div>
            <h1>Arenal Hi-Lo</h1>
            <small className="muted">¿La próxima erupción será mayor o menor?</small>
          </div>
        </div>
        <div className="top__actions">
          <button className="btn btn--ghost" onClick={() => setHelp(true)}>
            ❓ Cómo jugar
          </button>
          {address ? (
            <button className="btn btn--ghost mono" onClick={disconnect} title="Desconectar">
              🟢 {short(address)}
            </button>
          ) : (
            <button className="btn btn--primary" onClick={connect}>
              Conectar wallet
            </button>
          )}
        </div>
      </header>

      <GlobalBar stats={global} />
      {warning && <div className="toast toast--error">⚠️ {warning}</div>}

      <main className="layout">
        <section className="card game">
          <Volcano temp={shown} mood={mood} />

          {alive && run && (
            <>
              <div className="hud">
                <div>
                  <small>Botín sin asegurar</small>
                  <strong className="pot">{run.pot} pts</strong>
                </div>
                <div>
                  <small>Racha</small>
                  <strong>
                    {run.streak} {mult > 1 && <span className="tag tag--fire">🔥 x{mult}</span>}
                  </strong>
                </div>
              </div>
              <LavaTimer
                expiresAt={run.expires_at}
                latestLedger={ledger.seq || run.expires_at - runTtl}
                sinceFetchMs={now - ledger.at}
                runTtl={runTtl}
              />
            </>
          )}

          {toast && (
            <div className={`toast toast--${toast.kind}`}>
              {toast.text}
              {toast.hash && (
                <a href={`${EXPLORER}/tx/${toast.hash}`} target="_blank" rel="noreferrer">
                  ver tx ↗
                </a>
              )}
            </div>
          )}

          <div className="controls">
            {!address ? (
              <button className="btn btn--primary btn--big" onClick={connect}>
                🔌 Conectá tu wallet para jugar
              </button>
            ) : busy ? (
              <div className="busy">
                <span className="spinner" /> {busy}
              </div>
            ) : alive ? (
              <>
                <div className="guess">
                  {options.map((o) => (
                    <button
                      key={String(o.higher)}
                      className={`btn btn--big btn--${o.higher ? 'up' : 'down'}`}
                      onClick={() => onGuess(o.higher)}
                    >
                      <span className="guess__title">{o.higher ? '⬆️ Mayor' : '⬇️ Menor'}</span>
                      <span className="guess__meta">
                        {o.chance}% · +{o.pts} pts
                      </span>
                    </button>
                  ))}
                </div>
                <button
                  className="btn btn--gold"
                  onClick={onCashOut}
                  title="Termina la corrida y guarda el botín en storage persistente"
                >
                  💰 Asegurar {run!.pot} pts
                </button>
              </>
            ) : (
              <button className="btn btn--primary btn--big" onClick={onStart}>
                🌋 {run ? 'Encender otra corrida' : 'Encender el volcán'}
              </button>
            )}
          </div>

          {history.length > 0 && (
            <ul className="history">
              {history.map((h, i) => (
                <li key={i} className={h.won ? 'ok' : 'ko'}>
                  {h.previous}° → {h.next}° {h.won ? `+${h.gained}` : '💥'}
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="side">
          <HallOfFame entries={fame} me={address} />
          <PlayerPanel stats={player} />
        </aside>
      </main>

      <footer className="foot muted">
        Contrato en Testnet:{' '}
        <a href={`${EXPLORER}/contract/${CONTRACT_ID}`} target="_blank" rel="noreferrer" className="mono">
          {short(CONTRACT_ID)}
        </a>{' '}
        · Hecho con Soroban para Pura Vida Bootcamp 🇨🇷
      </footer>

      {help && <HowToPlay onClose={closeHelp} />}
    </div>
  )
}

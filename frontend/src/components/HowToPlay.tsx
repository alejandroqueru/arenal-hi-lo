export function HowToPlay({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal__body card" onClick={(e) => e.stopPropagation()}>
        <h2>🌋 Cómo se juega</h2>
        <ol className="rules">
          <li>
            <b>Encendé el volcán</b>: el contrato elige una temperatura al azar entre 1 y 100.
          </li>
          <li>
            <b>Predecí</b> si la próxima erupción será <b>mayor ⬆️</b> o <b>menor ⬇️</b>. Nunca hay
            empate.
          </li>
          <li>
            <b>Más riesgo, más puntos</b>: cada acierto paga tantos puntos como resultados te
            habrían hecho perder (+1). Apostar "mayor" desde 90 paga 90; desde 10, solo 10.
          </li>
          <li>
            <b>Racha 🔥</b>: cada 3 aciertos seguidos el multiplicador sube (x2, x3, …).
          </li>
          <li>
            <b>Asegurá 💰</b> tu botín cuando quieras. Si fallás antes, lo perdés todo.
          </li>
          <li>
            <b>¡Que no se enfríe! 🧊</b> Tu corrida vive en storage <i>temporal</i> on-chain con un
            TTL de ~10 minutos. Cada jugada lo recarga; si te quedás quieto, la entrada expira y el
            botín sin asegurar desaparece de la blockchain.
          </li>
        </ol>
        <p className="muted">
          Necesitás una wallet Stellar (Freighter, xBull, Lobstr, Albedo…) en <b>Testnet</b> con
          algo de XLM de prueba (Friendbot).
        </p>
        <button className="btn btn--primary" onClick={onClose}>
          ¡A jugar!
        </button>
      </div>
    </div>
  )
}

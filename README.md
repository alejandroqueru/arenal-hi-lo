# 🌋 Arenal Hi-Lo

> **Adiviná si la próxima erupción del volcán será mayor o menor, encadená aciertos y asegurá tus puntos antes de que la lava se enfríe.**

Minijuego on-chain en **Stellar (Soroban)**: toda la lógica (número aleatorio, reglas, puntaje, racha, ranking) vive en el contrato, y el **TTL del almacenamiento es parte de la mecánica del juego**.

| | |
|---|---|
| 🎮 **Jugar** | **https://alejandroqueru.github.io/arenal-hi-lo/** |
| 📜 **Contrato (Testnet)** | [`CBESJZMRGC2W4WZARYYDFXB3YM3MAYKNG5GBQU5WIZHXFOTQ5AJAYUFQ`](https://stellar.expert/explorer/testnet/contract/CBESJZMRGC2W4WZARYYDFXB3YM3MAYKNG5GBQU5WIZHXFOTQ5AJAYUFQ) |
| 🌐 Red | Stellar Testnet (`Test SDF Network ; September 2015`) |
| 🦀 Stack | Rust + soroban-sdk 26 · React + Vite + TypeScript · Stellar Wallets Kit |

---

## 🕹️ Cómo se juega

1. **Conectá tu wallet** (Freighter, xBull, Lobstr, Albedo, Hana… vía Stellar Wallets Kit) en **Testnet**. Si tu cuenta no tiene XLM, fondeala en [Friendbot](https://lab.stellar.org/account/fund?$=network$id=testnet).
2. **Encendé el volcán** 🌋: el contrato elige una temperatura al azar entre **1 y 100**.
3. **Predecí** si la próxima erupción será **⬆️ mayor** o **⬇️ menor**. Nunca hay empate (el contrato re-sortea excluyendo el número actual).
4. **Más riesgo, más puntos**: un acierto paga tantos puntos como resultados te habrían hecho perder **+1**.
   - Desde 90 apostar *mayor* (10 % de probabilidad) paga **90 pts**.
   - Desde 10 apostar *mayor* (91 % de probabilidad) paga solo **10 pts**.
   - Los botones muestran la probabilidad y los puntos antes de jugar.
5. **Racha 🔥**: cada 3 aciertos seguidos sube el multiplicador (x2, x3, x4…).
6. **Asegurá 💰** cuando quieras: el botín pasa a tu historial persistente y puede entrar al **🏆 Salón de la Fama** (top 10).
7. **Si fallás**, la erupción te quema todo el botín sin asegurar. 💥
8. **¡Que no se enfríe! 🧊** Tu corrida vive en *storage temporal* con un TTL de **120 ledgers (~10 min)**. Cada jugada lo recarga; si te quedás quieto, la entrada **expira on-chain** y el botín se pierde. El termómetro del frontend muestra ese TTL en vivo.

La tensión del juego: *¿sigo arriesgando para subir el multiplicador, o aseguro ya?*… y además *no te podés quedar pensando para siempre*.

---

## ⏳ Cómo usé el TTL (y por qué)

En Soroban cada dato tiene un **TTL** (cuántos ledgers le quedan de vida). Elegí un tipo de storage y una política de extensión distinta según **cuánto debe durar cada dato** y **quién paga la renta**:

| Dato | Storage | TTL | Cuándo se extiende | Por qué |
|---|---|---|---|---|
| `Admin`, `Global` (stats del volcán) | **instance** | 30 días | En **cada** llamada que escribe, solo si quedan < 29 días | Configuración del contrato: tiene que vivir mientras alguien juegue. Extender la instancia también mantiene vivo el **código WASM**. |
| `Run(jugador)` (corrida activa) | **temporary** | **120 ledgers ≈ 10 min** | En cada `start`/`guess`/`cash_out` se lleva **exactamente** a 120 | **Es la mecánica del juego.** Una corrida es efímera: no tiene sentido pagar renta persistente por ella. Si el jugador abandona, la red la borra sola — *la lava se enfría* y los puntos sin asegurar desaparecen. Nadie tiene que limpiarla. |
| `Player(jugador)` (historial) | **persistent** | 60 días | Al jugar, solo si quedan < 30 días | Tu récord no debe perderse por accidente, pero tampoco tiene sentido pagar renta eterna por cuentas inactivas. Si dejás de jugar >60 días, se archiva (y en persistent se puede **restaurar**). |
| `HallOfFame` (top 10) | **persistent** | 90 días | Cuando alguien asegura puntos y entra al ranking, solo si quedan < 60 días | Es el dato compartido más valioso; vive más que cualquier jugador individual. |

### Decisiones clave

- **Umbral + extensión** (`extend_ttl(threshold, extend_to)`): las entradas largas solo se extienden cuando bajan del umbral, así **no se paga una extensión en cada transacción** (hay un test que lo demuestra: a los 20 días no se extiende, a los 40 sí).
- **La corrida usa `threshold == extend_to == RUN_TTL`**: cada jugada la lleva *exactamente* a 120 ledgers, ni más ni menos. Así el TTL funciona como un **reloj de turno justo**: siempre tenés los mismos ~10 minutos para la próxima decisión.
- **`expires_at` se guarda dentro de la corrida** (`ledger.sequence() + RUN_TTL`) para que el frontend pueda mostrar la cuenta regresiva sin consultas extra, y detectar cuando la entrada expiró.
- **Las vistas (`get_run`, `hall_of_fame`, …) no extienden TTL**: se llaman por simulación, así que extender ahí no tendría efecto y confundiría.
- **Footprint determinista**: como el número aleatorio de la simulación no es el mismo que el de la ejecución real, `guess` escribe **las mismas llaves con el mismo tamaño** gane o pierda (al perder, la corrida se marca `alive = false` en vez de borrarse). Así la transacción nunca falla por un footprint calculado para el otro resultado. El frontend además agrega un margen de CPU/fee.

### Dónde está en el código

- [`contracts/arenal/src/storage.rs`](contracts/arenal/src/storage.rs) — constantes de TTL y helpers por tipo de storage.
- [`contracts/arenal/src/lib.rs`](contracts/arenal/src/lib.rs) — reglas del juego.
- [`contracts/arenal/src/test.rs`](contracts/arenal/src/test.rs) — 15 tests, incluyendo TTL: la corrida expira tras 120 ledgers, cada jugada la recalienta, el historial sobrevive, la instancia se extiende, los umbrales evitan extensiones innecesarias.
- [`frontend/src/components/LavaTimer.tsx`](frontend/src/components/LavaTimer.tsx) — termómetro que muestra el TTL on-chain de tu corrida.

---

## 📜 Contrato

**Dirección en Testnet:** `CBESJZMRGC2W4WZARYYDFXB3YM3MAYKNG5GBQU5WIZHXFOTQ5AJAYUFQ`

| Función | Tipo | Descripción |
|---|---|---|
| `__constructor(admin)` | init | Guarda el admin y extiende la instancia. |
| `start(player) -> Run` | escritura | Nueva corrida con temperatura aleatoria. Error si ya hay una viva. |
| `guess(player, higher) -> GuessOutcome` | escritura | Predice mayor/menor; aplica puntaje por riesgo × multiplicador de racha. |
| `cash_out(player) -> u32` | escritura | Asegura el botín, actualiza historial y Salón de la Fama. |
| `get_run(player) -> Option<Run>` | lectura | Corrida actual (`None` si nunca jugó o **la lava se enfrió**). |
| `get_player(player) -> PlayerStats` | lectura | Historial persistente. |
| `hall_of_fame() -> Vec<FameEntry>` | lectura | Top 10 ordenado, un lugar por jugador. |
| `stats() -> GlobalStats` | lectura | Corridas, predicciones, puntos y fallos globales. |
| `run_ttl() -> u32` | lectura | TTL de una corrida (120 ledgers). |
| `upgrade(wasm_hash)` | admin | Actualiza el código. |

**Errores:** `1 LavaCooled` (no hay corrida o expiró), `2 RunOver` (la corrida terminó), `3 RunInProgress` (ya hay una viva).

> ℹ️ **Aleatoriedad:** se usa `env.prng()` de Soroban. Es suficiente para un juego sin apuestas reales en Testnet, pero no es resistente a manipulación por validadores; para dinero real habría que usar commit-reveal o un oráculo VRF.

### Jugar desde la CLI

```bash
ID=CBESJZMRGC2W4WZARYYDFXB3YM3MAYKNG5GBQU5WIZHXFOTQ5AJAYUFQ
stellar keys generate yo --network testnet --fund
stellar contract invoke --id $ID --source yo --network testnet -- start --player yo
stellar contract invoke --id $ID --source yo --network testnet -- guess --player yo --higher true
stellar contract invoke --id $ID --source yo --network testnet -- cash_out --player yo
stellar contract invoke --id $ID --source yo --network testnet -- hall_of_fame
```

---

## 🛠️ Desarrollo local

Requisitos: Rust + target `wasm32v1-none`, [Stellar CLI](https://developers.stellar.org/docs/tools/cli), Node 22.

```bash
# Contrato
cargo test                      # 15 tests
stellar contract build          # genera target/wasm32v1-none/release/arenal.wasm
./scripts/deploy.sh             # despliega en Testnet (crea y fondea la identidad si hace falta)

# Frontend
cd frontend
npm install
npm run dev                     # http://localhost:5173
```

El frontend usa por defecto el contrato desplegado; podés cambiarlo con `VITE_CONTRACT_ID` y `VITE_RPC_URL`.

## 📁 Estructura

```text
.
├── contracts/arenal/src
│   ├── lib.rs        # reglas del juego
│   ├── storage.rs    # estrategia de TTL
│   ├── types.rs      # Run, PlayerStats, GuessOutcome, …
│   ├── errors.rs
│   └── test.rs       # tests de reglas y TTL
├── frontend/src
│   ├── App.tsx       # pantalla del juego
│   ├── stellar.ts    # RPC: simular, firmar, enviar
│   ├── wallet.ts     # Stellar Wallets Kit
│   └── components/   # Volcano, LavaTimer, HallOfFame, …
├── scripts/deploy.sh
└── .github/workflows # tests del contrato + deploy a GitHub Pages
```

## 🚀 Despliegue

- **Contrato:** Stellar Testnet — ver [`deployments.md`](deployments.md).
- **Frontend:** GitHub Pages, publicado automáticamente por GitHub Actions en cada push a `main`.

---

Hecho con 🌋 y ☕ para el **Pura Vida Bootcamp** 🇨🇷

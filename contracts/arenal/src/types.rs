use soroban_sdk::{contracttype, Address};

/// Llaves de almacenamiento. Cada una vive en un tipo de storage distinto
/// según cuánto tiempo deben durar los datos (ver `storage.rs`).
#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    /// Instance: administrador del contrato.
    Admin,
    /// Instance: estadísticas globales del volcán.
    Global,
    /// Temporary: la corrida activa de un jugador ("la lava").
    Run(Address),
    /// Persistent: el historial de un jugador.
    Player(Address),
    /// Persistent: el Salón de la Fama (top 10).
    HallOfFame,
}

/// Una corrida en curso. Vive en storage **temporal**: si el jugador deja de
/// jugar, la entrada expira sola y los puntos sin asegurar se pierden.
///
/// Todos los campos son de tamaño fijo para que la escritura cueste lo mismo
/// gane o pierda el jugador (la simulación no puede saber el resultado).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Run {
    /// Temperatura actual del volcán (1..=100).
    pub current: u32,
    /// Aciertos seguidos en esta corrida.
    pub streak: u32,
    /// Puntos acumulados sin asegurar.
    pub pot: u32,
    /// `false` cuando la corrida terminó (erupción fallida o puntos asegurados).
    pub alive: bool,
    /// Ledger en el que empezó la corrida.
    pub started_at: u32,
    /// Último ledger en el que la entrada temporal sigue viva.
    pub expires_at: u32,
}

/// Historial de un jugador. Vive en storage **persistente** y se extiende
/// cada vez que juega.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct PlayerStats {
    /// Mejor botín asegurado en una sola corrida.
    pub best_run: u32,
    /// Suma de todos los puntos asegurados.
    pub total_banked: u32,
    /// Racha más larga lograda.
    pub best_streak: u32,
    /// Corridas iniciadas.
    pub runs: u32,
    /// Predicciones hechas.
    pub rounds: u32,
    /// Corridas perdidas por fallar una predicción.
    pub busts: u32,
    /// Corridas aseguradas.
    pub cash_outs: u32,
}

/// Resultado de una predicción.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GuessOutcome {
    pub previous: u32,
    pub next: u32,
    pub won: bool,
    /// Puntos ganados en esta ronda (0 si falló).
    pub gained: u32,
    /// Multiplicador de racha aplicado.
    pub multiplier: u32,
    pub streak: u32,
    /// Botín después de la ronda (0 si falló).
    pub pot: u32,
    /// Botín que se perdió al fallar (0 si acertó).
    pub lost: u32,
    pub expires_at: u32,
}

/// Una entrada del Salón de la Fama.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FameEntry {
    pub player: Address,
    pub score: u32,
}

/// Estadísticas globales del volcán.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct GlobalStats {
    pub total_runs: u32,
    pub total_rounds: u32,
    pub total_banked: u32,
    pub total_busts: u32,
}

//! Estrategia de TTL (time-to-live) del almacenamiento.
//!
//! | Dato               | Storage     | TTL                         | Por qué                                              |
//! |--------------------|-------------|-----------------------------|------------------------------------------------------|
//! | Admin, Global      | instance    | 30 días, se renueva al jugar | Configuración del contrato: debe vivir mientras se use |
//! | Run (corrida)      | temporary   | ~10 min, se renueva por acierto | Es la mecánica: si no jugás, la lava se enfría     |
//! | Player (historial) | persistent  | 60 días, se renueva al jugar | Tu récord no debe perderse, pero tampoco pagar renta eterna por inactivos |
//! | HallOfFame         | persistent  | 90 días, se renueva al asegurar | Ranking compartido, el dato más valioso del juego |
//!
//! Los umbrales (`*_THRESHOLD`) evitan pagar una extensión en cada llamada:
//! solo se extiende cuando el TTL restante baja del umbral.

use soroban_sdk::{Address, Env, Vec};

use crate::types::{DataKey, FameEntry, GlobalStats, PlayerStats, Run};

/// Ledgers por día asumiendo ~5 s por ledger.
pub const DAY_IN_LEDGERS: u32 = 17_280;

pub const INSTANCE_BUMP: u32 = 30 * DAY_IN_LEDGERS;
pub const INSTANCE_THRESHOLD: u32 = INSTANCE_BUMP - DAY_IN_LEDGERS;

pub const PLAYER_BUMP: u32 = 60 * DAY_IN_LEDGERS;
pub const PLAYER_THRESHOLD: u32 = 30 * DAY_IN_LEDGERS;

pub const FAME_BUMP: u32 = 90 * DAY_IN_LEDGERS;
pub const FAME_THRESHOLD: u32 = 60 * DAY_IN_LEDGERS;

/// Vida de una corrida: 120 ledgers ≈ 10 minutos. Cada acierto la reinicia,
/// así que solo se pierde si el jugador se queda quieto.
pub const RUN_TTL: u32 = 120;

/// Tamaño del Salón de la Fama.
pub const FAME_SIZE: u32 = 10;

// ---------------------------------------------------------------- instance

pub fn extend_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_THRESHOLD, INSTANCE_BUMP);
}

pub fn set_admin(env: &Env, admin: &Address) {
    env.storage().instance().set(&DataKey::Admin, admin);
}

pub fn get_admin(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Admin).unwrap()
}

pub fn get_global(env: &Env) -> GlobalStats {
    env.storage()
        .instance()
        .get(&DataKey::Global)
        .unwrap_or_default()
}

pub fn set_global(env: &Env, stats: &GlobalStats) {
    env.storage().instance().set(&DataKey::Global, stats);
}

// --------------------------------------------------------------- temporary

pub fn get_run(env: &Env, player: &Address) -> Option<Run> {
    env.storage().temporary().get(&DataKey::Run(player.clone()))
}

/// Guarda la corrida y le da exactamente `RUN_TTL` ledgers de vida desde ahora.
/// Devuelve el último ledger en el que la corrida sigue viva.
pub fn set_run(env: &Env, player: &Address, run: &mut Run) -> u32 {
    let key = DataKey::Run(player.clone());
    run.expires_at = env.ledger().sequence() + RUN_TTL;
    let storage = env.storage().temporary();
    storage.set(&key, run);
    // threshold == extend_to: siempre lleva el TTL de vuelta a RUN_TTL.
    storage.extend_ttl(&key, RUN_TTL, RUN_TTL);
    run.expires_at
}

// -------------------------------------------------------------- persistent

pub fn get_player(env: &Env, player: &Address) -> PlayerStats {
    env.storage()
        .persistent()
        .get(&DataKey::Player(player.clone()))
        .unwrap_or_default()
}

pub fn set_player(env: &Env, player: &Address, stats: &PlayerStats) {
    let key = DataKey::Player(player.clone());
    let storage = env.storage().persistent();
    storage.set(&key, stats);
    storage.extend_ttl(&key, PLAYER_THRESHOLD, PLAYER_BUMP);
}

pub fn get_fame(env: &Env) -> Vec<FameEntry> {
    env.storage()
        .persistent()
        .get(&DataKey::HallOfFame)
        .unwrap_or_else(|| Vec::new(env))
}

pub fn set_fame(env: &Env, fame: &Vec<FameEntry>) {
    let storage = env.storage().persistent();
    storage.set(&DataKey::HallOfFame, fame);
    storage.extend_ttl(&DataKey::HallOfFame, FAME_THRESHOLD, FAME_BUMP);
}

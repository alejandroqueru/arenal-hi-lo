#![no_std]
//! # Arenal Hi-Lo 🌋
//!
//! Adiviná si la próxima erupción del volcán será **mayor o menor** que la
//! actual. Cada acierto suma puntos (más puntos cuanto más arriesgada la
//! predicción, multiplicados por tu racha). Un fallo te quema el botín.
//! Aseguralo a tiempo... y antes de que la lava se enfríe: la corrida vive en
//! storage temporal y expira si dejás de jugar.

use soroban_sdk::{contract, contractimpl, Address, BytesN, Env, Vec};

mod errors;
mod storage;
mod types;

pub use errors::Error;
pub use storage::{FAME_SIZE, RUN_TTL};
pub use types::{FameEntry, GlobalStats, GuessOutcome, PlayerStats, Run};

/// Temperatura mínima y máxima del volcán.
pub const MIN_TEMP: u32 = 1;
pub const MAX_TEMP: u32 = 100;

/// Cada `STREAK_STEP` aciertos seguidos, el multiplicador sube en 1.
pub const STREAK_STEP: u32 = 3;

#[contract]
pub struct Arenal;

#[contractimpl]
impl Arenal {
    pub fn __constructor(env: Env, admin: Address) {
        storage::set_admin(&env, &admin);
        storage::extend_instance(&env);
    }

    // ------------------------------------------------------------- juego

    /// Empieza una corrida nueva con una temperatura aleatoria.
    pub fn start(env: Env, player: Address) -> Result<Run, Error> {
        player.require_auth();
        storage::extend_instance(&env);

        if let Some(run) = storage::get_run(&env, &player) {
            if run.alive {
                return Err(Error::RunInProgress);
            }
        }

        let mut run = Run {
            current: roll(&env, None),
            streak: 0,
            pot: 0,
            alive: true,
            started_at: env.ledger().sequence(),
            expires_at: 0,
        };
        storage::set_run(&env, &player, &mut run);

        let mut stats = storage::get_player(&env, &player);
        stats.runs += 1;
        storage::set_player(&env, &player, &stats);

        let mut global = storage::get_global(&env);
        global.total_runs += 1;
        storage::set_global(&env, &global);

        Ok(run)
    }

    /// Predice si la próxima temperatura será mayor (`higher = true`) o menor.
    ///
    /// Gane o pierda, se escriben exactamente las mismas llaves con el mismo
    /// tamaño: así la simulación (que no conoce el número aleatorio real)
    /// siempre calcula un footprint válido.
    pub fn guess(env: Env, player: Address, higher: bool) -> Result<GuessOutcome, Error> {
        player.require_auth();
        storage::extend_instance(&env);

        let mut run = match storage::get_run(&env, &player) {
            Some(run) => run,
            None => return Err(Error::LavaCooled),
        };
        if !run.alive {
            return Err(Error::RunOver);
        }

        let previous = run.current;
        let next = roll(&env, Some(previous));
        let won = if higher { next > previous } else { next < previous };
        let multiplier = multiplier(run.streak);

        let mut stats = storage::get_player(&env, &player);
        let mut global = storage::get_global(&env);
        stats.rounds += 1;
        global.total_rounds += 1;

        let (gained, lost) = if won {
            let gained = risk_points(previous, higher) * multiplier;
            run.streak += 1;
            run.pot += gained;
            if run.streak > stats.best_streak {
                stats.best_streak = run.streak;
            }
            (gained, 0)
        } else {
            let lost = run.pot;
            run.pot = 0;
            run.alive = false;
            stats.busts += 1;
            global.total_busts += 1;
            (0, lost)
        };
        run.current = next;

        let expires_at = storage::set_run(&env, &player, &mut run);
        storage::set_player(&env, &player, &stats);
        storage::set_global(&env, &global);

        Ok(GuessOutcome {
            previous,
            next,
            won,
            gained,
            multiplier,
            streak: run.streak,
            pot: run.pot,
            lost,
            expires_at,
        })
    }

    /// Asegura el botín: termina la corrida, lo suma a tu historial
    /// persistente y, si da para tanto, te mete al Salón de la Fama.
    pub fn cash_out(env: Env, player: Address) -> Result<u32, Error> {
        player.require_auth();
        storage::extend_instance(&env);

        let mut run = match storage::get_run(&env, &player) {
            Some(run) => run,
            None => return Err(Error::LavaCooled),
        };
        if !run.alive {
            return Err(Error::RunOver);
        }

        let banked = run.pot;
        run.alive = false;
        storage::set_run(&env, &player, &mut run);

        let mut stats = storage::get_player(&env, &player);
        stats.total_banked += banked;
        stats.cash_outs += 1;
        if banked > stats.best_run {
            stats.best_run = banked;
        }
        storage::set_player(&env, &player, &stats);

        let mut global = storage::get_global(&env);
        global.total_banked += banked;
        storage::set_global(&env, &global);

        if banked > 0 {
            update_fame(&env, &player, banked);
        }

        Ok(banked)
    }

    // ------------------------------------------------------------ lectura

    /// La corrida del jugador, o `None` si nunca jugó o la lava se enfrió.
    pub fn get_run(env: Env, player: Address) -> Option<Run> {
        storage::get_run(&env, &player)
    }

    pub fn get_player(env: Env, player: Address) -> PlayerStats {
        storage::get_player(&env, &player)
    }

    pub fn hall_of_fame(env: Env) -> Vec<FameEntry> {
        storage::get_fame(&env)
    }

    pub fn stats(env: Env) -> GlobalStats {
        storage::get_global(&env)
    }

    /// Ledgers de vida que recibe una corrida después de cada jugada.
    pub fn run_ttl(_env: Env) -> u32 {
        RUN_TTL
    }

    // -------------------------------------------------------------- admin

    pub fn admin(env: Env) -> Address {
        storage::get_admin(&env)
    }

    /// Actualiza el código del contrato (solo admin).
    pub fn upgrade(env: Env, new_wasm_hash: BytesN<32>) {
        storage::get_admin(&env).require_auth();
        storage::extend_instance(&env);
        env.deployer().update_current_contract_wasm(new_wasm_hash);
    }
}

// ---------------------------------------------------------------- reglas

/// Temperatura aleatoria en `MIN_TEMP..=MAX_TEMP`, distinta de `exclude`
/// (no hay empates: siempre es mayor o menor).
fn roll(env: &Env, exclude: Option<u32>) -> u32 {
    match exclude {
        None => env.prng().gen_range::<u64>(MIN_TEMP as u64..=MAX_TEMP as u64) as u32,
        Some(current) => {
            let n = env
                .prng()
                .gen_range::<u64>(MIN_TEMP as u64..=(MAX_TEMP - 1) as u64) as u32;
            if n >= current {
                n + 1
            } else {
                n
            }
        }
    }
}

/// Puntos base de una predicción = cantidad de resultados que la harían
/// fallar + 1. Apostar "mayor" desde 90 paga 90; desde 10 paga solo 10.
pub fn risk_points(current: u32, higher: bool) -> u32 {
    if higher {
        current - MIN_TEMP + 1
    } else {
        MAX_TEMP - current + 1
    }
}

/// x1 con racha 0-2, x2 con 3-5, x3 con 6-8...
pub fn multiplier(streak: u32) -> u32 {
    1 + streak / STREAK_STEP
}

/// Inserta o mejora la marca del jugador en el top `FAME_SIZE`, ordenado de
/// mayor a menor. Un jugador aparece una sola vez (con su mejor botín).
fn update_fame(env: &Env, player: &Address, score: u32) {
    let mut fame = storage::get_fame(env);

    if let Some(i) = fame.iter().position(|e| e.player == *player) {
        if fame.get_unchecked(i as u32).score >= score {
            return;
        }
        fame.remove(i as u32);
    }

    let pos = fame
        .iter()
        .position(|e| score > e.score)
        .map(|p| p as u32)
        .unwrap_or(fame.len());
    if pos >= FAME_SIZE {
        return;
    }
    fame.insert(
        pos,
        FameEntry {
            player: player.clone(),
            score,
        },
    );
    while fame.len() > FAME_SIZE {
        fame.pop_back();
    }
    storage::set_fame(env, &fame);
}

#[cfg(test)]
mod test;

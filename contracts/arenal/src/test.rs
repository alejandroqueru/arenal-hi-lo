#![cfg(test)]
extern crate std;

use super::*;
use crate::storage::{
    DAY_IN_LEDGERS, FAME_BUMP, INSTANCE_BUMP, PLAYER_BUMP,
};
use crate::types::DataKey;
use soroban_sdk::{
    testutils::{
        storage::{Instance as _, Persistent as _, Temporary as _},
        Address as _, Ledger,
    },
    Address, Env,
};

fn setup() -> (Env, ArenalClient<'static>, Address) {
    let env = Env::default();
    env.mock_all_auths();
    // TTLs generosos en la red de pruebas local para poder avanzar ledgers.
    env.ledger().with_mut(|l| {
        l.sequence_number = 1_000;
        l.min_temp_entry_ttl = 16;
        l.min_persistent_entry_ttl = 4_096;
        l.max_entry_ttl = 200 * DAY_IN_LEDGERS;
    });
    let admin = Address::generate(&env);
    let id = env.register(Arenal, (&admin,));
    let client = ArenalClient::new(&env, &id);
    (env, client, admin)
}

/// Juega hasta acertar `n` veces seguidas eligiendo siempre la opción segura.
fn win_rounds(env: &Env, client: &ArenalClient, player: &Address, n: u32) {
    let mut wins = 0;
    let mut guard = 0;
    while wins < n {
        guard += 1;
        assert!(guard < 1_000, "no se lograron los aciertos");
        let run = client.get_run(player).unwrap();
        if !run.alive {
            client.start(player);
            wins = 0;
            continue;
        }
        let higher = run.current <= 50;
        let out = client.guess(player, &higher);
        if out.won {
            wins += 1;
        } else {
            wins = 0;
        }
        env.ledger().with_mut(|l| l.sequence_number += 1);
    }
}

// --------------------------------------------------------------- reglas

#[test]
fn risk_points_reward_risky_guesses() {
    assert_eq!(risk_points(90, true), 90);
    assert_eq!(risk_points(10, true), 10);
    assert_eq!(risk_points(10, false), 91);
    assert_eq!(risk_points(1, true), 1);
    assert_eq!(risk_points(100, false), 1);
}

#[test]
fn multiplier_grows_every_three_hits() {
    assert_eq!(multiplier(0), 1);
    assert_eq!(multiplier(2), 1);
    assert_eq!(multiplier(3), 2);
    assert_eq!(multiplier(6), 3);
}

#[test]
fn start_creates_alive_run_in_range() {
    let (env, client, _) = setup();
    let player = Address::generate(&env);
    let run = client.start(&player);
    assert!(run.alive);
    assert!((MIN_TEMP..=MAX_TEMP).contains(&run.current));
    assert_eq!(run.streak, 0);
    assert_eq!(run.pot, 0);
    assert_eq!(run.expires_at, 1_000 + RUN_TTL);
    assert_eq!(client.get_player(&player).runs, 1);
    assert_eq!(client.stats().total_runs, 1);
}

#[test]
fn cannot_start_twice_while_alive() {
    let (env, client, _) = setup();
    let player = Address::generate(&env);
    client.start(&player);
    let res = client.try_start(&player);
    assert_eq!(res, Err(Ok(Error::RunInProgress)));
}

#[test]
fn guess_without_run_fails() {
    let (env, client, _) = setup();
    let player = Address::generate(&env);
    assert_eq!(
        client.try_guess(&player, &true),
        Err(Ok(Error::LavaCooled))
    );
}

#[test]
fn guess_never_ties_and_scores_correctly() {
    let (env, client, _) = setup();
    let player = Address::generate(&env);
    client.start(&player);
    for _ in 0..200 {
        let run = client.get_run(&player).unwrap();
        if !run.alive {
            client.start(&player);
            continue;
        }
        let higher = run.current <= 50;
        let out = client.guess(&player, &higher);
        assert_eq!(out.previous, run.current);
        assert_ne!(out.next, out.previous, "nunca hay empate");
        assert!((MIN_TEMP..=MAX_TEMP).contains(&out.next));
        assert_eq!(out.won, if higher { out.next > out.previous } else { out.next < out.previous });
        if out.won {
            let expected = risk_points(run.current, higher) * multiplier(run.streak);
            assert_eq!(out.gained, expected);
            assert_eq!(out.pot, run.pot + expected);
            assert_eq!(out.streak, run.streak + 1);
            assert_eq!(out.lost, 0);
        } else {
            assert_eq!(out.gained, 0);
            assert_eq!(out.pot, 0);
            assert_eq!(out.lost, run.pot);
            assert!(!client.get_run(&player).unwrap().alive);
        }
    }
}

#[test]
fn bust_ends_run_and_blocks_guesses() {
    let (env, client, _) = setup();
    let player = Address::generate(&env);
    client.start(&player);
    // Apostar siempre a lo improbable hasta fallar.
    loop {
        let run = client.get_run(&player).unwrap();
        let out = client.guess(&player, &(run.current > 50));
        if !out.won {
            break;
        }
    }
    assert_eq!(client.try_guess(&player, &true), Err(Ok(Error::RunOver)));
    assert_eq!(client.try_cash_out(&player), Err(Ok(Error::RunOver)));
    assert_eq!(client.get_player(&player).busts, 1);
    // Puede empezar otra.
    assert!(client.start(&player).alive);
}

#[test]
fn cash_out_banks_pot_and_updates_fame() {
    let (env, client, _) = setup();
    let player = Address::generate(&env);
    client.start(&player);
    win_rounds(&env, &client, &player, 3);
    let pot = client.get_run(&player).unwrap().pot;
    assert!(pot > 0);

    assert_eq!(client.cash_out(&player), pot);
    let stats = client.get_player(&player);
    assert_eq!(stats.total_banked, pot);
    assert_eq!(stats.best_run, pot);
    assert_eq!(stats.cash_outs, 1);
    assert!(stats.best_streak >= 3);

    let fame = client.hall_of_fame();
    assert_eq!(fame.len(), 1);
    assert_eq!(fame.get(0).unwrap(), FameEntry { player: player.clone(), score: pot });
    assert_eq!(client.try_cash_out(&player), Err(Ok(Error::RunOver)));
}

#[test]
fn hall_of_fame_is_sorted_unique_and_capped() {
    let (env, client, _) = setup();
    let players: std::vec::Vec<Address> =
        (0..FAME_SIZE + 3).map(|_| Address::generate(&env)).collect();
    for p in players.iter() {
        client.start(p);
        win_rounds(&env, &client, p, 2);
        client.cash_out(p);
    }
    // El primero vuelve a jugar: no debe duplicarse.
    let first = &players[0];
    client.start(first);
    win_rounds(&env, &client, first, 4);
    client.cash_out(first);

    let fame = client.hall_of_fame();
    assert!(fame.len() <= FAME_SIZE);
    let mut seen = std::vec::Vec::new();
    let mut last = u32::MAX;
    for e in fame.iter() {
        assert!(e.score <= last, "ordenado de mayor a menor");
        last = e.score;
        assert!(!seen.contains(&e.player), "un jugador una sola vez");
        seen.push(e.player.clone());
    }
}

// ------------------------------------------------------------------ TTL

#[test]
fn run_lives_in_temporary_storage_with_short_ttl() {
    let (env, client, _) = setup();
    let player = Address::generate(&env);
    client.start(&player);
    let ttl = env.as_contract(&client.address, || {
        env.storage()
            .temporary()
            .get_ttl(&DataKey::Run(player.clone()))
    });
    assert_eq!(ttl, RUN_TTL);
}

#[test]
fn each_guess_refreshes_the_lava() {
    let (env, client, _) = setup();
    let player = Address::generate(&env);
    client.start(&player);
    // Casi se enfría...
    env.ledger().with_mut(|l| l.sequence_number += RUN_TTL - 10);
    let run = client.get_run(&player).unwrap();
    let out = client.guess(&player, &(run.current <= 50));
    // ...pero la jugada la recalienta.
    assert_eq!(out.expires_at, env.ledger().sequence() + RUN_TTL);
    let ttl = env.as_contract(&client.address, || {
        env.storage()
            .temporary()
            .get_ttl(&DataKey::Run(player.clone()))
    });
    assert_eq!(ttl, RUN_TTL);
}

#[test]
fn idle_run_expires_and_lava_cools() {
    let (env, client, _) = setup();
    let player = Address::generate(&env);
    client.start(&player);
    win_rounds(&env, &client, &player, 1);
    env.ledger().with_mut(|l| l.sequence_number += RUN_TTL + 1);

    assert_eq!(client.get_run(&player), None);
    assert_eq!(client.try_guess(&player, &true), Err(Ok(Error::LavaCooled)));
    assert_eq!(client.try_cash_out(&player), Err(Ok(Error::LavaCooled)));
    // El historial persistente sobrevive y puede volver a jugar.
    assert!(client.get_player(&player).runs >= 1);
    assert!(client.start(&player).alive);
}

#[test]
fn player_and_fame_use_long_persistent_ttl() {
    let (env, client, _) = setup();
    let player = Address::generate(&env);
    client.start(&player);
    win_rounds(&env, &client, &player, 1);
    client.cash_out(&player);

    env.as_contract(&client.address, || {
        let p = env
            .storage()
            .persistent()
            .get_ttl(&DataKey::Player(player.clone()));
        assert!(p >= PLAYER_BUMP - 1_000, "historial ~60 días");
        let f = env.storage().persistent().get_ttl(&DataKey::HallOfFame);
        assert_eq!(f, FAME_BUMP);
    });
}

#[test]
fn instance_ttl_is_extended_on_play() {
    let (env, client, _) = setup();
    let player = Address::generate(&env);
    env.ledger().with_mut(|l| l.sequence_number += 2 * DAY_IN_LEDGERS);
    client.start(&player);
    let ttl = env.as_contract(&client.address, || env.storage().instance().get_ttl());
    assert_eq!(ttl, INSTANCE_BUMP);
}

#[test]
fn player_history_survives_many_days_of_play() {
    let (env, client, _) = setup();
    let player = Address::generate(&env);
    let player_ttl = || {
        env.as_contract(&client.address, || {
            env.storage()
                .persistent()
                .get_ttl(&DataKey::Player(player.clone()))
        })
    };
    client.start(&player);
    client.cash_out(&player);
    assert_eq!(player_ttl(), PLAYER_BUMP);

    // Vuelve 20 días después: aún quedan 40 días (> umbral de 30),
    // así que NO se paga una extensión innecesaria.
    env.ledger().with_mut(|l| l.sequence_number += 20 * DAY_IN_LEDGERS);
    client.start(&player);
    client.cash_out(&player);
    assert_eq!(player_ttl(), PLAYER_BUMP - 20 * DAY_IN_LEDGERS);

    // 20 días más: quedan 20 (< umbral), se renueva a 60 días completos.
    env.ledger().with_mut(|l| l.sequence_number += 20 * DAY_IN_LEDGERS);
    client.start(&player);
    assert_eq!(player_ttl(), PLAYER_BUMP);
    assert_eq!(client.get_player(&player).runs, 3);
}

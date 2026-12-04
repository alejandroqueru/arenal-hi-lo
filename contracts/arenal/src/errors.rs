use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// No hay corrida: nunca empezó o la lava se enfrió (la entrada temporal expiró).
    LavaCooled = 1,
    /// La corrida ya terminó (falló o aseguró). Hay que empezar otra.
    RunOver = 2,
    /// Ya hay una corrida viva: hay que jugarla o asegurarla primero.
    RunInProgress = 3,
}

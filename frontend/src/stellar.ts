import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk'
import { StellarWalletsKit } from '@creit.tech/stellar-wallets-kit/sdk'
import { CONTRACT_ID, NETWORK_PASSPHRASE, READ_ACCOUNT, RPC_URL } from './config'

export const server = new rpc.Server(RPC_URL)
const contract = new Contract(CONTRACT_ID)

// ------------------------------------------------------------------ tipos

export interface Run {
  current: number
  streak: number
  pot: number
  alive: boolean
  started_at: number
  expires_at: number
}

export interface PlayerStats {
  best_run: number
  total_banked: number
  best_streak: number
  runs: number
  rounds: number
  busts: number
  cash_outs: number
}

export interface GuessOutcome {
  previous: number
  next: number
  won: boolean
  gained: number
  multiplier: number
  streak: number
  pot: number
  lost: number
  expires_at: number
}

export interface FameEntry {
  player: string
  score: number
}

export interface GlobalStats {
  total_runs: number
  total_rounds: number
  total_banked: number
  total_busts: number
}

// ---------------------------------------------------------------- errores

const CONTRACT_ERRORS: Record<number, string> = {
  1: '🧊 La lava se enfrió: tu corrida expiró (o no existe). ¡Empezá otra!',
  2: '🪨 Esa corrida ya terminó. Empezá una nueva.',
  3: '🔥 Ya tenés una corrida activa: jugala o asegurala.',
}

export class GameError extends Error {
  code?: number
  constructor(message: string, code?: number) {
    super(message)
    this.code = code
  }
}

function toGameError(raw: unknown): GameError {
  const text = typeof raw === 'string' ? raw : (raw as Error)?.message ?? String(raw)
  const m = text.match(/Error\(Contract, #(\d+)\)/)
  if (m) {
    const code = Number(m[1])
    return new GameError(CONTRACT_ERRORS[code] ?? `Error del contrato #${code}`, code)
  }
  if (/reject|declin|cancel|denied/i.test(text)) {
    return new GameError('Firma cancelada en la wallet.')
  }
  if (/not found|does not exist/i.test(text) && /account/i.test(text)) {
    return new GameError('Tu cuenta no existe en Testnet. Fondeala con Friendbot primero.')
  }
  return new GameError(text.length > 220 ? text.slice(0, 220) + '…' : text)
}

// --------------------------------------------------------------- helpers

const addr = (a: string) => new Address(a).toScVal()

function normalize<T>(value: unknown): T {
  // scValToNative devuelve u32 como number, pero por si acaso convertimos bigint.
  return JSON.parse(
    JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? Number(v) : v)),
  ) as T
}

// ---------------------------------------------------------------- lectura

async function read<T>(method: string, ...args: xdr.ScVal[]): Promise<T> {
  const tx = new TransactionBuilder(new Account(READ_ACCOUNT, '0'), {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build()
  const sim = await server.simulateTransaction(tx)
  if (rpc.Api.isSimulationError(sim)) throw toGameError(sim.error)
  return normalize<T>(sim.result ? scValToNative(sim.result.retval) : undefined)
}

export const getRun = (player: string) => read<Run | null>('get_run', addr(player))
export const getPlayer = (player: string) => read<PlayerStats>('get_player', addr(player))
export const getHallOfFame = () => read<FameEntry[]>('hall_of_fame')
export const getStats = () => read<GlobalStats>('stats')
export const getRunTtl = () => read<number>('run_ttl')

export async function getLatestLedger(): Promise<number> {
  return (await server.getLatestLedger()).sequence
}

// -------------------------------------------------------------- escritura

/**
 * Simula, firma con la wallet, envía y espera el resultado.
 *
 * Como el número aleatorio de la simulación no es el mismo que el de la
 * ejecución real, le damos un margen extra de CPU y de fee para que la
 * transacción no falle si el camino real cuesta un poquito más.
 */
async function invoke<T>(
  source: string,
  method: string,
  args: xdr.ScVal[],
  onStatus?: (s: string) => void,
): Promise<{ value: T; hash: string }> {
  try {
    onStatus?.('Simulando…')
    const account = await server.getAccount(source)
    const tx = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(contract.call(method, ...args))
      .setTimeout(60)
      .build()

    const sim = await server.simulateTransaction(tx)
    if (rpc.Api.isSimulationError(sim)) throw sim.error

    const res = sim.transactionData.build().resources()
    const bumpedFee = Math.ceil(Number(sim.minResourceFee) * 1.25) + 10_000
    sim.transactionData
      .setResources(
        Math.ceil(res.instructions() * 1.25),
        res.diskReadBytes(),
        res.writeBytes() + 64,
      )
      .setResourceFee(bumpedFee)
    sim.minResourceFee = String(bumpedFee)

    const prepared = rpc.assembleTransaction(tx, sim).build()

    onStatus?.('Firmá en tu wallet…')
    const { signedTxXdr } = await StellarWalletsKit.signTransaction(prepared.toXDR(), {
      networkPassphrase: NETWORK_PASSPHRASE,
      address: source,
    })
    const signed = TransactionBuilder.fromXDR(signedTxXdr, NETWORK_PASSPHRASE)

    onStatus?.('Enviando a Testnet…')
    const sent = await server.sendTransaction(signed)
    if (sent.status === 'ERROR') {
      throw new Error(`Transacción rechazada: ${sent.errorResult?.result().switch().name ?? ''}`)
    }

    onStatus?.('Esperando el ledger…')
    const final = await server.pollTransaction(sent.hash, {
      attempts: 30,
      sleepStrategy: () => 1000,
    })
    if (final.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      throw new Error(`La transacción falló (${final.status}). Hash: ${sent.hash}`)
    }
    const value = final.returnValue ? scValToNative(final.returnValue) : undefined
    return { value: normalize<T>(value), hash: sent.hash }
  } catch (e) {
    throw toGameError(e)
  }
}

export const startRun = (player: string, onStatus?: (s: string) => void) =>
  invoke<Run>(player, 'start', [addr(player)], onStatus)

export const guess = (player: string, higher: boolean, onStatus?: (s: string) => void) =>
  invoke<GuessOutcome>(
    player,
    'guess',
    [addr(player), nativeToScVal(higher, { type: 'bool' })],
    onStatus,
  )

export const cashOut = (player: string, onStatus?: (s: string) => void) =>
  invoke<number>(player, 'cash_out', [addr(player)], onStatus)

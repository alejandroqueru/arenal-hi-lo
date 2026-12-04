import { Networks } from '@stellar/stellar-sdk'

export const CONTRACT_ID =
  import.meta.env.VITE_CONTRACT_ID ??
  'CBESJZMRGC2W4WZARYYDFXB3YM3MAYKNG5GBQU5WIZHXFOTQ5AJAYUFQ'

export const RPC_URL =
  import.meta.env.VITE_RPC_URL ?? 'https://soroban-testnet.stellar.org'

export const NETWORK_PASSPHRASE = Networks.TESTNET

/** Cuenta existente usada solo como "source" para simular lecturas. */
export const READ_ACCOUNT =
  'GCQ7ZK373KBPLZPAZQYJANGRH4XZDALBTGZBP3UWW22T6K4K42W3SZFB'

/** Segundos aproximados por ledger en Testnet. */
export const SECONDS_PER_LEDGER = 5

export const EXPLORER = 'https://stellar.expert/explorer/testnet'

/** Reglas espejo del contrato (solo para mostrar previsualizaciones). */
export const MIN_TEMP = 1
export const MAX_TEMP = 100
export const STREAK_STEP = 3

export function riskPoints(current: number, higher: boolean): number {
  return higher ? current - MIN_TEMP + 1 : MAX_TEMP - current + 1
}

export function multiplier(streak: number): number {
  return 1 + Math.floor(streak / STREAK_STEP)
}

/** Probabilidad de acertar (no hay empates: 99 resultados posibles). */
export function winChance(current: number, higher: boolean): number {
  const wins = higher ? MAX_TEMP - current : current - MIN_TEMP
  return wins / (MAX_TEMP - MIN_TEMP)
}

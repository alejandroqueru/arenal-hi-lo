import { StellarWalletsKit } from '@creit.tech/stellar-wallets-kit/sdk'
import { defaultModules } from '@creit.tech/stellar-wallets-kit/modules/utils'
import { Networks, SwkAppDarkTheme } from '@creit.tech/stellar-wallets-kit/types'

const STORAGE_KEY = 'arenal:wallet'

let initialized = false

export function initWallet() {
  if (initialized) return
  StellarWalletsKit.init({
    modules: defaultModules(),
    network: Networks.TESTNET,
    theme: {
      ...SwkAppDarkTheme,
      background: '#1a0f0c',
      'background-secondary': '#2a1712',
      primary: '#ff5a1f',
      'primary-foreground': '#fff7ed',
    },
  })
  initialized = true
}

/** Abre el modal para elegir wallet y devuelve la dirección. */
export async function connectWallet(): Promise<string> {
  initWallet()
  const { address } = await StellarWalletsKit.authModal()
  localStorage.setItem(STORAGE_KEY, address)
  return address
}

/** Intenta reconectar silenciosamente la última wallet usada. */
export async function restoreWallet(): Promise<string | null> {
  initWallet()
  if (!localStorage.getItem(STORAGE_KEY)) return null
  try {
    const { address } = await StellarWalletsKit.getAddress()
    return address || null
  } catch {
    localStorage.removeItem(STORAGE_KEY)
    return null
  }
}

export async function disconnectWallet() {
  localStorage.removeItem(STORAGE_KEY)
  try {
    await StellarWalletsKit.disconnect()
  } catch {
    /* algunas wallets no implementan disconnect */
  }
}

/** Devuelve un aviso si la wallet no está en Testnet. */
export async function networkWarning(): Promise<string | null> {
  try {
    const { networkPassphrase } = await StellarWalletsKit.getNetwork()
    if (networkPassphrase && networkPassphrase !== Networks.TESTNET) {
      return 'Tu wallet no está en Testnet. Cambiala a Testnet para jugar.'
    }
  } catch {
    /* no todas las wallets exponen la red */
  }
  return null
}

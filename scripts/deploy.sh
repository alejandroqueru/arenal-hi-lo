#!/usr/bin/env bash
# Compila y despliega Arenal Hi-Lo en Stellar Testnet.
# Uso: ./scripts/deploy.sh [identidad]   (por defecto: arenal-admin)
set -euo pipefail

SOURCE="${1:-arenal-admin}"
NETWORK=testnet

if ! stellar keys address "$SOURCE" >/dev/null 2>&1; then
  echo "🔑 Creando y fondeando la identidad $SOURCE con Friendbot..."
  stellar keys generate "$SOURCE" --network "$NETWORK" --fund
fi

echo "🦀 Compilando contrato..."
stellar contract build

echo "🚀 Desplegando en $NETWORK..."
CONTRACT_ID=$(stellar contract deploy \
  --wasm target/wasm32v1-none/release/arenal.wasm \
  --source "$SOURCE" \
  --network "$NETWORK" \
  --alias arenal \
  -- --admin "$SOURCE")

echo "✅ Contrato: $CONTRACT_ID"
echo "VITE_CONTRACT_ID=$CONTRACT_ID" > frontend/.env.production.local
echo "📝 Guardado en frontend/.env.production.local"

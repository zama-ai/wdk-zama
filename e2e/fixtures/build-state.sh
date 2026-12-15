#!/usr/bin/env bash
# Rebuilds the committed anvil state the e2e suite boots from (anvil-state.json, deployments.json).
#
# The cleartext FHEVM host stack and the contract harness come from zama-ai/sdk at the tag that
# matches the @zama-fhe/sdk version in use. Run this only when that version moves.
#
# Needs: git, foundry (anvil, forge, cast), jq.
# Usage: e2e/fixtures/build-state.sh [path-to-an-existing-sdk-checkout]
set -euo pipefail

SDK_TAG="v3.9.2"
# A free port, so the build never talks to (or collides with) another local node.
PORT="${PORT:-$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')}"
RPC="http://127.0.0.1:${PORT}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ -n "${1:-}" ]; then
  SDK_DIR="$(cd "$1" && pwd)"
else
  SDK_DIR="$(mktemp -d)/sdk"
  git clone --quiet --branch "$SDK_TAG" --depth 1 https://github.com/zama-ai/sdk "$SDK_DIR"
  git -C "$SDK_DIR" submodule update --init --depth 1 contracts/lib/forge-fhevm contracts/lib/fhevm
  export GIT_LFS_SKIP_SMUDGE=1
  (cd "$SDK_DIR/contracts/lib/forge-fhevm" && forge soldeer install)
  (cd "$SDK_DIR/contracts/lib/fhevm/sdk/js-sdk/contracts" && forge soldeer install && FOUNDRY_PROFILE=v13 forge build scripts/v0.13.0/DeployCleartextFHEVMHost.s.sol)
  (cd "$SDK_DIR/contracts" && forge soldeer install)
fi

[ "$(git -C "$SDK_DIR" rev-parse HEAD)" = "$(git -C "$SDK_DIR" rev-parse "$SDK_TAG^{commit}" 2>/dev/null)" ] || {
  echo "$SDK_DIR is not checked out at $SDK_TAG" >&2
  exit 1
}

STATE="$HERE/anvil-state.json"
rm -f "$STATE"

# Same flags as the e2e world (e2e/support/anvil.js): the host contracts exceed EIP-170's size limit.
anvil --port "$PORT" --chain-id 31337 --disable-code-size-limit --silent --dump-state "$STATE" &
ANVIL_PID=$!
trap 'kill "$ANVIL_PID" 2>/dev/null || true' EXIT

for _ in $(seq 1 150); do
  cast chain-id --rpc-url "$RPC" >/dev/null 2>&1 && break
  sleep 0.2
done

"$SDK_DIR/test/playwright/deploy-cleartext-host.sh" "$RPC"

cp "$HERE/contracts/DeployWorld.s.sol" "$SDK_DIR/contracts/script/DeployWorld.s.sol"

# Anvil account #0 ("test test ... junk") owns the world: the e2e operator actor.
OWNER_PK="0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
# forge may only write inside the SDK's contracts project; the file is moved out below.
(cd "$SDK_DIR/contracts" && DEPLOYMENTS_OUT="$SDK_DIR/contracts/wdk-zama-deployments.json" forge script script/DeployWorld.s.sol:DeployWorld \
  --rpc-url "$RPC" --private-key "$OWNER_PK" --broadcast --slow --skip-simulation --silent)

# SIGTERM makes anvil write the state file.
kill "$ANVIL_PID"
wait "$ANVIL_PID" 2>/dev/null || true
trap - EXIT

jq -S . "$SDK_DIR/contracts/wdk-zama-deployments.json" > "$HERE/deployments.json"
echo "Wrote $STATE ($(du -h "$STATE" | cut -f1)) and $HERE/deployments.json"

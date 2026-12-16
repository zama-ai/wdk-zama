// One anvil per test file, booted from the committed state: the cleartext FHEVM host stack plus
// the token world of fixtures/deployments.json. Port 0 lets the OS pick a free port, so files run
// in parallel without sharing a chain.

import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const STATE = fileURLToPath(new URL('../fixtures/anvil-state.json', import.meta.url))

// The flags the state was built with (fixtures/build-state.sh).
// Mixed mining: each transaction is mined at once, and an empty block follows every 100 ms, as on
// a live chain. Without new blocks, a client that subscribes to blocks just after its transaction
// was mined waits forever.
const ARGS = ['--port', '0', '--chain-id', '31337', '--disable-code-size-limit', '--mixed-mining', '--block-time', '0.1', '--load-state', STATE]

/**
 * @returns {Promise<{ url: string, stop: () => Promise<void> }>} The running node.
 */
export async function startAnvil () {
  const child = spawn('anvil', ARGS, { stdio: ['ignore', 'pipe', 'pipe'] })

  const url = await new Promise((resolve, reject) => {
    let output = ''

    const onData = (chunk) => {
      output += chunk

      const match = /Listening on (127\.0\.0\.1:\d+)/.exec(output)

      if (match) {
        child.stdout.off('data', onData)
        // anvil logs every request; keep draining stdout so it never blocks on a full pipe.
        child.stdout.resume()
        resolve(`http://${match[1]}`)
      }
    }

    child.stdout.setEncoding('utf8').on('data', onData)
    child.stderr.setEncoding('utf8').on('data', chunk => { output += chunk })
    child.once('error', reject)
    child.once('exit', code => reject(new Error(`anvil exited with code ${code} before listening:\n${output}`)))
  })

  return {
    url,
    stop: () => new Promise(resolve => {
      if (child.exitCode !== null) return resolve()

      child.once('exit', () => resolve())
      child.kill()
    })
  }
}

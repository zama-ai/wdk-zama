// An EIP-1193 provider in front of the local node: the interface both modules accept as their
// RPC (`provider` on the account, `rpc` in the Zama configuration). It forwards every request
// unchanged unless a fault is armed, which reaches failure states a live network cannot produce
// on demand: a crash between the two unshield transactions, pruned logs, an RPC outage.

let nextId = 0

class RpcError extends Error {
  constructor ({ code, message, data }) {
    super(message)

    this.code = code
    this.data = data
  }
}

export class FaultyRpc {
  /**
   * @param {string} url - The node's JSON-RPC url.
   */
  constructor (url) {
    this.url = url

    /** @type {{ method: string, skip: number, times: number }[]} */
    this._faults = []
  }

  /**
   * EIP-1193 `request`.
   *
   * @param {{ method: string, params?: unknown[] }} args - The request.
   * @returns {Promise<unknown>} The result.
   */
  async request ({ method, params = [] }) {
    this._maybeRefuse(method)

    const response = await fetch(this.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++nextId, method, params }, (_, value) => typeof value === 'bigint' ? `0x${value.toString(16)}` : value)
    })

    const { result, error } = await response.json()

    if (error) {
      throw new RpcError(error)
    }

    return result
  }

  /**
   * Refuses calls to a method, as an unreachable or failing node would.
   *
   * @param {string} method - The JSON-RPC method.
   * @param {{ skip?: number, times?: number }} [options] - Calls to let through first, then how many to refuse (default: every one).
   */
  refuse (method, { skip = 0, times = Infinity } = {}) {
    this._faults.push({ method, skip, times })
  }

  /** Removes every armed fault. */
  heal () {
    this._faults = []
  }

  /** @private */
  _maybeRefuse (method) {
    const fault = this._faults.find(candidate => candidate.method === method && candidate.times > 0)

    if (!fault) return

    if (fault.skip > 0) {
      fault.skip--

      return
    }

    fault.times--

    throw new RpcError({ code: -32603, message: `fault injected: ${method} refused` })
  }
}

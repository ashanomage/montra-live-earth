// Montra on Elysium mainnet. Registry and event ABIs in SOURCES.md.
export const FACTORY = '0x38d3ef3a06d18fa3286fb5deafe611be725fcd15'
export const MANAGER = '0xe2e105d3f7209a9da11f83ccf3e7398a753823f1'
export const HOOK = '0x6b1216a40b65c83e9c9e18a562c446697b8cf8ec'
export const LAUNCH = '0x4961817ce3ab7655aeb0a1693c07f08a5b793c56901461b33bb3753758244c6f'
export const SWAP = '0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f'
export const FEE = '0x15730ea868812d088dd2b9d6e2b8b49c155ac9c26e899e6041cd67fbfb9806b8'
export const LP = '0xf208f4912782fd25c7f114ca3723a2d5dd6f3bcc3ac8db5af63baa85f711d5ec'
export const GRADUATED = '0x705489f12470cd2197ab9b570174f034c5c1b2c938d12d63d43d767909fd162c'

export type Log = {
  transactionHash: string
  address: string
  topics: string[]
  data: string
  blockTimestamp: string
  logIndex: string
  removed?: boolean
}
export function word(data: string, i: number) {
  return '0x' + data.slice(2 + i * 64, 66 + i * 64)
}
const signed = (data: string, i: number) => BigInt.asIntN(256, BigInt(word(data, i)))
const key = (log: Log, direction: boolean) => log.transactionHash + ':' + log.topics[1] + ':' + direction

// A fee may precede or follow its swap. Pair in log order, independently
// for each direction within each (transaction, pool), including multihop.
export function matchSwaps(logs: Log[]) {
  const fees = new Map<string, bigint[]>()
  const result: { log: Log; amount0: bigint; amount1: bigint; fee: bigint }[] = []
  for (const log of logs) {
    if (log.removed || log.address !== HOOK || log.topics[0] !== FEE) continue
    const id = key(log, BigInt(word(log.data, 0)) === 1n)
    const queue = fees.get(id) || []
    queue.push(BigInt(word(log.data, 2)))
    fees.set(id, queue)
  }
  for (const log of logs) {
    if (log.removed || log.address !== MANAGER || log.topics[0] !== SWAP) continue
    const amount0 = signed(log.data, 0),
      amount1 = signed(log.data, 1)
    const fee = fees.get(key(log, amount0 < 0n))?.shift()
    if (fee === undefined || amount0 * amount1 >= 0n) continue
    result.push({ log, amount0, amount1, fee })
  }
  return result
}
export function traderAmounts(swap: ReturnType<typeof matchSwaps>[number], quoteFirst: boolean) {
  const quote = quoteFirst ? swap.amount0 : swap.amount1
  const isBuy = quote < 0n
  return { isBuy, quoteAmount: String(isBuy ? -quote + swap.fee : quote - swap.fee) }
}

// Bound public RPC traffic independently of Montra's stream and REST API.
// Calls scheduled before a rate limit are also cancelled during cooldown.
let nextCall = 0,
  blockedUntil = 0,
  penalty = 30000
async function rpc<T>(method: string, params: unknown[] = []): Promise<T> {
  const now = Date.now()
  if (now < blockedUntil || nextCall - now > 7500) throw Error('Elysium RPC busy')
  const start = Math.max(nextCall, now)
  nextCall = start + 650
  if (start > now) await new Promise((resolve) => setTimeout(resolve, start - now))
  if (Date.now() < blockedUntil) throw Error('Elysium RPC cooldown')
  const res = await fetch('https://rpc.elysium.kinetiq.xyz', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(12000),
  })
  if (res.status === 429 || res.status === 503) {
    const retry = Number(res.headers.get('Retry-After')) * 1000
    blockedUntil = Date.now() + Math.max(penalty, retry || 0)
    penalty = Math.min(180000, penalty * 2)
  }
  if (!res.ok) throw new Error('Elysium RPC ' + res.status)
  const body = await res.json()
  if (body.error?.code === -32005 || body.error?.code === 429) blockedUntil = Date.now() + penalty
  if (body.error || body.result == null) throw new Error('Elysium RPC unavailable')
  if (Date.now() > blockedUntil + 240000) penalty = 30000
  return body.result
}

// For unknown swaps and graduations only. Require the API card's pool id
// to match as well before displaying anything.
export async function poolToken(pool: string) {
  const call = (selector: string) =>
    rpc<string>('eth_call', [
      {
        to: HOOK,
        data: selector + pool.slice(2),
      },
      'latest',
    ])
  const [key, config] = await Promise.all([call('0xca266dfe'), call('0x0885f732')])
  if (BigInt(word(config, 3)) !== 1n || !word(key, 4).endsWith(HOOK.slice(2))) throw new Error('Unknown pool')
  return '0x' + word(key, Number(BigInt(word(config, 4)))).slice(-40)
}
const hex = (n: number) => '0x' + n.toString(16)
export async function readLogs(previous: number, trades: boolean) {
  if (!previous && Number(await rpc<string>('eth_chainId')) !== 99901) throw new Error('Wrong chain')
  const end = Number(await rpc<string>('eth_blockNumber')) - 2
  if (previous >= end) return { end: previous, logs: [] }
  const start = previous ? Math.max(end - 1999, previous + 1) : end - 1100
  const logs = await rpc<Log[]>('eth_getLogs', [
    {
      address: [MANAGER, FACTORY, HOOK],
      fromBlock: hex(start),
      toBlock: hex(end),
      topics: [[LAUNCH, LP, GRADUATED, ...(trades ? [SWAP, FEE] : [])]],
    },
  ])
  return { end, logs: logs.filter((l) => !l.removed) }
}

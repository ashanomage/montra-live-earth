import type { Activity, Token } from './types.ts'
import {
  FACTORY,
  MANAGER,
  HOOK,
  LAUNCH,
  LP,
  GRADUATED,
  matchSwaps,
  traderAmounts,
  poolToken,
  readLogs,
} from './logs.ts'
import type { Log } from './logs.ts'

const API = 'https://api.montramarkets.xyz/api'
const addr = /^0x[a-f0-9]{40}$/,
  hash = /^0x[a-f0-9]{64}$/
const native = '0x' + '0'.repeat(40)
const number = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const text = (x: unknown) =>
  typeof x === 'string'
    ? x
        .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '')
        .trim()
        .slice(0, 128)
    : ''
function https(x: unknown) {
  try {
    const u = new URL(String(x))
    if (u.protocol === 'https:' && !u.username && !u.password) return u.href
  } catch {}
}
let holdUntil = 0
async function api(path: string) {
  if (Date.now() < holdUntil) throw Error('Waiting for rate limit')
  const res = await fetch(API + path, { signal: AbortSignal.timeout(12000) })
  if ([429, 503].includes(res.status))
    holdUntil = Date.now() + 1000 * Math.min(300, Math.max(5, Number(res.headers.get('Retry-After')) || 15))
  if (!res.ok) throw Error('Montra API ' + res.status)
  return res.json()
}
type Card = {
  token: Token
  pool: string
  quote: string
  decimals: number
  symbol: string
  usd?: number
  launched: number
  creator?: string
  tx?: string
  full: boolean
  updated: number
}
const cards = new Map<string, Card>()
const pools = new Map<string, Card>()
const pending = new Map<string, Promise<Card | undefined>>()
// All untrusted fields are checked before use. No inference from the ticker:
// the address, pool identifier and quote must come from Montra's directory.
export function parseCard(x: any): Card | undefined {
  const q = x?.quote
  if (
    !addr.test(x?.address) ||
    !hash.test(x.poolId) ||
    !addr.test(q?.address) ||
    !Number.isInteger(q.decimals) ||
    q.decimals < 0 ||
    q.decimals > 36 ||
    !text(q.symbol) ||
    !text(x.symbol)
  )
    return
  const links: NonNullable<Token['links']> = []
  for (const [key, label] of [
    ['website', 'Website'],
    ['twitter', 'X'],
    ['telegram', 'Telegram'],
    ['discord', 'Discord'],
  ]) {
    const url = https(x.metadata?.[key])
    if (url) links.push({ label, url })
  }
  const priced = q.trusted !== false && !q.thin && (number(q.usd) ?? 0) > 0
  const token: Token = {
    address: x.address,
    name: text(x.name) || text(x.symbol),
    symbol: text(x.symbol),
    image: https(x.imageUrl),
    url: 'https://montramarkets.xyz/token/' + x.address,
    links,
    holders: number(x.holders),
    price: priced ? number(x.priceUsd) : undefined,
    marketCap: priced ? number(x.marketCapUsd) : undefined,
    volume: priced ? number(x.volume24hUsd) : undefined,
    change: number(x.change24hPct),
  }
  return {
    token,
    pool: x.poolId,
    quote: q.address,
    symbol: text(q.symbol),
    decimals: q.decimals,
    usd: priced ? q.usd : undefined,
    launched: number(x.launchedAt) ?? 0,
    creator: addr.test(x.creator) ? x.creator : undefined,
    tx: hash.test(x.launchTx) ? x.launchTx : undefined,
    full: !!x.pool,
    updated: Date.now(),
  }
}
function cache(x: any) {
  const c = parseCard(x)
  if (!c) return
  const a = c.token.address,
    old = cards.get(a)
  if (old?.full && !c.full && c.updated - old.updated < 45000) return old
  if (old && !c.full) {
    c.token.links = old.token.links
    c.tx = old.tx
  }
  cards.delete(a)
  cards.set(a, c)
  pools.set(c.pool, c)
  if (cards.size > 1600) {
    const first = cards.values().next().value!
    cards.delete(first.token.address)
    pools.delete(first.pool)
  }
  return c
}
// Limit simultaneous lookups when a replay includes many long-tail tokens.
const queue: (() => void)[] = []
let active = 0
async function card(address: string, full = false): Promise<Card | undefined> {
  const a = address.toLowerCase()
  if (!addr.test(a)) return
  const known = cards.get(a)
  if (known && (!full || known.full) && Date.now() - known.updated < (full ? 25000 : 90000)) return known
  if (pending.has(a)) return pending.get(a)
  const task = (async () => {
    if (active >= 5) await new Promise<void>((resolve) => queue.push(resolve))
    active++
    try {
      const x = await api('/tokens/' + a)
      return x.address === a ? cache(x) : undefined
    } catch {
      return known
    } finally {
      active--
      queue.shift()?.()
      pending.delete(a)
    }
  })()
  pending.set(a, task)
  return task
}
export async function getToken(address: string) {
  return (await card(address, true))?.token
}
async function directory(query: string): Promise<Card[]> {
  const { tokens } = await api('/tokens?' + query)
  return tokens.map(cache).filter(Boolean)
}
export async function searchTokens(q: string): Promise<Token[]> {
  const s = q.trim().toLowerCase()
  if (addr.test(s)) {
    const t = await getToken(s)
    return t ? [t] : []
  }
  return (await directory('search=' + encodeURIComponent(s) + '&limit=40')).map((c) => c.token)
}
export async function getStats() {
  const { volume24hUsd, swaps24h } = await api('/stats')
  if (number(volume24hUsd) == null || number(swaps24h) == null) throw Error('Missing statistics')
  return { volume: volume24hUsd as number, swaps: swaps24h as number }
}
export async function getCandles(address: string): Promise<{ time: number; price: number }[]> {
  const a = address.toLowerCase()
  if (!addr.test(a)) return []
  const from = Date.now() - 86400000
  const { candles } = await api('/tokens/' + a + '/candles?interval=15m&limit=96&from=' + from)
  return candles
    .filter(
      (c: any) =>
        number(c.t) &&
        c.t >= from &&
        number(c.quoteUsd) &&
        Number(c.close) > 0 &&
        Number.isFinite(Number(c.close) * c.quoteUsd),
    )
    .map((c: any) => ({ time: c.t, price: Number(c.close) * c.quoteUsd }))
}
const indices = new Map<number, number>()
export function decode(x: any, c: Card): Activity | undefined {
  if (
    !hash.test(x?.txHash) ||
    x.token !== c.token.address ||
    x.poolId !== c.pool ||
    typeof x.isBuy !== 'boolean' ||
    !Number.isSafeInteger(x.t) ||
    x.t <= 0 ||
    !/^\d{1,78}$/.test(x.quoteAmount)
  )
    return
  if (Number.isSafeInteger(x.logIndex) && Number.isSafeInteger(x.id)) {
    indices.set(x.id, x.logIndex)
    if (indices.size > 5000) indices.delete(indices.keys().next().value!)
  }
  const index = x.logIndex ?? indices.get(x.id)
  if (!Number.isSafeInteger(index) && !Number.isSafeInteger(x.id)) return
  const amount = Number(x.quoteAmount) / 10 ** c.decimals
  const price = Number(x.price)
  return {
    id: x.txHash + ':' + (index ?? 'trade-' + x.id),
    tradeId: x.id,
    hash: x.txHash,
    token: c.token,
    kind: x.isBuy ? 'buy' : 'sell',
    time: x.t,
    wallet: addr.test(x.sender) ? x.sender : undefined,
    quote: c.symbol,
    amount,
    hype: c.quote === native ? amount : undefined,
    usd: c.usd ? amount * c.usd : undefined,
    price: c.usd && price > 0 && Number.isFinite(price) ? price * c.usd : undefined,
  }
}
export async function getTrades(opts: { wallet?: string; token?: string }): Promise<Activity[]> {
  const wallet = opts.wallet?.toLowerCase(),
    a = wallet || opts.token?.toLowerCase()
  if (!a || !addr.test(a)) throw Error('Invalid address')
  const { trades } = await api(wallet ? '/wallets/' + a + '/trades' : '/tokens/' + a + '/trades?limit=100')
  const result = await Promise.all(
    trades.map(async (x: any) => {
      const c = await card(wallet ? x.token : a)
      if (c) return decode({ ...x, poolId: c.pool, token: c.token.address, sender: wallet || x.sender }, c)
    }),
  )
  return result.filter((v): v is Activity => !!v)
}

const missingPools = new Map<string, number>()
async function byPool(pool: string) {
  if (!hash.test(pool)) return
  const known = pools.get(pool)
  if (known) return known
  if ((missingPools.get(pool) ?? 0) > Date.now()) return
  missingPools.set(pool, Date.now() + 120000)
  if (missingPools.size > 500) missingPools.delete(missingPools.keys().next().value!)
  try {
    const c = await card(await poolToken(pool))
    if (c?.pool === pool) return c
  } catch {}
}
function launch(c: Card): Activity {
  return {
    id: 'launch:' + c.token.address,
    kind: 'launch',
    token: c.token,
    time: c.launched,
    wallet: c.creator,
    hash: c.tx,
  }
}
export async function chainEvents(logs: Log[], withTrades: boolean, add: (a: Activity) => void) {
  const poolLookups = new Map<string, Promise<Card | undefined>>()
  let allowance = 4
  const find = (id: string) => {
    if (pools.has(id)) return Promise.resolve(pools.get(id))
    if (!poolLookups.has(id) && allowance-- <= 0) return Promise.resolve(undefined)
    if (!poolLookups.has(id)) poolLookups.set(id, byPool(id))
    return poolLookups.get(id)!
  }
  const jobs = logs.map(async (l) => {
    if (l.removed) return
    const [topic, pool, , id] = l.topics
    const time = Number(l.blockTimestamp) * 1000
    if (!time || !hash.test(l.transactionHash)) return
    if (l.address === FACTORY && topic === LAUNCH) {
      const c = await card('0x' + pool.slice(-40))
      if (c && c.pool === id) add({ ...launch(c), time, hash: l.transactionHash })
    } else if ((l.address === HOOK && topic === GRADUATED) || (l.address === MANAGER && topic === LP)) {
      // A generic v4 ModifyLiquidity event does not identify Montra.
      // Skip unknown pools unless the hook itself supplied the position.
      if (topic === LP && !pools.has(pool) && !l.topics[2]?.endsWith(HOOK.slice(2))) return
      const c = await find(pool)
      if (c)
        add({
          id: l.transactionHash + ':' + Number(l.logIndex),
          hash: l.transactionHash,
          time,
          token: c.token,
          kind: topic === LP ? 'liquidity' : 'milestone',
        })
    }
  })
  if (withTrades)
    for (const swap of matchSwaps(logs)) {
      jobs.push(
        (async () => {
          const l = swap.log,
            c = await find(l.topics[1])
          if (!c) return
          const e = decode(
            {
              ...traderAmounts(swap, c.quote < c.token.address),
              txHash: l.transactionHash,
              token: c.token.address,
              poolId: c.pool,
              t: Number(l.blockTimestamp) * 1000,
              logIndex: Number(l.logIndex),
            },
            c,
          )
          if (e) add(e)
        })(),
      )
    }
  await Promise.allSettled(jobs)
}

type State = 'connecting' | 'live' | 'offline' | 'reconnecting'
export function connect(update: (events: Activity[], catalog: Token[], state: State) => void) {
  let stopped = false,
    scheduled = false,
    streaming = false,
    lastBlock = 0,
    cursor = 1
  let controller: AbortController | undefined
  const events = new Map<string, Activity>()
  let archive: Activity[] = [],
    liveRPC = 0
  const start = Date.now()
  function publish() {
    if (stopped || scheduled) return
    scheduled = true
    setTimeout(() => {
      scheduled = false
      if (stopped) return
      const live = streaming || Date.now() - liveRPC < 26000
      const sorted = [...events.values()].sort((a, b) => b.time - a.time)
      while (sorted.length > 1500) events.delete(sorted.pop()!.id)
      const visible = sorted.length ? sorted : archive
      const catalog = new Map([...cards].map(([a, c]) => [a, c.token]))
      for (const e of visible) if (!catalog.has(e.token.address)) catalog.set(e.token.address, e.token)
      update(
        visible,
        [...catalog.values()],
        live && sorted.length
          ? 'live'
          : !navigator.onLine
            ? 'offline'
            : Date.now() - start < 6000 && !archive.length
              ? 'connecting'
              : 'reconnecting',
      )
    }, 120)
  }
  function add(e: Activity) {
    const old = events.get(e.id)
    if (!old || (!old.wallet && e.wallet) || (!old.hash && e.hash)) {
      events.set(e.id, e)
      publish()
    }
  }
  async function catalog() {
    await Promise.allSettled(
      ['volume', 'new'].map(async (sort) => {
        const rows = await directory('sort=' + sort + '&limit=100')
        if (sort === 'new')
          for (const c of rows) {
            if (c.launched > Date.now() - 900000) add(launch(c))
          }
        publish()
      }),
    )
  }
  const initial = catalog()
  // A raw capture from the indexer, kept separate from live results.
  async function fallback() {
    await wait(4200)
    if (stopped || events.size) return
    try {
      const response = await fetch('/history.json')
      const { tokens, trades } = await response.json()
      const recorded = new Map<string, Card>()
      for (const raw of tokens) {
        const c = parseCard(raw)
        if (c) recorded.set(c.token.address, c)
      }
      for (const t of trades) {
        const c = recorded.get(t.token),
          e = c && decode(t, c)
        if (e) archive.push(e)
      }
      archive.sort((a, b) => b.time - a.time)
    } catch {}
    publish()
  }
  async function ingest(x: any) {
    if (!hash.test(x?.poolId) || !addr.test(x.token) || !Number.isSafeInteger(x.id)) return
    let c = cards.get(String(x.token).toLowerCase())
    if (!c) {
      await Promise.race([initial, wait(5000)])
      c = await card(x.token)
    }
    if (!c) {
      await wait(16000)
      if (!stopped) c = await card(x.token)
    }
    if (!c || stopped) return
    const e = decode(x, c)
    if (e) add(e)
  }
  async function listen() {
    let backoff = 3000,
      direct = false
    while (!stopped) {
      controller = new AbortController()
      const ctl = controller
      let timer = setTimeout(() => ctl.abort(), 16000)
      try {
        const url = direct ? API + '/stream' : '/api/stream?after=' + cursor
        const res = await fetch(url, {
          headers: { Accept: 'text/event-stream', 'Last-Event-ID': String(cursor) },
          signal: ctl.signal,
        })
        if (!res.ok || !res.body || !res.headers.get('content-type')?.includes('text/event-stream')) {
          backoff = Math.max(backoff, 1000 * (Number(res.headers.get('Retry-After')) || 0))
          throw Error('Invalid stream')
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
        let buffer = ''
        while (!stopped) {
          const { value, done } = await reader.read()
          if (done) break
          clearTimeout(timer)
          timer = setTimeout(() => ctl.abort(), 35000)
          if (!streaming) {
            streaming = true
            publish()
          }
          backoff = 3000
          buffer = (buffer + value).replaceAll('\r\n', '\n')
          let i
          while ((i = buffer.indexOf('\n\n')) >= 0) {
            const frame = buffer.slice(0, i)
            buffer = buffer.slice(i + 2)
            if (!/^event:\s*trade$/m.test(frame)) continue
            try {
              const trade = JSON.parse(/^data:\s*(.+)$/m.exec(frame)![1])
              if (Number.isSafeInteger(trade.id)) cursor = Math.max(cursor, trade.id)
              void ingest(trade)
            } catch {}
          }
          if (buffer.length > 1048576) throw Error('Excessive event size')
        }
      } catch {
        direct = !direct
      } finally {
        clearTimeout(timer)
        ctl.abort()
        streaming = false
        publish()
      }
      await wait(backoff + Math.random() * 1000)
      backoff = Math.min(60000, backoff * 2)
    }
  }
  async function chain() {
    let delay = 12000
    await wait(5000)
    while (!stopped) {
      try {
        const withTrades = !streaming
        const { end, logs } = await readLogs(lastBlock, withTrades)
        if (
          withTrades &&
          end > lastBlock &&
          logs.some((l) => Number(l.blockTimestamp) * 1000 > Date.now() - 45000)
        )
          liveRPC = Date.now()
        lastBlock = end
        await chainEvents(logs, withTrades, add)
        delay = withTrades ? 7000 : 12000
      } catch {
        delay = Math.min(60000, delay * 2)
      }
      publish()
      await wait(delay)
    }
  }
  // Seed the feed with the latest MONTRA trades so rows appear on the first frame.
  // The build inlines a fresh capture; the API path is the fallback.
  const MONTRA = '0x063f7cc5339f92a5fd7baf3d22233044fda1f327'
  const inline = (() => {
    try {
      const el = document.getElementById('seed')
      return el ? JSON.parse(el.textContent || 'null') : null
    } catch {
      return null
    }
  })()
  const seed = (async () => {
    if (inline?.card?.poolId) {
      cache(inline.card)
      for (const t of inline.trades ?? []) {
        if (!Number.isSafeInteger(t.id)) continue
        cursor = Math.max(cursor, t.id)
        void ingest({ ...t, token: inline.card.address || MONTRA, poolId: inline.card.poolId })
      }
      return
    }
    try {
      const [detail, recent] = await Promise.all([
        fetch(`${API}/tokens/${MONTRA}`).then((r) => r.json()),
        fetch(`${API}/tokens/${MONTRA}/trades?limit=60`).then((r) => r.json()),
      ])
      const poolId = detail?.poolId
      if (!hash.test(poolId)) return
      cache(detail)
      for (const t of recent?.trades ?? []) {
        if (!Number.isSafeInteger(t.id)) continue
        cursor = Math.max(cursor, t.id)
        void ingest({ ...t, token: MONTRA, poolId })
      }
    } catch {}
  })()
  void fallback()
  void (async () => {
    await Promise.race([seed, wait(1500)])
    if (!stopped) void listen()
  })()
  void chain()
  const refresh = setInterval(() => {
    if (!document.hidden) void catalog()
  }, 60000)
  return () => {
    stopped = true
    controller?.abort()
    clearInterval(refresh)
  }
}

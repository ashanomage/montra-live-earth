import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { matchSwaps, traderAmounts, SWAP, readLogs, poolToken } from '../src/logs.ts'
import { decode, parseCard, getStats } from '../src/data.ts'

const read = (file: string) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'))
const logs = read('./receipts.json')
const { trades, tokens } = read('../public/history.json')
const lookup = (t: any) => parseCard(tokens.find((c: any) => c.address === t.token))!

test('Every archived trade belongs to its Montra pool, with unique on-chain identity', () => {
  const ids = new Set()
  for (const t of trades) {
    const card = lookup(t)
    const e = decode(t, card)
    assert.ok(e)
    assert.equal(e.kind, t.isBuy ? 'buy' : 'sell')
    assert.equal(e.wallet, t.sender)
    assert.equal(e.hash, t.txHash)
    assert.equal(e.amount, Number(t.quoteAmount) / 10 ** card.decimals)
    assert.equal(e.hype, card.quote === '0x' + '0'.repeat(40) ? e.amount : undefined)
    ids.add(e.id)
  }
  assert.equal(ids.size, trades.length)
})
test('Four Elysium receipts reproduce exact fee-adjusted buy and sell values, including multi-hop', () => {
  const matched = matchSwaps(logs)
  assert.equal(matched.length, 5)
  assert.equal(logs.filter((l: any) => l.topics[0] === SWAP).length, 6)
  const kinds = new Set()
  for (const s of matched) {
    const t = trades.find(
      (t: any) => t.txHash === s.log.transactionHash && t.logIndex === Number(s.log.logIndex),
    )
    assert.ok(t)
    const card = lookup(t)
    const actual = traderAmounts(s, card.quote < t.token)
    assert.equal(card.pool, s.log.topics[1])
    assert.equal(s.fee.toString(), t.hookFee)
    assert.equal(actual.quoteAmount, t.quoteAmount)
    assert.equal(actual.isBuy, t.isBuy)
    kinds.add(actual.isBuy)
  }
  assert.equal(kinds.size, 2)
})
test('Ignore removed, unrelated and malformed data, and omit unsupported USD quotes', () => {
  const t = trades[0],
    card = lookup(t)
  assert.equal(matchSwaps(logs.map((l: any) => ({ ...l, removed: true }))).length, 0)
  assert.equal(matchSwaps(logs.filter((l: any) => l.topics[0] === SWAP)).length, 0)
  for (const bad of [
    { token: 'bad' },
    { poolId: 'other' },
    { quoteAmount: 'NaN' },
    { isBuy: 'false' },
    { txHash: 'bad' },
    { t: 0 },
  ]) {
    assert.equal(decode({ ...t, ...bad }, card), undefined)
  }
  assert.equal(decode(t, { ...card, usd: undefined })?.usd, undefined)
  assert.equal(parseCard({ ...tokens[0], quote: { ...tokens[0].quote, thin: true } })?.usd, undefined)
})

test('RPC throttling blocks queued lookups while independent Montra REST stays available', async () => {
  const fetch = globalThis.fetch
  let attempts = 0
  try {
    globalThis.fetch = async (url) => {
      if (String(url).endsWith('/stats')) return Response.json({ volume24hUsd: 1, swaps24h: 1 })
      attempts++
      return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
    }
    await assert.rejects(poolToken(trades[0].poolId), /429/)
    await assert.rejects(readLogs(0, true), /busy/)
    assert.equal((await getStats()).swaps, 1)
    await new Promise((resolve) => setTimeout(resolve, 750))
    assert.equal(attempts, 1)
  } finally {
    globalThis.fetch = fetch
  }
})

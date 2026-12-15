import './explore.css'
import { createElement, Check, Copy, Search, X, Share2, ChevronDown, ChevronUp, Wallet, Orbit } from 'lucide'
import type { Token, Activity } from './types'
import { getToken, searchTokens, getCandles } from './data'

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const item = document.createElement(tag)
  item.className = cls
  item.textContent = text
  return item
}
function icon(kind: typeof X) {
  const svg = createElement(kind)
  svg.classList.add('lucide')
  return svg
}
function button(cls: string, label: string, fn: () => void, kind?: typeof X) {
  const b = el('button', cls, kind ? '' : label)
  if (kind) b.append(icon(kind))
  b.title = label
  b.setAttribute('aria-label', label)
  b.onclick = fn
  return b
}
function link(url: string, label: string, cls = '') {
  const a = el('a', cls, label)
  a.href = url
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  return a
}
function external(url?: string) {
  try {
    const u = new URL(url || '')
    if (u.protocol === 'https:' && !u.username && !u.password) return u
  } catch {}
}
function trade(t: Token) {
  const url = external(t.url)
  if (url && ['montramarkets.xyz', 'www.montramarkets.xyz'].includes(url.hostname))
    return link(url.href, 'Trade on Montra', 'mx-trade')
  return link('https://montramarkets.xyz/', 'Open Montra', 'mx-trade')
}
function identity(t: Token) {
  const wrap = el('div', 'mx-id')
  const logo = el('i', 'avatar', t.symbol.slice(0, 1))
  const url = external(t.image)
  if (url) {
    const img = new Image()
    img.alt = ''
    img.loading = 'lazy'
    img.referrerPolicy = 'no-referrer'
    img.onload = () => {
      img.style.visibility = 'visible'
    }
    img.style.visibility = 'hidden'
    img.src = url.href
    logo.append(img)
  }
  const title = el('div', 'mx-title')
  title.append(el('strong', '', t.symbol), el('span', '', t.name))
  title.title = t.name
  wrap.append(logo, title)
  return wrap
}
const short = (a: string) => a.slice(0, 6) + '…' + a.slice(-4)
const usd = (n?: number) =>
  n == null || !Number.isFinite(n)
    ? '-'
    : '$' +
      n.toLocaleString(
        'en-US',
        n > 0 && n < 1
          ? { maximumSignificantDigits: 5 }
          : { minimumFractionDigits: 2, maximumFractionDigits: 2 },
      )
const compact = (n?: number) =>
  n != null && n >= 1000
    ? '$' + n.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 })
    : usd(n)
const address = /^0x[a-f0-9]{40}$/i
function copy(value: string, label: string, caption = short(value)) {
  const b = button('mx-copy', 'Copy ' + label, async () => {
    try {
      await navigator.clipboard.writeText(value)
      b.replaceChildren('Copied', icon(Check))
      window.setTimeout(() => b.replaceChildren(caption, icon(Copy)), 1700)
    } catch {
      window.prompt('Copy ' + label, value)
    }
  })
  b.title = value
  b.replaceChildren(caption, icon(Copy))
  return b
}
function modal(label: string, cls: string) {
  const dialog = el('dialog', 'glass mx ' + cls)
  dialog.setAttribute('aria-label', label)
  dialog.onclick = (e) => {
    if (e.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
  }
  document.body.append(dialog)
  return dialog
}
const close = (d: HTMLDialogElement) => button('mx-tool', 'Close', () => d.close(), X)
function row(label: string, value: HTMLElement | string) {
  const line = el('div', 'mx-line')
  line.append(el('span', '', label), value)
  return line
}

// Keep execution times proportional, even across gaps in the feed.
function chart(points: { time: number; price?: number }[], inspect?: (index: number) => void) {
  const block = el('div', 'mx-chart')
  if (points.length < 2) {
    block.append(el('span', '', 'A chart needs two trades with USD prices.'))
    return block
  }
  const title = el('div', 'mx-line'),
    stamp = el('span'),
    value = el('strong')
  title.append(stamp, value)
  const times = points.map((p) => p.time),
    prices = points.map((p) => p.price!)
  const low = Math.min(...prices),
    high = Math.max(...prices),
    span = times.at(-1)! - times[0]
  const x = times.map((t, i) => (span ? (100 * (t - times[0])) / span : (100 * i) / (times.length - 1)))
  const y = prices.map((v) => (high === low ? 50 : 94 - ((v - low) * 88) / (high - low)))
  const graph = button(
    'mx-graph',
    inspect
      ? 'Use arrow keys to inspect trade prices and Enter for details.'
      : 'Use arrow keys to inspect candle prices.',
    () => inspect?.(index),
  )
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 100 100')
  svg.setAttribute('preserveAspectRatio', 'none')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', x.map((v, i) => (i ? 'L' : 'M') + v + ' ' + y[i]).join(' '))
  path.setAttribute('vector-effect', 'non-scaling-stroke')
  svg.append(path)
  const mark = el('i')
  graph.replaceChildren(svg, mark)
  let index = points.length - 1
  function show(i: number) {
    index = i
    stamp.textContent = new Date(times[i]).toISOString().slice(5, 19).replace('T', ' ') + ' UTC'
    value.textContent = usd(prices[i])
    mark.style.left = x[i] + '%'
    mark.style.top = y[i] + '%'
    graph.setAttribute('aria-label', stamp.textContent + ' ' + value.textContent + '. ' + graph.title)
  }
  graph.onpointermove = (e) => {
    const r = graph.getBoundingClientRect(),
      at = ((e.clientX - r.left) * 100) / r.width
    show(x.reduce((best, v, i) => (Math.abs(v - at) <= Math.abs(x[best] - at) ? i : best), 0))
  }
  graph.onpointerdown = graph.onpointermove
  graph.onpointerleave = (e) => {
    if (e.pointerType === 'mouse') show(points.length - 1)
  }
  graph.onkeydown = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      show(Math.max(0, Math.min(points.length - 1, index + (e.key === 'ArrowRight' ? 1 : -1))))
    }
  }
  show(index)
  block.append(title, graph)
  return block
}

export function createExplore(
  onSelect: (t: Token | null) => void,
  onHighlight: (e: Activity) => void,
  onFollow: (wallet: string) => void,
) {
  const panel = el('section', 'glass mx mx-panel')
  panel.hidden = true
  panel.setAttribute('aria-label', 'Token overview')
  document.body.append(panel)
  const picker = modal('Find a Montra token', 'mx-picker')
  const detailBox = modal('Activity details', 'mx-detail')
  const sharing = modal('Share this token', 'mx-share')
  const input = el('input')
  input.autocomplete = 'off'
  input.placeholder = 'Name, ticker or contract'
  input.type = 'search'
  input.setAttribute('aria-label', 'Search Montra tokens')
  const results = el('div', 'mx-results'),
    bar = el('div', 'mx-bar')
  bar.append(icon(Search), input, close(picker))
  picker.append(bar, results)
  let selected: Token | null = null,
    status = 'connecting',
    events: Activity[] = []
  let catalog = new Map<string, Token>()
  let request = 0,
    query = 0,
    timer = 0,
    remote: Token[] = [],
    loading = false,
    failed = false
  let lastRender = '',
    detailToken: Token | undefined,
    candles: { time: number; price: number }[] = []
  let interval = 0,
    useCandles = false,
    pending = ''
  function route(t: Token | null) {
    const url = new URL(location.href)
    if (t) url.searchParams.set('token', t.address.toLowerCase())
    else url.searchParams.delete('token')
    if (location.href !== url.href) window.history.pushState(null, '', url)
  }
  function clear() {
    request++
    pending = ''
    selected = null
    detailToken = undefined
    candles = []
    useCandles = false
    clearInterval(interval)
    panel.hidden = true
    document.body.classList.remove('exploring', 'mx-small')
    document.title = 'Montra Live Earth · Elysium activity'
    for (const d of [picker, detailBox, sharing]) if (d.open) d.close()
  }
  function reset() {
    clear()
    route(null)
  }
  function share(t: Token) {
    const url = new URL(location.pathname, location.origin)
    url.searchParams.set('token', t.address.toLowerCase())
    const text = encodeURIComponent('Watch ' + t.symbol + ' on Montra Live Earth')
    const encoded = encodeURIComponent(url.href)
    const top = el('div', 'mx-bar')
    top.append(identity(t), close(sharing))
    sharing.replaceChildren(
      top,
      el('h2', '', 'Share token view'),
      copy(url.href, 'token link', 'Copy link'),
      link('https://twitter.com/intent/tweet?text=' + text + '&url=' + encoded, 'X'),
      link('https://t.me/share/url?url=' + encoded + '&text=' + text, 'Telegram'),
    )
    sharing.showModal()
  }
  function detail(e: Activity) {
    const t = catalog.get(e.token.address.toLowerCase()) || e.token
    const top = el('div', 'mx-bar')
    top.append(identity(t), close(detailBox))
    const action = el('h2', 'mx-' + e.kind, e.kind[0].toUpperCase() + e.kind.slice(1))
    if (e.usd != null) action.append(el('span', '', usd(e.usd)))
    detailBox.replaceChildren(
      top,
      action,
      row('Time', new Date(e.time).toISOString().slice(0, 19).replace('T', ' ') + ' UTC'),
    )
    if (e.hype != null)
      detailBox.append(row('HYPE', e.hype.toLocaleString('en-US', { maximumSignificantDigits: 9 })))
    else if (e.amount != null && e.quote)
      detailBox.append(row(e.quote, e.amount.toLocaleString('en-US', { maximumSignificantDigits: 9 })))
    if (e.price != null) detailBox.append(row('Est. trade price', usd(e.price)))
    if (e.hash) detailBox.append(row('Transaction', copy(e.hash, 'transaction hash')))
    detailBox.append(row('Contract', copy(t.address, 'token address')))
    if (e.wallet && address.test(e.wallet)) {
      const wallet = e.wallet
      detailBox.append(row('Wallet', copy(wallet, 'wallet address')))
      const follow = button('mx-action', 'Follow wallet', () => {
        reset()
        onFollow(wallet)
      })
      follow.prepend(icon(Wallet))
      detailBox.append(follow)
    }
    const open = button('mx-action', 'Explore ' + t.symbol, () => choose(t))
    open.prepend(icon(Orbit))
    detailBox.append(open, trade(t))
    if (e.usd != null || e.price != null)
      detailBox.append(el('p', 'mx-note', 'USD estimates use available quote rates.'))
    detailBox.showModal()
  }
  function draw() {
    if (!selected) return
    const t = { ...selected, ...detailToken }
    const points = events
      .filter(
        (e) =>
          e.token.address.toLowerCase() === t.address.toLowerCase() &&
          (e.kind === 'buy' || e.kind === 'sell') &&
          e.price != null &&
          Number.isFinite(e.price) &&
          e.price > 0,
      )
      .slice(0, 150)
      .reverse()
    const small = document.body.classList.contains('mx-small')
    const signature = JSON.stringify([t, points.map((e) => e.id), small, status, useCandles, candles])
    if (signature === lastRender) return
    lastRender = signature
    const lastScroll = panel.querySelector('.mx-data')?.scrollTop || 0
    const panelScroll = panel.scrollTop
    const top = el('div', 'mx-bar')
    const fold = button(
      'mx-tool',
      small ? 'Show token details' : 'Collapse token details',
      () => {
        document.body.classList.toggle('mx-small')
        draw()
      },
      small ? ChevronUp : ChevronDown,
    )
    fold.setAttribute('aria-expanded', String(!small))
    top.append(
      identity(t),
      button('mx-tool', 'Share token', () => share(t), Share2),
      fold,
      button(
        'mx-tool',
        'All tokens',
        () => {
          reset()
          onSelect(null)
        },
        X,
      ),
    )
    panel.replaceChildren(top)
    if (small) return
    const data = el('div', 'mx-data')
    const stats = el('div', 'mx-stats')
    for (const [label, value] of [
      ['Price', usd(t.price)],
      [
        '24h change',
        t.change != null ? t.change.toLocaleString('en-US', { maximumFractionDigits: 2 }) + '%' : '-',
      ],
      ['Market cap', compact(t.marketCap)],
      ['24h volume', compact(t.volume)],
      ['Liquidity', compact(t.liquidity)],
      ['Holders', t.holders?.toLocaleString('en-US') ?? '-'],
    ]) {
      const metric = el('div')
      metric.append(el('span', '', label), el('strong', '', value))
      if (value === '-')
        metric.title =
          label === 'Liquidity' ? 'USD liquidity is unavailable from this pool.' : 'Unavailable from Montra'
      stats.append(metric)
    }
    data.append(
      row(status === 'live' ? 'Contract' : 'Recorded data', copy(t.address, 'token address')),
      stats,
    )
    const modes = el('div', 'mx-links')
    if (points.length >= 2 || candles.length >= 2) {
      const daily = candles.length >= 2 && (useCandles || points.length < 2)
      for (const [label, mode] of [
        ['Recent trades', false],
        ['24h candles', true],
      ] as const) {
        const toggle = button('mx-mode', label, () => {
          useCandles = mode
          draw()
        })
        toggle.disabled = (mode ? candles : points).length < 2
        toggle.setAttribute('aria-pressed', String(mode === daily))
        modes.append(toggle)
      }
      data.append(
        modes,
        daily
          ? chart(candles)
          : chart(points, (i) => {
              onHighlight(points[i])
              detail(points[i])
            }),
      )
      data.append(
        el(
          'p',
          'mx-note',
          daily ? 'USD estimates use hourly quote rates.' : 'USD estimates use available quote rates.',
        ),
      )
    } else data.append(chart(points))
    const links = el('div', 'mx-links')
    for (const l of t.links ?? []) {
      const url = external(l.url)
      if (url) links.append(link(url.href, l.label))
    }
    data.append(
      links,
      trade(t),
      button('mx-action mx-mobile', 'View activity', () => fold.click()),
    )
    panel.append(data)
    panel.scrollTop = panelScroll
    data.scrollTop = lastScroll
  }
  function choose(t: Token, push = true) {
    clear()
    if (push) route(t)
    selected = t
    panel.replaceChildren()
    document.body.classList.add('exploring')
    document.title = t.symbol + ' · Montra Live Earth'
    panel.hidden = false
    panel.style.setProperty(
      '--mx-tone',
      'hsl(' + (24 + (parseInt(t.address.slice(-4), 16) % 23)) + ' 76% 73%)',
    )
    lastRender = ''
    draw()
    onSelect(t)
    const ticket = request
    const refresh = () => {
      if (document.hidden || ticket !== request) return
      void getToken(t.address)
        .then((next) => {
          if (ticket !== request || !next) return
          detailToken = next
          draw()
        })
        .catch(() => {})
      void getCandles(t.address)
        .then((next) => {
          if (ticket !== request) return
          candles = next
            .filter((p) => Number.isFinite(p.time) && Number.isFinite(p.price) && p.price > 0)
            .sort((a, b) => a.time - b.time)
          draw()
        })
        .catch(() => {})
    }
    refresh()
    interval = window.setInterval(refresh, 60000)
  }
  function renderResults() {
    const q = input.value.trim().toLowerCase().replace(/^\$/, '')
    const candidates = new Map(catalog)
    for (const t of remote) candidates.set(t.address.toLowerCase(), t)
    const matches = [...candidates.values()]
      .filter((t) => [t.symbol, t.address, t.name].some((v) => v.toLowerCase().includes(q)))
      .sort(
        (a, b) =>
          Number(b.symbol.toLowerCase() === q) - Number(a.symbol.toLowerCase() === q) ||
          (b.volume ?? 0) - (a.volume ?? 0),
      )
    const caption = q
      ? loading
        ? 'Searching Montra…'
        : failed
          ? 'Search offline · available tokens'
          : matches.length
            ? 'Matching tokens'
            : 'No matching token'
      : 'Montra tokens'
    results.replaceChildren(el('div', 'mx-caption', caption))
    for (const t of matches.slice(0, 100)) {
      const b = button('mx-result', 'Explore ' + t.symbol + ' ' + t.name, () => choose(t))
      b.replaceChildren(identity(t), el('span', '', short(t.address)))
      b.title = t.address
      results.append(b)
    }
    if (!q && !matches.length)
      results.append(
        el(
          'div',
          'empty',
          status === 'connecting'
            ? 'Connecting to Montra…'
            : 'Token list unavailable. Try searching by name.',
        ),
      )
  }
  input.oninput = () => {
    const q = input.value.trim().replace(/^\$/, '')
    const ticket = ++query
    clearTimeout(timer)
    loading = !!q
    failed = false
    remote = []
    renderResults()
    results.scrollTop = 0
    if (q)
      timer = window.setTimeout(async () => {
        try {
          const list = address.test(q) ? [await getToken(q.toLowerCase())] : await searchTokens(q)
          if (ticket === query) remote = list.filter((t): t is Token => !!t)
        } catch {
          if (ticket === query) failed = true
        }
        if (ticket === query) {
          loading = false
          renderResults()
        }
      }, 230)
  }
  picker.onkeydown = (e) => {
    const buttons = [...results.querySelectorAll('button')]
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Enter' && document.activeElement === input) buttons[0]?.click()
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = e.key === 'ArrowDown' ? Math.min(buttons.length - 1, index + 1) : index - 1
      ;(buttons[next] ?? input).focus()
    }
  }
  function search() {
    query++
    loading = failed = false
    remote = []
    input.value = ''
    renderResults()
    picker.showModal()
    input.focus()
    results.scrollTop = 0
  }
  async function restore() {
    clear()
    const id = new URL(location.href).searchParams.get('token')?.toLowerCase()
    if (!id || !address.test(id)) {
      onSelect(null)
      return
    }
    const local = catalog.get(id)
    if (local) {
      choose(local, false)
      return
    }
    const ticket = request
    pending = id
    onSelect(null)
    const t = await getToken(id).catch(() => undefined)
    if (ticket !== request) return
    if (t) {
      pending = ''
      choose(t, false)
    } else if (!document.querySelector('dialog[open]')) {
      search()
      input.value = id
      renderResults()
      results.replaceChildren(el('div', 'empty', 'Token unavailable. Try another address or search by name.'))
    }
  }
  window.addEventListener('popstate', restore)
  if (new URL(location.href).searchParams.has('token')) queueMicrotask(restore)
  function update(list: Activity[], tokens: Token[], state: string) {
    events = list
    status = state
    catalog = new Map(tokens.map((t) => [t.address.toLowerCase(), t]))
    for (const e of list) {
      const id = e.token.address.toLowerCase()
      if (!catalog.has(id)) catalog.set(id, e.token)
    }
    if (
      pending &&
      catalog.has(pending) &&
      new URL(location.href).searchParams.get('token')?.toLowerCase() === pending
    ) {
      const t = catalog.get(pending)!
      pending = ''
      choose(t, false)
      return
    }
    if (picker.open && !input.value && document.activeElement === input) renderResults()
    if (selected) {
      const current = catalog.get(selected.address.toLowerCase())
      if (current) selected = { ...selected, ...current }
      draw()
    }
  }
  return { update, detail, reset, search }
}

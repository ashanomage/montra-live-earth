import '@fontsource-variable/inter/index.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './style.css'
import {
  createIcons,
  createElement,
  Search,
  ArrowUpRight,
  Activity as Wave,
  SlidersHorizontal,
  History,
  ChevronRight,
  X,
  Plus,
  Minus,
  Scan,
  Clapperboard,
  Maximize,
  Users,
  Info,
  Pause,
  Play,
  Orbit,
  Volume2,
  VolumeX,
  Minimize,
} from 'lucide'
import type { Activity, Token } from './types'
import { connect, getTrades, getStats } from './data'
import { viewer } from './view'
import { createExplore } from './explore'
import { level } from './effects'
createIcons({
  icons: {
    Search,
    ArrowUpRight,
    Activity: Wave,
    SlidersHorizontal,
    History,
    ChevronRight,
    X,
    Plus,
    Minus,
    Scan,
    Clapperboard,
    Maximize,
    Users,
    Info,
  },
})
const $ = (id: string) => document.getElementById(id) as HTMLButtonElement
const text = (s: string, tag = 'span') => {
  const el = document.createElement(tag)
  el.textContent = s
  return el
}
const icon = (id: string, i: typeof Play, title: string) => {
  const svg = createElement(i)
  svg.classList.add('lucide')
  $(id).replaceChildren(svg)
  $(id).title = title
  $(id).setAttribute('aria-label', title)
}
const num = (n: number, d = 2) => n.toLocaleString('en-US', { maximumFractionDigits: d })
function amount(e: Activity) {
  if (e.usd != null && e.usd > 0)
    return e.usd < 0.01
      ? '<$0.01'
      : '$' + e.usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const v = e.hype ?? e.amount
  return v != null
    ? (v < 0.0001 ? '<0.0001' : num(v, 4)) + ' ' + (e.hype != null ? 'HYPE' : (e.quote ?? ''))
    : e.kind === 'launch'
      ? 'New token'
      : e.kind === 'milestone'
        ? 'Milestone'
        : e.kind === 'liquidity'
          ? 'Liquidity'
          : '-'
}
function avatar(t: Token) {
  const a = text(t.symbol.slice(0, 1), 'i')
  a.className = 'avatar'
  if (t.image && /^https:\/\//.test(t.image)) {
    const img = new Image()
    img.alt = ''
    img.referrerPolicy = 'no-referrer'
    img.onload = () => a.replaceChildren(img)
    img.src = t.image
  }
  return a
}
function tag(a: Activity) {
  const b = document.createElement('button')
  b.className = 'tag ' + level(a)
  b.title = a.kind + ' · ' + a.token.symbol + ' · ' + new Date(a.time).toUTCString()
  const title = text(a.token.symbol)
  const value = text(a.kind === 'launch' ? a.token.name : amount(a), 'strong')
  b.append(avatar(a.token), title, value)
  if (level(a) === 'whale' || a.kind === 'launch')
    b.insertBefore(text(a.kind === 'launch' ? 'Launch' : 'Whale', 'small'), title)
  b.onclick = () => explore.detail(a)
  return b
}
let list: Activity[] = [],
  tokens: Token[] = [],
  history: Activity[] = [],
  events: Activity[] = [],
  shown: Activity[] = []
let status = 'connecting',
  selected: Token | null = null,
  wallet: string | null = null,
  filter = 'All activity',
  paused = false,
  ready = false,
  busy = false,
  historyError = false
let opening = true
const view = viewer(tag, () => {
  ready = true
  if (!opening) redraw()
})
const explore = createExplore(
  (t) => {
    wallet = null
    selected = t
    select()
  },
  (e) => {
    view.clear()
    view.emit(e)
  },
  (w) => {
    selected = null
    wallet = w
    select()
  },
)
let request = 0
async function select() {
  const id = ++request
  history = []
  historyError = false
  stop()
  filter = 'All activity'
  pause(false)
  view.focus(!!selected || !!wallet, !!wallet)
  $('following').hidden = !wallet
  $('following').textContent = wallet
    ? 'Following ' + wallet.slice(0, 6) + '…' + wallet.slice(-4) + '   ×'
    : ''
  busy = !!(wallet || selected)
  merge()
  redraw()
  if (!busy) return
  try {
    const past = await getTrades(wallet ? { wallet } : { token: selected!.address })
    if (id === request) history = past
  } catch {
    if (id === request) {
      historyError = true
      setTimeout(() => {
        if (id === request && !history.length && (wallet || selected)) select()
      }, 4000)
    }
  }
  if (id === request) {
    busy = false
    merge()
    redraw()
  }
}
$('following').onclick = () => {
  wallet = null
  select()
}
function matches(e: Activity) {
  if (selected && e.token.address.toLowerCase() !== selected.address.toLowerCase()) return false
  if (wallet && e.wallet?.toLowerCase() !== wallet.toLowerCase()) return false
  return (
    filter === 'All activity' ||
    (filter === 'Large trades' && ['large', 'whale'].includes(level(e))) ||
    filter.toLowerCase().startsWith(e.kind)
  )
}
function age(ms: number) {
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000))
  return s < 3
    ? 'now'
    : s < 60
      ? s + 's ago'
      : s < 3600
        ? Math.floor(s / 60) + 'm ago'
        : s < 86400
          ? Math.floor(s / 3600) + 'h ago'
          : Math.floor(s / 86400) + 'd ago'
}
function clock() {
  document.querySelector('time')!.textContent = new Date().toISOString().slice(11, 19) + ' UTC'
  document
    .querySelectorAll<HTMLElement>('[data-time]')
    .forEach((el) => (el.textContent = age(Number(el.dataset.time))))
}
clock()
setInterval(clock, 1000)
function render() {
  const root = $('rows'),
    keep = new Set<Node>()
  for (const [i, e] of shown.slice(0, 5).entries()) {
    let b = [...root.children].find((n) => (n as HTMLElement).dataset.id === e.id) as
      HTMLButtonElement | undefined
    if (b && b.dataset.amount !== amount(e)) {
      b.remove()
      b = undefined
    }
    if (!b) {
      b = document.createElement('button')
      b.className = 'row'
      b.dataset.id = e.id
      b.dataset.amount = amount(e)
      b.title = new Date(e.time).toUTCString()
      const name = text(e.token.symbol),
        side = text(e.kind[0].toUpperCase() + e.kind.slice(1), 'small')
      side.className = e.kind
      name.append(side)
      const value = text(amount(e)),
        stamp = text(age(e.time), 'small')
      stamp.dataset.time = String(e.time)
      value.append(stamp)
      b.append(avatar(e.token), name, value)
      b.onclick = () => {
        const current = shown.find((x) => x.id === e.id) ?? e
        view.clear()
        view.emit(current)
        explore.detail(current)
      }
    }
    keep.add(b)
    if (root.children[i] !== b) root.insertBefore(b, root.children[i] || null)
  }
  ;[...root.children].forEach((n) => {
    if (!keep.has(n)) n.remove()
  })
  if (!keep.size) {
    const p = text(
      busy
        ? 'Loading history…'
        : historyError
          ? 'History unavailable. Waiting for live events.'
          : status === 'connecting'
            ? 'Connecting to Montra…'
            : status !== 'live'
              ? 'Feed unavailable. Reconnecting…'
              : 'No matching activity yet.',
      'div',
    )
    p.className = 'empty'
    root.append(p)
  }
  $('history').disabled = events.length < 2
  $('fold').textContent = replay
    ? 'Replay'
    : paused
      ? 'Paused'
      : status === 'live'
        ? 'Live activity'
        : status === 'connecting'
          ? 'Recent activity'
          : 'Recorded activity'
  $('filters').classList.toggle('active', filter !== 'All activity')
}
function redraw() {
  view.clear()
  if (!paused && !replay) shown = events
  render()
  if (!ready) return
  shown
    .slice(0, innerWidth <= 760 ? 5 : 7)
    .reverse()
    .forEach((e, i, arr) => view.emit(e, (arr.length - i - 1) * 0.76))
}
function merge() {
  const indexed = new Set(list.flatMap((e) => (e.tradeId == null ? [] : [e.tradeId])))
  const extra = history.filter((e) => e.tradeId == null || !indexed.has(e.tradeId))
  const all = [...new Map([...extra, ...list].map((e) => [e.id, e])).values()].sort((a, b) => b.time - a.time)
  events = all.filter(matches)
  explore.update(all, tokens, status)
  if (!paused && !replay) {
    shown = events
    render()
  }
}
let replay = false,
  playing = false,
  tape: Activity[] = [],
  cursor = 0,
  rate = 1
const seek = $('seek') as unknown as HTMLInputElement
function play(on: boolean) {
  playing = on
  icon('play', on ? Pause : Play, on ? 'Pause replay' : 'Play')
}
function stop() {
  replay = false
  play(false)
  $('playback').hidden = true
  document.body.classList.remove('replay')
  $('history').hidden = false
  $('pause').hidden = false
}
function at(t: number, jump = false) {
  const prev = cursor
  cursor = t
  seek.value = String(t)
  $('stamp').textContent = new Date(t).toISOString().slice(5, 19).replace('T', ' ') + ' UTC'
  shown = tape.filter((e) => e.time <= cursor)
  if (jump) redraw()
  else {
    const batch = shown.filter((e) => e.time > prev)
    if (batch.length) {
      batch.reverse().forEach((e) => view.emit(e))
      render()
    }
  }
  if (cursor >= +seek.max) play(false)
}
$('history').onclick = () => {
  if (events.length < 2) return
  pause(false)
  replay = true
  tape = events.slice()
  $('playback').hidden = false
  document.body.classList.add('replay')
  $('history').hidden = true
  $('pause').hidden = true
  seek.min = String(tape.at(-1)!.time)
  seek.max = String(tape[0].time)
  play(true)
  at(+seek.min, true)
}
seek.oninput = () => at(+seek.value, true)
$('end').onclick = () => {
  stop()
  redraw()
}
$('play').onclick = () => {
  if (cursor >= +seek.max) at(+seek.min, true)
  play(!playing)
}
$('speed').onclick = () => {
  rate = rate === 64 ? 1 : rate * 4
  $('speed').textContent = rate + '×'
}
setInterval(() => {
  if (playing && !document.hidden) at(Math.min(+seek.max, cursor + rate * 100))
}, 100)
function pause(on: boolean) {
  paused = on
  icon('pause', on ? Play : Pause, on ? 'Resume stream' : 'Pause stream')
  $('pause').classList.toggle('active', on)
  if (!paused) redraw()
  else render()
}
pause(false)
$('pause').onclick = () => pause(!paused)
$('fold').onclick = () => {
  const closed = $('stream').classList.toggle('folded')
  $('fold').setAttribute('aria-expanded', String(!closed))
}
for (const f of ['All activity', 'Buys', 'Sells', 'Launches', 'Large trades', 'Liquidity', 'Milestones']) {
  const b = text(f, 'button')
  $('menu').append(b)
  b.onclick = () => {
    stop()
    filter = f
    merge()
    pause(false)
  }
}
$('filters').onclick = () => {
  for (const b of $('menu').children) b.classList.toggle('active', b.textContent === filter)
  $('menu').hidden = !$('menu').hidden
}
document.addEventListener('click', (e) => {
  if (!$('filters').contains(e.target as Node)) $('menu').hidden = true
})
$('search').onclick = () => explore.search()
$('home').onclick = () => {
  explore.reset()
  view.reset()
  wallet = null
  selected = null
  select()
}
$('reset').onclick = () => view.reset()
$('plus').onclick = () => view.change(1.2)
$('minus').onclick = () => view.change(1 / 1.2)
function spin(on: boolean) {
  icon('rotate', Orbit, on ? 'Pause Earth rotation' : 'Rotate Earth')
  $('rotate').classList.toggle('active', on)
}
spin(true)
$('rotate').onclick = () => spin(view.rotate())
let quiet = 0,
  cinema = false,
  ownFull = false
function wake() {
  document.body.classList.remove('quiet')
  clearTimeout(quiet)
  if (cinema) quiet = window.setTimeout(() => document.body.classList.add('quiet'), 3200)
}
function cinematic(on: boolean) {
  cinema = on
  document.body.classList.toggle('cinema', on)
  wake()
  view.cinema(on)
  $('cinema').querySelector('span')!.textContent = on ? 'Exit cinema' : 'Cinematic'
  if (on && document.fullscreenEnabled && !document.fullscreenElement) {
    ownFull = true
    document.documentElement.requestFullscreen().catch(() => (ownFull = false))
  }
  if (!on && ownFull && document.fullscreenElement) document.exitFullscreen().catch(() => {})
}
$('cinema').onclick = () => cinematic(!cinema)
window.addEventListener('pointermove', wake)
window.addEventListener('pointerdown', wake)
$('fullscreen').onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen().catch(() => cinematic(true))
if (!document.fullscreenEnabled) $('fullscreen').hidden = true
document.onfullscreenchange = () => {
  icon(
    'fullscreen',
    document.fullscreenElement ? Minimize : Maximize,
    document.fullscreenElement ? 'Exit full screen' : 'Full screen',
  )
  if (!document.fullscreenElement) {
    ownFull = false
    if (cinema) cinematic(false)
  }
}
document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return
  if (e.key === 'Escape') {
    if (cinema) cinematic(false)
    else if (replay) $('end').click()
    $('menu').hidden = true
  }
  if (e.key === '/') {
    e.preventDefault()
    explore.search()
  }
})
let audio: AudioContext | undefined
icon('sound', VolumeX, 'Enable ambient sound')
$('sound').onclick = () => {
  if (audio) {
    audio.close()
    audio = undefined
    icon('sound', VolumeX, 'Enable ambient sound')
    return
  }
  const ctx = (audio = new AudioContext())
  for (const [i, f] of [73.42, 110, 146.83, 220.2, 293.66].entries()) {
    const osc = ctx.createOscillator(),
      amp = ctx.createGain(),
      lfo = ctx.createOscillator(),
      depth = ctx.createGain()
    lfo.frequency.value = 0.033 + i * 0.012
    depth.gain.value = 0.009
    lfo.connect(depth).connect(amp.gain)
    osc.frequency.value = f
    amp.gain.value = 0
    amp.gain.linearRampToValueAtTime(0.026 - i * 0.004, ctx.currentTime + 2)
    osc.connect(amp).connect(ctx.destination)
    osc.start()
    lfo.start()
  }
  icon('sound', Volume2, 'Mute')
}
const dialog = document.querySelector<HTMLDialogElement>('#info')!
$('close').onclick = () => dialog.close()
dialog.onclick = (e) => {
  if (e.target === dialog && !dialog.matches(':hover')) dialog.close()
}
let id: string | undefined
async function presence(method = 'GET') {
  $('consent').disabled = true
  try {
    const r = await fetch('/api/presence', {
      method,
      headers: { 'content-type': 'application/json' },
      body: method !== 'GET' ? JSON.stringify({ id }) : undefined,
    })
    if (!r.ok) throw Error()
    const { countries, total } = await r.json()
    $('countries').textContent = total
      ? countries
          .map(
            (x: { country: string; count: number }) =>
              new Intl.DisplayNames('en', { type: 'region' }).of(x.country) + ' · ' + x.count,
          )
          .join('   /   ')
      : 'No visitors sharing right now.'
  } catch {
    $('countries').textContent = 'Country counts unavailable on this connection.'
    if (method === 'POST') id = undefined
  } finally {
    if (method === 'DELETE') id = undefined
    $('consent').textContent = id ? 'Stop sharing' : 'Share my country'
    $('consent').disabled = false
  }
}
$('consent').onclick = () => {
  if (id) presence('DELETE')
  else {
    id = crypto.randomUUID()
    presence('POST')
  }
}
setInterval(() => {
  if (id && !document.hidden) presence('POST')
}, 45000)
$('about').onclick = $('network').onclick = () => {
  $('story').hidden = false
  $('people').hidden = true
  dialog.showModal()
}
$('visitors').onclick = () => {
  $('story').hidden = true
  $('people').hidden = false
  dialog.showModal()
  presence()
}
let statsRetry: ReturnType<typeof setTimeout> | undefined
async function stats() {
  try {
    const { volume, swaps } = await getStats()
    $('vol').textContent = '$' + num(volume, 0)
    $('count').textContent = num(swaps, 0)
    clearTimeout(statsRetry)
  } catch {
    $('vol').textContent = $('count').textContent = '-'
    clearTimeout(statsRetry)
    statsRetry = setTimeout(stats, 4000)
  }
}
stats()
setInterval(stats, 60000)
const cutoff = Date.now() - 15000
function reveal() {
  if (!opening) return
  opening = false
  if (!paused && !replay) redraw()
}
setTimeout(reveal, 5800)
connect((incoming, catalog, state) => {
  const prev = new Set(list.map((e) => e.id))
  status = state
  tokens = catalog
  $('network').className = status
  $('network').querySelector('span')!.textContent =
    status === 'live'
      ? 'Elysium live'
      : status === 'connecting'
        ? 'Connecting'
        : status === 'offline'
          ? 'Offline'
          : 'Reconnecting'
  $('health').textContent =
    status === 'live'
      ? 'Receiving Montra activity on Elysium. The opening animation includes recent records.'
      : 'Live feed ' + status + '. Any displayed records are historical.'
  list = incoming
  merge()
  if (opening) {
    if (list.filter((e) => e.kind === 'buy' || e.kind === 'sell').length >= 7) reveal()
  } else if (!paused && !replay && ready) {
    if (!prev.size && list.length) {
      redraw()
      return
    }
    const fresh = events.filter(
      (e) => !prev.has(e.id) && e.time >= cutoff && !history.some((h) => h.id === e.id),
    )
    fresh.reverse().forEach((e) => view.emit(e))
  }
})

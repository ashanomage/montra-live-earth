import { defineConfig } from 'vite'
import { existsSync, readFileSync } from 'node:fs'

// Inline the latest MONTRA trades so the feed has real rows on the first frame.
function inlineSeed() {
  return {
    name: 'inline-seed',
    apply: 'build',
    transformIndexHtml(html) {
      const file = new URL('./seed.json', import.meta.url)
      if (!existsSync(file)) return html
      const seed = readFileSync(file, 'utf8').replace(/</g, '\\u003c')
      const data = JSON.parse(readFileSync(file, 'utf8'))
      const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
      const quote = data.card?.quote ?? {}
      const symbol = esc(data.card?.symbol ?? '')
      const rows = (data.trades ?? [])
        .slice(0, 5)
        .map((t) => {
          const usd = (Number(t.quoteAmount) / 10 ** (quote.decimals ?? 18)) * (quote.usd ?? 0)
          const side = t.isBuy ? 'buy' : 'sell'
          return `<button class="row" data-placeholder="1" data-id="${t.id}"><i class="avatar">${esc(symbol[0] ?? '')}</i><span>${symbol}<small class="${side}">${t.isBuy ? 'Buy' : 'Sell'}</small></span><span>$${usd.toFixed(2)}<small data-time="${t.t}">now</small></span></button>`
        })
        .join('')
      const withRows = rows ? html.replace('<div id="rows"></div>', `<div id="rows">${rows}</div>`) : html
      return withRows.replace('</head>', `<script id="seed" type="application/json">${seed}</script></head>`)
    },
  }
}

export default defineConfig({
  plugins: [inlineSeed()],
  server: {
    proxy: {
      '/api/stream': {
        target: 'https://api.montramarkets.xyz',
        changeOrigin: true,
        rewrite: () => '/api/stream',
        configure(proxy) {
          proxy.on('proxyReq', (req) => {
            if (!req.hasHeader('last-event-id')) req.setHeader('Last-Event-ID', '1')
          })
        },
      },
    },
  },
  build: { outDir: 'dist/client', chunkSizeWarningLimit: 850 },
})

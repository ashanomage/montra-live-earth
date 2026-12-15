import { defineConfig } from 'vite'
import { existsSync, readFileSync } from 'node:fs'

// Keep the first paint for the poster, then load the app module.
function deferApp() {
  return {
    name: 'defer-app',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html) {
      const match = html.match(/<script type="module" crossorigin src="([^"]+)"><\/script>/)
      if (!match) return html
      const loader = `<script>(function(){var s=${JSON.stringify(match[1])};function b(){import(s).catch(function(e){console.error(e)})}function q(){requestAnimationFrame(function(){requestAnimationFrame(b)})}if(document.readyState==='loading')addEventListener('DOMContentLoaded',q);else q()})();</script>`
      return html.replace(match[0], '').replace('</body>', loader + '</body>')
    },
  }
}

// Inline the latest MONTRA trades so the feed has rows on the first frame.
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
      const htmlWithRows = rows ? html.replace('<div id="rows"></div>', `<div id="rows">${rows}</div>`) : html
      return htmlWithRows.replace('</head>', `<script id="seed" type="application/json">${seed}</script></head>`)
    },
  }
}

export default defineConfig({
  plugins: [deferApp(), inlineSeed()],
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

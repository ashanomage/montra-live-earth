import { defineConfig } from 'vite'

export default defineConfig({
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

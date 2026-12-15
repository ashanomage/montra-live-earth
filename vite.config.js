import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    proxy: {
      '/api/stream': {
        target: 'https://api.montramarkets.xyz',
        changeOrigin: true,
        rewrite: () => '/api/stream',
      },
    },
  },
  build: { outDir: 'dist/client', chunkSizeWarningLimit: 850 },
})

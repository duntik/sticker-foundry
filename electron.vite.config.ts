import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    build: {
      // mcp.js is the server AI agents start; it runs on its own, outside the app's process
      rollupOptions: {
        input: { index: resolve('src/main/index.ts'), mcp: resolve('src/main/mcp.ts') }
      }
    }
  },
  preload: {},
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react()]
  }
})

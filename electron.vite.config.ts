import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  // Electron's unpatched fs: deleting an old version must see app.asar as a plain file.
  main: { build: { rolldownOptions: { external: ['original-fs'] } } },
  preload: {},
  renderer: { plugins: [react()] },
})

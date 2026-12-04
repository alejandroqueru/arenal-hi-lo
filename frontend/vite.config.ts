import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// `base` relativo para que funcione en GitHub Pages (/arenal-hi-lo/).
export default defineConfig({
  base: './',
  plugins: [react()],
})

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `npm run dev` reads VITE_API_BASE_URL / VITE_AI_BASE_URL from ../.env (KnotResearchFull/.env),
// the one file that switches between local and deployed services. Builds never read it, so a
// production build always uses the deployed URLs in services/api.ts and services/research.ts
// (or VITE_* variables set on Netlify).
export default defineConfig(({ command }) => ({
  plugins: [react()],
  envDir: command === 'serve' ? '..' : false,
}))

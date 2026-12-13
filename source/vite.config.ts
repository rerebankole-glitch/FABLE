import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { createReadStream, existsSync, statSync } from 'fs';

// The deployed game keeps its soundtrack in ../game/music, outside this Vite root. Serve those
// files in dev so `npm run dev` hears the same tracks as the published page (production copies them
// into site-dist/game/music). Only mp3 requests are intercepted; manifest.json comes from public/.
const devMusic = {
  name: 'fable-dev-music',
  apply: 'serve' as const,
  configureServer(server: { middlewares: { use: (route: string, fn: (req: { url?: string }, res: any, next: () => void) => void) => void } }) {
    const dir = path.resolve(__dirname, '../game/music');
    server.middlewares.use('/music', (req, res, next) => {
      const name = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\//, '');
      const file = path.resolve(dir, name);
      if (!name.toLowerCase().endsWith('.mp3') || !file.startsWith(dir + path.sep) || !existsSync(file)) return next();
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', String(statSync(file).size));
      createReadStream(file).pipe(res);
    });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), devMusic],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  // relative base: the bundle deploys to GitHub Pages under /FABLE/ and to the repo root alike
  base: './',
  // classic (IIFE) worker: module workers from blob: URLs are refused when the build is opened via file://
  worker: { format: 'iife' },
  // split build: index.html + cached ./assets/*.js/css/woff2 (the old single-file build re-downloaded
  // ~1.3 MB on every deploy; now the browser caches each asset between releases)
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, cssCodeSplit: false },
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true },
});

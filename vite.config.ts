import { defineConfig, type ViteDevServer, type PreviewServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import relay from './api/relay'

// https://vite.dev/config/
export default defineConfig(async () => {
  const plugins = [react(), tailwindcss()]
  try {
    // @ts-expect-error The preview host supplies this optional JS plugin.
    const m = await import('./.vite-source-tags.js')
    plugins.push(m.sourceTags())
  } catch {
    /* Standalone builds run without the preview picker. */
  }

  return {
    plugins: [
      ...plugins,
      {
        name: 'flex-public-media',
        configureServer(server: ViteDevServer) {
          server.middlewares.use('/api/relay', relay)
        },
        configurePreviewServer(server: PreviewServer) {
          server.middlewares.use('/api/relay', relay)
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks: { react: ['react', 'react-dom', 'react-router-dom'], motion: ['framer-motion'] },
        },
      },
    },
  }
})

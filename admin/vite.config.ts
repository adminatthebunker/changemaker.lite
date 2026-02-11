import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: 'http://changemaker-v2-api:4000',
        changeOrigin: true,
      },
      '/mkdocs-proxy': {
        target: 'http://mkdocs-changemaker:8000',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/mkdocs-proxy/, ''),
        ws: true,
      },
    },
  },
});

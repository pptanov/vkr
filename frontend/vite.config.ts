import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  server: {
    proxy: {
      '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true },
      '/media': { target: 'http://127.0.0.1:8000', changeOrigin: true },
    },
  },
  plugins: [
    // Плагины React и Tailwind оба нужны для Make, даже если Tailwind
    // сейчас активно не используется - не удалять.
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      // Алиас @ указывает на каталог src
      '@': path.resolve(__dirname, './src'),
    },
  },

  // Типы файлов для raw-импорта. Никогда не добавляй сюда .css, .tsx или .ts.
  assetsInclude: ['**/*.svg', '**/*.csv'],

  build: {
    // Разносим тяжёлые либы по отдельным чанкам - кешируется при апдейтах
    // и не блокирует первичный рендер пейджей.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('react-router')) return 'router';
          if (id.includes('lucide-react')) return 'icons';
          if (id.includes('overlayscrollbars')) return 'scrollbars';
          if (id.includes('axios')) return 'axios';
          if (id.includes('@fontsource')) return 'fonts';
          if (
            id.includes('react/') ||
            id.includes('react-dom') ||
            id.includes('scheduler')
          ) return 'react';
          return 'vendor';
        },
      },
    },
    // Чуть ужмём чанки минификатором (esbuild по умолчанию).
    cssCodeSplit: true,
  },
})

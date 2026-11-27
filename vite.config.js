import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    https: false, // Vercel/Netlify/GitHub Pages automatically provide HTTPS
    host: true
  },
  build: {
    target: 'esnext'
  }
});

import { defineConfig } from 'vite';

export default defineConfig({
  base: '/w21224/',
  server: {
    host: true,
    port: 5173
  },
  preview: {
    host: true,
    port: 4173
  }
});

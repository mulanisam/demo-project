// Preview build: one self-contained page (sample data answered in the browser, see src/preview/mock.js).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()], base: './',
  define: { 'import.meta.env.VITE_PREVIEW': JSON.stringify('1') },
  build: { outDir: 'dist-preview', cssCodeSplit: false, assetsInlineLimit: 1e8, modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } } },
});

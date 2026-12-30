import { defineConfig } from 'vitest/config'

/**
 * Paket rilis hanya boleh memuat berkasnya sendiri. wasm-unsafe-eval dibutuhkan Rapier,
 * dan gaya inline dipakai HUD. Tidak dipasang pada dev server karena HMR memakai skrip inline.
 */
const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; base-uri 'none'; form-action 'none'"

export default defineConfig({
  base: './',
  plugins: [{
    name: 'csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
      { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
    ],
  }],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 5200, // Rapier memuat WASM inline sebagai base64
  },
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30_000 },
})

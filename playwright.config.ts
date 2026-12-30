import { defineConfig } from '@playwright/test'

const serve = (dir: string, port: number) => ({
  command: `npx vite preview --outDir ${dir} --host 127.0.0.1 --port ${port} --strictPort --bypass-lock`, // dua server preview memang disengaja
  url: `http://127.0.0.1:${port}`,
  reuseExistingServer: false,
})

/** dist-test memuat kait baca-saja untuk uji, dist adalah paket produksi. */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 150_000,
  workers: 3,
  fullyParallel: true,
  use: {
    baseURL: 'http://127.0.0.1:4319',
    screenshot: 'only-on-failure',
    channel: 'chromium',
    launchOptions: { args: ['--ignore-gpu-blocklist', '--enable-gpu'] },
  },
  webServer: [serve('dist-test', 4319), serve('dist', 4320)],
})

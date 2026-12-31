import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import { inject } from '@vercel/analytics'
import { tips } from './ui/tips'

// Statistik kunjungan anonim, hanya di situs yang diterbitkan. Skripnya dari origin sendiri, sehingga CSP tetap 'self'.
if (import.meta.env.PROD && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  inject({ mode: 'production' })
}

/** Kode permainan dimuat terpisah, sehingga layar muat dan kiatnya sudah hidup selama unduhan besar berjalan. */
const STAGES = ['Loading game', 'Starting physics', 'Building world', 'Ready']
const STAGE_META = [
  '01 / 04 · Wi-Fi 2.4 GHz',
  '02 / 04 · SiK 433 MHz',
  '03 / 04 · Basecamp Link',
  '04 / 04 · Tap or press any key',
]
/** Lama minimum tiap tahap terlihat, selaras dengan siklus komet sinyal agar peralihan mulus */
const STAGE_MS = 820
const TIP_MS = 5200

const boot = document.getElementById('boot')!
const stage = boot.querySelector<HTMLElement>('.stage')!
const meta = boot.querySelector<HTMLElement>('.meta')
const words = boot.querySelector<HTMLElement>('.words')!

let next = Math.floor(Math.random() * tips.length)
function tell(): void {
  const [term, text] = tips[next]!
  // Langkah 4 tidak membagi 15, sehingga setiap kiat muncul sekali sebelum berulang.
  next = (next + 4) % tips.length
  const name = document.createElement('strong')
  name.lang = 'en'
  name.textContent = term
  words.replaceChildren(name, text)
  delete words.dataset.swap
}
tell()
const cycle = setInterval(() => { words.dataset.swap = ''; setTimeout(tell, 300) }, TIP_MS)

let done = 0
let shown = 0
let skip = false
let since = performance.now()
let raf = 0

function advance(now: number): void {
  if (shown === 3) {
    if (!skip && now - since < STAGE_MS) {
      raf = requestAnimationFrame(advance)
      return
    }
    clearInterval(cycle)
    removeEventListener('pointerdown', hurry, true)
    removeEventListener('keydown', hurry, true)
    boot.dataset.leaving = ''
    setTimeout(() => boot.remove(), 680)
    return
  }
  if (done > shown && (skip || now - since >= STAGE_MS)) {
    shown = skip ? done : shown + 1
    since = now
    boot.dataset.stage = String(shown)
    stage.textContent = STAGES[shown]!
    if (meta) meta.textContent = STAGE_META[shown]!
  }
  raf = requestAnimationFrame(advance)
}
raf = requestAnimationFrame(advance)

/** Ketukan atau tombol apa pun melewati sisa animasi bila permainan sudah siap. */
function hurry(e: Event): void {
  if (done < 3) return
  e.preventDefault()
  e.stopPropagation()
  skip = true
}
addEventListener('pointerdown', hurry, true)
addEventListener('keydown', hurry, true)

function failed(error: unknown): void {
  console.error(error)
  cancelAnimationFrame(raf)
  clearInterval(cycle)
  boot.dataset.error = ''
  stage.textContent = 'Load failed'
  if (meta) meta.textContent = 'Connection interrupted'
  const again = document.createElement('button')
  again.textContent = 'Reload'
  again.lang = 'en'
  again.addEventListener('click', () => location.reload())
  words.replaceChildren('Permainan gagal dimuat. Periksa koneksi, lalu muat ulang halaman.', document.createElement('br'), again)
}

import('./main').then(({ start }) => start((n) => { done = n })).catch(failed)

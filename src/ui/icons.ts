/** Satu keluarga ikon garis: alas 24 px, garis 2 px, ujung bulat. */
const icon = (body: string, stroke = 2) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

export const icons = {
  pause: icon('<path d="M9 5v14M15 5v14"/>'),
  brake: icon('<rect x="6" y="6" width="12" height="12" rx="3.5"/>'),
  up: icon('<path d="M12 20V5M5.5 11 12 4.5l6.5 6.5"/>'),
  down: icon('<path d="M12 4v15M5.5 13l6.5 6.5 6.5-6.5"/>'),
  loiter: icon('<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20.5 3.5 17.6 6.3l-3-2.6"/>'),
  layers: icon('<path d="m12 4 8.5 4.5L12 13 3.5 8.5z"/><path d="m3.5 13 8.5 4.5 8.5-4.5"/>'),
  chart: icon('<path d="M4 4v16h16"/><path d="m7.5 14 3.5-4 3 2.5 4.5-6"/>'),
  // UGV dan multirotor memakai geometri resmi SANCHAR tanpa perubahan. Asal tercatat di content/assets.json.
  ugv: icon('<rect x="2" y="14.5" width="20" height="5" rx="2.5"/><circle cx="5.8" cy="17" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="17" r="1.1" fill="currentColor" stroke="none"/><circle cx="18.2" cy="17" r="1.1" fill="currentColor" stroke="none"/><path d="M4.2 14.5l2-4.2h11.2l2.4 4.2"/><path d="M8.5 10.3V7.8h5v2.5"/><path d="M16.2 10.3V3.8"/><circle cx="16.2" cy="3.1" r="1.1" fill="currentColor" stroke="none"/>', 1.75),
  multirotor: icon(`<rect x="9.6" y="8.6" width="4.8" height="6.8" rx="1.8"/><path d="M9.9 9.4L5.6 5.6M14.1 9.4L18.4 5.6M9.9 14.6L5.6 18.4M14.1 14.6L18.4 18.4"/>${[[5.6, 5.6], [18.4, 5.6], [5.6, 18.4], [18.4, 18.4]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.1"/><circle cx="${x}" cy="${y}" r="0.85" fill="currentColor" stroke="none"/>`).join('')}`, 1.75),
  // Siluet pejal yang miring. Garis luar tegak dengan titik di hidung terbaca seperti orang pada 18 px.
  fixedwing: icon('<path transform="rotate(45 12 12)" fill="currentColor" d="M12 1.6c1 0 1.5 1.3 1.5 3v3.2l9 2.3v2.3l-9-.5-.5 6 3.2 1.3v1.6L12 20.2l-4.2.6v-1.6L11 17.9l-.5-6-9 .5v-2.3l9-2.3V4.6c0-1.7.5-3 1.5-3z"/>', 1),
  back: icon('<path d="M19 12H5M11 5.5 4.5 12l6.5 6.5"/>'),
  boost: icon('<path d="m5 18 7-6.5 7 6.5M5 11.5 12 5l7 6.5"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  minus: icon('<path d="M5 12h14"/>'),
  frame: icon('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  play: icon('<path d="M7 5v14l12-7z"/>'),
  arrow: icon('<path d="M12 19V6M6.5 11 12 5.5l5.5 5.5"/>'),
  rain: icon('<path d="M7 15a4 4 0 0 1 .4-8 5 5 0 0 1 9.5 1.2A3.5 3.5 0 0 1 17 15"/><path d="m9 17-1 3M13 16l-1 4M17 18l-.7 2"/>'),
  storm: icon('<path d="M7 14a4 4 0 0 1 .4-8 5 5 0 0 1 9.5 1.2A3.5 3.5 0 0 1 17 14"/><path d="m13 11-3 5h4l-2.5 5"/>'),
  lock: icon('<rect x="5.5" y="11" width="13" height="9" rx="1.5"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>'),
  check: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  cross: icon('<path d="M6 6l12 12M18 6 6 18"/>'),
  warn: icon('<path d="M12 4 2.8 20h18.4zM12 10v4M12 17v.010"/>'),
  audio: icon('<path d="M11 5.5 6.5 9H3.5v6h3l4.5 3.5z"/><path d="M15.5 9.2a4.5 4.5 0 0 1 0 5.6"/><path d="M18.3 6.8a8 8 0 0 1 0 10.4"/>'),
  code: icon('<path d="m8.5 8-4 4 4 4M15.5 8l4 4-4 4M13.2 5.5l-2.4 13"/>'),
}

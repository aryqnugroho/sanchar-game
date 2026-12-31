/** Satu keluarga ikon garis: alas 24 px, garis 2 px, ujung bulat. */
const icon = (body: string, stroke = 2) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

export const icons = {
  pause: icon('<path d="M9 5v14M15 5v14"/>'),
  brake: icon('<rect x="6" y="6" width="12" height="12" rx="1.5"/>'),
  up: icon('<path d="M12 20V5M5.5 11 12 4.5l6.5 6.5"/>'),
  down: icon('<path d="M12 4v15M5.5 13l6.5 6.5 6.5-6.5"/>'),
  loiter: icon('<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20.5 3.5 17.6 6.3l-3-2.6"/>'),
  layers: icon('<path d="m12 4 8.5 4.5L12 13 3.5 8.5z"/><path d="m3.5 13 8.5 4.5 8.5-4.5"/>'),
  chart: icon('<path d="M4 4v16h16"/><path d="m7.5 14 3.5-4 3 2.5 4.5-6"/>'),
  // UGV dan multirotor memakai geometri resmi SANCHAR tanpa perubahan. Asal tercatat di content/assets.json.
  ugv: icon('<rect x="2" y="14.5" width="20" height="5" rx="2.5"/><circle cx="5.8" cy="17" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="17" r="1.1" fill="currentColor" stroke="none"/><circle cx="18.2" cy="17" r="1.1" fill="currentColor" stroke="none"/><path d="M4.2 14.5l2-4.2h11.2l2.4 4.2"/><path d="M8.5 10.3V7.8h5v2.5"/><path d="M16.2 10.3V3.8"/><circle cx="16.2" cy="3.1" r="1.1" fill="currentColor" stroke="none"/>', 1.75),
  multirotor: icon(`<rect x="9.6" y="8.6" width="4.8" height="6.8" rx="1.8"/><path d="M9.9 9.4L5.6 5.6M14.1 9.4L18.4 5.6M9.9 14.6L5.6 18.4M14.1 14.6L18.4 18.4"/>${[[5.6, 5.6], [18.4, 5.6], [5.6, 18.4], [18.4, 18.4]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.1"/><circle cx="${x}" cy="${y}" r="0.85" fill="currentColor" stroke="none"/>`).join('')}`, 1.75),
  fixedwing: icon('<path d="M12 3C13.4 3 14 4.6 14 7.8L20.9 9.1C21.6 9.2 22 9.8 22 10.5V11.4C22 12.1 21.5 12.6 20.8 12.6L13.7 12.1L13.2 17.4L16.5 17.9C17.1 18 17.5 18.5 17.5 19.1V19.6C17.5 20.2 17 20.6 16.4 20.6L13 20.2Q12 21.2 11 20.2L7.6 20.6C7 20.6 6.5 20.2 6.5 19.6V19.1C6.5 18.5 6.9 18 7.5 17.9L10.8 17.4L10.3 12.1L3.2 12.6C2.5 12.6 2 12.1 2 11.4V10.5C2 9.8 2.4 9.2 3.1 9.1L10 7.8C10 4.6 10.6 3 12 3Z"/><circle cx="12" cy="7.2" r="0.85" fill="currentColor" stroke="none"/>', 1.75),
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

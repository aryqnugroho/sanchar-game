/** Satu sumber token (DESIGN §2), dipakai material dunia dan CSS custom properties. */
export const tokens = {
  forest: '#7D9067',
  grass: '#B7C08B',
  road: '#CEB68E',
  roof: '#AA7860',
  rubble: '#92978C',
  water: '#597D87',
  carbon: '#0D0E0D',
  panel: '#202823',
  ink: '#F6F5F0',
  muted: '#C6D0C8',
  signal: '#C4F542',
  warning: '#E5B45E',
  loss: '#C96059',
  air: '#EFECE2',
} as const

export function applyTheme(root: HTMLElement): void {
  for (const [name, value] of Object.entries(tokens)) root.style.setProperty(`--${name}`, value)
}

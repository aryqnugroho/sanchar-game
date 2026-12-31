import type { Panel } from './screens'

export type PanelKind = 'map' | 'telemetry'
const PERIOD_MS: Record<PanelKind, number> = { map: 100, telemetry: 250 }

/** Panel peta dan telemetri di dalam HUD. Permainan tetap berjalan, sehingga panel tidak pernah merebut fokus. */
export class LivePanel {
  kind: PanelKind | null = null
  readonly el = document.createElement('section')
  private paint: () => void = () => {}
  private dueMs = 0
  private opener: HTMLElement | null = null

  constructor(hud: HTMLElement, private onChange: () => void) {
    this.el.id = 'panel'
    this.el.hidden = true
    hud.append(this.el)
    this.el.addEventListener('click', (e) => {
      const b = (e.target as Element).closest('button')
      if (b?.hasAttribute('data-close')) return this.close()
      // Klik melepas fokus agar Spasi dan Shift tetap milik kendaraan.
      if (e.detail > 0) b?.blur()
    })
  }

  open(kind: PanelKind, panel: Panel): void {
    if (!this.kind) this.opener = document.activeElement as HTMLElement | null
    this.kind = kind
    this.el.dataset.name = kind
    this.el.setAttribute('aria-label', panel.title)
    this.el.innerHTML = panel.html
    this.el.classList.remove('entering')
    this.el.hidden = false
    void this.el.offsetWidth
    this.el.classList.add('entering')
    this.paint = panel.mount(this.el)
    this.onChange()
    this.paint()
  }

  close(): void {
    if (!this.kind) return
    this.kind = null
    this.el.hidden = true
    this.el.innerHTML = ''
    this.onChange()
    // Ringkasan link disembunyikan selama panel terbuka, jadi fokus keyboard dikembalikan ke pemicunya.
    if (!document.activeElement || document.activeElement === document.body) this.opener?.focus({ preventScroll: true })
  }

  update(now: number): void {
    if (!this.kind || now < this.dueMs) return
    this.dueMs = now + PERIOD_MS[this.kind]
    this.paint()
  }
}

import type { Snapshot } from '../core/run'
import { NODE_IDS, type NodeId } from '../core/types'
import type { Overlay, ScreenPoint } from '../rendering/view'
import type { Mission, Point } from '../world/level'
import { VIEW_YAW } from '../rendering/axes'
import { clock, quantity } from './format'
import type { Hint } from './hints'
import { icons } from './icons'
import { drawMinimap } from './map'
import { focusHop, nodeStatus } from './status'
import { HOP_BAND, HOP_NAME, NODE_NAME, UAV_NAME, label } from './strings'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const kbd = (key: string) => `<kbd class="keyboard-only">${key}</kbd>`

/**
 * Rel pengiriman: empat titik (sensor, UGV, UAV, posko) dan tiga ruas.
 * Titik terisi menandai letak laporan terbaru, ruas utuh menandai hubungan yang sedang hidup.
 */
export const railMarkup = `<span class="rail"><i></i><b></b><i></i><b></b><i></i><b></b><i></i></span>`

/** Piringan joystick: empat panah arah yang samar. */
const dial = `<svg class="dial" viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${[0, 90, 180, 270].map((a) => `<path d="m55.5 14.5 4.5-4.5 4.5 4.5" stroke-width="2" transform="rotate(${a} 60 60)"/>`).join('')}</svg>`

const markup = `
<div id="hud" lang="en" hidden>
  <section class="mission" aria-label="${label.objectives}">
    <header>
      <span id="time" class="time" title="${label.simTime}"></span>
      <h2 id="mission-title"></h2>
      <span id="mission-progress" class="progress" hidden></span>
      <button id="fold" aria-controls="tracks extras" aria-expanded="true" aria-label="Collapse objectives" title="Toggle objectives (H)"></button>
    </header>
    <ol id="tracks">${NODE_IDS.map((id) => `<li id="track-${id}"><span class="node">N${id}<i class="won" title="${label.goalDone}" hidden>${icons.check}</i></span><span class="name">${NODE_NAME[id]}</span>${railMarkup}<span class="state"></span><span class="packet" hidden></span></li>`).join('')}</ol>
    <ul id="extras"></ul>
  </section>

  <p id="hint" lang="id" role="status"></p>

  <div class="tools">
    <button id="minimap-button" class="map" aria-label="${label.map}"><canvas id="minimap"></canvas>${kbd('M')}</button>
    <div class="tool-row">
      <button id="overlay" class="tool" aria-label="${label.overlay}">${icons.layers}${kbd('R')}</button>
      <button id="telemetry" class="tool" aria-label="${label.telemetry}">${icons.chart}${kbd('T')}</button>
      <button id="pause" class="tool" aria-label="${label.pause}">${icons.pause}</button>
    </div>
    <p id="overlay-name" hidden></p>
  </div>

  <button id="links" class="links" title="${label.telemetry}">
    ${(['wifi', 'sik', 'base'] as const).map((hop) => `<span id="link-${hop}" class="hop"><i>${HOP_NAME[hop]}<small> ${HOP_BAND[hop]}</small></i><b></b><em></em></span>`).join('\n    ')}
  </button>

  <section class="deck">
    <div class="vehicles" role="group" aria-label="${label.switchVehicle}">
      <button id="pick-ugv">${icons.ugv}<span class="who"><strong>${label.ugv}</strong><em></em></span><span class="energy"></span><i class="bar"><b></b></i></button>
      <button id="pick-uav"><span class="uav-icon"></span><span class="who"><strong>${label.uav}</strong><em></em></span><span class="energy"></span><i class="bar"><b></b></i></button>
    </div>
    <button id="swap-uav" class="swap-uav" aria-label="Switch UAV type" title="Switch Multirotor / Fixed-wing" hidden></button>
    <dl class="motion">
      <div><dt>${label.speed}</dt><dd id="speed"></dd><i id="boost-meter" class="meter" title="${label.boost}"><b></b></i></div>
      <div id="altitude-box"><dt>${label.altitude}</dt><dd id="altitude"></dd></div>
    </dl>
  </section>

  <div class="actions">
    <button id="context" class="primary" hidden><span></span>${kbd('F')}</button>
    <button id="loiter" class="round" aria-label="${label.loiter}" hidden>${icons.loiter}<span class="keyboard-only">${label.loiter}</span><small class="touch-only">${label.loiter}</small>${kbd('L')}</button>
    <button id="boost" class="round touch-only" aria-label="${label.boost}"><i class="charge"></i>${icons.boost}<small>${label.boost}</small></button>
    <button id="climb" class="round touch-only" aria-label="${label.climb}">${icons.up}</button>
    <button id="descend" class="round touch-only" aria-label="${label.descend}">${icons.down}</button>
    <button id="brake" class="round touch-only" aria-label="${label.brake}">${icons.brake}<small>${label.brake}</small></button>
  </div>
  <div id="joystick" class="touch-only" role="img" aria-label="${label.joystick}">${dial}<i class="push"></i><div class="knob"><span class="ugv-icon">${icons.ugv}</span><span class="uav-icon"></span></div></div>
  <p class="source">${label.source}</p>
  <div id="markers" aria-hidden="true"></div>
  <p id="announce" class="sr-only" lang="en" role="status"></p>
</div>`

const CONTEXT_TEXT = { TAKE_OFF: 'Take Off', LAND: 'Land', APPROACH: 'Approach', RECOVER: 'Recover' } as const
const PHASE_TEXT = { PAD: 'Standby', TAKEOFF: 'Climbing', FLY: 'Flying', LOITER: 'Loiter', APPROACH: 'Approach', LANDING: 'Landing', DOWN: 'Down' } as const

export function paintRail(rail: Element, stage: number, live: readonly [boolean, boolean, boolean], stale = false): void {
  rail.querySelectorAll('i').forEach((dot, i) => { dot.className = i < stage ? 'past' : i === stage && stage > 0 ? (stage === 3 ? 'end' : stale ? 'here stale' : 'here') : '' })
  rail.querySelectorAll('b').forEach((seg, i) => { seg.className = `${i < stage ? 'past' : ''} ${live[i] ? 'live' : ''}` })
}

const text = (el: Element, value: string) => { if (el.textContent !== value) el.textContent = value }

/** Hujan dan angin sekarang. Panah menunjuk arah tiup menurut layar, bukan menurut utara. */
function weatherRow({ weather: w }: Snapshot): string {
  if (!w) return ''
  const speed = Math.hypot(w.wind.x, w.wind.z)
  if (w.rain === 0 && speed < 0.5) return ''
  const turn = Math.round((((Math.atan2(w.wind.x, -w.wind.z) - VIEW_YAW) * 180) / Math.PI) / 15) * 15
  return `<li class="weather" title="Weather">${w.lightning ? icons.storm : icons.rain}${w.lightning ? 'Storm' : 'Rain'}<span class="wind" title="Wind"><b style="transform:rotate(${turn}deg)">${icons.arrow}</b>${Math.round(speed)} m/s</span></li>`
}

interface Marker { el: HTMLElement, tag: HTMLElement, icon: HTMLElement }

/** HUD hanya membaca snapshot. Perintah dikirim lewat tombol yang diikat di main. */
export class Hud {
  readonly controls
  private training = false
  private extras = ''
  private mission: Mission | null = null
  private markers = new Map<string, Marker>()
  private stages = new Map<NodeId, string>()

  constructor(root: HTMLElement) {
    root.insertAdjacentHTML('beforeend', markup)
    this.controls = { joystick: $('joystick'), holds: { boost: $('boost'), brake: $('brake'), climb: $('climb'), descend: $('descend') } }
  }

  bind(on: { fold(): void, pause(): void, map(): void, telemetry(): void, link(): void, overlay(): void, context(): void, loiter(): void, pick(v: 'ugv' | 'uav'): void, swapUav(): void }): void {
    const click = (id: string, run: () => void) => $(id).addEventListener('click', (e) => {
      // Klik dan ketukan melepas fokus agar Spasi dan Tab langsung mengendalikan kendaraan. Aktivasi keyboard mempertahankannya.
      if (e.detail > 0) $(id).blur()
      run()
    })
    click('fold', on.fold)
    click('pause', on.pause)
    click('minimap-button', on.map)
    click('telemetry', on.telemetry)
    click('links', on.link)
    click('overlay', on.overlay)
    click('context', on.context)
    click('loiter', on.loiter)
    click('pick-ugv', () => on.pick('ugv'))
    click('pick-uav', () => on.pick('uav'))
    click('swap-uav', on.swapUav)
  }

  fold(collapsed = !$('hud').hasAttribute('data-compact')): void {
    $('hud').toggleAttribute('data-compact', collapsed)
    $('fold').setAttribute('aria-expanded', String(!collapsed))
    $('fold').setAttribute('aria-label', collapsed ? 'Expand objectives' : 'Collapse objectives')
  }

  setUav(uav: Snapshot['uav']['type']): void {
    $('hud').dataset.uav = uav
    for (const el of document.querySelectorAll('#hud .uav-icon')) el.innerHTML = icons[uav]
    const other = uav === 'multirotor' ? 'fixedwing' : 'multirotor'
    const swap = $('swap-uav')
    swap.innerHTML = `${icons[other]}<span>${other === 'fixedwing' ? 'FW' : 'MR'}</span>`
    swap.setAttribute('aria-label', `Switch to ${UAV_NAME[other]}`)
    swap.title = `Switch to ${UAV_NAME[other]}`
  }

  setPanel(kind: 'map' | 'telemetry' | null): void {
    $('telemetry').dataset.on = String(kind === 'telemetry')
    $('minimap-button').dataset.on = String(kind === 'map')
  }

  start(mission: Mission, uav: Snapshot['uav']['type'], training = false): void {
    this.training = training
    this.fold(false)
    this.mission = mission
    this.stages.clear()
    $('hud').toggleAttribute('data-training', training)
    $('swap-uav').hidden = !training
    text($('mission-title'), training ? 'Training' : mission.title)
    $('mission-title').dataset.sector = training ? '' : mission.id
    text($('mission-progress'), `0/${mission.level.nodes.length}`)
    $('mission-progress').hidden = training
    this.setUav(uav)
    this.setPanel(null)
    $('extras').innerHTML = this.extras = ''
    $('markers').replaceChildren()
    this.markers.clear()
    $('hud').hidden = false
  }

  hide(): void { $('hud').hidden = true }

  setOverlay(mode: Overlay): void {
    $('overlay').dataset.on = String(mode !== 'Normal')
    $('overlay-name').hidden = mode === 'Normal'
    text($('overlay-name'), mode)
    $('mission-title').dataset.overlay = mode
  }

  announce(message: string): void { text($('announce'), message) }

  update(s: Snapshot, hint: Hint | null, progress?: string): void {
    if (progress) text($('mission-title'), progress)
    if (!this.training) text($('mission-progress'), `${s.nodes.filter((n) => n.done).length}/${s.nodes.length}`)
    const m = this.mission!
    text($('time'), this.training ? 'FREE' : clock(s.remainingMs))
    $('time').dataset.tone = s.remainingMs < 60_000 ? 'warn' : ''

    for (const n of s.nodes) {
      const row = $(`track-${n.id}`)
      const status = nodeStatus(n)
      paintRail(row.querySelector('.rail')!, status.stage, [n.link === 'CONNECTED', s.sik.state === 'CONNECTED', s.base.up || s.base.handover !== null], n.data === 'STALE')
      text(row.querySelector('.state')!, status.text)
      row.querySelector<HTMLElement>('.won')!.hidden = !status.goal
      const packet = row.querySelector<HTMLElement>('.packet')!
      packet.hidden = status.packet === null
      text(packet, status.packet ?? '')
      row.dataset.tone = status.tone
      const key = status.text.split(' ')[0]!
      if (this.stages.get(n.id) !== key) {
        if (this.stages.has(n.id)) this.announce(`N${n.id} ${status.text}`)
        this.stages.set(n.id, key)
      }
    }
    const extras: [string, boolean | null][] = [[label.localHandover, s.goals.local], [label.loiterReceipt, s.goals.loiter]]
    // Tenggat khusus satu node tampil sebagai tujuan sendiri, lengkap dengan hitung mundur.
    for (const n of s.nodes) {
      const limit = m.nodeDeadlineMs[n.id]
      if (limit !== undefined) extras.push([`N${n.id} ${label.due}${n.done ? '' : ` ${clock(Math.max(0, limit - s.timeMs))}`}`, n.done])
    }
    const html = extras.filter(([, done]) => done !== null).map(([name, done]) => `<li data-done="${done}">${done ? icons.check : '<i></i>'}${name}</li>`).join('')
    const all = html + weatherRow(s)
    if (this.extras !== all) $('extras').innerHTML = this.extras = all

    const hintEl = $('hint')
    hintEl.hidden = hint === null
    if (hint) {
      text(hintEl, hint.text)
      hintEl.dataset.kind = hint.kind
    }
    this.vehicles(s)
    this.links(s)
    drawMinimap($<HTMLCanvasElement>('minimap'), m.level, s)
  }

  private vehicles(s: Snapshot): void {
    const paint = (id: string, energy: number, status: string, active: boolean) => {
      const b = $(id)
      b.setAttribute('aria-pressed', String(active))
      text(b.querySelector('em')!, status)
      text(b.querySelector('.energy')!, `${Math.ceil(energy)}%`)
      b.querySelector<HTMLElement>('.bar b')!.style.width = `${energy}%`
      b.dataset.tone = energy <= 25 ? 'warn' : ''
    }
    const uavActive = s.active === 'uav'
    $('joystick').dataset.vehicle = s.active
    paint('pick-ugv', s.ugv.energy, s.ugv.recovering ? 'Recovering' : uavActive ? 'Parked' : s.ugv.inWater ? 'In Water' : s.ugv.groundSpeed > 0.3 ? 'Driving' : 'Ready', !uavActive)
    paint('pick-uav', s.uav.energy, s.uav.phase === 'FLY' && s.uav.type === 'multirotor' && s.uav.groundSpeed < 0.3 ? 'Hover' : PHASE_TEXT[s.uav.phase], uavActive)
    text($('speed'), quantity(uavActive ? s.uav.groundSpeed : s.ugv.groundSpeed, 1, 'm/s'))
    $('altitude-box').hidden = !uavActive
    text($('altitude'), quantity(s.uav.y, 0, 'm'))
    const context = $('context')
    context.hidden = s.context === null
    if (s.context) text(context.querySelector('span')!, CONTEXT_TEXT[s.context])
    const flying = uavActive && s.uav.airborne
    const canLoiter = flying && s.uav.type === 'fixedwing' && (s.uav.phase === 'FLY' || s.uav.phase === 'LOITER')
    $('loiter').hidden = !canLoiter
    $('loiter').setAttribute('aria-pressed', String(s.uav.phase === 'LOITER'))
    $('climb').hidden = $('descend').hidden = !flying
    $('brake').hidden = uavActive
    // Fixed-wing mengatur laju lewat gas, jadi Boost hanya untuk UGV dan multirotor.
    const me = uavActive ? s.uav : s.ugv
    const canBoost = !uavActive || (flying && s.uav.type === 'multirotor')
    $('boost').hidden = $('boost-meter').hidden = !canBoost
    for (const id of ['boost', 'boost-meter']) {
      $(id).style.setProperty('--charge', me.boost.toFixed(2))
      $(id).dataset.on = String(me.boosting)
    }
  }

  private links(s: Snapshot): void {
    $('links').dataset.focus = focusHop(s)
    const row = (id: string, state: string, value: string, tone: 'good' | 'warn' | 'off') => {
      const el = $(id)
      el.dataset.tone = tone
      text(el.querySelector('b')!, state)
      text(el.querySelector('em')!, value)
    }
    const best = s.nodes.filter((n) => n.link === 'CONNECTED').sort((a, b) => (b.rssiDbm ?? -999) - (a.rssiDbm ?? -999))[0]
    row('link-wifi', best ? `N${best.id} ${best.usable ? 'Usable' : 'Weak'}` : 'No Node', quantity(best?.rssiDbm ?? null, 0, 'dBm'), best ? (best.usable ? 'good' : 'warn') : 'off')
    const sik = s.sik.receiving ? { WAITING: 'Waiting', CONNECTED: 'Connected', DEGRADED: 'Degraded', DISCONNECTED: 'Disconnected' }[s.sik.state] : 'UAV on Pad'
    row('link-sik', sik, quantity(s.sik.rssiDbm, 0, 'dBm'), !s.sik.receiving ? 'off' : s.sik.state === 'CONNECTED' ? 'good' : s.sik.state === 'WAITING' ? 'off' : 'warn')
    const why = { ON_PAD: 'UAV on Pad', OUTAGE: 'Outage', OUT_OF_RANGE: 'Out of Range', OBSTRUCTED: 'Obstructed' }
    row('link-base', s.base.up ? 'Connected' : why[s.base.reason!], s.uav.airborne ? quantity(s.base.distanceM, 0, 'm') : label.unavailable, s.base.up ? 'good' : s.base.reason === 'ON_PAD' ? 'off' : 'warn')
  }

  /** Penanda melekat pada objek, atau menempel di tepi area aman dengan panah bila di luar layar. */
  updateMarkers(s: Snapshot, project: (p: Point, height: number, absolute?: boolean) => ScreenPoint, safe: DOMRect): void {
    if (safe.height <= 0 || safe.width <= 0) { $('markers').hidden = true; return }
    $('markers').hidden = false
    const m = this.mission!
    const me = s.active === 'ugv' ? s.ugv : s.uav
    const wanted: { id: string, text: string, at: Point, height: number, edge: boolean, absolute?: boolean }[] = []
    for (const n of s.nodes) {
      const node = m.level.nodes.find((x) => x.id === n.id)!
      if (n.done && s.active === 'uav') continue
      const at = n.discovered ? node : node.area
      wanted.push({ id: `n${n.id}`, text: n.discovered ? `N${n.id}` : `N${n.id} ${node.area.label}`, at, height: n.discovered ? 2.6 : 0, edge: false })
    }
    // Hanya sensor terdekat yang belum diterima yang dipandu dari tepi layar. Sisanya terlihat di minimap.
    if (s.active === 'ugv') {
      const next = wanted.filter((w) => !s.nodes.find((n) => `n${n.id}` === w.id)!.report).sort((a, b) => Math.hypot(a.at.x - me.x, a.at.z - me.z) - Math.hypot(b.at.x - me.x, b.at.z - me.z))[0]
      if (next) next.edge = true
    }
    if (s.active === 'uav') wanted.push({ id: 'base', text: label.basecamp, at: m.level.basecamp, height: 0, edge: true }, { id: 'ugv', text: label.ugv, at: s.ugv, height: 3, edge: true })
    else if (s.uav.airborne) wanted.push({ id: 'uav', text: UAV_NAME[s.uav.type], at: s.uav, height: s.uav.y + 3, edge: false, absolute: true })

    const seen = new Set<string>()
    const car = s.active === 'ugv' ? project(me, 1) : project(me, s.uav.y, true)
    const pinned: ScreenPoint[] = []
    for (const w of wanted) {
      const p = project(w.at, w.height, w.absolute)
      if (w.id === 'base' && Math.hypot(w.at.x - me.x, w.at.z - me.z) < 14) continue // label tidak menutup UAV di atas pad
      const inside = p.x > safe.left && p.x < safe.right && p.y > safe.top && p.y < safe.bottom
      // Teks berada tepat di atas titik. Sisakan ruang untuk sayap dan bodi kendaraan.
      if (inside && Math.abs(p.x - car.x) < 64 && Math.abs(p.y - 20 - car.y) < 34) continue
      if (!inside && !w.edge) continue
      const marker = this.marker(w.id)
      const cx = (safe.left + safe.right) / 2
      const cy = (safe.top + safe.bottom) / 2
      const compact = !inside && innerWidth <= 640 && innerWidth > innerHeight
      let { x, y } = p
      if (!inside) {
        const k = Math.min((safe.width / 2) / Math.max(1, Math.abs(x - cx)), (safe.height / 2) / Math.max(1, Math.abs(y - cy)))
        marker.icon.style.transform = `rotate(${Math.atan2(x - cx, cy - y)}rad)`
        x = cx + (x - cx) * k
        y = cy + (y - cy) * k
        if (compact) x = x < cx ? safe.left : safe.right
        // Menumpuk ke arah tengah layar. Arahnya tetap, karena arah yang berbalik di sekitar cy membuat putaran tanpa akhir.
        const step = y > cy ? -34 : 34
        while (pinned.some((q) => Math.abs(q.y - y) < 32 && Math.abs(q.x - x) < 160)) y += step
        // Bidang bebas bisa sangat sempit saat panel terbuka. Penanda yang jatuh di atas kendaraan tidak ditampilkan.
        if (y < safe.top || y > safe.bottom || Math.hypot(x - car.x, y - car.y) < 46) continue
        pinned.push({ x, y })
      }
      seen.add(w.id)
      marker.el.dataset.edge = inside ? '' : x < cx ? 'left' : 'right'
      marker.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
      const shortName = compact || (!inside && safe.width < 260)
      const name = shortName && w.id.startsWith('n') ? w.id.toUpperCase() : w.text
      text(marker.tag, inside ? w.text : `${name} ${Math.round(Math.hypot(w.at.x - me.x, w.at.z - me.z))} m`)
    }
    for (const [id, marker] of this.markers) marker.el.hidden = !seen.has(id)
  }

  private marker(id: string): Marker {
    const known = this.markers.get(id)
    if (known) return known
    const el = document.createElement('div')
    el.className = 'marker'
    el.innerHTML = `<i>${icons.arrow}</i><span></span>`
    $('markers').append(el)
    const marker = { el, tag: el.querySelector('span')!, icon: el.querySelector<HTMLElement>('i')! }
    this.markers.set(id, marker)
    return marker
  }

  /** Tanda ringkas elemen HUD yang memengaruhi tata letak atau ruang aman kamera/penanda. */
  layoutKey(): string {
    const h = (id: string) => ($(id).hidden ? 0 : 1)
    const hint = $('hint')
    const packets = document.querySelectorAll('#tracks .packet:not([hidden])').length
    const compact = $('hud').hasAttribute('data-compact') ? 1 : 0
    return `${compact}|${h('hint')}:${hint.textContent?.length ?? 0}|${this.extras.length}|${h('context')}|${h('loiter')}|${h('climb')}|${h('descend')}|${h('brake')}|${h('boost')}|${packets}`
  }

  /** Bidang layar yang tidak tertutup HUD, untuk kamera dan penanda. */
  freeArea(): { left: number, right: number, top: number, bottom: number } {
    const portrait = innerHeight > innerWidth
    const top = document.querySelector('.mission')!.getBoundingClientRect()
    const deck = document.querySelector('.deck')!.getBoundingClientRect()
    const actions = document.querySelector('.actions')!.getBoundingClientRect()
    const stick = $('joystick').getBoundingClientRect()
    const floor = Math.min(deck.height ? deck.top : innerHeight, actions.height ? actions.top : innerHeight, stick.height ? stick.top : innerHeight)
    if (!portrait && innerWidth <= 760) return { left: 72, right: 0, top: 20, bottom: deck.height ? Math.round((innerHeight - deck.top) * 0.45) : 0 }
    return portrait ? { left: 0, right: 0, top: top.bottom, bottom: innerHeight - floor } : { left: 0, right: 0, top: 0, bottom: 0 }
  }
}

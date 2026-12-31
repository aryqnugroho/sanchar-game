import { version } from '../../package.json'
import type { Run, Snapshot } from '../core/run'
import type { Hop, NodeId, UavType } from '../core/types'
import { eligible } from '../missions/rules'
import type { SaveData, SaveState, Settings } from '../storage/save'
import { GRAPHICS, isUnlocked } from '../storage/save'
import { scoreKey } from '../telemetry/export'
import type { SeriesPoint } from '../telemetry/log'
import type { Mission } from '../world/level'
import { conditionsLabel } from '../world/weather'
import { PRESETS, type Preset } from '../../content/weather-synthetic-v1'
import { clock, quantity, zoneName } from './format'
import { paintRail, railMarkup } from './hud'
import { icons } from './icons'
import { drawMap } from './map'
import { HOP_BAND, HOP_NAME, NODE_NAME, SCORE_NAME, UAV_NAME, badgeText, desc, failText, label, missionText, reportText } from './strings'
import { tokens as t } from './theme'
import { COVERAGE_COLOR, HOP_COLOR } from '../rendering/effects'
import { planRoute } from '../world/route'
import { obstruction, obstructionLabel } from './training'

/** Isi satu layar. mount dipanggil setelah HTML terpasang, untuk canvas dan status awal. */
export interface Screen { kind: 'cover' | 'side' | 'full' | 'dialog' | 'plan', title: string, html: string, mount?: (root: HTMLElement) => void }
/** Panel yang terbuka sambil bermain. mount mengembalikan fungsi gambar ulang yang membaca keadaan terbaru. */
export interface Panel { title: string, html: string, mount: (root: HTMLElement) => () => void }

const en = (text: string, tag = 'span', cls = '') => `<${tag} lang="en"${cls ? ` class="${cls}"` : ''}>${text}</${tag}>`
const button = (action: string, text: string, cls = '', arg = '') => `<button data-action="${action}"${arg ? ` data-arg="${arg}"` : ''}${cls ? ` class="${cls}"` : ''} lang="en">${text}</button>`
const back = (action = 'back') => `<button data-action="${action}" class="back" lang="en" aria-label="${label.back}">${icons.back}</button>`
const heading = (title: string, action?: string) => `<header class="head">${action ? back(action) : ''}<h1 lang="en">${title}</h1></header>`

/** next adalah misi terbuka pertama yang belum selesai. Bila semuanya selesai, aksi utama mengulang misi pertama. */
export function titleScreen(data: SaveData, state: SaveState, next: Mission | undefined, first: Mission): Screen {
  const notice = state === 'BLOCKED' ? desc.saveBlocked : state === 'UNKNOWN_SCHEMA' ? desc.saveUnknown : ''
  const action = !next ? label.replay : data.completed.length > 0 ? label.continue : label.start
  return {
    kind: 'cover',
    title: 'SANCHAR',
    html: `
      <div class="cover">
        <div class="brand"><img src="./assets/brand/sanchar-lockup-white.png" width="1448" height="1086" alt="SANCHAR, Wireless Response Network"></div>
        <p class="tagline" lang="en">${label.tagline}</p>
        <p class="lead">${next ? desc.lead : desc.allDone}</p>
        ${notice ? `<p class="notice">${notice}</p>` : ''}
        <nav class="menu">
          ${button('start', `${action}<small>${(next ?? first).title}</small>`, 'primary big')}
          <div class="pair">${button('training', 'Training')}${button('select', label.missionSelect)}</div>
          <div class="pair">${button('settings', label.settings)}${button('about', label.about)}</div>
        </nav>
        <p class="fine">${en(label.source, 'strong')} ${desc.source}</p>
      </div>`,
  }
}

/** Sektor digambar sebagai rantai relay: setiap keberhasilan menyambung ke simpul berikutnya. */
export function selectScreen(missions: readonly Mission[], data: SaveData): Screen {
  const rows = missions.map((m) => {
    const open = isUnlocked(missions, data, m.id)
    const done = data.completed.includes(m.id)
    const best = Object.entries(data.best).filter(([key]) => key.startsWith(`${m.id}/`)).map(([, b]) => b).sort((a, b) => b.total - a.total)[0]
    const status = done ? label.complete : open ? label.available : label.locked
    return `
      <li data-state="${done ? 'done' : open ? 'open' : 'locked'}">
        <button data-action="briefing" data-arg="${m.id}" ${open ? '' : 'disabled'}>
          <span class="knot">${done ? icons.check : open ? '' : icons.lock}</span>
          <canvas data-thumb="${m.id}"></canvas>
          <span class="about">
            <strong lang="en">${m.title}</strong>
            <span class="intro">${open ? missionText[m.id]!.intro : `Selesaikan ${en(missions[missions.indexOf(m) - 1]!.title)} untuk membuka sektor ini.`}</span>
            <span class="facts" lang="en">${status}${m.conditions ? ` · ${conditionsLabel(m.conditions)}` : ''}${best ? ` <b>${label.best} ${best.total} ${best.rank}</b>` : ''}</span>
          </span>
        </button>
      </li>`
  }).join('')
  return {
    kind: 'side',
    title: label.missionSelect,
    html: `${heading(label.missionSelect, 'title')}<p class="lead">${desc.select}</p><ol class="chain">${rows}</ol>`,
    mount: (root) => root.querySelectorAll<HTMLCanvasElement>('[data-thumb]').forEach((c) => drawMap(c, { level: missions.find((m) => m.id === c.dataset.thumb)!.level, thumb: true })),
  }
}

/** Bantuan kendali untuk wahana terpilih. Loiter hanya ada pada UAV sayap tetap. */
export function controlsHelp(uav: UavType, touch: boolean): string {
  const fixed = uav === 'fixedwing'
  if (touch) return `<p>${desc.controlsTouch}${fixed ? ` ${desc.controlsLoiter}` : ''}</p>`
  const keys: [string[], string][] = [[['W', 'A', 'S', 'D'], 'Bergerak'], [['Shift'], 'Boost'], [['Space'], 'Rem UGV'], [['V'], 'Pindah kendaraan'], [['F'], 'Aksi UAV'], [['E', 'Q'], 'Naik dan turun'], ...(fixed ? [[['L'], 'Loiter'] as [string[], string]] : []), [['M', 'R', 'T'], 'Peta, overlay, telemetri']]
  return `<dl>${keys.map(([k, what]) => `<div><dt>${k.map((x) => `<kbd lang="en">${x}</kbd>`).join('')}</dt><dd>${what}</dd></div>`).join('')}</dl>`
}

/**
 * Briefing adalah meja rencana: dunia misi yang sebenarnya mengisi layar dan bisa digeser.
 * Teks hanya berada di tepi atas dan bawah. Langkah rute sekaligus menjadi legenda garis di peta.
 */
export function briefingScreen(m: Mission, uav: UavType, touch: boolean): Screen {
  const goals = [desc.goalNodes, ...(m.needsLocal ? [desc.goalLocal] : []), ...(m.needsLoiter ? [desc.goalLoiter] : [])]
  const choice = m.uavOptions.length < 2 ? '' : `<div class="choice small" role="group" aria-label="${label.uav}">${m.uavOptions.map((u) => `<button data-action="choose-uav" data-arg="${u}" aria-pressed="${u === uav}" lang="en">${icons[u]}${UAV_NAME[u]}</button>`).join('')}</div>`
  const stops = planRoute(m).order.map((id, i) => ({ key: `n${id}`, mark: String(i + 1), name: `N${id} ${NODE_NAME[id]}`, place: m.level.nodes.find((n) => n.id === id)!.area.label }))
  const step = (key: string, mark: string, name: string, place: string) => `<li data-stop="${key}"><button data-action="look" data-arg="${key}" lang="en"><i>${mark}</i><span><strong>${name}</strong><small>${place}</small></span></button></li>`
  const extraItems = `${missionText[m.id]!.notes.map((n) => `<li>${icons.warn}<span>${n}</span></li>`).join('')}${m.badge ? `<li class="bonus"><strong lang="en">${label.bonus}</strong><span>${badgeText(m.badge)}</span></li>` : ''}`
  const extra = extraItems
    ? `<details class="brief-extra"><summary lang="en"><span>${m.badge ? 'Notes & Bonus' : 'Mission Notes'}</span>${m.badge ? '<i class="bonus-dot" aria-hidden="true"></i>' : ''}</summary><div class="extra-pop"><ul class="notes">${extraItems}</ul></div></details>`
    : ''
  return {
    kind: 'plan',
    title: m.title,
    html: `
      <header class="plan-top">
        <div class="plan-title">${heading(m.title, 'select')}<p class="story">${missionText[m.id]!.intro}</p></div>
        <dl class="facts-grid" lang="en"><div><dt>${label.timeLimit}</dt><dd>${clock(m.deadlineMs)}</dd></div>${choice ? '' : `<div><dt>${label.uav}</dt><dd>${UAV_NAME[uav]}</dd></div>`}${m.conditions ? `<div><dt>${label.conditions}</dt><dd>${conditionsLabel(m.conditions)}</dd></div>` : ''}<div><dt>${label.area}</dt><dd>${m.level.size} × ${m.level.size} m</dd></div><div><dt>${label.rfProfile}</dt><dd>SYNTHETIC</dd></div></dl>
      </header>
      <div class="plan-tools">
        <button data-action="zoom" data-arg="in" aria-label="${label.zoomIn}">${icons.plus}</button>
        <button data-action="zoom" data-arg="out" aria-label="${label.zoomOut}">${icons.minus}</button>
        <button data-action="zoom" data-arg="fit" aria-label="${label.recenter}">${icons.frame}</button>
      </div>
      <div class="plan-labels" aria-hidden="true">${[{ key: 'start', mark: '', name: label.start }, ...stops.map((x) => ({ ...x, name: x.name.slice(0, 2) })), { key: 'base', mark: '', name: label.basecamp }].map((x) => `<span data-label="${x.key}" lang="en">${x.mark ? `<i>${x.mark}</i>` : ''}${x.name}</span>`).join('')}</div>
      <footer class="plan-bottom">
        <section class="flow">
          <div class="flow-head"><h2 lang="en">${label.plan}</h2><button data-action="preview" class="quiet" lang="en">${icons.play}${label.previewRoute}</button></div>
          <ol>${step('start', icons.ugv, label.ugv, label.start)}${stops.map((x) => step(x.key, x.mark, x.name, x.place)).join('')}${step('base', icons[uav], label.basecamp, UAV_NAME[uav])}</ol>
          <p class="fine">${touch ? desc.planTouch : desc.planMouse}</p>
        </section>
        <section class="objective">
          <h2 lang="en">${label.required}</h2>
          <ul class="goals">${goals.map((g) => `<li>${g}</li>`).join('')}</ul>
          ${extra}
        </section>
        <div class="go">
          ${choice}
          <details class="how"><summary lang="en">${label.controls}</summary><div data-help>${controlsHelp(uav, touch)}</div></details>
          ${button('deploy', label.deploy, 'primary big')}
        </div>
      </footer>`,
  }
}

export function settingsScreen(s: Settings): Screen {
  const slider = (key: 'master' | 'music' | 'sfx' | 'ambience') => `
    <label class="slider"><span lang="en">${label[key]}</span><output lang="en">${Math.round(s[key] * 100)}%</output><input type="range" min="0" max="100" step="5" value="${Math.round(s[key] * 100)}" data-setting="${key}"></label>`
  const toggle = (key: 'mute' | 'reducedMotion' | 'tutorial') => `
    <label class="toggle"><span lang="en">${label[key]}</span><input type="checkbox" role="switch" data-setting="${key}" ${s[key] ? 'checked' : ''}></label>`
  return {
    kind: 'side',
    title: label.settings,
    html: `
      ${heading(label.settings, 'back')}
      <div class="fields">
        <p class="group-label" lang="en">Audio</p>
        ${slider('master')}${slider('music')}${slider('sfx')}${slider('ambience')}
        ${toggle('mute')}
        <p class="group-label" lang="en">Display &amp; Assist</p>
        ${toggle('reducedMotion')}
        <div class="row"><span lang="en" id="graphics-label">${label.graphics}</span><div class="choice small" role="group" aria-labelledby="graphics-label">${GRAPHICS.map((g) => `<button data-action="graphics" data-arg="${g}" aria-pressed="${g === s.graphics}" lang="en">${g}</button>`).join('')}</div></div>
        ${toggle('tutorial')}
        <div class="row">${button('replay-tutorial', label.replayTutorial)}${button('ask-reset', label.reset, 'danger')}</div>
        <p class="notice" id="settings-note" role="status" hidden></p>
      </div>`,
  }
}

export const aboutScreen = (): Screen => ({
  kind: 'side',
  title: label.about,
  html: `
    ${heading(label.about, 'back')}
    <div class="about-shell">
      <section class="about-hero">
        <div class="about-eyebrow" lang="en">
          <span>Wireless Response Network</span>
          <span class="about-ver">v${version}</span>
        </div>
        <p class="about-tagline" lang="en">${label.tagline}</p>
        <p class="about-lead">${desc.about}</p>
      </section>
      <div class="about-signal" role="note">
        <div class="about-signal-head" lang="en">
          <i class="signal-dot" aria-hidden="true"></i>
          <strong>${label.source}</strong>
        </div>
        <p>${desc.source}</p>
      </div>
      <dl class="about-specs">
        <div>
          <dt lang="en">${icons.layers}<span>New in ${version}</span></dt>
          <dd>${desc.aboutNew}</dd>
        </div>
        <div>
          <dt lang="en">${icons.chart}<span>Signal Chain</span></dt>
          <dd class="about-chain" lang="en"><span>Sensor</span><i aria-hidden="true"></i><span>UGV</span><i aria-hidden="true"></i><span>UAV</span><i aria-hidden="true"></i><span>Basecamp</span></dd>
        </div>
        <div>
          <dt lang="en">${icons.audio}<span>Audio Synthesis</span></dt>
          <dd>${desc.aboutAudio}</dd>
        </div>
        <div>
          <dt lang="en">${icons.code}<span>Engine &amp; Type</span></dt>
          <dd>${desc.aboutLibraries}</dd>
        </div>
      </dl>
      <footer class="about-foot" lang="en">
        <span>Local simulation · Offline ready</span>
        <span>Version ${version}</span>
      </footer>
    </div>`,
})

export const pauseScreen = (m: Mission, reason: string, uav?: UavType): Screen => {
  const aircraftChoice = m.freeRoam && uav
    ? `<div class="choice small pause-uav" role="group" aria-label="Aircraft">${m.uavOptions.map((u) => `<button data-action="swap-uav" data-arg="${u}" aria-pressed="${u === uav}" lang="en">${icons[u]}${UAV_NAME[u]}</button>`).join('')}</div>`
    : ''
  return {
    kind: 'dialog',
    title: label.paused,
    html: `<h1 lang="en">${label.paused}</h1><p>${reason}</p><p class="where" lang="en">${m.title}</p>
    ${aircraftChoice}
    <nav class="menu">${button('resume', label.resume, 'primary big')}<div class="pair">${button('retry', label.retry)}${button('guide', 'Field Guide')}</div>${button('settings', label.settings)}${button('ask-exit', label.exit)}</nav>`,
  }
}

export const confirmScreen = (title: string, body: string, action: string, confirm: string): Screen => ({
  kind: 'dialog',
  title,
  html: `<h1 lang="en">${title}</h1><p>${body}</p><nav class="menu">${button('back', label.cancel, 'big')}${button(action, confirm, 'danger')}</nav>`,
})

const closer = `<button class="close" data-close aria-label="${label.close}">${icons.cross}</button>`

/** Peta taktis tembus pandang di samping permainan yang tetap berjalan. */
export function mapPanel(m: Mission, run: Run): Panel {
  let layer: 'ugv' | 'uav' = run.snapshot().active
  return {
    title: label.map,
    html: `
      <header><h2 lang="en">${label.map}</h2>
        <div class="choice small" role="group" aria-label="Coverage"><button data-layer="ugv" lang="en">UGV Coverage</button><button data-layer="uav" lang="en">UAV Coverage</button></div>${closer}</header>
      <canvas class="fill" data-map></canvas>
      <ul class="legend" lang="en"><li><i style="background:${t.signal}"></i>2+ Nodes</li><li><i style="background:${COVERAGE_COLOR.one}"></i>1 Node</li><li><i style="background:${t.air}"></i>SiK</li><li><i style="background:${t.loss}"></i>No Signal</li><li class="trail"><i class="line"></i>UGV Route</li><li class="trail"><i class="line dash"></i>UAV Route</li></ul>
      ${m.freeRoam ? '<p class="panel-tip" lang="id">Hijau: cakupan 2+ sensor · Putih: SiK · Tutup peta untuk lanjut.</p>' : ''}`,
    mount: (root) => {
      const canvas = root.querySelector<HTMLCanvasElement>('[data-map]')!
      const layers = root.querySelectorAll<HTMLElement>('[data-layer]')
      const paint = () => {
        layers.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.layer === layer)))
        drawMap(canvas, { level: m.level, snapshot: run.snapshot(), log: run.log, coverage: layer, terrain: 0.62, crop: true })
      }
      layers.forEach((b) => b.addEventListener('click', () => { layer = b.dataset.layer as typeof layer; paint() }))
      return paint
    },
  }
}

type Tab = NodeId | 'sik' | 'base'

/** live true berarti empat metrik per halaman, sehingga Rain Loss menggantikan Duplicates saat berhujan. */
function metrics(s: Snapshot, tab: Tab, live: boolean): [string, string][] {
  const wet = s.weather !== null && s.weather.rain > 0
  const plr = (pdr: number | null) => quantity(pdr === null ? null : 100 - pdr, 1, '%')
  const pct = (v: number | null) => quantity(v, 1, '%')
  if (tab === 'sik') {
    const k = s.sik
    const flat = Math.hypot(s.ugv.x - s.uav.x, s.ugv.z - s.uav.z)
    return [
      ['Link', k.receiving ? k.state : 'RECEIVER OFF'], ['Distance 2D / 3D', `${quantity(k.distanceM === null ? null : flat, 0, '')} / ${quantity(k.distanceM, 0, 'm')}`],
      ['RSSI', quantity(k.rssiDbm, 1, 'dBm')], ['SNR', quantity(k.snrDb, 1, 'dB')], ['PDR', pct(k.pdrPct)], ['PLR', plr(k.pdrPct)],
      ['Last Valid Frame', quantity(k.ageMs === null ? null : k.ageMs / 1000, 1, 's')], ['Throughput', quantity(k.throughputBps, 0, 'bit/s')],
      ['IAT', quantity(k.iatMs, 0, 'ms')], ['IAT Variation', quantity(k.iatVariationMs, 0, 'ms')], ['Reports / Heartbeats', `${k.reportsRx} / ${k.heartbeatsRx}`], ['CRC-32 Errors', String(k.crcErrors)],
      ['UAV Status Reply', k.ack], ['Unique / Expected', `${k.uniqueRx} / ${k.expected}`],
      ...(wet ? [['Rain Loss', quantity(k.rainLossDb ?? null, 1, 'dB')], ['Noise Burst', quantity(k.receiving ? s.weather!.noiseDb : null, 1, 'dB')]] as [string, string][] : []),
    ]
  }
  if (tab === 'base') {
    const b = s.base
    return [
      ['Link', b.up ? 'CONNECTED' : b.reason!.replaceAll('_', ' ')], ['Distance 3D', s.uav.airborne ? quantity(b.distanceM, 0, 'm') : label.unavailable],
      ['RSSI', label.unavailable], ['SNR', label.unavailable],
      ...s.nodes.map((n): [string, string] => [`N${n.id} at Basecamp`, n.serverSeq === null ? 'NONE' : `seq ${n.serverSeq} ${n.serverPath}`]),
      ...s.nodes.map((n): [string, string] => [`N${n.id} on UAV`, n.uavSeq === null ? 'NONE' : `seq ${n.uavSeq}`]),
    ]
  }
  const n = s.nodes.find((x) => x.id === tab)!
  return [
    ['Link', n.link], ['Distance 3D', n.discovered ? quantity(n.distanceM, 0, 'm') : label.unavailable], ['RSSI', quantity(n.rssiDbm, 1, 'dBm')], ['SNR', quantity(n.snrDb, 1, 'dB')],
    ['PDR', pct(n.pdrPct)], ['PLR', plr(n.pdrPct)], ['EMA', quantity(n.emaDbm, 1, 'dBm')], ['Data', n.data],
    ['Report Age', quantity(n.ageMs === null ? null : n.ageMs / 1000, 1, 's')], ['Sequence', n.report ? String(n.report.seq) : label.unavailable],
    ['Throughput', quantity(n.throughputBps, 0, 'bit/s')], ['IAT', quantity(n.iatMs, 0, 'ms')], ['IAT Variation', quantity(n.iatVariationMs, 0, 'ms')],
    ['Unique / Expected', `${n.uniqueRx} / ${n.expected}`], ...(wet && live ? [] : [['Duplicates', String(n.duplicates)] as [string, string]]), ...(wet ? [['Rain Loss', quantity(n.rainLossDb ?? null, 1, 'dB')] as [string, string]] : []), ['Zone', zoneName(s.zoneId)],
  ]
}

/** Grafik RSSI satu hubungan. Garis berhenti pada celah, tidak pernah disambung. windowMs membatasi ke waktu terakhir. */
function drawSeries(canvas: HTMLCanvasElement, all: SeriesPoint[], tab: Tab, windowMs: number): boolean {
  const ratio = Math.min(devicePixelRatio, 2)
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  canvas.width = w * ratio
  canvas.height = h * ratio
  const c = canvas.getContext('2d')!
  c.scale(ratio, ratio)
  const value = (p: SeriesPoint) => (tab === 'sik' ? p.sik : tab === 'base' ? null : p.wifi[tab] ?? null)
  const last = all.at(-1)?.timeMs ?? 0
  const from = Math.max(0, last - windowMs)
  const series = all.filter((p) => p.timeMs >= from)
  if (!series.some((p) => value(p) !== null)) return false
  const box = { x0: 44, x1: w - 10, y0: 12, y1: h - 24 }
  const span = Math.max(30_000, last - from)
  const x = (ms: number) => box.x0 + ((box.x1 - box.x0) * (ms - from)) / span
  const y = (dbm: number) => box.y1 - ((box.y1 - box.y0) * (Math.max(-110, Math.min(-30, dbm)) + 110)) / 80
  c.font = '12px "Inter Variable", sans-serif'
  c.fillStyle = t.muted
  c.strokeStyle = 'rgb(198 208 200 / .28)'
  c.lineWidth = 1
  c.textAlign = 'right'
  for (const v of [-40, -60, -80, -100]) {
    c.beginPath(); c.moveTo(box.x0, y(v)); c.lineTo(box.x1, y(v)); c.stroke()
    c.fillText(`\u2212${-v}`, box.x0 - 8, y(v) + 4)
  }
  c.textAlign = 'center'
  const marks = w < 340 ? 2 : 4
  for (let k = 0; k <= marks; k++) c.fillText(clock(from + (span * k) / marks), Math.min(box.x1 - 14, Math.max(box.x0 + 10, x(from + (span * k) / marks))), h - 6)
  if (tab !== 'sik') {
    c.setLineDash([5, 4]); c.strokeStyle = t.warning
    c.beginPath(); c.moveTo(box.x0, y(-80)); c.lineTo(box.x1, y(-80)); c.stroke()
    c.setLineDash([]); c.fillStyle = t.warning; c.textAlign = 'left'
    c.fillText('Usable', box.x0 + 6, y(-80) - 5)
  }
  c.strokeStyle = HOP_COLOR[tab === 'sik' ? 'sik' : 'wifi']
  c.lineWidth = 2
  c.lineJoin = 'round'
  let open = false
  c.beginPath()
  for (const p of series) {
    const v = value(p)
    if (v === null) { open = false; continue }
    if (open) c.lineTo(x(p.timeMs), y(v))
    else { c.moveTo(x(p.timeMs), y(v)); c.lineTo(x(p.timeMs) + 0.5, y(v)) }
    open = true
  }
  c.stroke()
  return true
}

const LIVE_WINDOW_MS = 90_000

function explainMetric(name: string, tab: Tab): string {
  if (tab === 'base' && (name === 'RSSI' || name === 'SNR')) return desc.baseMetric
  if (name.endsWith('at Basecamp')) return 'Nomor laporan terakhir di server dan jalur penerimaannya, lewat udara atau di pad.'
  if (name.endsWith('on UAV')) return 'Nomor laporan di UAV. Bandingkan dengan nomor di posko untuk memeriksa pengiriman.'
  const help: Record<string, string> = {
    Link: 'Status sambungan saat ini. Terhubung belum menjamin setiap paket tiba.',
    RSSI: 'Daya sinyal terima. −60 dBm lebih kuat dari −85 dBm. Bandingkan di balik gedung dan di jalan.',
    SNR: 'Selisih daya sinyal dan derau dalam dB. Nilai tinggi berarti sinyal lebih mudah dibedakan.',
    'Distance 3D': 'Jarak antar antena termasuk beda tinggi. Makin jauh, sinyal umumnya makin lemah.',
    'Distance 2D / 3D': 'Jarak datar dan jarak antar antena. Naik bisa membuka jalur, tetapi menambah jarak.',
    'Last Valid Frame': 'Waktu sejak bingkai valid terakhir tiba. Angka terus naik saat tautan terganggu.',
    PDR: 'Persentase paket unik yang tiba. Jika 8 dari 10 paket diterima, PDR mencapai 80%.',
    PLR: 'Persentase paket yang hilang. Jika PDR 80%, PLR 20%. Makin rendah makin baik.',
    EMA: 'Rata-rata RSSI yang lebih menekankan sampel baru. Batas daya Wi-Fi Usable adalah −80 dBm.',
    Data: 'Status laporan di UGV. STALE berarti pembaruan terlambat, salinan lama masih ada.',
    'Report Age': 'Usia laporan sejak sensor membuatnya. Angka kecil berarti data masih baru.',
    Sequence: 'Nomor urut paket dari sensor. Nomor baru menandai pembaruan.',
    Throughput: 'Jumlah bit data yang diterima per detik. Dipengaruhi ukuran dan laju paket.',
    IAT: 'Selang waktu antara dua paket yang diterima berurutan, dalam milidetik.',
    'IAT Variation': 'Selisih mutlak dua IAT berurutan. Nilai besar menandakan jeda yang tidak merata.',
    'Unique / Expected': 'Jumlah paket berbeda yang tiba dibandingkan jumlah yang diharapkan.',
    'Rain Loss': 'Redaman tambahan akibat hujan dan daun basah. Nilainya diperbesar untuk permainan dan bertambah menurut jarak.',
    'Noise Burst': 'Kenaikan derau sesaat karena petir. SNR turun sebesar nilai ini, sedangkan RSSI tetap.',
    Duplicates: 'Paket yang sudah pernah diterima. Salinan ganda tidak menambah jumlah paket unik.',
    Zone: 'Gabungan sensor yang dapat digunakan UGV. Dua sensor sekaligus menandakan area tumpang tindih.',
    'Reports / Heartbeats': 'Jumlah laporan dan pesan berkala dari UGV. Heartbeat menandai koneksi tanpa data sensor.',
    'CRC-32 Errors': 'Bingkai yang gagal pemeriksaan integritas. Data rusak tidak dipakai.',
    'UAV Status Reply': 'Balasan UAV kepada UGV. Balasan ini belum membuktikan laporan tiba di posko.',
  }
  return help[name]!
}

/** hop memilih tab awal. Tanpa hop, tab mengikuti kendaraan aktif. */
function telemetryBody(run: Run, live: boolean, hop?: Hop): { tabs: string, body: string, mount: Panel['mount'] } {
  const s = run.snapshot()
  const start = hop ?? (s.active === 'uav' ? 'sik' : 'wifi')
  const fallback = run.config.mission.freeRoam ? s.nodes.reduce((a, b) => a.distanceM < b.distanceM ? a : b).id : 1
  let tab: Tab = start === 'wifi' ? s.nodes.find((n) => n.link === 'CONNECTED')?.id ?? fallback : start
  const tabs: [Tab, string][] = [[1, 'N1'], [2, 'N2'], [3, 'N3'], ['sik', 'SiK'], ['base', live ? 'Base' : label.basecamp]]
  const compactMedia = () => matchMedia('(max-width: 1023px), (max-height: 600px)').matches
  return {
    tabs: `<div class="choice small tabs" role="group" aria-label="${label.links}">${tabs.map(([id, name]) => `<button data-tab="${id}" lang="en">${name}</button>`).join('')}</div>`,
    body: `<div class="telemetry">
        ${live ? '<div class="hop-bar"><strong lang="en" id="hop-name"></strong><span class="los-pill" lang="en" id="hop-los"></span></div>' : ''}
        <figure>${live ? '<figcaption><span id="chart-note"></span></figcaption>' : '<figcaption><strong lang="en" id="hop-name"></strong> <span id="chart-note"></span></figcaption>'}<canvas data-chart></canvas></figure>
        ${live ? `<div id="metrics" lang="en"></div>
          <div class="metric-tabs" role="tablist" aria-label="Metric groups" lang="en"></div>
          <p class="panel-tip" lang="id" data-tip></p>` : '<dl id="metrics" lang="en"></dl>'}
      </div>`,
    mount: (root) => {
      const chart = root.querySelector<HTMLCanvasElement>('[data-chart]')!
      const fig = chart.parentElement!
      const list = root.querySelector<HTMLElement>('#metrics')!
      const catBar = root.querySelector<HTMLElement>('.metric-tabs')
      const tipEl = root.querySelector<HTMLElement>('[data-tip]')
      const losEl = root.querySelector<HTMLElement>('#hop-los')
      let shown = ''
      let catKey = ''
      let page = 0
      let detail = ''
      let graph = false
      const categoriesFor = (tId: Tab) =>
        tId === 'base' ? ['Link', 'Delivery', 'On UAV'] : ['Signal', 'Quality', 'Traffic', tId === 'sik' ? 'Reply' : 'Packets']

      const paint = () => {
        if (live && graph && (!compactMedia() || tab === 'base')) graph = false
        if (live) list.parentElement!.classList.toggle('graph-only', graph)
        root.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === String(tab))))
        const hopTitle = tab === 'sik'
          ? (live ? `${HOP_NAME.sik} ${HOP_BAND.sik}` : `${HOP_NAME.sik} ${HOP_BAND.sik}, RSSI in dBm`)
          : tab === 'base'
            ? `${HOP_NAME.base} ${HOP_BAND.base}`
            : (live ? `${HOP_NAME.wifi} ${HOP_BAND.wifi} · N${tab} ${NODE_NAME[tab]}` : `${HOP_NAME.wifi} ${HOP_BAND.wifi}, N${tab} ${NODE_NAME[tab]}, RSSI in dBm`)
        root.querySelector('#hop-name')!.textContent = hopTitle
        chart.hidden = false
        const drawn = chart.clientWidth > 0 && drawSeries(chart, run.log.series, tab, live ? LIVE_WINDOW_MS : Infinity)
        chart.hidden = !drawn
        fig.dataset.empty = String(!drawn)
        root.querySelector('#chart-note')!.textContent = drawn ? (live ? 'RSSI (dBm)' : desc.chartGap) : tab === 'base' ? desc.baseMetric : desc.noData
        const current = run.snapshot()
        const rows = metrics(current, tab, live)

        if (live && losEl) {
          let losText = 'LOS Clear'
          let tone: 'good' | 'warn' | 'off' | 'plain' = 'plain'
          if (tab === 'base') {
            const why = { ON_PAD: 'UAV on Pad', OUTAGE: 'Outage', OUT_OF_RANGE: 'Out of Range', OBSTRUCTED: 'Obstructed' }
            losText = current.base.up ? 'Connected' : why[current.base.reason!]
            tone = current.base.up ? 'good' : current.base.reason === 'ON_PAD' ? 'off' : 'warn'
          } else if (tab === 'sik') {
            const obs = obstructionLabel(run.config.mission, current.sik.obstacleIds)
            if (!current.sik.receiving) { losText = 'UAV on Pad'; tone = 'off' }
            else if (obs) { losText = `Blocked · ${obs}`; tone = 'warn' }
            else { losText = 'LOS Clear'; tone = current.sik.state === 'CONNECTED' ? 'good' : 'plain' }
          } else {
            const node = current.nodes[tab - 1]!
            const obs = obstructionLabel(run.config.mission, node.obstacleIds)
            if (obs) { losText = `Blocked · ${obs}`; tone = 'warn' }
            else { losText = 'LOS Clear'; tone = node.link === 'CONNECTED' ? 'good' : 'plain' }
          }
          if (losEl.textContent !== losText) losEl.textContent = losText
          losEl.dataset.tone = tone
        }

        if (!live) {
          list.innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')
          return
        }

        const names = categoriesFor(tab)
        if (page >= names.length) page = 0
        if (catBar) {
          const nextCatKey = `${tab}/${names.join(',')}`
          if (nextCatKey !== catKey) {
            catKey = nextCatKey
            catBar.innerHTML = names.map((name, i) => `<button type="button" role="tab" data-cat="${i}">${name}</button>`).join('')
              + (tab !== 'base' ? `<button type="button" role="tab" data-cat="graph" class="graph-tab">Graph</button>` : '')
          }
          catBar.querySelectorAll<HTMLElement>('[data-cat]').forEach((b) => {
            const isGraph = b.dataset.cat === 'graph'
            const active = isGraph ? graph : (!graph && Number(b.dataset.cat) === page)
            b.setAttribute('aria-selected', String(active))
            b.setAttribute('aria-pressed', String(active))
          })
        }

        const group = rows.slice(page * 4, page * 4 + 4)
        const key = [tab, page, detail].join('/')
        if (key !== shown) {
          shown = key
          list.innerHTML = detail
            ? `<button type="button" data-detail><span class="detail-head">${icons.back}<span class="detail-name">${detail}</span><b></b></span><span class="detail-body" lang="id">${explainMetric(detail, tab)}</span></button>`
            : group.map(([name]) => `<button type="button" data-metric="${name}"><span>${name}</span><b></b></button>`).join('')
          list.classList.remove('swap')
          void list.offsetWidth
          list.classList.add('swap')
        }
        if (detail === 'Link' && tab !== 'base') {
          const link = tab === 'sik' ? current.sik : current.nodes[tab - 1]!
          const obstacle = obstruction(run.config.mission, link.obstacleIds)
          const message = tab === 'sik' && !current.sik.receiving
            ? 'Penerima SiK aktif saat UAV terbang. Terbangkan UAV untuk memeriksa jalur.'
            : obstacle
              ? `${obstacle} meredam sinyal. ${tab === 'sik' ? 'Naikkan UAV atau geser posisi lalu bandingkan RSSI.' : 'Geser UGV ke sisi terbuka dan bandingkan RSSI.'}`
              : `Jalur pandang terbuka. Makin jauh dari ${tab === 'sik' ? 'UGV' : 'sensor'}, daya sinyal umumnya makin rendah.`
          const explanation = list.querySelector<HTMLElement>('[data-detail] .detail-body')!
          if (explanation.textContent !== message) explanation.textContent = message
        }
        list.querySelectorAll('button').forEach((button, i) => {
          const valueEl = button.querySelector('b')!
          const value = detail ? group.find(([name]) => name === detail)![1] : group[i]![1]
          valueEl.textContent = value
          valueEl.dataset.na = String(value === label.unavailable)
        })
        if (tipEl) {
          const obs = tab === 'base' ? null : obstruction(run.config.mission, (tab === 'sik' ? current.sik : current.nodes[tab - 1]!).obstacleIds)
          const tip = detail
            ? 'Ketuk kartu untuk kembali ke metrik.'
            : graph
              ? 'Garis putus menandakan sinyal tidak terukur.'
              : obs
                ? `${obs} terdeteksi. Ketuk Link atau RSSI untuk detail.`
                : 'Ketuk metrik untuk melihat artinya.'
          if (tipEl.textContent !== tip) tipEl.textContent = tip
        }
      }
      if (live) {
        catBar?.addEventListener('click', (e) => {
          const b = (e.target as Element).closest<HTMLElement>('[data-cat]')
          if (!b) return
          detail = ''
          if (b.dataset.cat === 'graph') {
            graph = true
          } else {
            graph = false
            page = Number(b.dataset.cat)
          }
          paint()
        })
        list.onclick = (e) => {
          const b = (e.target as Element).closest('button')
          if (!b) return
          detail = b.dataset.metric ?? ''
          paint()
        }
      }
      root.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => {
        const id = b.dataset.tab!
        tab = id === 'sik' || id === 'base' ? id : (Number(id) as NodeId)
        detail = ''
        page = 0
        if (tab === 'base') graph = false
        paint()
      }))
      return paint
    },
  }
}

export function telemetryPanel(run: Run, hop?: Hop): Panel {
  const { tabs, body, mount } = telemetryBody(run, true, hop)
  return { title: label.telemetry, mount, html: `<header><h2 lang="en">${label.telemetry}</h2>${tabs}${closer}</header>${body}` }
}

/** Telemetri satu perjalanan penuh, dibuka dari laporan misi. */
export function telemetryScreen(run: Run): Screen {
  const { tabs, body, mount } = telemetryBody(run, false)
  return {
    kind: 'full',
    title: label.telemetry,
    html: `<header class="head">${back('report')}<h1 lang="en">${label.telemetry}</h1><span class="chip" lang="en">${label.simTime} ${clock(run.snapshot().timeMs)}</span></header>
      ${tabs}${body}<p class="fine">${en(label.source, 'strong')} ${desc.source}</p>`,
    mount: (root) => mount(root)(),
  }
}

export interface ReportInfo { run: Run, mission: Mission, newBest: boolean, data: SaveData, hasNext: boolean }

export function reportScreen({ run, mission, newBest, data, hasNext }: ReportInfo): Screen {
  const { outcome } = run
  const s = run.snapshot()
  const won = outcome.status === 'COMPLETE'
  const score = run.score()
  const best = data.best[scoreKey(run)]
  const pendingAck = won && s.nodes.some((n) => n.delivery === 'PENDING_ACK')
  const delivered = s.nodes.filter((n) => n.done).length
  const reason = outcome.status === 'FAILED' ? failText(outcome.reason, outcome.nodeId) : `Ketiga laporan tercatat di posko dalam ${clock(s.timeMs)}.${pendingAck ? ` ${desc.ackNote}` : ''}`
  const tracks = s.nodes.map((n) => {
    const e = eligible(mission, run.ledger, n.id).at(-1)
    const detail = e ? `${e.path === 'WIRELESS' ? 'Wireless' : 'Local'} at ${clock(e.ingestMs)}, age ${Math.round((e.ingestMs - e.report.sampledMs) / 1000)} s` : n.report ? 'Not delivered' : 'Not received'
    return `<li data-node="${n.id}"><span class="node" lang="en">N${n.id}</span><span class="name" lang="en">${NODE_NAME[n.id]}</span>${railMarkup}<span class="state" lang="en">${detail}</span><span class="say">${e ? reportText[n.id] : ''}</span></li>`
  }).join('')
  const parts = (Object.entries(score.components) as [keyof typeof SCORE_NAME, number][]).map(([k, v]) => `<div><dt>${SCORE_NAME[k]}</dt><dd><i><b style="width:${v}%"></b></i><span>${Math.round(v)}</span></dd></div>`).join('')
  return {
    kind: 'full',
    title: won ? label.missionComplete : label.missionFailed,
    html: `
      <div class="report">
        <div class="verdict" data-won="${won}">
          <h1 lang="en">${won ? label.missionComplete : label.missionFailed}</h1>
          <p>${reason}</p>
          <div class="total" lang="en">
            ${won ? `<strong class="rank">${score.rank}</strong>` : ''}
            <span><b>${score.total}</b> ${label.score}</span>
            ${newBest ? `<span class="chip lime">${label.newBest}</span>` : won && best ? `<span class="chip">${label.best} ${best.total}</span>` : ''}
            ${run.badge() ? `<span class="chip lime">${label.bonusEarned}</span>` : ''}
          </div>
          ${won ? '' : `<p class="fine">${desc.failedNote}</p>`}
          <nav class="menu">
            ${won && hasNext ? button('next', label.next, 'primary big') : ''}
            ${button('retry', label.retry, won && hasNext ? '' : 'primary big')}
            <div class="pair">${button('report-telemetry', label.telemetry, 'quiet')}${button('select', label.missionSelect, 'quiet')}</div>
            <div class="pair">${button('export', label.exportJson, 'quiet', 'json')}${button('export', label.exportCsv, 'quiet', 'csv')}</div>
          </nav>
        </div>
        <section class="delivery"><h2 lang="en">${label.delivered} ${delivered}/3</h2><ol class="tracks">${tracks}</ol><h2 lang="en">${label.score}</h2><dl class="score" lang="en">${parts}</dl></section>
        <section class="journey"><h2 lang="en">${label.route}</h2><canvas data-map></canvas></section>
      </div>`,
    mount: (root) => {
      drawMap(root.querySelector<HTMLCanvasElement>('[data-map]')!, { level: mission.level, snapshot: s, log: run.log })
      for (const n of s.nodes) paintRail(root.querySelector(`[data-node="${n.id}"] .rail`)!, n.done ? 3 : n.delivery !== 'NONE' ? 2 : n.report ? 1 : 0, [false, false, false])
    },
  }
}

export function trainingScreen(aircraft: UavType, weather: Preset = 'Day'): Screen {
  return {
    kind: 'side', title: 'Training',
    html: `${heading('First Signal', 'back')}
      <p class="range-label" lang="en">FREE ROAM · 1 km²</p>
      <p class="lead">Jelajahi pesisir tanpa batas waktu atau energi. Kirim laporan ke posko dan terus terbang setelah data tiba.</p>
      <ol class="signal-path">
        <li>${icons.chart}<div><strong>Map &amp; Link Telemetry</strong><p>Buka peta dan grafik. Ketuk metrik untuk membaca artinya.</p></div></li>
        <li>${icons.ugv}<div><strong>Wi-Fi</strong><p>Dekati klinik dengan UGV. Bandingkan daya di balik pohon dan di jalan terbuka.</p></div></li>
        <li>${icons.multirotor}<div><strong>SiK &amp; Basecamp</strong><p>Terbangkan UAV ke UGV, ubah ketinggian, lalu bawa data ke posko.</p></div></li>
      </ol>
      <div class="training-actions">
        <div class="choice small" role="group" aria-label="Aircraft">${(['multirotor', 'fixedwing'] as const).map(u => `<button data-action="aircraft" data-arg="${u}" aria-pressed="${aircraft === u}" lang="en">${icons[u]}${UAV_NAME[u]}</button>`).join('')}</div>
        <div class="choice small sky" role="group" aria-label="${label.conditions}">${Object.keys(PRESETS).map((p) => `<button data-action="weather" data-arg="${p}" aria-pressed="${weather === p}" lang="en">${p}</button>`).join('')}</div>
        <nav class="menu">${button('practice', 'Start Training', 'primary')}${button('guide', 'Field Guide')}</nav>
      </div>
      <p class="fine">${label.source} · Progres ada di Field Guide.</p>`,
  }
}

export function guideScreen(uav: UavType, touch: boolean, checklist?: string): Screen {
  const entries = [
    ['Nodes · SHM / Stability / Victim', 'Node adalah titik sensor. N1 memantau kesehatan struktur bangunan (Structural Health Monitoring), N2 kestabilan lereng, N3 tanda keberadaan korban. Penanda awal menunjukkan area pencarian.'],
    ['Hop 1 · Wi-Fi / UDP', 'Satu hop adalah satu tahap perjalanan data. Sensor menyiarkan paket lewat Wi-Fi 2,4 GHz. UDP tidak menjamin paket tiba. Dekati sensor dengan kendaraan darat tanpa awak (UGV) dan tunggu ON UGV.'],
    ['Cache · Stale / Sequence', 'Cache menyimpan laporan saat koneksi putus. Stale berarti datanya sudah lama. Sequence adalah nomor urut paket dari sensor. Nomor baru membantu membedakan pembaruan dari salinan.'],
    ['Hop 2 · SiK / Heartbeat', 'Radio SiK 433 MHz meneruskan data ke pesawat tanpa awak (UAV). Heartbeat adalah pesan berkala untuk memantau sambungan. Connected belum menjamin laporan sudah ikut terkirim. Cari ON UAV.'],
    ['Hop 3 · Basecamp / ACK', 'UAV mengirim ke server posko. ACK (acknowledgement) adalah balasan penerimaan. Pending ACK berarti masih menunggu balasan. Jika jalur mati, mendarat di pad dan tunggu dua detik. Hop ini berbasis skenario, sehingga daya radio ditampilkan N/A.'],
    ['Telemetry · RSSI / SNR / LOS', 'RSSI menunjukkan daya sinyal terima. −60 dBm lebih kuat daripada −85 dBm. SNR membandingkan sinyal dengan derau dalam dB. Makin tinggi, makin jelas. LOS berarti jalur pandang bebas. Coba naik melewati atap, lalu bandingkan sinyal SiK.'],
    ['Field Test · Wi-Fi', 'Bawa UGV menuju N3 di klinik. Amati RSSI saat melewati pepohonan dan saat keluar dari balik dinding. Bandingkan pada jarak serupa. Makin jauh dari sensor, umumnya daya makin rendah. N/A berarti belum ada pengukuran, bukan daya nol.'],
    ['Field Test · SiK', 'Parkir UGV di barat klinik. Terbangkan multirotor ke timur klinik pada 12 m, lalu naik ke 60 m. Bandingkan RSSI dan SNR. Atap bisa menghalangi jalur rendah. Setelah jalur terbuka, naik lebih tinggi menambah jarak 3D. SiK menghubungkan UAV dengan UGV, bukan langsung dengan sensor.'],
    ['PDR / Latency / Jitter', 'PDR adalah persentase paket yang diterima dari yang dikirim. Jika 8 dari 10 tiba, PDR 80%. Latency mengukur waktu tempuh, jitter menunjukkan variasi waktu tunda. Perhatikan juga usia laporan sejak dibuat.'],
    ['Hills · Climb / Line of Sight', 'Tanjakan mengurangi laju UGV dan menguras energi, sedangkan turunan mempercepatnya. Boost membantu mendaki. Tanah bukit menghalangi radio, jadi naikkan UAV sampai jalur pandang terbuka.'],
    ['Weather · Rain / Wind / Lightning', 'Hujan membuat jalan licin dan meredam sinyal menurut jarak. Angin menggeser UAV, petir menaikkan derau sesaat. Pada 433 MHz dan 2,4 GHz redaman hujan sebenarnya sangat kecil. Di sini nilainya sengaja diperbesar agar pengaruhnya terasa.'],
    ['Boost / Recover / Loiter', 'Boost mempercepat kendaraan dan menguras energi. Gunakan Recover saat tersangkut. Pada misi Fixed-wing, Loiter membuat pesawat berputar sambil menjaga sambungan. Gunakan Approach di dekat posko untuk memulai pendekatan.'],
  ]
  return {
    kind: 'side', title: 'Field Guide',
    html: `${heading('Field Guide', 'back')}<div class="manual">
      ${checklist ? `<details open><summary lang="en">Flight Log</summary><ul class="flight-log">${checklist}</ul></details>` : ''}
      <details ${checklist ? '' : 'open'}><summary lang="en">Controls</summary>${controlsHelp(uav, touch)}
        <p>Ketuk minimap untuk membuka peta, ikon lapisan untuk mengganti overlay, atau grafik untuk Telemetry. Kendaraan tetap bergerak saat panel terbuka. Tekan H atau ketuk panah di panel misi untuk menyembunyikan rincian dan petunjuk.</p></details>
      ${entries.map(([name, body]) => `<details><summary lang="en">${name}</summary><p>${body}</p></details>`).join('')}
      </div><p class="fine">${label.source} · ${desc.source}</p>`,
  }
}

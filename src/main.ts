import './ui/style.css'
import { training as trainingMission } from '../content/training'
import { TrainingLog } from './ui/training'
import { missions, profiles } from '../content/missions'
import { PRESETS, type Preset } from '../content/weather-synthetic-v1'
import { AudioEngine, measurePeak } from './audio/engine'
import { FixedStepper } from './core/clock'
import { advance } from './core/steps'
import { Run, type Poses, type Snapshot } from './core/run'
import type { Hop, SimEvent, UavType } from './core/types'
import { GameView, type Overlay } from './rendering/view'
import { SaveStore, applyResult, defaults, isUnlocked, type Graphics, type Settings } from './storage/save'
import { download, scoreKey, summarize, toCsv, toJson } from './telemetry/export'
import { selectHint, type HintContext } from './ui/hints'
import { Hud } from './ui/hud'
import { icons } from './ui/icons'
import { PlayerInput, type Press } from './ui/input'
import { LivePanel, type PanelKind } from './ui/panel'
import { Dissolve, TRAINING_PREVIEW_PATH, TitleDirector, sceneBag } from './ui/preview'
import { UGV_SHARE, drawPlan, placeLabels, planPoints, planStop } from './ui/plan'
import { aboutScreen, guideScreen, trainingScreen, briefingScreen, confirmScreen, controlsHelp, mapPanel, pauseScreen, reportScreen, selectScreen, settingsScreen, telemetryPanel, telemetryScreen, titleScreen, type Screen } from './ui/screens'
import { focusHop } from './ui/status'
import { UAV_NAME, desc, label } from './ui/strings'
import { applyTheme } from './ui/theme'
import type { Mission, Point } from './world/level'
import { initPhysics } from './world/physics'
import { planRoute, planSteps } from './world/route'

const HUD_PERIOD_MS = 100
const END_DELAY_MS = 1100
const PREVIEW_MS = 7500
const OVERLAYS: readonly Overlay[] = ['Normal', 'Coverage', 'Network']
type PauseReason = 'manual' | 'hidden' | 'stall' | 'context'
const PAUSE_TEXT: Record<PauseReason, string> = { manual: desc.pauseManual, hidden: desc.pauseHidden, stall: desc.pauseStall, context: desc.pauseContext }

/** Landasan digambar bila misi mengizinkan fixed-wing. */
const hasStrip = (m: Mission): boolean => m.uavOptions.includes('fixedwing')

/** Tombol panah menggeser rencana misi. Nilainya arah geser kertas. */
const PAN: Record<string, [number, number]> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [1, 0], ArrowRight: [-1, 0] }

function showFatal(title: string, reason: string): void {
  document.body.innerHTML = `<main class="fatal"><h1 lang="en">${title}</h1><p>${reason}</p></main>`
}

/** report memberi tahu layar muat tahap mana yang selesai: 1 kode, 2 fisika, 3 dunia. */
export async function start(report: (done: number) => void): Promise<void> {
  report(1)
  const root = document.documentElement
  applyTheme(root)
  const canvas = document.getElementById('world') as HTMLCanvasElement
  const ui = document.getElementById('ui')!
  const coarse = matchMedia('(pointer: coarse)').matches
  const store = await SaveStore.open(defaults(matchMedia('(prefers-reduced-motion: reduce)').matches, coarse ? 'Medium' : 'High'))
  const { data } = store
  const { settings } = data
  root.dataset.reducedMotion = String(settings.reducedMotion)

  let view: GameView
  try {
    view = new GameView(canvas, () => settings.reducedMotion)
  } catch (error) {
    console.error(error)
    return showFatal(label.unsupported, desc.unsupported)
  }
  // Font HUD ikut dimuat di awal agar sesi tetap utuh bila internet putus setelah halaman terbuka.
  const glyphs = 'Aa0 .,·−–×→°≤…’“”'
  await Promise.all([initPhysics(), ...["'Inter Variable'", "'JetBrains Mono Variable'"].map((family) => document.fonts.load(`16px ${family}`, glyphs).catch(() => []))])
  view.setQuality(settings.graphics)
  report(2)

  // ---------- Keadaan aplikasi ----------
  type Mode = 'menu' | 'playing' | 'paused' | 'ending' | 'report'
  let mode: Mode = 'menu'
  let mission: Mission = missions[0]!
  let uav: UavType = 'multirotor'
  let runCount = 0
  let run!: Run
  let previous!: Poses
  let overlay: Overlay = 'Normal'
  let cursor = 0
  let last: HintContext['last'] = {}
  let movedM = 0
  let training: TrainingLog | null = null
  let aircraft: UavType = 'multirotor'
  let weather: Preset = 'Day'
  let newBest = false
  let endsAt = 0
  let cachedFree = { left: 0, right: 0, top: 0, bottom: 0 }
  let cachedSafe = new DOMRect()
  let lastBelow = -1
  let lastPanelW = -1
  let lastPanelB = -1
  let lastHudLayoutKey = ''
  const stepper = new FixedStepper()
  const hud = new Hud(ui)
  const panel = new LivePanel(document.getElementById('hud')!, () => layout())

  // ---------- Audio, dibuat setelah interaksi pertama ----------
  let audio: AudioEngine | null = null
  let audioContext: AudioContext | null = null
  const unlock = () => {
    try {
      if (!audioContext) {
        audioContext = new AudioContext({ latencyHint: 'interactive' })
        audio = new AudioEngine(audioContext)
        audio.applySettings(settings)
      }
      if (audioContext.state !== 'running') void audioContext.resume()
    } catch (error) {
      console.warn('Audio tidak tersedia', error) // permainan tetap berjalan dengan indikator visual
    }
  }
  for (const type of ['pointerdown', 'keydown'] as const) addEventListener(type, unlock, { capture: true })

  function prepareRun(type = uav, previewLamps = false, deferCompile = false, keepOld = false): void {
    demo = null
    changing = false
    panel.close()
    run?.dispose()
    run = new Run({ mission, uav: type, profiles, runId: `${Date.now().toString(36)}-${++runCount}` })
    previous = run.poses()
    cursor = 0
    last = {}
    movedM = 0
    newBest = false
    view.load(mission.level, type, hasStrip(mission), mission.conditions, mission.deadlineMs, previewLamps, deferCompile, keepOld)
  }

  // ---------- Latar menu: UGV & UAV organik di peta acak yang berganti musim secara langsung ----------
  type DemoKind = 'title' | 'training'
  interface Demo { kind: DemoKind, director: TitleDirector, baseMission: Mission, elapsedS: number }
  let demo: Demo | null = null
  /** Benar selama peta berbeda sedang disiapkan. Di dalam Title sendiri, cuaca & kamera berganti langsung tanpa membekukan layar. */
  let changing = false
  let pendingDemo: DemoKind | null = null
  let sceneToken = 0
  const still = new Dissolve(canvas, () => settings.reducedMotion)
  ui.prepend(still.el, still.veil)
  const nextScene = sceneBag(missions)
  const waitMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
  const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

  function stepDemo(target: Demo, ticks: number): void {
    for (let i = 0; i < ticks && run.outcome.status === 'RUNNING'; i++) {
      const { ugv: ugvIn, uav: uavIn } = target.director.controls(run.snapshot())
      previous = run.poses()
      run.setAutopilot(ugvIn, uavIn)
      run.step()
    }
  }

  function applyDemoWeather(base: Mission, preset: Preset, blendMs = 780): void {
    const cond = PRESETS[preset]
    mission = cond ? { ...base, conditions: cond } : { ...base, conditions: undefined }
    run.setConditions(cond)
    view.setConditions(cond, blendMs)
  }

  function applyTrainingWeather(preset: Preset, blendMs = 780): void {
    applyDemoWeather(trainingMission, preset, blendMs)
  }

  /** Sisa waktu per bingkai untuk menyiapkan dunia berikutnya, ms. Lebih longgar saat pemain sudah menunggu. */
  const PREPARE_MS = { idle: 5, waiting: 9 }

  /** Saat latar menu tenang, dunia Training dan rute peta lain disiapkan di sela bingkai, sehingga perpindahan berikutnya langsung. */
  async function prepareAhead(token: number): Promise<void> {
    const wanted = () => token === sceneToken && mode === 'menu' && demo !== null
    await waitMs(900)
    if (!wanted()) return
    if (demo?.kind === 'title') await view.prepare(trainingMission.level, hasStrip(trainingMission), PREPARE_MS.idle, wanted)
    for (const m of missions) {
      const plan = planSteps(m)
      do { await nextFrame(); if (!wanted()) return } while (!advance(plan, PREPARE_MS.idle))
    }
  }

  /** Memuat adegan latar (Title atau pratinjau Training). Latar menu yang lama terus bergerak sampai penggantinya siap digambar. */
  async function loadDemo(kind: DemoKind, { softenMs = 150, dissolveMs = 680 }: { softenMs?: number, dissolveMs?: number } = {}): Promise<void> {
    training = null
    const token = ++sceneToken
    pendingDemo = kind
    const hasPrevious = run !== undefined
    const live = demo !== null && !changing && !settings.reducedMotion
    const scene = kind === 'title' ? nextScene() : null
    const base = scene?.mission ?? trainingMission
    if (live) {
      await view.prepare(base.level, hasStrip(base), PREPARE_MS.waiting, () => token === sceneToken && mode === 'menu')
      if (token !== sceneToken || mode !== 'menu') return
      freeze()
    } else if (hasPrevious) {
      changing = true
      if (!still.active) freeze()
      await nextFrame()
      if (!settings.reducedMotion && softenMs > 0) await waitMs(softenMs)
      if (token !== sceneToken || mode !== 'menu') return
    }
    let mine: Demo
    if (!scene) {
      const cond = PRESETS[weather]
      mission = cond ? { ...trainingMission, conditions: cond } : trainingMission
      prepareRun(aircraft, true, hasPrevious)
      const director = new TitleDirector(mission, TRAINING_PREVIEW_PATH, aircraft, { loop: true, flyUav: false, mood: weather })
      mine = { kind: 'training', director, baseMission: trainingMission, elapsedS: 0 }
    } else {
      const keepTraining = mission.level === trainingMission.level
      mission = scene.mission
      prepareRun(scene.uav, true, hasPrevious, keepTraining) // pilihan UAV pemain untuk misi lain tidak berubah
      const director = new TitleDirector(mission, scene.path, scene.uav, { loop: false, flyUav: true, mood: scene.mood, startIndex: scene.startIndex })
      mine = { kind: 'title', director, baseMission: scene.mission, elapsedS: 0 }
    }
    stepper.reset()
    demo = mine
    if (!live) {
      changing = true
      await view.ready()
      if (token !== sceneToken || demo !== mine) return
    }
    if (kind === 'training') {
      view.setUav(aircraft)
      applyTrainingWeather(weather, 0)
    } else {
      applyDemoWeather(mine.baseMission, mine.director.mood, 0)
    }
    if (!settings.reducedMotion) {
      if (kind === 'title') {
        run.launchUavDemo()
        // Pre-step secukupnya agar UGV sudah melaju organik dan UAV sudah terbang mengudara sejak bingkai pertama.
        stepDemo(mine, mine.director.uavType === 'fixedwing' ? 440 : 185)
      } else {
        stepDemo(mine, 36)
      }
      consumeEvents(false)
      if (hasPrevious) view.arrive(dissolveMs + 320)
    }
    pendingDemo = null
    changing = false
    paint(run.snapshot(), 0)
    still.release(dissolveMs)
    void prepareAhead(token)
  }

  /** Peta lama yang masih tampil dipakai lagi, jadi penggantinya yang sedang disiapkan dibatalkan. */
  function keepScene(): void {
    if (!pendingDemo) return
    sceneToken++
    pendingDemo = null
    void prepareAhead(sceneToken)
  }

  function freeze(): void {
    paint(run.snapshot(), 0)
    still.take()
  }

  function driveDemo(dt: number): void {
    if (!demo || settings.reducedMotion) return
    demo.elapsedS += Math.min(dt, 100) / 1000
    if (demo.kind === 'title' && root.dataset.sheet === 'title') {
      const nextMood = demo.director.pollMood(performance.now())
      if (nextMood) applyDemoWeather(demo.baseMission, nextMood, 2200)
    }
    const ticks = stepper.advance(dt)
    if (ticks === 'stall') return
    stepDemo(demo, ticks)
    consumeEvents(false)
  }

  // ---------- Rencana misi pada Briefing ----------
  let plan: { x: number, z: number, extent: number, moved: boolean, startMs: number | null, drawn: string } | null = null
  const planCanvas = document.createElement('canvas')
  planCanvas.id = 'plan'
  planCanvas.hidden = true

  /** Selama pratinjau kamera mendekat ke perjalanan UGV, lalu mundur untuk memperlihatkan penerbangan ke posko. */
  const fitPlan = () => {
    const progress = plan?.startMs ? (performance.now() - plan.startMs) / PREVIEW_MS : -1
    return view.fit(planPoints(mission, planRoute(mission), !(progress > 0 && progress < UGV_SHARE - 0.06)))
  }
  const limitExtent = (e: number) => Math.max(50, Math.min(mission.level.size * 1.5, e))

  function movePlan(to: Point, extent = plan!.extent): void {
    const { size } = mission.level
    Object.assign(plan!, { x: Math.max(0, Math.min(size, to.x)), z: Math.max(0, Math.min(size, to.z)), extent: limitExtent(extent), moved: true })
  }

  function paintPlan(now: number): void {
    if (!plan || changing) return
    const progress = plan.startMs === null || now < plan.startMs ? null : (now - plan.startMs) / PREVIEW_MS
    if (progress !== null && progress > 1.12) plan.startMs = null
    if (progress !== null && !plan.moved) Object.assign(plan, fitPlan())
    const project = (p: Point) => view.project(p)
    const [a, b] = [project({ x: 0, z: 0 }), project({ x: 100, z: 100 })]
    const key = [a.x, a.y, b.x, b.y, innerWidth, innerHeight].map((v) => v.toFixed(1)).join() + (progress === null ? '' : now)
    if (key === plan.drawn) return
    plan.drawn = key
    const stop = drawPlan(planCanvas, project, mission, planRoute(mission), progress === null ? null : Math.min(1, progress))
    const avoid = sheet.querySelector('.plan-tools')?.getBoundingClientRect()
    const topBar = sheet.querySelector('.plan-top')!.getBoundingClientRect().bottom
    const bottomBar = sheet.querySelector('.plan-bottom')!.getBoundingClientRect().top
    placeLabels(sheet.querySelectorAll<HTMLElement>('[data-label]'), project, mission, innerHeight < 540 ? topBar + 14 : topBar - 10, bottomBar + 12, avoid)
    sheet.querySelectorAll<HTMLElement>('[data-stop]').forEach((li) => { li.dataset.now = String(li.dataset.stop === stop) })
  }

  // ---------- Layar ----------
  const scrim = document.createElement('div')
  scrim.id = 'scrim'
  scrim.dataset.mode = 'none'
  scrim.setAttribute('aria-hidden', 'true')
  const shade = document.createElement('div')
  shade.id = 'shade'
  const sheet = document.createElement('main')
  sheet.id = 'sheet'
  ui.append(planCanvas, scrim, shade, sheet)
  let build: (() => Screen) | null = null
  let backTo: () => void = showTitle
  let returnFocus: HTMLElement | null = null

  function show(name: string, make: () => Screen): void {
    const wasHidden = sheet.hidden
    const prevKind = wasHidden ? '' : (sheet.dataset.kind ?? '')
    if (wasHidden) returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    build = make
    const screen = make()
    if (name !== 'briefing') plan = null
    planCanvas.hidden = name !== 'briefing' || changing
    sheet.dataset.kind = screen.kind
    sheet.dataset.name = name
    sheet.dataset.kindChanged = String(prevKind !== screen.kind)
    scrim.dataset.mode = name === 'training' ? 'training' : screen.kind
    root.dataset.sheet = name
    sheet.setAttribute('role', 'dialog')
    sheet.setAttribute('aria-modal', 'true')
    sheet.setAttribute('aria-label', screen.title)
    sheet.innerHTML = screen.html
    sheet.hidden = false
    shade.hidden = screen.kind !== 'dialog'
    document.getElementById('hud')!.inert = true
    sheet.scrollTop = 0
    screen.mount?.(sheet)
    frameMenu()
    const first = sheet.querySelector<HTMLElement>('.primary') ?? sheet.querySelector<HTMLElement>('button')
    first?.focus({ preventScroll: true })
  }

  const refresh = () => { if (build && !sheet.hidden) build().mount?.(sheet) }

  function hideSheet(): void {
    sheet.hidden = shade.hidden = planCanvas.hidden = true
    scrim.dataset.mode = 'none'
    delete root.dataset.sheet
    plan = null
    sheet.innerHTML = ''
    build = null
    document.getElementById('hud')!.inert = false
    // Tombol HUD yang dibuka dengan keyboard mendapat fokusnya lagi. Selain itu dunia yang memegang kendali.
    const target = returnFocus?.closest('#hud') ? returnFocus : canvas
    target.focus({ preventScroll: true })
  }

  /** Menggeser pusat kamera ke bagian layar yang tidak tertutup lembar atau HUD. */
  function frameMenu(): void {
    if (mode === 'menu') {
      if (plan) {
        const box = (selector: string) => sheet.querySelector(selector)!.getBoundingClientRect()
        const tools = box('.plan-tools')
        const onLeft = tools.left + tools.width / 2 < innerWidth / 2
        view.setInsets({ left: onLeft ? 68 : 24, right: onLeft ? 24 : 68, top: box('.plan-top').bottom + 8, bottom: innerHeight - box('.plan-bottom').top - 24 })
        if (!plan.moved) Object.assign(plan, fitPlan())
        return
      }
      // Judul mengisi layar, sehingga ruang yang terpakai dihitung dari kolom isinya.
      const r = (sheet.querySelector('.cover') ?? sheet).getBoundingClientRect()
      const wide = r.width < innerWidth * 0.95
      view.setInsets({ left: wide ? r.right : 0, right: 0, top: 0, bottom: wide ? 0 : Math.min(r.height, innerHeight * 0.85) })
    } else {
      const free = cachedFree
      // Potret: kendaraan sedikit di bawah tengah agar tidak tertimpa petunjuk dan penanda di atas.
      view.setInsets({ ...free, top: free.top + (innerHeight > innerWidth && !panel.kind ? 54 : 0) })
    }
  }

  let opened: Promise<void> = Promise.resolve()
  function openMenu(): void {
    mode = 'menu'
    hud.hide()
    if (pendingDemo === 'title') return
    if (demo?.kind === 'title') return keepScene()
    opened = loadDemo('title', { softenMs: run ? 140 : 0, dissolveMs: 680 })
  }

  function showTitle(): void {
    openMenu()
    show('title', () => titleScreen(data, store.state, upNext(), missions[0]!))
  }

  async function showBriefing(id: string): Promise<void> {
    if (!isUnlocked(missions, data, id)) return
    const token = ++sceneToken
    pendingDemo = null
    training = null
    const hadWorld = run !== undefined
    if (hadWorld && !still.active && !settings.reducedMotion) {
      freeze()
      changing = true
    }
    mission = missions.find((m) => m.id === id)!
    if (!mission.uavOptions.includes(uav)) uav = mission.uavOptions[0]!
    mode = 'menu'
    hud.hide()
    plan = { x: 0, z: 0, extent: 300, moved: false, startMs: settings.reducedMotion ? null : performance.now() + 580, drawn: '' }
    show('briefing', () => briefingScreen(mission, uav, input.touch))
    if (hadWorld && !settings.reducedMotion) {
      await nextFrame()
      if (token !== sceneToken || mode !== 'menu' || root.dataset.sheet !== 'briefing') return
    }
    prepareRun(uav, false, hadWorld && !settings.reducedMotion)
    if (hadWorld && !settings.reducedMotion) {
      changing = true
      await view.ready()
      if (token !== sceneToken || mode !== 'menu' || root.dataset.sheet !== 'briefing') return
      changing = false
    }
    if (plan) {
      planCanvas.hidden = false
      frameMenu()
      plan.drawn = ''
      paint(run.snapshot(), 0)
      paintPlan(performance.now())
    }
    if (still.active) {
      await nextFrame()
      if (token !== sceneToken) return
      still.release(500)
    }
  }

  const upNext = () => missions.find((m) => isUnlocked(missions, data, m.id) && !data.completed.includes(m.id))

  const showSelect = () => {
    openMenu()
    show('select', () => selectScreen(missions, data))
  }
  function showTraining(): void {
    backTo = showTitle
    mode = 'menu'
    hud.hide()
    show('training', () => trainingScreen(aircraft, weather))
    if (demo?.kind === 'training' && !changing) {
      keepScene()
      view.setUav(aircraft)
      applyTrainingWeather(weather, 450)
      return
    }
    if (pendingDemo === 'training') return
    void loadDemo('training', { softenMs: 140, dissolveMs: 680 })
  }
  const showSettings = () => {
    const back = mode === 'paused' ? showPause : showTitle
    backTo = back
    show('settings', () => settingsScreen(settings))
  }
  let pauseReason: PauseReason = 'manual'
  const showPause = () => show('pause', () => pauseScreen(mission, PAUSE_TEXT[pauseReason], uav))
  const showReport = () => show('report', () => reportScreen({ run, mission, newBest, data, hasNext: nextMission() !== undefined }))
  const nextMission = () => missions[missions.indexOf(mission) + 1]

  // ---------- Alur permainan ----------
  function deploy(): void {
    sceneToken++
    pendingDemo = null
    prepareRun()
    overlay = 'Normal'
    training = mission.freeRoam ? new TrainingLog() : null
    hud.start(mission, uav, !!training)
    hud.setOverlay(overlay)
    audio?.startRun()
    play()
    warmup = true
  }

  function play(): void {
    mode = 'playing'
    still.release(420)
    hideSheet()
    stepper.reset()
    lastFrame = null
    input.enabled = true
    layout()
  }

  function halt(): void {
    input.clear()
    input.enabled = false
    mode = 'paused'
    audio?.pauseWorld()
  }

  function pause(reason: PauseReason): void {
    if (mode !== 'playing') return
    halt()
    pauseReason = reason
    showPause()
  }

  function resume(): void {
    if (mode !== 'paused') return
    audio?.resumeWorld()
    play()
  }

  function finish(): void {
    panel.close()
    input.clear()
    input.enabled = false
    mode = 'ending'
    endsAt = performance.now() + (settings.reducedMotion ? 300 : END_DELAY_MS)
    if (run.outcome.status === 'COMPLETE') {
      const { total, rank } = run.score()
      newBest = applyResult(data, mission.id, scoreKey(run), { total, rank, elapsedMs: run.snapshot().timeMs, badge: run.badge() })
      void store.write()
    }
  }

  /** Peta dan telemetri terbuka di samping permainan yang tetap berjalan. Tombol yang sama menutupnya. */
  function togglePanel(kind: PanelKind, hop?: Hop): void {
    if (mode !== 'playing') return
    if (panel.kind === kind && !hop) return panel.close()
    training?.done.add(kind)
    panel.open(kind, kind === 'map' ? mapPanel(mission, run) : telemetryPanel(run, hop))
  }

  function press(p: Press): void {
    if (mode !== 'playing') return
    switch (p) {
      case 'switch':
        input.clear()
        run.enqueue({ type: 'switch' })
        break
      case 'context': run.enqueue({ type: 'context' }); break
      case 'loiter': run.enqueue({ type: 'loiter' }); break
      case 'overlay':
        overlay = OVERLAYS[(OVERLAYS.indexOf(overlay) + 1) % OVERLAYS.length]!
        hud.setOverlay(overlay)
        break
      case 'fold': hud.fold(); layout(); break
      case 'pause': pause('manual'); break
      case 'map': case 'telemetry': togglePanel(p); break
      case 'close': if (panel.kind) panel.close(); else pause('manual')
    }
  }

  function swapTrainingUav(next: UavType): void {
    if (!training || !run.config.mission.freeRoam || next === uav) return
    if (!run.swapUav(next)) return
    uav = aircraft = next
    previous = run.poses()
    view.setUav(next)
    hud.setUav(next)
    input.clear()
    hud.update(run.snapshot(), selectHint(run.snapshot(), { mission, training, panel: panel.kind, tutorial: settings.tutorial, touch: input.touch, last, movedM }), training.progress)
    layout()
    hud.announce(`Switched to ${UAV_NAME[next]}`)
    sheet.querySelectorAll<HTMLElement>('[data-action="swap-uav"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.arg === next)))
  }

  const input = new PlayerInput({
    ...hud.controls,
    vehicle: () => { const s = run.snapshot(); return s.active === 'ugv' ? 'ugv' : s.uav.type },
    onControl: (control) => run.enqueue({ type: 'control', input: control }),
    onPress: press,
  })
  hud.bind({
    fold: () => press('fold'), pause: () => press('pause'), map: () => press('map'), telemetry: () => press('telemetry'), link: () => togglePanel('telemetry', focusHop(run.snapshot())), overlay: () => press('overlay'),
    context: () => press('context'), loiter: () => press('loiter'),
    pick: (v) => { if (run.snapshot().active !== v) press('switch') },
    swapUav: () => swapTrainingUav(uav === 'multirotor' ? 'fixedwing' : 'multirotor'),
  })

  const actions: Record<string, (arg: string) => void> = {
    training: showTraining,
    aircraft: (arg) => {
      aircraft = arg as UavType
      sheet.querySelectorAll<HTMLElement>('[data-action="aircraft"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.arg === arg)))
      if (demo?.kind === 'training' && !changing) view.setUav(aircraft)
    },
    weather: (arg) => {
      weather = arg as Preset
      sheet.querySelectorAll<HTMLElement>('[data-action="weather"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.arg === arg)))
      if (demo?.kind === 'training' && !changing) applyTrainingWeather(weather, 780)
    },
    'swap-uav': (arg) => swapTrainingUav(arg as UavType),
    practice: () => {
      mission = PRESETS[weather] ? { ...trainingMission, conditions: PRESETS[weather] } : trainingMission
      uav = aircraft
      deploy()
    },
    guide: () => {
      backTo = mode === 'paused' ? showPause : showTraining
      show('guide', () => guideScreen(mode === 'paused' ? uav : aircraft, input.touch, training?.checklist()))
    },
    start: () => showBriefing((upNext() ?? missions[0]!).id),
    title: showTitle,
    select: showSelect,
    briefing: showBriefing,
    about: () => { backTo = showTitle; show('about', aboutScreen) },
    settings: showSettings,
    back: () => backTo(),
    'choose-uav': (arg) => {
      uav = arg as UavType
      if (!changing) prepareRun(uav)
      sheet.querySelectorAll<HTMLElement>('[data-action="choose-uav"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.arg === arg)))
      sheet.querySelector('[data-help]')!.innerHTML = controlsHelp(uav, input.touch)
      const flight = sheet.querySelector('[data-stop="base"]')!
      flight.querySelector('i')!.innerHTML = icons[uav]
      flight.querySelector('small')!.textContent = UAV_NAME[uav]
    },
    look: (arg) => { if (plan) movePlan(planStop(mission, arg), Math.min(plan.extent, Math.max(120, mission.level.size * 0.12))) },
    zoom: (arg) => { if (plan) arg === 'fit' ? Object.assign(plan, fitPlan(), { moved: false }) : movePlan(plan, plan.extent * (arg === 'in' ? 0.68 : 1.47)) },
    preview: () => { if (plan) Object.assign(plan, { moved: false, startMs: performance.now() }) },
    deploy,
    resume,
    retry: deploy,
    next: () => showBriefing(nextMission()!.id),
    'ask-exit': () => { backTo = showPause; show('confirm', () => confirmScreen(label.exit, desc.exitConfirm, 'exit', label.exit)) },
    exit: () => training ? showTitle() : showSelect(),
    'ask-reset': () => { const again = showSettings; backTo = () => again(); show('confirm', () => confirmScreen(label.reset, desc.resetConfirm, 'reset', label.reset)) },
    reset: () => {
      void store.resetProgress()
      showSettings()
      note(desc.resetDone)
    },
    graphics: (arg) => {
      settings.graphics = arg as Graphics
      view.setQuality(settings.graphics)
      void store.write()
      sheet.querySelectorAll<HTMLElement>('[data-action="graphics"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.arg === arg)))
    },
    'replay-tutorial': () => { setSetting('tutorial', true); showSettings(); note('Petunjuk akan tampil lagi selama misi.') },
    'report-telemetry': () => show('telemetry', () => telemetryScreen(run)),
    report: showReport,
    export: (arg) => download(run, arg as 'json' | 'csv'),
  }

  function note(message: string): void {
    const el = document.getElementById('settings-note')
    if (el) { el.textContent = message; el.hidden = false }
  }

  function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    settings[key] = value
    root.dataset.reducedMotion = String(settings.reducedMotion)
    audio?.applySettings(settings)
    void store.write()
  }

  sheet.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-action]')
    if (!b) return
    audio?.play('ui')
    actions[b.dataset.action!]!(b.dataset.arg ?? '')
  })
  sheet.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement
    const key = el.dataset.setting as keyof Settings | undefined
    if (!key) return
    if (el.type === 'checkbox') setSetting(key as 'mute', el.checked)
    else {
      setSetting(key as 'master', Number(el.value) / 100)
      el.parentElement!.querySelector('output')!.textContent = `${el.value}%`
    }
  })
  addEventListener('keydown', (e) => {
    root.dataset.keys = ''
    if (sheet.hidden) return
    if (e.key === 'Escape') {
      const target = sheet.querySelector<HTMLElement>('[data-action="back"], .back, [data-action="resume"]')
      if (target) { e.preventDefault(); e.stopImmediatePropagation(); target.click() }
    } else if (plan && PAN[e.code] && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault()
      const step = Math.min(innerWidth, innerHeight) * 0.12
      const by = view.drag(PAN[e.code]![0] * step, PAN[e.code]![1] * step, plan.extent)
      movePlan({ x: plan.x + by.x, z: plan.z + by.z })
    } else if (e.key === 'Tab') {
      // Fokus tetap di dalam lembar yang terbuka.
      const items = [...sheet.querySelectorAll<HTMLElement>('button:not(:disabled), input, summary')].filter((x) => x.offsetParent !== null)
      const edge = e.shiftKey ? items[0] : items.at(-1)
      if (document.activeElement === edge || !sheet.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? items.at(-1) : items[0])?.focus() }
    }
  }, { capture: true })

  // ---------- Menggeser rencana misi langsung pada dunia 3D ----------
  const fingers = new Map<number, { x: number, y: number }>()
  canvas.addEventListener('pointerdown', (e) => {
    if (!plan) return
    canvas.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  })
  canvas.addEventListener('pointermove', (e) => {
    const from = fingers.get(e.pointerId)
    if (!plan || !from) return
    const spread = () => { const [a, b] = [...fingers.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0 }
    const before = spread()
    // Dengan dua jari, titik tengahnya bergerak setengah dari satu jari.
    const by = view.drag((e.clientX - from.x) / fingers.size, (e.clientY - from.y) / fingers.size, plan.extent)
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const after = spread()
    movePlan({ x: plan.x + by.x, z: plan.z + by.z }, before > 0 && after > 0 ? plan.extent * (before / after) : plan.extent)
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(type, (e) => fingers.delete(e.pointerId))
  canvas.addEventListener('wheel', (e) => {
    if (!plan) return
    e.preventDefault()
    movePlan(plan, plan.extent * Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.0022))
  }, { passive: false })

  // ---------- Peristiwa perangkat ----------
  addEventListener('blur', () => pause('hidden'))
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause('hidden') })
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); pause('context') })
  addEventListener('contextmenu', (e) => { if (!sheet.contains(e.target as Node)) e.preventDefault() })

  /** Potret dan lanskap sama-sama dapat dimainkan, sehingga rotasi hanya menata ulang layar. */
  function layout(): void {
    const hasPanel = panel.kind !== null
    root.toggleAttribute('data-panel', hasPanel)
    hud.setPanel(panel.kind)
    const missionRect = document.querySelector('.mission')!.getBoundingClientRect()
    const below = Math.round(missionRect.bottom * 10) / 10
    if (below !== lastBelow) { lastBelow = below; root.style.setProperty('--below', `${below}px`) }
    const box = panel.el.getBoundingClientRect()
    const panelW = innerWidth > innerHeight && hasPanel ? Math.round((innerWidth - box.left) * 10) / 10 : 0
    const panelB = Math.round(box.bottom * 10) / 10
    if (panelW !== lastPanelW) { lastPanelW = panelW; root.style.setProperty('--panel-w', `${panelW}px`) }
    if (panelB !== lastPanelB) { lastPanelB = panelB; root.style.setProperty('--panel-b', `${panelB}px`) }
    // Recompute layout bounds once (after CSS variables settle) when HUD is visible.
    const deckRect = document.querySelector('.deck')!.getBoundingClientRect()
    const actionsRect = document.querySelector('.actions')!.getBoundingClientRect()
    const stickRect = document.getElementById('joystick')!.getBoundingClientRect()
    const hintEl = document.getElementById('hint')!
    const hintRect = hintEl.hidden ? null : hintEl.getBoundingClientRect()
    const toolRowRect = document.querySelector('.tool-row')!.getBoundingClientRect()
    const portrait = innerHeight > innerWidth
    // Pada potret sentuh dek berdiri di sisi kanan, jadi yang dibatasi lebarnya, bukan tingginya.
    const sideDeck = portrait && input.touch
    const deckTop = deckRect.height && !sideDeck ? deckRect.top : innerHeight
    const floorFree = Math.min(deckTop, actionsRect.height ? actionsRect.top : innerHeight, stickRect.height ? stickRect.top : innerHeight)
    const baseFree = !portrait && innerWidth <= 760
      ? { left: 72, right: 0, top: 20, bottom: deckRect.height ? Math.round((innerHeight - deckRect.top) * 0.45) : 0 }
      : portrait ? { left: 0, right: 0, top: missionRect.bottom, bottom: innerHeight - floorFree } : { left: 0, right: 0, top: 0, bottom: 0 }
    if (hasPanel) {
      if (portrait) cachedFree = { ...baseFree, top: Math.max(baseFree.top, box.bottom) }
      else {
        const room = box.left - missionRect.right > 90
          ? { left: missionRect.right }
          : { left: missionRect.right / 2, top: missionRect.bottom, bottom: innerHeight - deckRect.top }
        cachedFree = { ...baseFree, ...room, right: innerWidth - box.left }
      }
    } else {
      cachedFree = baseFree
    }
    const deckFloor = deckTop - (deckTop < innerHeight ? 24 : 0)
    const sideRight = sideDeck ? deckRect.left - 20 : innerWidth
    const actionsFloor = actionsRect.height ? actionsRect.top - 22 : innerHeight
    const stickFloor = stickRect.height ? stickRect.top - 22 : innerHeight
    const safeFloor = Math.min(deckFloor, actionsFloor, stickFloor)
    if (hasPanel) {
      const [x, y] = [cachedFree.left + 30, Math.max(cachedFree.top + 40, hintRect ? hintRect.bottom + 20 : 0)]
      const bottom = Math.min(safeFloor, innerHeight - cachedFree.bottom - 30)
      cachedSafe = new DOMRect(x, y, Math.max(60, Math.min(innerWidth - cachedFree.right - 30, sideRight) - x), Math.max(0, bottom - y))
    } else {
      const side = portrait ? 26 : Math.min(innerWidth * 0.3, 380)
      const top = Math.max(portrait ? cachedFree.top + 108 : 92, hintRect ? hintRect.bottom + 24 : 0)
      const bottom = Math.min(safeFloor, innerHeight - cachedFree.bottom - (portrait ? 24 : innerHeight < 400 ? 100 : 120))
      const narrowLandscape = !portrait && innerWidth <= 760
      const left = portrait ? side : narrowLandscape ? missionRect.right + 16 : Math.max(side, missionRect.right + 16)
      const right = portrait ? Math.min(innerWidth - side, sideRight) : narrowLandscape ? toolRowRect.left - 16 : Math.min(innerWidth - side, toolRowRect.left - 16)
      cachedSafe = new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top))
    }
    lastHudLayoutKey = `${panel.kind ?? ''}|${hud.layoutKey()}`
    frameMenu()
  }
  new ResizeObserver(() => { view.resize(); layout(); refresh(); if (plan) plan.drawn = '' }).observe(canvas)

  // ---------- Bingkai ----------
  let lastFrame: number | null = null
  let warmup = false
  let hudDue = 0

  /** heard false dipakai latar menu, yang tidak berbunyi. */
  function consumeEvents(heard = true): void {
    for (; cursor < run.events.length; cursor++) {
      const e: SimEvent = run.events[cursor]!
      last[e.kind] = e
      view.onEvent(e)
      if (heard) audio?.onEvent(e)
    }
    if (training && cursor > 2048) { run.events.splice(0, cursor); cursor = 0 }
  }

  function frame(now: number): void {
    requestAnimationFrame(frame)
    const dt = lastFrame === null ? 0 : now - lastFrame
    lastFrame = now
    if (mode === 'playing' && !warmup) {
      const ticks = stepper.advance(dt)
      if (ticks === 'stall') pause('stall')
      else for (let i = 0; i < ticks; i++) {
        previous = run.poses()
        run.step()
        const { ugv } = run.poses()
        movedM += Math.hypot(ugv.x - previous.ugv.x, ugv.z - previous.ugv.z)
      }
      consumeEvents()
      if (run.outcome.status !== 'RUNNING') finish()
    }
    if (mode === 'menu' && !changing) driveDemo(dt)
    const s = run.snapshot()
    const active = mode === 'playing' || mode === 'ending'
    if (!changing) paint(s, dt)
    audio?.update(active ? s : null, mission.level)
    if (warmup) { warmup = false; lastFrame = null }
    audio?.schedule()
    paintPlan(now)
    if (mode === 'menu') return
    if (mode === 'ending' && now >= endsAt) { mode = 'report'; showReport() }
    hud.updateMarkers(s, (p, h, absolute) => view.project(p, h, absolute), cachedSafe)
    if (now >= hudDue) {
      hudDue = now + HUD_PERIOD_MS
      if (mode === 'playing') training?.update(s, mission)
      hud.update(s, mode === 'playing' ? selectHint(s, { mission, training, panel: panel.kind, tutorial: settings.tutorial, touch: input.touch, last, movedM }) : null, training?.progress)
      if (`${panel.kind ?? ''}|${hud.layoutKey()}` !== lastHudLayoutKey) layout()
    }
    panel.update(now)
  }

  function paint(s: Snapshot, dt: number): void {
    const moving = mode === 'playing' || mode === 'ending' || demo !== null
    const { spawn } = mission.level
    const titleExtent = demo?.kind === 'training' ? 64 : undefined
    view.render({
      run, snapshot: s, previous, alpha: moving ? stepper.alpha : 1, dtMs: moving || plan ? Math.min(dt, 100) : 0, overlay,
      menuFocus: mode !== 'menu' ? null
        : plan ? { x: plan.x, z: plan.z, shot: 'plan', extent: plan.extent, glide: !plan.moved }
        : settings.reducedMotion ? { x: spawn.x + 5, z: spawn.z - (innerHeight > innerWidth ? 4 : 23), shot: 'title', extent: titleExtent }
        : demo ? demo.director.cameraFocus(s, performance.now(), demo.elapsedS)
        : { ...ahead(s.ugv), shot: 'title', extent: titleExtent },
    })
  }

  /** Latar menu melihat sedikit ke depan UGV. */
  const ahead = (u: { x: number, z: number, heading: number }): Point => ({ x: u.x + Math.sin(u.heading) * 9, z: u.z - Math.cos(u.heading) * 9 })

  showTitle()

  // Hanya ada pada build uji. Vite membuang cabang ini dari build produksi.
  if (import.meta.env.MODE === 'test') {
    Object.assign(window, {
      __sancharTest: {
        snapshot: () => run.snapshot(), events: () => run.events, ledger: () => run.ledger, stats: () => ({ ...view.stats, renderScale: view.renderScale }),
        /** Menahan resolusi penuh agar biaya bingkai antarbuild sebanding. */
        fullResolution: () => { view.autoResolution = false; view.resize() },
        mission: () => mission, mode: () => mode, save: () => structuredClone(data), saveState: () => store.state,
        exports: () => ({ json: toJson(run), csv: toCsv(run), summary: summarize(run) }),
        audio: () => (audio ? { ...audio.state, context: audioContext!.state } : null),
        measurePeak: () => measurePeak(settings),
        /** Memajukan simulasi dengan perintah biasa, tanpa mengubah aturan atau data. */
        advance: (ticks: number) => { for (let i = 0; i < ticks && run.outcome.status === 'RUNNING'; i++) { previous = run.poses(); run.step() } },
        enqueue: (action: Parameters<Run['enqueue']>[0], tick?: number) => run.enqueue(action, tick),
      },
    })
  }

  await opened
  report(3)
  requestAnimationFrame(frame)
}

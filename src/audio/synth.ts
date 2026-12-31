/** Bahan bunyi orisinal, seluruhnya disintesis. Tidak ada rekaman atau berkas audio. */
export class Synth {
  private noiseBuffer: AudioBuffer

  constructor(readonly ctx: BaseAudioContext) {
    const n = ctx.sampleRate * 2
    this.noiseBuffer = ctx.createBuffer(1, n, ctx.sampleRate)
    const data = this.noiseBuffer.getChannelData(0)
    let x = 22222
    for (let i = 0; i < n; i++) {
      x = (Math.imul(x, 196314165) + 907633515) | 0
      data[i] = x / 2147483648
    }
  }

  gain(value: number, to: AudioNode): GainNode {
    const g = this.ctx.createGain()
    g.gain.value = value
    g.connect(to)
    return g
  }

  filter(type: BiquadFilterType, frequency: number, q: number, to: AudioNode): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = frequency
    f.Q.value = q
    f.connect(to)
    return f
  }

  noise(to: AudioNode): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource()
    s.buffer = this.noiseBuffer
    s.loop = true
    s.connect(to)
    return s
  }

  osc(type: OscillatorType, frequency: number, to: AudioNode, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator()
    o.type = type
    o.frequency.value = frequency
    o.detune.value = detune
    o.connect(to)
    return o
  }

  /** Amplop naik lalu meluruh, berakhir benar-benar senyap agar tidak ada klik. */
  private envelope(to: AudioNode, at: number, peak: number, attack: number, decay: number): GainNode {
    const g = this.gain(0, to)
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(peak, at + attack)
    g.gain.setTargetAtTime(0, at + attack, decay / 4)
    g.gain.linearRampToValueAtTime(0, at + attack + decay * 1.4)
    return g
  }

  private run(at: number, end: number, ...sources: AudioScheduledSourceNode[]): void {
    for (const s of sources) { s.start(at); s.stop(end) }
  }

  /** Ketukan kayu kering, dekat dengan pendengar. */
  wood(to: AudioNode, at: number, peak: number, pitch = 420): void {
    const g = this.envelope(to, at, peak, 0.002, 0.12)
    const body = this.osc('sine', pitch, g)
    body.frequency.setValueAtTime(pitch * 1.5, at)
    body.frequency.exponentialRampToValueAtTime(pitch, at + 0.03)
    const click = this.noise(this.filter('bandpass', pitch * 4.2, 2.4, this.envelope(to, at, peak * 0.55, 0.001, 0.035)))
    this.run(at, at + 0.25, body, click)
  }

  /** Logam lembut: karakter resonansi khas untuk logo, relay, dan penutup. */
  metal(to: AudioNode, at: number, peak: number, pitch: number, decay = 0.6): void {
    for (const [ratio, level, k] of [[1, 1, 1], [2.756, 0.34, 0.6], [5.404, 0.12, 0.3]] as const) {
      this.run(at, at + decay * 1.6 + 0.1, this.osc('sine', pitch * ratio, this.envelope(to, at, peak * level, 0.003, decay * k)))
    }
  }

  /** Senar: gergaji halus berlapis di balik filter rendah. */
  strings(to: AudioNode, at: number, length: number, peak: number, pitches: number[], bright = 900, attack = 0.8): void {
    const g = this.gain(0, to)
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(peak, at + attack)
    g.gain.setValueAtTime(peak, at + Math.max(attack, length - 0.5))
    g.gain.linearRampToValueAtTime(0, at + length + 0.9)
    const f = this.filter('lowpass', bright * 0.6, 0.4, g)
    f.frequency.setValueAtTime(bright * 0.6, at)
    f.frequency.linearRampToValueAtTime(bright, at + length * 0.6)
    for (const p of pitches) this.run(at, at + length + 1, this.osc('sawtooth', p, f, -6), this.osc('sawtooth', p, f, 7))
  }

  /** Brass rendah: filter membuka mengikuti tekanan. */
  brass(to: AudioNode, at: number, length: number, peak: number, pitches: number[]): void {
    const g = this.gain(0, to)
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(peak, at + length * 0.35)
    g.gain.linearRampToValueAtTime(peak * 0.7, at + length * 0.8)
    g.gain.linearRampToValueAtTime(0, at + length + 0.5)
    const f = this.filter('lowpass', 220, 0.8, g)
    f.frequency.setValueAtTime(220, at)
    f.frequency.linearRampToValueAtTime(980, at + length * 0.4)
    f.frequency.linearRampToValueAtTime(380, at + length)
    for (const p of pitches) this.run(at, at + length + 0.6, this.osc('sawtooth', p, f, 3), this.osc('triangle', p, f, -4))
  }

  thud(to: AudioNode, at: number, peak: number): void {
    const g = this.envelope(to, at, peak, 0.004, 0.3)
    const o = this.osc('sine', 150, g)
    o.frequency.setValueAtTime(150, at)
    o.frequency.exponentialRampToValueAtTime(82, at + 0.12)
    this.run(at, at + 0.6, o)
  }

  scrape(to: AudioNode, at: number, peak: number): void {
    this.run(at, at + 0.5, this.noise(this.filter('bandpass', 620, 0.9, this.envelope(to, at, peak, 0.004, 0.24))))
  }

  /** Cipratan air singkat saat UGV menghantam genangan air. */
  splash(to: AudioNode, at: number, peak: number): void {
    const g = this.envelope(to, at, peak, 0.006, 0.28)
    const f = this.filter('bandpass', 1650, 0.75, g)
    f.frequency.setValueAtTime(1650, at)
    f.frequency.exponentialRampToValueAtTime(480, at + 0.24)
    this.run(at, at + 0.45, this.noise(f))
  }

  /** Bunyi tercebur berat + gelembung rendah saat UGV tenggelam di sungai atau laut. */
  plunge(to: AudioNode, at: number, peak: number): void {
    const g = this.envelope(to, at, peak, 0.01, 0.62)
    const f = this.filter('bandpass', 980, 0.65, g)
    f.frequency.setValueAtTime(980, at)
    f.frequency.exponentialRampToValueAtTime(185, at + 0.55)
    const body = this.osc('sine', 120, this.envelope(to, at, peak * 0.65, 0.008, 0.34))
    body.frequency.exponentialRampToValueAtTime(48, at + 0.28)
    this.run(at, at + 0.9, this.noise(f), body)
  }

  /** Guntur: gemuruh rendah panjang, dengan retakan di awal bila dekat. near 0…1. */
  thunder(to: AudioNode, at: number, peak: number, near: number): void {
    const f = this.filter('lowpass', 150 + near * 260, 0.5, this.envelope(to, at, peak, 0.05 + (1 - near) * 0.3, 3))
    f.frequency.setValueAtTime(150 + near * 260, at)
    f.frequency.exponentialRampToValueAtTime(70, at + 2.6)
    const roll = this.noise(this.filter('lowpass', 95, 0.8, this.envelope(to, at + 0.5, peak * 0.8, 0.5, 2.6)))
    this.run(at, at + 5, this.noise(f), roll)
    if (near > 0.45) this.run(at, at + 0.5, this.noise(this.filter('bandpass', 1500, 0.6, this.envelope(to, at, peak * 0.35 * near, 0.004, 0.22))))
  }

  /** Hentakan suspensi singkat saat roda UGV melewati lubang retakan gempa. */
  bump(to: AudioNode, at: number, peak: number): void {
    const g = this.envelope(to, at, peak, 0.003, 0.14)
    const o = this.osc('sine', 118, g)
    o.frequency.setValueAtTime(118, at)
    o.frequency.exponentialRampToValueAtTime(56, at + 0.09)
    const grit = this.noise(this.filter('bandpass', 540, 1.4, this.envelope(to, at, peak * 0.42, 0.002, 0.06)))
    this.run(at, at + 0.22, o, grit)
  }
}

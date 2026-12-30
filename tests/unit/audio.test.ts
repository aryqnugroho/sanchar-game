import { afterEach, expect, it, vi } from 'vitest'
import { AudioEngine } from '../../src/audio/engine'
import type { SimEvent } from '../../src/core/types'

// Catat target automasi saja. Bentuk gelombang dan puncak diuji di Chromium (T18).
function engine() {
  vi.stubGlobal('AudioContext', class {})
  const param = () => ({
    value: 0, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {}, setTargetAtTime(value: number) { this.value = value },
  })
  const node = () => ({
    connect() {}, start() {}, stop() {}, gain: param(), frequency: param(), detune: param(), Q: param(),
    threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(),
  })
  const ctx = {
    currentTime: 0, sampleRate: 48000, createBuffer: () => ({ getChannelData: () => new Float32Array(96000) }),
    createDynamicsCompressor: node, createGain: node, createBiquadFilter: node, createOscillator: node, createBufferSource: node,
  }
  const audio = new AudioEngine(ctx as unknown as BaseAudioContext)
  audio.startRun()
  const emit = (kind: SimEvent['kind'], detail: Partial<SimEvent> = {}) => audio.onEvent({ kind, timeMs: 0, ...detail } as SimEvent)
  return { audio, emit }
}

afterEach(() => { vi.unstubAllGlobals() })

it('SiK tanpa laporan tidak membuka pulsa musik, tautan putus tetap redup saat Wi-Fi menerima data', () => {
  const { audio, emit } = engine()
  emit('TAKE_OFF')
  const sik = { hop: 'sik', txId: 'UGV' } as const
  emit('SIK_STATE', { ...sik, reason: 'DISCONNECTED' })
  expect(audio.state.gains.pulse).toBe(0)
  emit('RX', { hop: 'wifi', txId: 'N1' })
  expect(audio.state.gains.pulse).toBe(0.14)
  emit('SIK_STATE', { ...sik, reason: 'CONNECTED', timeMs: 4000 })
  expect(audio.state.gains.pulse).toBe(0.55)
})

it('UAV di pad tidak membunyikan alarm SiK saat heartbeat lama kedaluwarsa', () => {
  const { audio, emit } = engine()
  emit('TAKE_OFF')
  emit('LANDED')
  emit('SIK_STATE', { hop: 'sik', txId: 'UGV', reason: 'DISCONNECTED', timeMs: 6000 })
  expect(audio.cues.map(({ cue }) => cue)).toEqual(['start', 'takeOff', 'landed'])
})

it('Retry membersihkan isyarat dan lapisan musik run lama', () => {
  const { audio, emit } = engine()
  emit('RX', { hop: 'wifi', txId: 'N1' })
  emit('SERVER_INGEST', { reportKey: '1/b/7' })
  emit('SERVER_INGEST', { reportKey: '2/b/2' })
  audio.startRun()
  expect(audio.state.gains).toMatchObject({ pulse: 0, harmony: 0 })
  expect(audio.cues.map(({ cue }) => cue)).toEqual(['start'])
})

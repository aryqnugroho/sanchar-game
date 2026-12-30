import { beforeAll, describe, expect, it } from 'vitest'
import { m01 } from '../../content/m01'
import { profiles } from '../../content/missions'
import { Run } from '../../src/core/run'
import { selectHint, type HintContext } from '../../src/ui/hints'
import { hint } from '../../src/ui/strings'
import { initPhysics } from '../../src/world/physics'

beforeAll(initPhysics)

describe('petunjuk: satu pesan, prioritas GDD §3', () => {
  const context: HintContext = { mission: m01, tutorial: true, touch: false, last: {}, movedM: 0 }
  const snapshot = () => { const run = new Run({ mission: m01, uav: 'multirotor', profiles, runId: 'hint' }); run.step(); return run.snapshot() }

  it('tutorial mengikuti perangkat input dan dapat dimatikan', () => {
    const s = snapshot()
    expect(selectHint(s, context)).toEqual({ kind: 'tutorial', text: hint.startKeyboard })
    expect(selectHint(s, { ...context, touch: true })?.text).toBe(hint.startTouch)
    expect(selectHint(s, { ...context, tutorial: false })).toBeNull()
  })

  it('energi mengalahkan hambatan, dan hambatan mengalahkan tutorial', () => {
    const s = snapshot()
    const last: HintContext['last'] = { COLLISION: { kind: 'COLLISION', timeMs: s.timeMs, reason: 'rubble' } as never }
    expect(selectHint(s, { ...context, last })).toEqual({ kind: 'obstacle', text: hint.rubble })
    expect(selectHint({ ...s, ugv: { ...s.ugv, energy: 20 } }, { ...context, last })).toEqual({ kind: 'alert', text: hint.ugvLow })
  })

  it('setelah memilih UAV, petunjuk langsung meminta lepas landas, termasuk setelah mendarat lagi', () => {
    const s = snapshot()
    s.active = 'uav'
    s.context = 'TAKE_OFF'
    s.nodes[0]!.report = { nodeId: 1, bootId: 'boot', seq: 1, sampledMs: 0, ugvRxMs: 1, decision: '', features: {} }
    expect(selectHint(s, context)?.text).toMatch(/^Tekan F/)
    const last: HintContext['last'] = { TAKE_OFF: { timeMs: 0 } as never }
    expect(selectHint(s, { ...context, last, touch: true })?.text).toMatch(/^Ketuk Take Off/)
    s.nodes[0]!.done = true
    expect(selectHint(s, context)).toBeNull()
  })
})

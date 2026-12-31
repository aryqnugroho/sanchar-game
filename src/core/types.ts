export type NodeId = 1 | 2 | 3
export const NODE_IDS: readonly NodeId[] = [1, 2, 3]
export type Hop = 'wifi' | 'sik' | 'base'
export type UavType = 'multirotor' | 'fixedwing'
export type VehicleId = 'ugv' | 'uav'
export interface Vec3 { x: number, y: number, z: number }

/** Kontrak PRD §5. Identitas laporan dalam satu run adalah nodeId/bootId/seq. */
export interface Report {
  nodeId: NodeId
  bootId: string
  seq: number
  sampledMs: number
  ugvRxMs: number
  decision: string
  features: Record<string, number>
}

export const reportKey = (r: Pick<Report, 'nodeId' | 'bootId' | 'seq'>): string => `${r.nodeId}/${r.bootId}/${r.seq}`

export type EventKind =
  | 'RUN_START' | 'TX' | 'RX' | 'DROP' | 'DUPLICATE' | 'OUT_OF_WINDOW' | 'REJECTED' | 'HEARTBEAT'
  | 'LINK_ASSOCIATED' | 'LINK_LOST' | 'ZONE_CHANGED' | 'NODE_AVAILABLE' | 'NODE_STALE'
  | 'SIK_STATE' | 'UAV_REPORT' | 'UAV_ACK'
  | 'BASE_UP' | 'BASE_DOWN' | 'BASE_TX' | 'SERVER_INGEST' | 'SERVER_DUPLICATE' | 'SERVER_ACK' | 'ACK_LOST'
  | 'HANDOVER_START' | 'HANDOVER_CANCEL' | 'HANDOVER_DONE'
  | 'SWITCH' | 'TAKE_OFF' | 'LANDED' | 'LOITER' | 'APPROACH' | 'RECOVER'
  | 'LIGHTNING' | 'COLLISION' | 'LOW_ENERGY' | 'ENERGY_DEPLETED' | 'MISSION_COMPLETE' | 'MISSION_FAILED'

/** Kontrak PRD §5. */
export interface SimEvent {
  schemaVersion: 1
  source: 'SIMULATED'
  runId: string
  tick: number
  timeMs: number
  kind: EventKind
  hop: Hop | null
  txId: string | null
  rxId: string | null
  reportKey: string | null
  frameSeq: number | null
  rssiDbm: number | null
  snrDb: number | null
  reason: string | null
}

export type EmitEvent = (kind: EventKind, detail?: Partial<SimEvent>) => void

/**
 * frame 'body': x = belok kanan, y = maju (keyboard UGV dan fixed-wing).
 * frame 'world': x = timur, y = utara, kendaraan mengarah sendiri ke sana (joystick dan multirotor).
 */
export interface ControlInput {
  frame: 'body' | 'world'
  x: number
  y: number
  climb: number
  brake: boolean
  /** Dorongan sesaat, tersedia pada UGV dan multirotor. Rekaman lama tanpa isian ini tetap sah. */
  boost?: boolean
}

export const IDLE_INPUT: ControlInput = { frame: 'body', x: 0, y: 0, climb: 0, brake: false }

export type Action =
  | { type: 'control', input: ControlInput }
  | { type: 'switch' }
  | { type: 'context' }
  | { type: 'loiter' }
  | { type: 'swapUav', uav: UavType }

export interface Command { tick: number, order: number, action: Action }

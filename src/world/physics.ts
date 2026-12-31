import RAPIER from '@dimforge/rapier3d-compat'
import type { Level, Point } from './level'

export interface MoveResult extends Point { hitId: string | null }

/** Batas ke mesin fisika. Core tidak mengenal Rapier secara langsung. */
export interface GroundMover {
  move(from: Point, dx: number, dz: number): MoveResult
  dispose(): void
}

export const initPhysics = (): Promise<void> => RAPIER.init()

/** Lebih besar dari STEP_M pada UGV (0,08 m per panggilan), karena Rapier sesekali meloloskan satu langkah. */
const SKIN_M = 0.1
const EDGE_M = 2
const WALL_M = 10

/** Collider darat adalah prisma tinggi, sehingga normal kontak selalu mendatar. */
export function createGroundMover(level: Level, radius: number): GroundMover {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  const names = new Map<number, string>()
  const addPrism = (id: string, x0: number, x1: number, z0: number, z1: number) => {
    const desc = RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, WALL_M, (z1 - z0) / 2)
      .setTranslation((x0 + x1) / 2, 0, (z0 + z1) / 2)
    names.set(world.createCollider(desc).handle, id)
  }
  // Sungai dan laut tidak diberi dinding padat agar UGV bisa tergelincir dan tenggelam secara realistis.
  // Struktur tersebut tetap bertanda collider: true pada Level sehingga pencari rute A* tidak pernah melewatinya.
  for (const s of level.structures) if (s.collider && s.kind !== 'river') addPrism(s.id, s.x0, s.x1, s.z0, s.z1)
  const n = level.size
  addPrism('boundary-w', -EDGE_M, 0, 0, n)
  addPrism('boundary-e', n, n + EDGE_M, 0, n)
  addPrism('boundary-n', 0, n, -EDGE_M, 0)
  addPrism('boundary-s', 0, n, n, n + EDGE_M)

  const body = world.createCollider(RAPIER.ColliderDesc.ball(radius))
  const controller = world.createCharacterController(SKIN_M)
  world.step() // membangun struktur query, seluruh rintangan statis

  return {
    move(from, dx, dz) {
      body.setTranslation({ x: from.x, y: 0, z: from.z })
      controller.computeColliderMovement(body, { x: dx, y: 0, z: dz })
      const moved = controller.computedMovement()
      const blocked = Math.hypot(dx - moved.x, dz - moved.z) > 0.05 * Math.hypot(dx, dz)
      const collision = blocked && controller.numComputedCollisions() > 0 ? controller.computedCollision(0) : null
      const handle = collision?.collider?.handle
      return { x: from.x + moved.x, z: from.z + moved.z, hitId: handle === undefined ? null : names.get(handle) ?? null }
    },
    dispose: () => world.free(),
  }
}

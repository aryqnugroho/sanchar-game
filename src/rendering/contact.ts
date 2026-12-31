import { InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, ShaderMaterial, Vector3 } from 'three'
import type { Level } from '../world/level'
import { heightAt, slopeAt } from '../world/relief'

/** Alas benda di tanah: ukuran w × d, dengan bayangan yang memudar sejauh reach meter dari tepinya. */
export interface Footprint { x: number, z: number, w: number, d: number, reach: number, power: number }

const UP = new Vector3(0, 1, 0)

/**
 * Bayangan kontak lembut di kaki bangunan, pohon, semak, dan batu.
 * Satu draw call tanpa tekstur, sehingga benda tetap menapak pada grafis Low yang tidak memakai shadow map.
 */
export function contactShadows(level: Level, items: readonly Footprint[]): { mesh: InstancedMesh, material: ShaderMaterial } {
  const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const shape = new Float32Array(items.length * 4)
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    vertexShader: `attribute vec4 shape; varying vec2 vAt; varying vec4 vShape;
      void main() {
        vShape = shape;
        vAt = position.xz * (shape.xy + 2.0 * shape.z);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec2 vAt; varying vec4 vShape;
      void main() {
        vec2 q = abs(vAt) - vShape.xy * 0.5;
        float k = 1.0 - clamp(length(max(q, 0.0)) / vShape.z, 0.0, 1.0);
        gl_FragColor = vec4(0.045, 0.055, 0.035, vShape.w * k * k);
      }`,
  })
  const mesh = new InstancedMesh(geometry, material, items.length)
  const [m, at, turn, size, normal] = [new Matrix4(), new Vector3(), new Quaternion(), new Vector3(), new Vector3()]
  items.forEach((p, i) => {
    const slope = level.relief ? slopeAt(level, p.x, p.z) : { x: 0, z: 0 }
    turn.setFromUnitVectors(UP, normal.set(-slope.x, 1, -slope.z).normalize())
    at.set(p.x, heightAt(level, p.x, p.z) + (slope.x || slope.z ? 0.3 : 0.092), p.z)
    mesh.setMatrixAt(i, m.compose(at, turn, size.set(p.w + 2 * p.reach, 1, p.d + 2 * p.reach)))
    shape.set([p.w, p.d, p.reach, p.power], i * 4)
  })
  geometry.setAttribute('shape', new InstancedBufferAttribute(shape, 4))
  mesh.renderOrder = 1
  mesh.computeBoundingSphere()
  return { mesh, material }
}

import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, Euler, ExtrudeGeometry, IcosahedronGeometry, Matrix4, PlaneGeometry, Quaternion, Shape, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export interface Turn { x?: number, y?: number, z?: number }

/** Menggabungkan bentuk sederhana berwarna menjadi satu mesh berpermukaan datar. */
export class Mesher {
  private parts: BufferGeometry[] = []
  /** Ditambahkan ke ketinggian setiap bagian berikutnya, untuk struktur di lereng. */
  lift = 0

  add(geometry: BufferGeometry, color: string, x = 0, y = 0, z = 0, turn: Turn = {}): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    g.applyMatrix4(new Matrix4().compose(
      new Vector3(x, y + this.lift, z),
      new Quaternion().setFromEuler(new Euler(turn.x ?? 0, turn.y ?? 0, turn.z ?? 0, 'YXZ')),
      new Vector3(1, 1, 1),
    ))
    g.deleteAttribute('uv')
    const { r, g: green, b } = new Color(color)
    const count = g.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) colors.set([r, green, b], i * 3)
    g.setAttribute('color', new BufferAttribute(colors, 3))
    this.parts.push(g)
    return this
  }

  /** Kotak dengan titik asal di tengah alas. */
  box(color: string, x: number, y: number, z: number, w: number, h: number, d: number, turn?: Turn): this {
    return this.add(new BoxGeometry(w, h, d).translate(0, h / 2, 0), color, x, y, z, turn)
  }

  cylinder(color: string, x: number, y: number, z: number, top: number, bottom: number, h: number, sides = 7, turn?: Turn): this {
    return this.add(new CylinderGeometry(top, bottom, h, sides).translate(0, h / 2, 0), color, x, y, z, turn)
  }

  flat(color: string, x: number, y: number, z: number, w: number, d: number, angle = 0): this {
    return this.add(new PlaneGeometry(w, d).rotateX(-Math.PI / 2), color, x, y, z, { y: angle })
  }

  disc(color: string, x: number, y: number, z: number, radius: number, sides = 24, angle = 0): this {
    return this.add(new CircleGeometry(radius, sides).rotateX(-Math.PI / 2), color, x, y, z, { y: angle })
  }

  /** Atap pelana dengan bubungan sepanjang sumbu X. Putar 90° untuk bubungan sepanjang Z. */
  gable(color: string, x: number, y: number, z: number, length: number, span: number, h: number, turn?: Turn): this {
    const shape = new Shape()
    shape.moveTo(-span / 2, 0)
    shape.lineTo(span / 2, 0)
    shape.lineTo(0, h)
    const geometry = new ExtrudeGeometry(shape, { depth: length, bevelEnabled: false }).translate(0, 0, -length / 2).rotateY(Math.PI / 2)
    return this.add(geometry, color, x, y, z, turn)
  }

  /** Tajuk dan batu: polihedron kasar yang digepengkan. */
  blob(color: string, x: number, y: number, z: number, w: number, h: number, d: number, turn?: Turn): this {
    return this.add(new IcosahedronGeometry(0.5, 0).scale(w, h, d), color, x, y, z, turn)
  }

  /** Segitiga bebas, titik berlawanan arah jarum jam bila dilihat dari sisi depan. */
  face(color: string, points: number[]): this {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(points.length), 3))
    return this.add(g, color)
  }

  get empty(): boolean { return this.parts.length === 0 }

  /** contact menggelapkan kaki objek, seolah ada bayangan kontak lembut. smooth mempertahankan normal lengkung bagian asalnya. */
  build(contact = false, smooth = false): BufferGeometry {
    const merged = mergeGeometries(this.parts)
    if (!smooth) merged.computeVertexNormals()
    if (contact) {
      const y = merged.getAttribute('position')
      const c = merged.getAttribute('color')
      for (let i = 0; i < y.count; i++) {
        const k = 0.7 + 0.3 * Math.min(1, Math.max(0, y.getY(i)) / 2.4)
        c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k)
      }
    }
    for (const p of this.parts) p.dispose()
    return merged
  }
}

/**
 * Kamera memandang dari barat daya, diputar 30° dari utara, sehingga dua sisi bangunan terlihat.
 * Kontrol relatif layar dan minimap memakai sudut yang sama.
 */
export const VIEW_YAW = Math.PI / 6
const c = Math.cos(VIEW_YAW)
const s = Math.sin(VIEW_YAW)

/** Vektor layar (kanan, atas) menjadi vektor dunia (timur, utara). */
export const screenToWorld = (right: number, up: number): { x: number, y: number } => ({ x: right * c + up * s, y: up * c - right * s })

/*
 * Nitorel notebook cover palette. Every cover is drawn in one of these swatches; covers
 * saved with older (Surf) colors are mapped to the nearest swatch when drawn, so the data
 * stays as it was and nothing needs migrating.
 * Format: [[start, start-fallback], [end, end-fallback], [text, text-fallback]].
 */
export type CoverColor = [[string, string], [string, string], [string, string]]

const swatch = (start: string, end: string, text: string): CoverColor => [
  [start, start],
  [end, end],
  [text, text]
]

export const NITOREL_COVERS = {
  ink: swatch('#3a3229', '#1b1712', '#fbf6ec'),
  inkSoft: swatch('#6e665b', '#5b544a', '#fbf6ec'),
  paper: swatch('#fffaf0', '#efe4cf', '#1b1712'),
  peach: swatch('#f7d4a8', '#f2c48d', '#1b1712'),
  amber: swatch('#d99a55', '#c9853e', '#1b1712'),
  pink: swatch('#f6c3c8', '#f0a9b0', '#1b1712'),
  sky: swatch('#b6e0f6', '#8fd0f2', '#1b1712'),
  wave: swatch('#7fbde6', '#5aa9dc', '#1b1712')
} satisfies Record<string, CoverColor>

export const NITOREL_COVER_LIST: CoverColor[] = Object.values(NITOREL_COVERS)

const SWATCH_STARTS = new Set(NITOREL_COVER_LIST.map((c) => c[0][1].toLowerCase()))

function hexToHsl(hex: string): [number, number, number] | null {
  let h = hex.trim().replace('#', '')
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  if (!/^[0-9a-f]{6}$/i.test(h)) return null
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = d / (1 - Math.abs(2 * l - 1))
  let hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  hue *= 60
  if (hue < 0) hue += 360
  return [hue, s, l]
}

/** Maps any saved cover color to its Nitorel swatch. */
export function toNitorelCover(color: CoverColor | undefined | null): CoverColor {
  const fallback = color?.[0]?.[1]
  if (!fallback) return NITOREL_COVERS.sky
  if (SWATCH_STARTS.has(fallback.toLowerCase())) return color as CoverColor
  const hsl = hexToHsl(fallback)
  if (!hsl) return NITOREL_COVERS.sky
  const [h, s, l] = hsl
  if (s < 0.18 || l > 0.96) {
    if (l < 0.45) return NITOREL_COVERS.ink
    if (l < 0.72) return NITOREL_COVERS.inkSoft
    return NITOREL_COVERS.paper
  }
  if (h < 20 || h >= 300) return NITOREL_COVERS.pink
  if (h < 45) return l < 0.6 ? NITOREL_COVERS.amber : NITOREL_COVERS.peach
  if (h < 70) return NITOREL_COVERS.peach
  if (h < 175) return NITOREL_COVERS.wave
  if (h < 215) return NITOREL_COVERS.sky
  if (h < 300) return l > 0.7 ? NITOREL_COVERS.sky : NITOREL_COVERS.wave
  return NITOREL_COVERS.sky
}

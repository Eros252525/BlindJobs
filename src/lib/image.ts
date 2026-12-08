// Photos chosen in the browser, made small enough to send: a phone photo of an ID is
// often 3–8 MB; shrunk to at most 1600 pixels on its longest side, as JPEG, it is
// about 200–500 KB and every word on the ID is still readable.

export const PHOTO_TYPES = 'image/jpeg,image/png,image/webp'
const MAX_INPUT = 20 * 1024 * 1024
const MAX_OUTPUT = 1_400_000 // the server refuses larger (gateway.ts)

export class PhotoError extends Error {}

export interface ShrunkPhoto { dataUrl: string; type: 'image/jpeg'; size: number; name: string }

async function encode(bitmap: ImageBitmap, longest: number, quality: number): Promise<string> {
  const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const g = canvas.getContext('2d')
  if (!g) throw new PhotoError('This browser cannot prepare the photo. Try another browser.')
  g.fillStyle = '#fff'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', quality)
}

/** The photo as a JPEG data URL small enough to send. Throws a PhotoError in words to show. */
export async function shrinkPhoto(file: File): Promise<ShrunkPhoto> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new PhotoError('Choose a photo saved as JPG, PNG or WebP.')
  if (file.size > MAX_INPUT) throw new PhotoError('That photo is too large. Choose one under 20 MB.')
  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(file) } catch { throw new PhotoError('This photo could not be opened. Take it again, or choose another one.') }
  try {
    for (const [longest, quality] of [[1600, 0.85], [1200, 0.75], [1000, 0.65]] as const) {
      const dataUrl = await encode(bitmap, longest, quality)
      const size = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75)
      if (dataUrl.length <= MAX_OUTPUT) return { dataUrl, type: 'image/jpeg', size, name: file.name.replace(/\.[^.]+$/, '') + '.jpg' }
    }
    throw new PhotoError('That photo could not be made small enough. Take it again, closer to the ID.')
  } finally { bitmap.close() }
}

/** Opens a data URL in a new tab (browsers block opening data URLs directly). */
export function openDataUrl(dataUrl: string) {
  const [head, body] = dataUrl.split(',')
  const type = head.match(/^data:([^;]+)/)?.[1] || 'application/octet-stream'
  const bytes = Uint8Array.from(atob(body), c => c.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

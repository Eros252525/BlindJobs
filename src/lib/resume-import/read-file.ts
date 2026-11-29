// The text of a resume file the applicant chose: PDF, Word (.docx) or plain text.
// Read on the applicant's own device; the file is not sent anywhere to be read.
//
// PDF uses Mozilla's PDF.js, loaded only when a PDF is chosen. A .docx is a zip of
// XML files; its text is in word/document.xml, unzipped with the browser's own
// DecompressionStream, so no Word library is needed.

export const RESUME_TYPES = '.pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain'
export const MAX_READ_BYTES = 5 * 1024 * 1024
/** Largest file kept for employers to download (stored as text, about a third larger). */
export const MAX_ATTACH_BYTES = 2 * 1024 * 1024

export class ResumeFileError extends Error {}

export async function readResumeText(file: File): Promise<string> {
  if (file.size > MAX_READ_BYTES) throw new ResumeFileError('This file is larger than 5 MB. Save a smaller copy, for example without pictures, and try again.')
  const name = file.name.toLowerCase()
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return readPdf(file)
  if (name.endsWith('.docx')) return readDocx(file)
  if (name.endsWith('.doc')) throw new ResumeFileError('Old Word files (.doc) cannot be read. In Word, choose Save As and pick "Word Document (.docx)" or PDF.')
  if (name.endsWith('.txt') || file.type.startsWith('text/')) return file.text()
  throw new ResumeFileError('Choose a PDF, a Word file (.docx) or a text file.')
}

async function readPdf(file: File): Promise<string> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  let doc
  try { doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise }
  catch (e: any) {
    if (e?.name === 'PasswordException') throw new ResumeFileError('This PDF is protected with a password. Save a copy without the password and try again.')
    throw new ResumeFileError('This PDF could not be opened. It may be damaged; try saving it again.')
  }
  const lines: string[] = []
  for (let i = 1; i <= Math.min(doc.numPages, 10); i++) {
    const content = await (await doc.getPage(i)).getTextContent()
    // A new line when the text moves down the page, or the PDF marks one
    let line = '', lastY: number | null = null
    for (const item of content.items as any[]) {
      if (typeof item.str !== 'string') continue
      const y = item.transform?.[5] ?? 0
      if (lastY !== null && Math.abs(y - lastY) > 2 && line.trim()) { lines.push(line); line = '' }
      line += (line && !line.endsWith(' ') && item.str && !item.str.startsWith(' ') ? ' ' : '') + item.str
      lastY = y
      if (item.hasEOL && line.trim()) { lines.push(line); line = ''; lastY = null }
    }
    if (line.trim()) lines.push(line)
  }
  await doc.destroy()
  return lines.join('\n')
}

// ── .docx ────────────────────────────────────────────────────────────────────

async function readDocx(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer())
  const xml = await unzipEntry(buf, 'word/document.xml')
  if (xml === null) throw new ResumeFileError('This Word file could not be read. Try saving it again, or save it as PDF.')
  return xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
}

/** One file out of a zip, as text, or null if it is not there. */
async function unzipEntry(buf: Uint8Array, wanted: string): Promise<string | null> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  // End of central directory: the last record of the zip, within its last 64 KB
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) return null
  const count = view.getUint16(eocd + 10, true)
  let p = view.getUint32(eocd + 16, true)
  const decoder = new TextDecoder()
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) return null
    const method = view.getUint16(p + 10, true)
    const size = view.getUint32(p + 20, true)
    const nameLen = view.getUint16(p + 28, true), extraLen = view.getUint16(p + 30, true), commentLen = view.getUint16(p + 32, true)
    const local = view.getUint32(p + 42, true)
    const name = decoder.decode(buf.subarray(p + 46, p + 46 + nameLen))
    if (name === wanted) {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
      const data = buf.subarray(start, start + size)
      if (method === 0) return decoder.decode(data)
      if (method !== 8 || typeof DecompressionStream === 'undefined') return null
      const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
      return await new Response(stream).text()
    }
    p += 46 + nameLen + extraLen + commentLen
  }
  return null
}

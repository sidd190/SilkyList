import { categories, cloths, defaultCloth, inks, legacyInks, reach, symmetries, maxPoints, maxStrokes } from './silk.mjs'

const colors = new Set([...inks, ...legacyInks])
const limits = { title: 72, author: 48, description: 480, category: 24, link: 512 }
const format = 'SilkyList/1'
const byteLimit = 400_000

export function validStrokes(strokes) {
  return Array.isArray(strokes) && strokes.length <= maxStrokes &&
    strokes.every(stroke => stroke && colors.has(stroke.ink) && symmetries.includes(stroke.symmetry) &&
      Array.isArray(stroke.points) && stroke.points.length >= 2 && stroke.points.length <= maxPoints &&
      stroke.points.every(point => Array.isArray(point) && point.length === 2 &&
        point.every(value => Number.isFinite(value) && value >= reach[0] && value <= reach[1])))
}

export function validLink(link) {
  if (!link) return true
  try {
    const url = new URL(link)
    return link.length <= limits.link && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
  } catch {
    return false
  }
}

function cleanDrawing(strokes) {
  if (!validStrokes(strokes)) throw new Error('Invalid drawing data.')
  return strokes.map(({ ink, symmetry, points }) => ({ ink, symmetry, points }))
}

function cleanDraft(data) {
  const fields = {}
  for (const [key, limit] of Object.entries(limits)) {
    const value = data.fields?.[key]
    if (typeof value !== 'string' || value.length > limit) throw new Error('Invalid project details.')
    fields[key] = value
  }
  if (fields.category && !categories.includes(fields.category)) throw new Error('Unknown discipline.')
  if (!validLink(fields.link)) throw new Error('Use a complete HTTP or HTTPS project URL, or leave it blank.')
  if (!colors.has(data.ink) || !symmetries.includes(data.symmetry)) throw new Error('Unknown drawing tool.')
  const cloth = data.cloth ?? defaultCloth
  if (!cloths.some(({ id }) => id === cloth)) throw new Error('Unknown cloth.')
  const strokes = cleanDrawing(data.strokes)
  const undone = cleanDrawing(data.undone)
  if (strokes.length + undone.length > maxStrokes) throw new Error('Too many strokes.')
  return { fields, strokes, undone, cloth, ink: inks.includes(data.ink) ? data.ink : inks[0], symmetry: data.symmetry }
}

function checkSize(blob) {
  if (blob.size > byteLimit) throw new Error('SilkyList project files can be at most 400 KB.')
  return blob
}

export function projectFile(draft) {
  return checkSize(new Blob([JSON.stringify({ format, ...cleanDraft(draft) })], { type: 'application/json' }))
}

export async function readProjectFile(file) {
  const text = await checkSize(file).text()
  let data
  try { data = JSON.parse(text) } catch { throw new Error('Choose a SilkyList JSON file.') }
  if (data?.format !== format) throw new Error('Unsupported file. Choose a SilkyList v1 project.')
  return cleanDraft(data)
}

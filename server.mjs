import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { categories, inks, maxPoints, maxStrokes, sampleSilk, symmetries } from './public/silk.mjs'

const staticFiles = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/app.mjs', ['app.mjs', 'text/javascript']],
  ['/silk.mjs', ['silk.mjs', 'text/javascript']]
].map(([path, [file, type]]) => [
  path, [readFileSync(new URL(`./public/${file}`, import.meta.url)), `${type}; charset=utf-8`]
]))

const examples = [
  ['Field recordings', 'Mina Park', 'Design', 'An index of rain, empty stations, and other sounds that get left out of maps.'],
  ['A small web atlas', 'Eli Ross', 'Engineering', 'Mapping the hyperlinks between independent websites, one neighborhood at a time.'],
  ['Studies in repetition', 'Ana Costa', 'Experiments', 'A series of drawings made by repeating one movement until it becomes a pattern.'],
  ['Margins of a manual', 'R. Iyer', 'Writing', 'Notes on the tiny design decisions that make software documentation easier to live with.']
]

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function requiredText(payload, name, max) {
  const value = typeof payload[name] === 'string' ? payload[name].trim() : ''
  if (!value || value.length > max) throw new HttpError(400, `Enter ${name} using 1–${max} characters.`)
  return value
}

function validate(payload) {
  if (!payload || typeof payload !== 'object') throw new HttpError(400, 'Enter project details.')
  const title = requiredText(payload, 'title', 72)
  const author = requiredText(payload, 'author', 48)
  const description = requiredText(payload, 'description', 480)
  const { category, strokes } = payload
  if (!categories.includes(category)) throw new HttpError(400, 'Choose a discipline.')
  if (!Array.isArray(strokes) || strokes.length < 1 || strokes.length > maxStrokes ||
      !strokes.every(stroke => stroke && inks.includes(stroke.ink) && symmetries.includes(stroke.symmetry) &&
        Array.isArray(stroke.points) && stroke.points.length >= 2 && stroke.points.length <= maxPoints &&
        stroke.points.every(point => Array.isArray(point) && point.length === 2 &&
          point.every(value => typeof value === 'number' && value >= 0 && value <= 1)))) {
    throw new HttpError(400, 'Draw a cover before publishing.')
  }

  const link = typeof payload.link === 'string' ? payload.link.trim() : ''
  if (link) {
    let url
    try { url = new URL(link) } catch { throw new HttpError(400, 'Enter a complete project URL.') }
    if (link.length > 512 || !['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
      throw new HttpError(400, 'Use an HTTP or HTTPS project URL.')
    }
  }
  return {
    title, author, description, category, link,
    strokes: strokes.map(({ ink, symmetry, points }) => ({ ink, symmetry, points }))
  }
}

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new HttpError(415, 'Send JSON.')
  }
  let size = 0
  const chunks = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > 320_000) {
      req.resume()
      throw new HttpError(413, 'This drawing exceeds the upload limit.')
    }
    chunks.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(chunks)) } catch { throw new HttpError(400, 'Invalid JSON.') }
}

function getOwner(req, res) {
  const owner = /(?:^|;\s*)silky_owner=([a-f0-9-]{36})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1]
  if (owner) return owner
  const id = randomUUID()
  const secure = process.env.SECURE_COOKIES === '1' ? '; Secure' : ''
  res.setHeader('Set-Cookie', `silky_owner=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000${secure}`)
  return id
}

function json(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(payload))
}

export function createApp({ dbPath = ':memory:', seed = true } = {}) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.function('fold_text', { deterministic: true }, text => text.normalize('NFKC').toLowerCase())
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL,
      author TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL,
      link TEXT NOT NULL, strokes TEXT NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bookmarks (
      owner TEXT NOT NULL, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      PRIMARY KEY (owner, project_id)
    );
    CREATE INDEX IF NOT EXISTS project_feed ON projects(created_at DESC, id DESC);
  `)
  const insert = db.prepare('INSERT OR IGNORE INTO projects VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  if (seed) {
    examples.forEach(([title, author, category, description], index) => {
      insert.run(`sample-${index + 1}`, 'demo', title, author, category, description, '',
        JSON.stringify(sampleSilk(index)), examples.length - index)
    })
  }
  const projectFields = `
    p.id, p.title, p.author, p.category, p.description, p.link, p.strokes,
    p.created_at, p.owner = ? AS mine, b.owner IS NOT NULL AS saved
  `
  const detail = db.prepare(`SELECT ${projectFields} FROM projects p
    LEFT JOIN bookmarks b ON b.project_id = p.id AND b.owner = ? WHERE p.id = ?`)
  const list = db.prepare(`SELECT ${projectFields} FROM projects p
    LEFT JOIN bookmarks b ON b.project_id = p.id AND b.owner = ?
    WHERE (? = '' OR p.category = ?)
      AND (? = '' OR instr(fold_text(p.title || ' ' || p.author || ' ' || p.description), fold_text(?)) > 0)
      AND (? = 0 OR b.owner IS NOT NULL)
      AND (? = 0 OR p.owner = ?)
    ORDER BY p.created_at DESC, p.id DESC LIMIT 13 OFFSET ?`)
  const find = db.prepare('SELECT owner FROM projects WHERE id = ?')
  const update = db.prepare(`UPDATE projects SET title = ?, author = ?, category = ?,
    description = ?, link = ?, strokes = ? WHERE id = ? AND owner = ?`)
  const remove = db.prepare('DELETE FROM projects WHERE id = ? AND owner = ?')
  const save = db.prepare('INSERT OR IGNORE INTO bookmarks VALUES (?, ?)')
  const unsave = db.prepare('DELETE FROM bookmarks WHERE owner = ? AND project_id = ?')

  const serialize = row => ({ ...row, mine: Boolean(row.mine), saved: Boolean(row.saved), strokes: JSON.parse(row.strokes) })

  const server = createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'")
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    try {
      if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host ?? '')) {
        throw new HttpError(403, 'Open SilkyList from localhost.')
      }
      const { pathname, searchParams } = new URL(req.url, 'http://localhost')
      const staticFile = staticFiles.get(pathname === '/studio' || /^\/p\/[\w-]+$/.test(pathname) ? '/' : pathname)
      if (staticFile && ['GET', 'HEAD'].includes(req.method)) {
        const [body, type] = staticFile
        res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length })
        res.end(req.method === 'HEAD' ? undefined : body)
        return
      }

      if (!pathname.startsWith('/api/')) throw new HttpError(404, 'Page not found.')
      if (!['GET', 'HEAD'].includes(req.method) && req.headers['sec-fetch-site'] === 'cross-site') {
        throw new HttpError(403, 'Open SilkyList to make changes.')
      }
      const owner = getOwner(req, res)
      if (pathname === '/api/projects') {
        if (req.method === 'GET') {
          const category = searchParams.get('category') ?? ''
          const search = (searchParams.get('q') ?? '').slice(0, 100)
          const page = Number(searchParams.get('page') ?? 1)
          if (!Number.isSafeInteger(page) || page < 1 || page > 10_000) throw new HttpError(400, 'Invalid page.')
          const rows = list.all(owner, owner, category, category, search, search,
            Number(searchParams.get('saved') === '1'), Number(searchParams.get('mine') === '1'), owner, (page - 1) * 12)
          json(res, 200, { projects: rows.slice(0, 12).map(serialize), next: rows.length > 12 })
          return
        }
        if (req.method === 'POST') {
          const project = validate(await readJson(req))
          // Prevent anonymous cross-site forms from creating records. The JSON content type
          // requires a preflight for cross-origin JavaScript, and this service grants no CORS access.
          const id = randomUUID()
          insert.run(id, owner, project.title, project.author, project.category, project.description,
            project.link, JSON.stringify(project.strokes), Date.now())
          json(res, 201, serialize(detail.get(owner, owner, id)))
          return
        }
        throw new HttpError(405, 'Method not allowed.')
      }

      const route = /^\/api\/projects\/([\w-]+)(\/bookmark)?$/.exec(pathname)
      if (!route) throw new HttpError(404, 'Page not found.')
      const [, id, bookmark] = route
      if (!find.get(id)) throw new HttpError(404, 'Project not found.')
      if (bookmark && ['PUT', 'DELETE'].includes(req.method)) {
        if (req.headers['content-type'] !== 'application/json') throw new HttpError(415, 'Send JSON.')
        if (req.method === 'PUT') save.run(owner, id)
        else unsave.run(owner, id)
        json(res, 200, { saved: req.method === 'PUT' })
        return
      }
      if (!bookmark && req.method === 'GET') {
        json(res, 200, serialize(detail.get(owner, owner, id)))
        return
      }
      if (!bookmark && req.method === 'PUT') {
        if (find.get(id).owner !== owner) throw new HttpError(403, 'Only the author can edit this project.')
        const project = validate(await readJson(req))
        const result = update.run(project.title, project.author, project.category, project.description,
          project.link, JSON.stringify(project.strokes), id, owner)
        if (!result.changes) throw new HttpError(404, 'Project not found.')
        json(res, 200, serialize(detail.get(owner, owner, id)))
        return
      }
      if (!bookmark && req.method === 'DELETE') {
        if (req.headers['content-type'] !== 'application/json') throw new HttpError(415, 'Send JSON.')
        if (!remove.run(id, owner).changes) throw new HttpError(403, 'Only the author can remove this project.')
        json(res, 200, {})
        return
      }
      throw new HttpError(405, 'Method not allowed.')
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error)
      if (!res.headersSent) json(res, error.status ?? 500, { error: error.status ? error.message : 'The request could not be completed.' })
      else res.end()
    }
  })
  server.on('close', () => db.close())
  return server
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createApp({ dbPath: process.env.DATABASE_PATH ?? 'data/silkylist.db', seed: process.env.SEED_EXAMPLES !== '0' })
  const host = '127.0.0.1'
  server.listen(Number(process.env.PORT ?? 3000), host, () => {
    console.log(`SilkyList is available at http://${host}:${server.address().port}`)
  })
}

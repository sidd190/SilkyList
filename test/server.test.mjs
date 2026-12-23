import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { get } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { createApp } from '../server.mjs'
import { sampleSilk } from '../public/silk.mjs'

async function start(options) {
  const app = createApp(options)
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  return { app, base: `http://127.0.0.1:${app.address().port}` }
}

function close(app) {
  return new Promise((resolve, reject) => app.close(error => error ? reject(error) : resolve()))
}

function client(base) {
  let cookie
  return async (path = '', { method = 'GET', body, headers = {}, resource = 'projects' } = {}) => {
    if (cookie) headers.Cookie = cookie
    if (method !== 'GET') headers['Content-Type'] ??= 'application/json'
    const response = await fetch(`${base}/api/${resource}${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body)
    })
    const received = response.headers.get('set-cookie')
    if (received) {
      assert.match(received, /HttpOnly; SameSite=Strict/)
      cookie = received.split(';')[0]
    }
    return [response.status, await response.json(), cookie]
  }
}

const valid = {
  title: 'Night-shift drawings', author: 'M. Téstér', category: 'Experiments',
  description: 'Drawings made during a quiet shift.', link: 'https://example.com/project',
  strokes: sampleSilk(0), cloth: 'lac'
}

test('publish, browse, save, edit, and delete with browser-scoped ownership', async t => {
  const { app, base } = await start({ seed: false })
  t.after(() => close(app))
  const owner = client(base)
  const visitor = client(base)
  const [status, project] = await owner('', { method: 'POST', body: valid })
  assert.equal(status, 201)
  assert.equal(project.mine, true)
  assert.equal(project.cloth, 'lac')
  const path = `/${project.id}`

  const [, matching] = await visitor('?q=QUIET&category=Experiments')
  assert.equal(matching.projects.length, 1)
  assert.equal(matching.projects[0].mine, false)
  assert.equal((await visitor('?q=M.%20T%C3%89ST%C3%89R'))[1].projects.length, 1)
  assert.equal((await visitor('?category=Design'))[1].projects.length, 0)

  assert.equal((await visitor(`${path}/bookmark`, { method: 'PUT' }))[1].saved, true)
  assert.equal((await visitor(`${path}/bookmark`, { method: 'PUT' }))[1].saved, true)
  assert.equal((await visitor('?saved=1'))[1].projects.length, 1)
  assert.equal((await owner('?saved=1'))[1].projects.length, 0)
  assert.equal((await owner('?mine=1'))[1].projects.length, 1)
  assert.equal((await visitor('?mine=1'))[1].projects.length, 0)

  assert.equal((await visitor(path, { method: 'PUT', body: valid }))[0], 403)
  assert.equal((await visitor(path, { method: 'DELETE' }))[0], 403)
  const changed = { ...valid, title: 'Edited drawing', cloth: 'leaf' }
  assert.equal((await owner(path, { method: 'PUT', body: changed }))[0], 200)
  assert.equal((await visitor(path))[1].title, changed.title)
  assert.equal((await visitor(path))[1].cloth, 'leaf')
  assert.equal((await visitor(`${path}/bookmark`, { method: 'DELETE' }))[1].saved, false)
  assert.equal((await visitor(`${path}/bookmark`, { method: 'PUT' }))[1].saved, true)
  assert.equal((await owner(path, { method: 'DELETE' }))[0], 200)
  assert.equal((await visitor(path))[0], 404)
  assert.equal((await visitor('?saved=1'))[1].projects.length, 0)
})

test('validates input, upload size, write content types, and cross-site writes', async t => {
  const { app, base } = await start({ seed: false })
  t.after(() => close(app))
  const send = client(base)
  const goodStroke = valid.strokes[0]
  for (const patch of [
    { title: ' '.repeat(3) }, { title: 'x'.repeat(73) }, { category: 'Music' }, { cloth: 'tartan' },
    { link: 'javascript:alert(1)' }, { link: 'https://u:p@example.com' },
    { strokes: [] }, { strokes: [{ ...goodStroke, symmetry: 3 }] },
    { strokes: [{ ...goodStroke, ink: 'black' }] },
    { strokes: [{ ...goodStroke, points: [[0, 0], [2.01, 1]] }] }
  ]) {
    assert.equal((await send('', { method: 'POST', body: { ...valid, ...patch } }))[0], 400)
  }
  assert.equal((await send('', { method: 'POST', body: { ...valid, description: 'x'.repeat(410_000) } }))[0], 413)
  assert.equal((await send('', { method: 'POST', body: valid, headers: { 'Content-Type': 'text/plain' } }))[0], 415)
  assert.equal((await send('', { method: 'POST', body: valid, headers: { 'Sec-Fetch-Site': 'cross-site' } }))[0], 403)
  assert.equal((await send('?page=0'))[0], 400)
  const [foreignHostResponse] = await once(get(`${base}/api/projects`, { headers: { Host: 'unrecognized.test' } }), 'response')
  foreignHostResponse.resume()
  assert.equal(foreignHostResponse.statusCode, 403)
  assert.equal((await send())[1].projects.length, 0)
})

test('retains projects, ownership, and bookmarks after restart; feed paginates', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'silkylist-'))
  const options = { dbPath: join(directory, 'test.db') }
  let running
  try {
    running = await start(options)
    const send = client(running.base)
    const [, project, owner] = await send('', { method: 'POST', body: valid })
    await send(`/${project.id}/bookmark`, { method: 'PUT' })
    for (let number = 0; number < 12; number++) {
      assert.equal((await send('', { method: 'POST', body: { ...valid, title: `Project ${number}` } }))[0], 201)
    }
    const [, pageOne] = await send()
    const [, pageTwo] = await send('?page=2')
    assert.equal(pageOne.projects.length, 12)
    assert.equal(pageOne.next, true)
    assert.equal(pageTwo.projects.length, 7)
    assert.equal(pageTwo.next, false)
    assert.equal(new Set([...pageOne.projects, ...pageTwo.projects].map(({ id }) => id)).size, 19)
    await close(running.app)
    running = undefined
    running = await start(options)
    const [, restored] = await client(running.base)(`/${project.id}`, { headers: { Cookie: owner } })
    assert.equal(restored.title, valid.title)
    assert.equal(restored.mine, true)
    assert.equal(restored.saved, true)
  } finally {
    if (running) await close(running.app)
    rmSync(directory, { recursive: true, force: true })
  }
})

test('groups published work by maker and keeps follows private', async t => {
  const { app, base } = await start({ seed: false })
  t.after(() => close(app))
  const author = client(base)
  const visitor = client(base)
  const otherVisitor = client(base)
  const [, project, ownerCookie] = await author('', { method: 'POST', body: valid })
  const [, second] = await author('', { method: 'POST', body: { ...valid, title: 'Another work' } })
  const [, namesake] = await otherVisitor('', { method: 'POST', body: valid })
  assert.equal(project.makerId, second.makerId)
  assert.notEqual(project.makerId, namesake.makerId)
  assert.ok(!ownerCookie.includes(project.makerId))
  const path = `/${project.makerId}`
  const resource = 'makers'
  const [, directory] = await visitor('?q=T%C3%89ST%C3%89R', { resource })
  assert.equal(directory.makers.length, 2)
  const [, profile] = await visitor(path, { resource })
  assert.equal(profile.name, valid.author)
  assert.equal(profile.following, false)
  assert.equal(Object.hasOwn(profile, 'owner'), false)
  assert.equal((await author(`${path}/follow`, { method: 'PUT', resource }))[0], 403)
  assert.equal((await visitor(`${path}/follow`, { method: 'PUT', resource }))[1].following, true)
  assert.equal((await visitor(`${path}/follow`, { method: 'PUT', resource }))[1].following, true)
  assert.deepEqual(new Set((await visitor('?following=1'))[1].projects.map(item => item.id)), new Set([project.id, second.id]))
  assert.equal((await otherVisitor('?following=1'))[1].projects.length, 0)
  assert.equal((await visitor(`?maker=${project.makerId}`))[1].projects.length, 2)
  assert.equal((await visitor(`${path}/follow`, { method: 'DELETE', resource }))[1].following, false)
  assert.equal((await visitor('?following=1'))[1].projects.length, 0)
})

test('adds the default cloth to projects stored before cloths existed', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'silkylist-'))
  const dbPath = join(directory, 'old.db')
  let app
  try {
    const old = new DatabaseSync(dbPath)
    old.exec(`CREATE TABLE projects (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL,
      author TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL,
      link TEXT NOT NULL, strokes TEXT NOT NULL, created_at INTEGER NOT NULL)`)
    old.prepare('INSERT INTO projects VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('old-1', 'someone', 'Kept', 'A', 'Design', 'D', '', JSON.stringify(valid.strokes), 1)
    old.close()
    const running = await start({ dbPath, seed: false })
    app = running.app
    const [, project] = await client(running.base)('/old-1')
    assert.equal(project.title, 'Kept')
    assert.equal(project.cloth, 'indigo')
  } finally {
    if (app) await close(app)
    rmSync(directory, { recursive: true, force: true })
  }
})

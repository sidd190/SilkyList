import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createApp } from '../server.mjs'

const screenshots = process.env.SILKY_SCREENSHOTS
if (screenshots) mkdirSync(screenshots, { recursive: true })
const server = createApp()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = `http://127.0.0.1:${server.address().port}`
const errors = []
let browser

async function open(options) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', error => errors.push(error.message))
  return page
}

async function fits(page, name) {
  const [actual, available] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
  assert.equal(actual, available, `${name} fits the viewport`)
  if (screenshots) await page.screenshot({ path: join(screenshots, `${name}.png`), fullPage: true })
}

const draft = (page, key = 'new') => page.evaluate(k => JSON.parse(localStorage.getItem(`silky-draft:${k}`)), key)
const button = (page, name) => page.getByRole('button', { name, exact: true })
const heading = (page, name) => page.getByRole('heading', { name, exact: true }).waitFor()
const picture = page => page.locator('#sheet').screenshot().then(image => image.toString('base64'))

async function loop(page, wide = .14, tall = .2) {
  const box = await page.locator('#sheet').boundingBox()
  const at = angle => [box.x + box.width / 2 + Math.sin(angle) * wide * box.height, box.y + box.height * .5 + Math.cos(angle) * tall * box.height]
  await page.mouse.move(...at(0))
  await page.mouse.down()
  for (let step = 1; step <= 24; step++) await page.mouse.move(...at(step / 24 * Math.PI * 2))
  await page.mouse.up()
}

async function details(page, title, author) {
  await page.getByLabel('Project name').fill(title)
  await page.getByLabel('Your name').fill(author)
  await page.locator('#project-form [name=category]').selectOption('Design')
  await page.getByLabel('About the project').fill('A small atlas of braided thread experiments.')
}

async function draws() {
  const page = await open({ reducedMotion: 'reduce' })
  await page.goto(`${url}/studio`)
  const bare = await picture(page)
  await loop(page)
  assert.notEqual(await picture(page), bare)
  assert.equal((await draft(page)).strokes.length, 1)
  await button(page, 'Sky').click()
  await button(page, '8-way symmetry').click()
  await button(page, 'Leaf cloth').click()
  await loop(page, .2, .1)
  const two = await draft(page)
  assert.deepEqual([two.strokes.length, two.strokes[1].symmetry, two.strokes[1].ink, two.cloth], [2, 8, '#6fd0ff', 'leaf'])

  await button(page, 'Undo').click()
  assert.equal((await draft(page)).undone.length, 1)
  await button(page, 'Redo').click()
  assert.equal((await draft(page)).strokes.length, 2)
  await button(page, 'Clear').click()
  assert.equal((await draft(page)).strokes.length, 0)
  await page.reload()
  await button(page, 'Undo').click()
  assert.equal((await draft(page)).strokes.length, 2, 'a cleared silk survives a reload and comes back')

  const box = await page.locator('#sheet').boundingBox()
  await page.mouse.click(box.x + box.width * .6, box.y + box.height * .4)
  assert.equal((await draft(page)).strokes.length, 3, 'a tap leaves a knot')

  await page.locator('#sheet').focus()
  for (const key of ['ArrowUp', 'Space', 'ArrowRight', 'ArrowRight', 'ArrowUp', 'Space']) await page.keyboard.press(key)
  assert.equal((await draft(page)).strokes.length, 4)
  await page.keyboard.press('z')
  assert.equal((await draft(page)).strokes.length, 3)

  await page.setViewportSize({ width: 1100, height: 700 })
  await loop(page)
  assert.equal((await draft(page)).strokes.length, 4, 'drawing still works after a resize')
  await page.context().close()
}

async function moves() {
  const page = await open()
  await page.goto(url)
  await page.waitForTimeout(1500)
  await button(page, 'Sound off').click()
  await loop(page)
  assert.equal((await draft(page)).strokes.length, 1, 'the opening silk is not saved as the visitor\'s work')
  await page.waitForTimeout(2200)
  const drawn = await picture(page)
  await button(page, 'Clear').click()
  await page.waitForTimeout(850)
  const sliding = await picture(page)
  assert.notEqual(sliding, drawn, 'the silk slides while clearing')
  await button(page, 'Undo').click()
  assert.equal((await draft(page)).strokes.length, 1, 'undo works in the middle of the slide')
  await button(page, 'Breathe').click()
  await page.waitForTimeout(1500)
  await loop(page)
  await button(page, 'Breathe').click()
  assert.equal((await draft(page)).strokes.length, 3, 'breathing and drawing can overlap')
  await page.getByRole('link', { name: 'Field recordings' }).click()
  await heading(page, 'Field recordings')
  await page.goBack()
  await heading(page, 'The shelf')
  assert.equal(await button(page, 'Sound on').getAttribute('aria-pressed'), 'true')
  await page.context().close()
}

async function browses() {
  const page = await open({ reducedMotion: 'reduce' })
  await page.goto(url)
  await heading(page, 'Field recordings')
  await fits(page, 'home-desktop')
  await page.getByRole('link', { name: 'Makers', exact: true }).click()
  await page.getByRole('link', { name: 'Mina Park' }).click()
  await page.getByRole('button', { name: 'Follow maker' }).click()
  await page.getByText('Their projects will appear in Following.').waitFor()
  await fits(page, 'maker-desktop')
  await page.goto(`${url}/?following=1#directory`)
  await heading(page, 'Field recordings')
  assert.equal(await page.locator('#projects li').count(), 1)
  await button(page, 'Everyone').click()
  await heading(page, 'A small web atlas')
  await page.getByRole('searchbox').fill('atlas')
  await button(page, 'Search').click()
  await page.waitForFunction(() => document.querySelectorAll('#projects li').length === 1)
  await page.goto(`${url}/p/nothing-here`)
  await heading(page, 'Project unavailable')
  for (const [width, print, name] of [[320, 1, 'Eclipse'], [740, 3, 'Relay']]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(url)
    await heading(page, 'Field recordings')
    await fits(page, `home-${width}`)
    await page.goto(`${url}/studio?print=${print}`)
    await page.getByText(`${name} loaded`).waitFor()
    await fits(page, `studio-${width}`)
    assert.ok((await draft(page)).strokes.length > 1)
  }
  await page.context().close()
}

async function publishes() {
  const page = await open({ reducedMotion: 'reduce' })
  await page.goto(`${url}/studio`)
  await button(page, 'Publish').click()
  await page.getByText('Draw something first').waitFor()
  await button(page, 'Lac red cloth').click()
  await loop(page)
  await button(page, 'Publish').click()
  await details(page, 'Braided notebook', 'Sam Tester')
  await page.reload()
  assert.equal((await draft(page)).fields.title, 'Braided notebook')
  await button(page, 'More').click()
  const [image] = await Promise.all([page.waitForEvent('download'), button(page, 'Download PNG').click()])
  assert.equal(image.suggestedFilename(), 'silkylist-cover.png')
  await page.keyboard.press('Escape')
  await button(page, 'Publish').click()
  await fits(page, 'publish-desktop')
  await button(page, 'Publish project').click()
  await heading(page, 'Braided notebook')
  const link = page.url()
  await fits(page, 'detail-desktop')
  await button(page, 'Save project').click()
  await page.getByText('Project saved.', { exact: true }).waitFor()
  await page.goto(`${url}/?saved=1#directory`)
  await heading(page, 'Braided notebook')

  await page.goto(link)
  await page.getByRole('link', { name: 'Edit project' }).click()
  await button(page, 'More').click()
  assert.equal(await page.locator('#import').isHidden(), true)
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Export editable file').click()])

  const fresh = await open({ reducedMotion: 'reduce' })
  await fresh.goto(`${url}/studio`)
  await loop(fresh)
  const mine = (await draft(fresh)).strokes
  await fresh.locator('#file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await fresh.getByText(/Unsupported file/).waitFor({ state: 'attached' })
  fresh.once('dialog', dialog => void dialog.dismiss())
  await fresh.locator('#file').setInputFiles(await file.path())
  await fresh.getByText(/Import cancelled/).waitFor({ state: 'attached' })
  assert.deepEqual((await draft(fresh)).strokes, mine)
  fresh.once('dialog', dialog => void dialog.accept())
  await fresh.locator('#file').setInputFiles(await file.path())
  await fresh.getByText(/Draft imported/).waitFor({ state: 'attached' })
  assert.equal((await draft(fresh)).cloth, 'lac')
  await button(fresh, 'Publish').click()
  await fresh.getByLabel('Your name').fill('Second browser')
  await button(fresh, 'Publish project').click()
  await heading(fresh, 'Braided notebook')
  assert.notEqual(fresh.url(), link)
  await fresh.goto(link)
  await heading(fresh, 'Braided notebook')
  assert.equal(await fresh.getByRole('link', { name: 'Edit project' }).count(), 0)
  await fresh.context().close()

  await page.keyboard.press('Escape')
  await button(page, 'Details').click()
  await page.getByLabel('Project name').fill('Braided notebook, revised')
  await button(page, 'Save changes').click()
  await heading(page, 'Braided notebook, revised')
  page.once('dialog', dialog => void dialog.accept())
  await button(page, 'Remove project').click()
  await page.getByText('Projects published from this browser appear here.').waitFor()
  await page.goto(link)
  await heading(page, 'Project unavailable')
  await page.context().close()
}

async function touches() {
  const page = await open({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  await page.goto(`${url}/makers`)
  await heading(page, 'Mina Park')
  await fits(page, 'makers-mobile')
  await page.goto(`${url}/p/sample-3`)
  await heading(page, 'Studies in repetition')
  await fits(page, 'detail-mobile')
  await page.goto(url)
  await heading(page, 'Field recordings')
  await fits(page, 'home-mobile')
  const box = await page.locator('#sheet').boundingBox()
  const touch = await page.context().newCDPSession(page)
  const fingers = (type, ...points) => touch.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map(([x, y], id) => ({ id, x: box.x + box.width * x, y: box.y + box.height * y }))
  })
  await fingers('touchStart', [.4, .4], [.6, .6])
  for (let i = 1; i < 8; i++) await fingers('touchMove', [.4 - i * .03, .4 - i * .02], [.6 + i * .03, .6 + i * .01])
  await fingers('touchEnd')
  assert.equal((await draft(page)).strokes.length, 2, 'two fingers weave two threads')
  await page.context().close()
}

try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? '/run/current-system/sw/bin/google-chrome-stable',
    args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist']
  })
  const journeys = { draws, moves, browses, publishes, touches }
  const results = await Promise.allSettled(Object.values(journeys).map(run => run()))
  results.forEach((result, i) => console.log(result.status === 'fulfilled' ? 'pass' : 'FAIL', Object.keys(journeys)[i], result.reason?.stack ?? ''))
  assert.deepEqual(errors, [])
  assert.ok(results.every(result => result.status === 'fulfilled'))
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
}

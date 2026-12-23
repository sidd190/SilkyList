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
let browser

try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? '/run/current-system/sw/bin/google-chrome-stable'
  })
  const url = `http://127.0.0.1:${server.address().port}`
  const page = await browser.newPage({ viewport: { width: 1440, height: 1120 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))

  async function verifyFrame(target, name) {
    const size = await target.evaluate(() => ({
      actual: document.documentElement.scrollWidth,
      available: document.documentElement.clientWidth
    }))
    assert.equal(size.actual, size.available, `${name} fits the viewport`)
    if (screenshots) await target.screenshot({ path: join(screenshots, `${name}.png`), fullPage: true })
  }

  await page.goto(url)
  await page.getByRole('heading', { name: 'Field recordings' }).waitFor()
  await verifyFrame(page, 'home-desktop')
  await page.getByRole('searchbox').fill('atlas')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByRole('heading', { name: 'A small web atlas' }).waitFor()
  assert.equal(await page.locator('#projects li').count(), 1)

  await page.getByRole('link', { name: 'Open studio' }).click()
  await page.getByRole('heading', { name: 'Drawing studio' }).waitFor()
  await page.getByLabel('Project name').fill('Braided notebook')
  await page.getByLabel('Your name').fill('Sam Tester')
  await page.getByLabel('Discipline', { exact: true }).selectOption('Design')
  await page.getByLabel('About the project').fill('A small atlas of braided thread experiments.')
  const sheet = page.locator('#sheet')
  await sheet.focus()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Space')
  const box = await sheet.boundingBox()
  async function drawLoop(radius, verticalRadius) {
    await page.mouse.move(box.x + box.width * .54, box.y + box.height * (.55 + verticalRadius))
    await page.mouse.down()
    for (let step = 1; step <= 35; step++) {
      const angle = step / 35 * Math.PI * 2
      await page.mouse.move(box.x + box.width * (.54 + Math.sin(angle) * radius), box.y + box.height * (.55 + Math.cos(angle) * verticalRadius))
    }
    await page.mouse.up()
  }
  await drawLoop(.14, .21)
  await page.getByRole('button', { name: 'Undo' }).click()
  assert.equal(await page.getByRole('button', { name: 'Undo' }).isEnabled(), true)
  await page.getByRole('button', { name: 'Indigo' }).click()
  await drawLoop(.18, .32)
  await page.getByRole('button', { name: 'Moss' }).click()
  await drawLoop(.12, .24)
  await page.reload()
  assert.equal(await page.getByLabel('Project name').inputValue(), 'Braided notebook')
  assert.equal(await page.getByRole('button', { name: 'Undo' }).isEnabled(), true)
  await verifyFrame(page, 'studio-desktop')
  await page.getByRole('button', { name: 'Publish project' }).click()
  await page.getByRole('heading', { name: 'Braided notebook' }).waitFor()
  const link = page.url()
  await verifyFrame(page, 'detail-desktop')
  await page.getByRole('button', { name: 'Save project' }).click()
  await page.getByText('Project saved.', { exact: true }).waitFor()
  await page.getByRole('navigation').getByRole('link', { name: 'Saved' }).click()
  await page.getByRole('heading', { name: 'Braided notebook' }).waitFor()

  await page.goto(link)
  await page.getByRole('link', { name: 'Edit project' }).click()
  await page.getByLabel('Project name').fill('Braided notebook, revised')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('heading', { name: 'Braided notebook, revised' }).waitFor()

  const visitor = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true })
  visitor.setDefaultTimeout(6000)
  visitor.on('pageerror', error => errors.push(error.message))
  await visitor.goto(url)
  await visitor.getByRole('heading', { name: 'Braided notebook, revised' }).waitFor()
  await verifyFrame(visitor, 'home-mobile')
  await visitor.goto(link)
  await visitor.getByRole('heading', { name: 'Braided notebook, revised' }).waitFor()
  assert.equal(await visitor.getByRole('link', { name: 'Edit project' }).count(), 0)
  await verifyFrame(visitor, 'detail-mobile')
  await visitor.goto(`${url}/studio`)
  await visitor.getByRole('heading', { name: 'Drawing studio' }).waitFor()
  const touch = await visitor.context().newCDPSession(visitor)
  const mobileBox = await visitor.locator('#sheet').boundingBox()
  const startX = mobileBox.x + mobileBox.width * .52
  const startY = mobileBox.y + mobileBox.height * .53
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startX, y: startY }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: startX + 50, y: startY - 55 }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: startX + 90, y: startY + 15 }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await visitor.waitForFunction(() => !document.getElementById('undo').disabled)
  await verifyFrame(visitor, 'studio-mobile')

  page.once('dialog', dialog => void dialog.accept())
  await page.getByRole('button', { name: 'Remove project' }).click()
  await page.getByText('Projects published from this browser appear here.').waitFor()
  await visitor.goto(link)
  await visitor.getByRole('heading', { name: 'Project unavailable' }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Browser checks passed: search, pointer and keyboard input, undo, draft recovery, publish, save, edit, remove, and 360px/1440px layouts.')
} finally {
  await browser?.close()
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
}

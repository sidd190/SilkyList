import { projectFile, readProjectFile } from './project-file.mjs'
import { clothById, cloths, inks, maxPoints, maxStrokes, printCloths, prints, reach, sampleSilk, symmetries, threads } from './silk.mjs'
import { pluck, rustle } from './sound.mjs'
import { AGES, Weave, print } from './weave.mjs'

const calm = matchMedia('(prefers-reduced-motion: reduce)')

export function element(tag, text, classes) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (classes) node.className = classes
  return node
}

export function dress(node, id) {
  const cloth = clothById(id)
  for (const key of ['ground', 'text', 'band', 'deep']) node.style.setProperty(`--${key}`, cloth[key])
  node.style.setProperty('--band-text', cloth.bandText)
}

// A live silk that sleeps when nothing on it is moving.
export function surface(canvas, { cloth, view, ready, tick, redraw, signal }) {
  const weave = new Weave(canvas)
  weave.cloth = clothById(cloth)
  let frame = 0, before = 0, debt = 0, sized = false
  const aim = [...weave.light]

  function wake() { if (!frame && !signal.aborted) frame = requestAnimationFrame(run) }
  function run(now) {
    frame = 0
    const elapsed = before ? Math.min(50, now - before) : 16
    before = now
    const playing = tick(elapsed)
    if (calm.matches) weave.finish()
    else {
      debt += elapsed * .09
      weave.step(Math.floor(debt))
      debt %= 1
    }
    let turning = false
    for (const k of [0, 1]) {
      const gap = aim[k] - weave.light[k]
      weave.light[k] += gap * .07
      turning ||= Math.abs(gap) > .002
    }
    weave.render()
    if (playing || weave.busy || turning || weave.slip) wake()
    else before = 0
  }

  function fit() {
    const box = canvas.getBoundingClientRect()
    if (!box.width || !box.height) return
    const dpr = Math.min(devicePixelRatio, 2)
    weave.size(Math.round(box.width * dpr), Math.round(box.height * dpr), { ...view(box.width * dpr, box.height * dpr), dpr })
    if (sized) redraw()
    else ready()
    sized = true
    wake()
  }
  const watcher = new ResizeObserver(fit)
  watcher.observe(canvas)

  function locate(event) {
    const box = canvas.getBoundingClientRect()
    return [event.clientX - box.left, event.clientY - box.top].map((n, k) => (n * weave.dpr - weave.centre[k]) / weave.scale + .5)
  }
  canvas.addEventListener('pointermove', event => {
    if (calm.matches) return
    const point = locate(event)
    aim[0] = point[0] - .5
    aim[1] = point[1] - .5
    wake()
  }, { signal })
  canvas.addEventListener('webglcontextlost', event => event.preventDefault(), { signal })
  canvas.addEventListener('webglcontextrestored', () => { weave.setup(); fit() }, { signal })
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame)
    watcher.disconnect()
    window.gsap?.killTweensOf(weave)
    weave.dispose()
  })
  return { weave, wake, locate }
}

// Weave finished strokes again point by point, one starting shortly after another.
export function playback(weave, strokes, wait = 450) {
  let clock = 0
  const parts = strokes.map(({ ink, symmetry, points }) => ({ points, stroke: { ink, symmetry, points: [] } }))
  if (calm.matches) for (const part of parts) weave.add(part.stroke = { ...part.stroke, points: part.points })
  return {
    strokes: () => parts.filter(part => part.thread || calm.matches).map(part => part.stroke),
    stop() { for (const part of parts) if (part.thread) part.thread.closed = true; parts.playing = false; this.tick = () => false },
    tick(elapsed) {
      if (calm.matches) return false
      clock += elapsed
      let playing = false
      parts.forEach((part, index) => {
        const count = Math.min(part.points.length, Math.floor((clock - Math.min(index * wait, 6000)) * .06))
        if (count < 1) { playing = true; return }
        if (part.stroke.points.length === part.points.length) return
        while (part.stroke.points.length < count) part.stroke.points.push(part.points[part.stroke.points.length])
        part.thread ??= weave.begin(part.stroke)
        part.thread.closed = count === part.points.length
        part.thread.grow()
        playing = true
      })
      return playing
    }
  }
}

export function today() {
  const index = Math.floor(Date.now() / 86_400_000) % cloths.length
  return { index, cloth: printCloths[index] }
}

function icon(symmetry) {
  const petal = angle => {
    const at = (radius, turn) => [12 + radius * Math.cos(angle + turn), 12 + radius * Math.sin(angle + turn)].map(n => n.toFixed(2)).join(' ')
    const width = Math.min(.75, 2.2 / symmetry)
    return `M12 12Q${at(7, width)} ${at(10, 0)}Q${at(7, -width)} 12 12`
  }
  const lines = symmetry === 1 ? 'M4 15C8 3 13 21 20 8'
    : symmetry === 2 ? 'M10 4C1 5 3 12 10 12C4 13 5 19 10 20M14 4C23 5 21 12 14 12C20 13 19 19 14 20'
      : Array.from({ length: symmetry }, (_, i) => petal(i * 2 * Math.PI / symmetry - Math.PI / 2)).join('')
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', lines)
  svg.append(path)
  return svg
}

export function mountLoom({ edit, project, choice, publish, signal }) {
  const find = id => document.getElementById(id)
  const canvas = find('sheet'), status = find('draw-status'), breathText = find('breath'), cursor = find('cursor')
  const undo = find('undo'), redo = find('redo'), clear = find('clear'), breathe = find('breathe')
  const form = find('project-form'), formStatus = find('form-status'), fileStatus = find('file-status')
  const sheet = find('publish-sheet'), more = find('more-menu')
  const invite = document.querySelector('.invite')
  const daily = today()

  const draftKey = `silky-draft:${edit ?? 'new'}`
  let draft
  try { draft = JSON.parse(localStorage.getItem(draftKey)) } catch {}
  let strokes = draft?.strokes ?? project?.strokes ?? []
  let undone = draft?.undone ?? []
  let slipped = draft?.slipped ?? null
  let ink = inks.includes(draft?.ink) ? draft.ink : sampleSilk(daily.index)[0].ink
  let symmetry = draft?.symmetry ?? 6
  let cloth = draft?.cloth ?? project?.cloth ?? daily.cloth
  let ghost, reveal, breath
  const pens = new Map()

  function fillFields(fields) {
    for (const name of ['title', 'author', 'description', 'category', 'link']) form.elements[name].value = fields?.[name] ?? ''
  }
  fillFields(draft?.fields ?? project)

  const snapshot = () => ({ strokes, undone, slipped, ink, symmetry, cloth, fields: Object.fromEntries(new FormData(form)) })
  function save() {
    try { localStorage.setItem(draftKey, JSON.stringify(snapshot())) } catch {
      status.textContent = 'This browser could not save your draft.'
    }
  }

  function redraw() {
    for (const id of [...pens.keys()]) lift(id)
    reveal = undefined
    weave.redraw(strokes)
    if (ghost) ghost = playback(weave, sampleSilk(daily.index), 900)
  }

  const { weave, wake, locate } = surface(canvas, {
    cloth, signal, redraw,
    view: (width, height) => ({ centre: [width / 2, height / 2], scale: Math.min(width, height) * .96 }),
    ready() {
      if (strokes.length) reveal = playback(weave, strokes, 160)
      else if (!edit && !slipped) ghost = playback(weave, sampleSilk(daily.index), 900)
    },
    tick(elapsed) {
      let playing = false
      if (reveal && !(playing = reveal.tick(elapsed))) reveal = undefined
      if (ghost) playing = ghost.tick(elapsed) || playing
      if (breath) { inhale(elapsed); playing = true }
      return playing || pens.size > 0
    }
  })

  // The opening silk belongs to nobody. It unravels the moment someone starts their own.
  function unravel() {
    window.gsap?.getTweensOf(weave).forEach(tween => tween.progress(1))
    if (reveal) { reveal = undefined; weave.redraw(strokes) }
    if (!ghost) return
    ghost.stop()
    for (const stroke of ghost.strokes()) weave.remove(stroke, strokes)
    ghost = undefined
  }

  function refresh() {
    invite.classList.toggle('gone', Boolean(strokes.length || pens.size || breath || slipped))
    undo.disabled = !strokes.length && !slipped
    redo.disabled = !undone.length
    clear.disabled = !strokes.length
    find('download').disabled = !strokes.length
  }

  const clamp = n => Math.round(Math.max(reach[0], Math.min(reach[1], n)) * 10000) / 10000
  function lower(id, point, color = ink) {
    unravel()
    if (strokes.length + pens.size >= maxStrokes) {
      status.textContent = 'This silk is full. Undo a thread, clear it, or publish it.'
      return false
    }
    status.textContent = ''
    const stroke = { ink: color, symmetry, points: [point.map(clamp)] }
    pens.set(id, { stroke, tip: point, thread: weave.begin(stroke) })
    refresh()
    wake()
    return true
  }

  function pull(id, point, ease = 1) {
    const pen = pens.get(id)
    if (!pen) return
    pen.tip = pen.tip.map((n, k) => n + (point[k] - n) * ease)
    const next = pen.tip.map(clamp)
    const last = pen.stroke.points.at(-1)
    const moved = Math.hypot(next[0] - last[0], next[1] - last[1])
    if (moved < .006) return
    pen.stroke.points.push(next)
    pen.thread.grow()
    pluck(clothById(cloth).scale, 1 - Math.hypot(next[0] - .5, next[1] - .5) * 1.5)
    wake()
    if (pen.stroke.points.length >= maxPoints) {
      lift(id)
      lower(id, pen.tip, pen.stroke.ink)
    }
  }

  function lift(id) {
    const pen = pens.get(id)
    if (!pen) return
    pens.delete(id)
    const { stroke, thread } = pen
    if (stroke.points.length < 2) {
      // a tap leaves a small knot
      const [x, y] = stroke.points[0]
      for (let i = 1; i <= 16; i++) stroke.points.push([x + .025 * Math.sin(i * .42), y + .025 * (1 - Math.cos(i * .42))].map(clamp))
    }
    thread.closed = true
    thread.grow()
    strokes.push(stroke)
    undone = []
    slipped = null
    save()
    refresh()
    wake()
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return
    lift('keys')
    cursor.hidden = true
    if (!lower(event.pointerId, locate(event))) return
    canvas.setPointerCapture(event.pointerId)
  }, { signal })
  canvas.addEventListener('pointermove', event => {
    if (!pens.has(event.pointerId)) return
    const samples = event.getCoalescedEvents?.() ?? []
    for (const sample of samples.length ? samples : [event]) pull(event.pointerId, locate(sample), .55)
  }, { signal })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => {
      if (type === 'pointerup' && pens.get(event.pointerId)?.stroke.points.length > 1) pull(event.pointerId, locate(event))
      lift(event.pointerId)
    }, { signal })
  }

  const moves = { ArrowLeft: [-.025, 0], ArrowRight: [.025, 0], ArrowUp: [0, -.025], ArrowDown: [0, .025] }
  let spot = [.5, .5]
  function showCursor() {
    cursor.hidden = false
    cursor.style.left = `${(weave.centre[0] + (spot[0] - .5) * weave.scale) / weave.dpr}px`
    cursor.style.top = `${(weave.centre[1] + (spot[1] - .5) * weave.scale) / weave.dpr}px`
  }
  canvas.addEventListener('keydown', event => {
    const key = event.key.toLowerCase()
    if (key === 'z' || key === 'y') {
      event.preventDefault()
      ;(key === 'y' || event.shiftKey ? redo : undo).click()
    } else if (event.key === ' ') {
      event.preventDefault()
      if (event.repeat) return
      if (pens.has('keys')) {
        lift('keys')
        status.textContent = 'Thread lifted.'
      } else if (lower('keys', spot)) status.textContent = 'Thread down.'
      showCursor()
    } else if (moves[event.key]) {
      event.preventDefault()
      spot = spot.map((n, k) => Math.max(.02, Math.min(.98, n + moves[event.key][k])))
      pull('keys', spot)
      showCursor()
    }
  }, { signal })
  canvas.addEventListener('blur', () => { lift('keys'); cursor.hidden = true }, { signal })

  undo.addEventListener('click', () => {
    if (pens.size) return
    unravel()
    if (!strokes.length && slipped) {
      strokes = slipped
      slipped = null
      weave.clear()
      reveal = playback(weave, strokes, 60)
      status.textContent = 'Your silk is back.'
    } else if (strokes.length) {
      const stroke = strokes.pop()
      undone.push(stroke)
      weave.remove(stroke, strokes)
      status.textContent = 'Last thread pulled out.'
    }
    if (undo.disabled) canvas.focus()
    save()
    refresh()
    wake()
  })
  redo.addEventListener('click', () => {
    if (!undone.length || pens.size) return
    unravel()
    strokes.push(undone.pop())
    weave.add(strokes.at(-1))
    status.textContent = 'Thread restored.'
    save()
    refresh()
    wake()
  })

  function slide() {
    if (calm.matches || !window.gsap || !weave.gl) weave.clear()
    else window.gsap.to(weave, { slip: 1, duration: 1.15, ease: 'power2.in', overwrite: true, onUpdate: wake, onComplete: () => weave.clear() })
    rustle()
    wake()
  }
  clear.addEventListener('click', () => {
    if (!strokes.length) return
    rest()
    unravel()
    slipped = strokes
    strokes = []
    undone = []
    slide()
    status.textContent = 'Cleared. Undo brings it back.'
    canvas.focus()
    save()
    refresh()
  })

  // Four seconds in, six seconds out, about six breaths a minute. Each breath is one petal in a new colour.
  function inhale(elapsed) {
    breath.clock += elapsed / 1000
    if (breath.clock >= 10) {
      breath.clock -= 10
      breath.turn++
      lift('breath')
    }
    const t = breath.clock
    const swell = t < 4 ? .5 - .5 * Math.cos(Math.PI * t / 4) : .5 + .5 * Math.cos(Math.PI * (t - 4) / 6)
    const angle = breath.turn * .37 + t * .075
    const point = [.5 + (.05 + .36 * swell) * Math.cos(angle), .5 + (.05 + .36 * swell) * Math.sin(angle)]
    if (!pens.has('breath') && !lower('breath', point, inks[(inks.indexOf(ink) + breath.turn) % 6])) return rest()
    pull('breath', point)
    const words = t < 4 ? 'Breathe in' : 'Breathe out'
    if (breathText.textContent !== words) breathText.textContent = words
    breathText.style.setProperty('--swell', swell)
  }
  function rest() {
    if (!breath) return
    breath = undefined
    lift('breath')
    breathText.hidden = true
    breathe.setAttribute('aria-pressed', 'false')
  }
  breathe.addEventListener('click', () => {
    if (breath) {
      rest()
      status.textContent = 'Stopped. The threads are yours to keep.'
      refresh()
      return
    }
    breath = { clock: 0, turn: 0 }
    breathText.hidden = false
    breathText.textContent = 'Breathe in'
    breathe.setAttribute('aria-pressed', 'true')
    status.textContent = 'Follow the thread: out as you breathe in, back as you breathe out. Draw along if you like.'
    refresh()
    wake()
  })

  function choices(box, items, current, pick) {
    const refreshers = []
    for (const item of items) {
      const button = element('button')
      button.type = 'button'
      button.setAttribute('aria-label', item.label)
      button.title = item.label
      item.draw(button)
      button.addEventListener('click', () => { pick(item.value); save(); showTools() })
      refreshers.push(() => button.setAttribute('aria-pressed', String(current() === item.value)))
      box.append(button)
    }
    return () => refreshers.forEach(run => run())
  }
  const tools = [
    choices(find('ink-buttons'), threads.map(thread => ({ label: thread.name, value: thread.ink, draw(button) {
      button.style.setProperty('--warp', thread.ink)
      button.style.setProperty('--weft', thread.weft)
    } })), () => ink, value => { ink = value }),
    choices(find('symmetry-buttons'), symmetries.map(value => ({ label: value === 1 ? 'No symmetry' : `${value}-way symmetry`, value, draw: button => button.append(icon(value)) })),
      () => symmetry, value => { symmetry = value }),
    choices(find('cloth-buttons'), cloths.map(({ id, name, ground, band }) => ({ label: `${name} cloth`, value: id, draw(button) {
      button.style.setProperty('--swatch', ground)
      button.style.setProperty('--edge', band)
    } })), () => cloth, value => {
      cloth = value
      dress(document.documentElement, cloth)
      weave.cloth = clothById(cloth)
      if (!weave.gl) redraw()
      wake()
    })
  ]
  function showTools() { for (const show of tools) show() }
  showTools()
  dress(document.documentElement, cloth)

  function loadPrint(index) {
    rest()
    unravel()
    if (strokes.length) slipped = strokes
    strokes = sampleSilk(index)
    undone = []
    ;({ ink, symmetry } = strokes[0])
    cloth = printCloths[index]
    dress(document.documentElement, cloth)
    weave.cloth = clothById(cloth)
    weave.clear()
    reveal = playback(weave, strokes, 300)
    showTools()
    save()
    refresh()
    wake()
    status.textContent = `${prints[index]} loaded. Draw over it, or undo it thread by thread.`
  }
  prints.forEach((name, index) => {
    const button = element('button', name)
    button.type = 'button'
    const preview = element('canvas')
    preview.width = preview.height = 144
    button.prepend(preview)
    button.addEventListener('click', () => { more.hidePopover(); loadPrint(index) })
    find('patterns').append(button)
  })
  more.addEventListener('beforetoggle', event => {
    if (event.newState !== 'open' || more.dataset.drawn) return
    more.dataset.drawn = 'yes'
    find('patterns').querySelectorAll('canvas').forEach((preview, index) =>
      print(preview, { strokes: sampleSilk(index), cloth: printCloths[index] }))
  })
  if (choice !== undefined) {
    if (strokes.length) slipped = strokes
    strokes = sampleSilk(choice)
    undone = []
    ;({ ink, symmetry } = strokes[0])
    cloth = printCloths[choice]
    weave.cloth = clothById(cloth)
    dress(document.documentElement, cloth)
    showTools()
    save()
    status.textContent = `${prints[choice]} loaded. Draw over it, or undo it thread by thread.`
  }

  function downloadBlob(blob, name) {
    const link = element('a')
    link.href = URL.createObjectURL(blob)
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  find('download').addEventListener('click', () => {
    const output = element('canvas')
    output.width = output.height = 2048
    print(output, { strokes, cloth }, { dpr: 2 })
    output.toBlob(blob => {
      if (blob) downloadBlob(blob, 'silkylist-cover.png')
      else fileStatus.textContent = 'Could not export this silk.'
    }, 'image/png')
  })
  find('export').addEventListener('click', () => {
    try {
      downloadBlob(projectFile(snapshot()), 'silkylist-project.json')
      fileStatus.textContent = 'Editable file exported. It includes your name and project details.'
    } catch (error) {
      fileStatus.textContent = error.message
    }
  })
  const openFile = find('import'), fileInput = find('file')
  openFile.hidden = Boolean(edit)
  openFile.addEventListener('click', () => fileInput.click())
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0]
    if (!file || edit) return
    fileInput.value = ''
    try {
      const next = await readProjectFile(file)
      const occupied = strokes.length || undone.length || Object.values(snapshot().fields).some(Boolean)
      if (occupied && !confirm('Replace this draft, including its drawing and project details?')) {
        fileStatus.textContent = 'Import cancelled. Your draft is unchanged.'
        return
      }
      rest()
      unravel()
      fillFields(next.fields)
      ;({ strokes, undone, ink, symmetry, cloth } = next)
      slipped = null
      weave.cloth = clothById(cloth)
      dress(document.documentElement, cloth)
      redraw()
      showTools()
      save()
      refresh()
      wake()
      fileStatus.textContent = 'Draft imported. Review the details before publishing a copy.'
    } catch (error) {
      fileStatus.textContent = error.message
    }
  })

  find('publish').addEventListener('click', () => {
    rest()
    if (!strokes.length) {
      status.textContent = 'Draw something first. It becomes the cover.'
      canvas.focus()
      return
    }
    sheet.showModal()
  })
  find('close-sheet').addEventListener('click', () => sheet.close())
  sheet.addEventListener('click', event => { if (event.target === sheet) sheet.close() })
  form.addEventListener('input', save)
  form.addEventListener('submit', async event => {
    event.preventDefault()
    const submit = form.querySelector('[type="submit"]')
    submit.disabled = true
    formStatus.textContent = edit ? 'Saving project…' : 'Publishing project…'
    try {
      const saved = await publish({ ...Object.fromEntries(new FormData(form)), strokes, cloth })
      try { localStorage.removeItem(draftKey) } catch {}
      return saved()
    } catch (error) {
      formStatus.textContent = error.message
      submit.disabled = false
    }
  })
  refresh()
}

import { categories, drawSilk, inks, maxPoints, maxStrokes, sampleSilk, symmetries } from './silk.mjs'

const main = document.querySelector('main')
const params = new URLSearchParams(location.search)

function element(tag, text, classes) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (classes) node.className = classes
  return node
}

function paint(id) {
  main.replaceChildren(document.getElementById(`${id}-template`).content.cloneNode(true))
}

async function api(path, method = 'GET', payload) {
  const options = method === 'GET' ? {} : {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: payload === undefined ? undefined : JSON.stringify(payload)
  }
  const response = await fetch(`/api/projects${path}`, options)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'Please try again.')
  return data
}

function disciplines(select, all) {
  select.add(new Option(all ? 'All disciplines' : 'Choose a discipline', ''))
  for (const category of categories) select.add(new Option(category))
}

function projectCard(project) {
  const item = element('li')
  const row = element('article', undefined, 'project-entry')
  const cover = element('a', undefined, 'drawing')
  const url = `/p/${project.id}`
  cover.href = url
  cover.tabIndex = -1
  cover.setAttribute('aria-hidden', 'true')
  const canvas = element('canvas')
  canvas.width = canvas.height = 360
  cover.append(canvas)
  drawSilk(canvas, project.strokes)

  const notes = element('div', undefined, 'entry-notes')
  const heading = element('h3')
  const title = element('a', project.title, 'entry-title')
  title.href = url
  heading.append(title)
  notes.append(element('p', discipline(project), 'discipline'), heading,
    element('p', `By ${project.author}`, 'byline'), element('p', project.description, 'description'))
  row.append(cover, notes)
  item.append(row)
  return item
}

function discipline(project) {
  return project.id.startsWith('sample-') ? `${project.category} · Example project` : project.category
}

function home() {
  paint('home')
  drawSilk(main.querySelector('.hero canvas'), sampleSilk(0))
  const tabs = main.querySelector('.tab-line')
  const search = document.getElementById('search')
  const select = document.getElementById('filter-category')
  const more = document.getElementById('more')
  const status = document.getElementById('feed-status')
  const list = document.getElementById('projects')
  const states = [['Explore', ''], ['Saved', 'saved'], ['My projects', 'mine']]
  let active = params.get('saved') === '1' ? 'saved' : params.get('mine') === '1' ? 'mine' : ''
  let page = 1
  let revision = 0

  disciplines(select, true)
  select.value = categories.includes(params.get('category')) ? params.get('category') : ''
  search.value = params.get('q')?.slice(0, 100) ?? ''
  for (const [label, key] of states) {
    const button = element('button', label)
    button.type = 'button'
    button.dataset.view = key
    button.addEventListener('click', () => {
      active = key
      void load(true)
    })
    tabs.append(button)
  }

  async function load(reset) {
    const request = ++revision
    if (reset) {
      page = 1
      list.replaceChildren()
    }
    const query = new URLSearchParams()
    if (active) query.set(active, '1')
    if (select.value) query.set('category', select.value)
    if (search.value.trim()) query.set('q', search.value.trim())
    for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.dataset.view === active))
    history.replaceState(null, '', `/${query.size ? `?${query}` : ''}${location.hash}`)
    query.set('page', String(page))
    more.disabled = true
    if (reset) more.hidden = true
    status.textContent = 'Loading projects…'
    try {
      const data = await api(`?${query}`)
      if (request !== revision) return
      for (const project of data.projects) list.append(projectCard(project))
      more.hidden = !data.next
      more.disabled = false
      status.textContent = list.children.length ? '' : active === 'saved' && !query.has('q') && !query.has('category')
        ? 'Save a project from its detail page to find it here.'
        : active === 'mine' && !query.has('q') && !query.has('category')
          ? 'Projects published from this browser appear here.'
          : 'No projects match these filters.'
      if (!reset && data.projects.length) {
        list.children[list.children.length - data.projects.length].querySelector('.entry-title').focus()
      }
      page++
    } catch (error) {
      if (request !== revision) return
      status.textContent = error.message
      more.hidden = false
      more.disabled = false
    }
  }

  select.addEventListener('change', () => void load(true))
  document.getElementById('search-form').addEventListener('submit', event => {
    event.preventDefault()
    void load(true)
  })
  more.addEventListener('click', () => void load(false))
  return load(true)
}

async function detail(id) {
  paint('detail')
  const project = await api(`/${id}`)
  document.title = `${project.title} | SilkyList`
  drawSilk(main.querySelector('canvas'), project.strokes)
  main.querySelector('h1').textContent = project.title
  main.querySelector('.discipline').textContent = discipline(project)
  main.querySelector('.byline').textContent = `By ${project.author}`
  main.querySelector('.description').textContent = project.description
  const actions = main.querySelector('.actions')
  const status = main.querySelector('.status')

  if (project.link) {
    const visit = element('a', 'Visit project', 'button solid')
    visit.href = project.link
    visit.rel = 'noopener noreferrer'
    actions.append(visit)
  }

  const save = element('button', 'Save project', 'button')
  const updateSave = () => save.setAttribute('aria-pressed', String(project.saved))
  save.textContent = project.saved ? 'Saved' : 'Save project'
  updateSave()
  save.addEventListener('click', async () => {
    save.disabled = true
    try {
      const result = await api(`/${id}/bookmark`, project.saved ? 'DELETE' : 'PUT')
      project.saved = result.saved
      save.textContent = project.saved ? 'Saved' : 'Save project'
      updateSave()
      status.textContent = project.saved ? 'Project saved.' : 'Project removed from Saved.'
    } catch (error) {
      status.textContent = error.message
    } finally {
      save.disabled = false
      save.focus()
    }
  })
  actions.append(save)

  const copy = element('button', 'Copy link', 'button')
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      status.textContent = 'Project link copied.'
    } catch {
      status.textContent = 'Copy the project URL from the address bar.'
    }
  })
  actions.append(copy)

  if (project.mine) {
    const ownerActions = main.querySelector('.owner-actions')
    const edit = element('a', 'Edit project', 'button')
    edit.href = `/studio?edit=${id}`
    const remove = element('button', 'Remove project', 'button')
    remove.addEventListener('click', async () => {
      if (!window.confirm('Remove this project from the directory?')) return
      remove.disabled = true
      try {
        await api(`/${id}`, 'DELETE')
        location.assign('/?mine=1#directory')
      } catch (error) {
        status.textContent = error.message
        remove.disabled = false
      }
    })
    ownerActions.append(edit, remove)
  }
}

async function studio() {
  const edit = params.get('edit')
  let project
  if (edit) {
    if (!/^[\w-]+$/.test(edit)) throw new Error('Project not found.')
    project = await api(`/${edit}`)
    if (!project.mine) throw new Error('Only the author can edit this project.')
  }

  paint('studio')
  document.title = `${edit ? 'Edit project' : 'Drawing studio'} | SilkyList`
  const form = document.getElementById('project-form')
  const submit = form.querySelector('[type="submit"]')
  const formStatus = document.getElementById('form-status')
  const canvas = document.getElementById('sheet')
  const symmetrySelect = document.getElementById('symmetry')
  const undo = document.getElementById('undo')
  const clear = document.getElementById('clear')
  const drawStatus = document.getElementById('draw-status')
  const inkButtons = document.getElementById('ink-buttons')
  const draftKey = `silky-draft:${edit ?? 'new'}`
  let draft
  try { draft = JSON.parse(localStorage.getItem(draftKey)) } catch {}
  let strokes = draft?.strokes ?? project?.strokes ?? []
  let ink = inks[0]
  let stroke
  let activePointer
  let keyboardCursor
  let keyboardDrawing = false
  let paintFrame = 0

  disciplines(form.elements.category, false)
  for (const name of ['title', 'author', 'description', 'category', 'link']) {
    form.elements[name].value = draft?.fields?.[name] ?? project?.[name] ?? ''
  }
  if (edit) {
    main.querySelector('h1').textContent = 'Edit project'
    submit.textContent = 'Save changes'
  }
  for (const symmetry of symmetries) symmetrySelect.add(new Option(symmetry === 1 ? 'None' : `${symmetry}-way`, String(symmetry)))
  symmetrySelect.value = '6'

  function saveDraft() {
    try {
      localStorage.setItem(draftKey, JSON.stringify({ strokes, fields: Object.fromEntries(new FormData(form)) }))
    } catch {
      formStatus.textContent = 'This browser could not save your draft.'
    }
  }

  function render() {
    paintFrame = 0
    drawSilk(canvas, stroke ? [...strokes, stroke] : strokes)
    if (keyboardCursor) {
      const ctx = canvas.getContext('2d')
      ctx.beginPath()
      ctx.arc(keyboardCursor[0] * canvas.width, keyboardCursor[1] * canvas.height, 7, 0, 2 * Math.PI)
      ctx.strokeStyle = '#123f38'
      ctx.lineWidth = 3
      ctx.stroke()
    }
    undo.disabled = clear.disabled = !strokes.length
  }

  function requestPaint() {
    if (!paintFrame) paintFrame = requestAnimationFrame(render)
  }

  function addPoint(point) {
    if (!stroke) return
    if (stroke.points.length === maxPoints) {
      stroke.points = stroke.points.filter((_, index) => index % 2 === 0 || index === maxPoints - 1)
    }
    stroke.points.push(point)
    requestPaint()
  }

  function start(point) {
    if (strokes.length >= maxStrokes) {
      drawStatus.textContent = 'This cover is full. Undo a stroke to keep drawing.'
      return false
    }
    drawStatus.textContent = ''
    stroke = { ink, symmetry: Number(symmetrySelect.value), points: [point] }
    requestPaint()
    return true
  }

  function end() {
    if (stroke?.points.length >= 2) {
      strokes.push(stroke)
      saveDraft()
    }
    stroke = undefined
    requestPaint()
  }

  const clamp = value => Math.round(Math.max(0, Math.min(value, 1)) * 10000) / 10000
  function pointerPoint(event) {
    const rect = canvas.getBoundingClientRect()
    return [clamp((event.clientX - rect.left) / rect.width), clamp((event.clientY - rect.top) / rect.height)]
  }

  canvas.addEventListener('pointerdown', event => {
    if (activePointer !== undefined || event.button !== 0) return
    if (keyboardDrawing) {
      keyboardDrawing = false
      end()
    }
    keyboardCursor = undefined
    if (!start(pointerPoint(event))) return
    activePointer = event.pointerId
    canvas.setPointerCapture(activePointer)
  })
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId === activePointer) addPoint(pointerPoint(event))
  })
  for (const type of ['pointerup', 'lostpointercapture', 'pointercancel']) {
    canvas.addEventListener(type, event => {
      if (event.pointerId !== activePointer) return
      if (type === 'pointerup' && stroke?.points.length > 1) addPoint(pointerPoint(event))
      activePointer = undefined
      end()
    })
  }

  const moves = new Map([['ArrowLeft', [-.025, 0]], ['ArrowRight', [.025, 0]],
    ['ArrowUp', [0, -.025]], ['ArrowDown', [0, .025]]])
  canvas.addEventListener('keydown', event => {
    if (activePointer !== undefined || (!moves.has(event.key) && event.key !== ' ')) return
    event.preventDefault()
    keyboardCursor ??= [.5, .5]
    if (event.key === ' ') {
      if (event.repeat) return
      if (keyboardDrawing) {
        keyboardDrawing = false
        end()
        drawStatus.textContent = 'Pen lifted.'
      } else if (start(keyboardCursor)) {
        keyboardDrawing = true
        drawStatus.textContent = 'Pen down.'
      }
    } else {
      keyboardCursor = keyboardCursor.map((value, index) => clamp(value + moves.get(event.key)[index]))
      if (keyboardDrawing) addPoint(keyboardCursor)
      else requestPaint()
    }
  })
  canvas.addEventListener('blur', () => {
    if (keyboardDrawing) end()
    keyboardDrawing = false
    keyboardCursor = undefined
    requestPaint()
  })

  for (const [index, color] of inks.entries()) {
    const button = element('button', undefined, 'swatch')
    button.type = 'button'
    button.dataset.color = index
    button.setAttribute('aria-label', ['Rust', 'Indigo', 'Moss', 'Mulberry', 'Ochre'][index])
    button.setAttribute('aria-pressed', String(ink === color))
    button.addEventListener('click', () => {
      ink = color
      for (const item of inkButtons.children) item.setAttribute('aria-pressed', String(item === button))
    })
    inkButtons.append(button)
  }
  undo.addEventListener('click', () => {
    strokes.pop()
    saveDraft()
    drawStatus.textContent = strokes.length ? 'Last stroke removed.' : 'Drawing is empty.'
    if (!strokes.length) canvas.focus()
    requestPaint()
  })
  clear.addEventListener('click', () => {
    if (!window.confirm('Clear the drawing?')) return
    strokes = []
    saveDraft()
    drawStatus.textContent = 'Drawing cleared.'
    canvas.focus()
    requestPaint()
  })
  form.addEventListener('input', saveDraft)
  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (!strokes.length) {
      drawStatus.textContent = 'Draw a cover before publishing.'
      canvas.focus()
      return
    }
    submit.disabled = true
    formStatus.textContent = edit ? 'Saving project…' : 'Publishing project…'
    try {
      const payload = { ...Object.fromEntries(new FormData(form)), strokes }
      const result = await api(edit ? `/${edit}` : '', edit ? 'PUT' : 'POST', payload)
      try { localStorage.removeItem(draftKey) } catch {}
      location.assign(`/p/${result.id}`)
    } catch (error) {
      formStatus.textContent = error.message
      submit.disabled = false
    }
  })
  render()
}

try {
  if (location.pathname === '/studio') await studio()
  else if (location.pathname.startsWith('/p/')) await detail(location.pathname.slice(3))
  else await home()
} catch (error) {
  const section = element('section', undefined, 'detail-page')
  const back = element('a', 'Back to projects', 'button')
  back.href = '/#directory'
  section.append(element('h1', 'Project unavailable'), element('p', error.message, 'description'), back)
  main.replaceChildren(section)
}

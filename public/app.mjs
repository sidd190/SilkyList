import { projectFile, readProjectFile } from './project-file.mjs'
import { prints, categories, drawSilk, inks, maxPoints, maxStrokes, sampleSilk, symmetries } from './silk.mjs'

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

async function api(path, method = 'GET', payload, resource = 'projects') {
  const options = method === 'GET' ? {} : {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: payload === undefined ? undefined : JSON.stringify(payload)
  }
  const response = await fetch(`/api/${resource}${path}`, options)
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
  canvas.width = canvas.height = 640
  cover.append(canvas)
  drawSilk(canvas, project.strokes)

  const notes = element('div', undefined, 'entry-notes')
  const heading = element('h3')
  const title = element('a', project.title, 'entry-title')
  title.href = url
  heading.append(title)
  notes.append(element('p', discipline(project), 'discipline'), heading,
    makerByline(project), element('p', project.description, 'description'))
  row.append(cover, notes)
  item.append(row)
  return item
}

function makerByline(project) {
  const line = element('p', 'By ', 'byline')
  const link = element('a', project.author)
  link.href = `/m/${project.makerId}`
  line.append(link)
  return line
}

function discipline(project) {
  return project.id.startsWith('sample-') ? `${project.category} · Example project` : project.category
}

function home() {
  paint('home')
  const study = main.querySelector('.hero canvas')
  let studyNumber = 0
  const showStudy = () => {
    drawSilk(study, sampleSilk(studyNumber))
    document.getElementById('study-title').textContent = `0${studyNumber + 1} / ${prints[studyNumber]}`
    document.getElementById('remix').href = '/studio?print=' + studyNumber
    if (matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      window.gsap?.fromTo(study, { rotate: -14, scale: .73 }, { rotate: 0, scale: 1, duration: 1.15, ease: 'expo.out', overwrite: true })
    }
  }
  showStudy()
  document.getElementById('next-study').addEventListener('click', () => {
    studyNumber = (studyNumber + 1) % 4
    showStudy()
  })
  const tabs = main.querySelector('.tab-line')
  const search = document.getElementById('search')
  const select = document.getElementById('filter-category')
  const more = document.getElementById('more')
  const status = document.getElementById('feed-status')
  const list = document.getElementById('projects')
  const states = [['Explore', ''], ['Following', 'following'], ['Saved', 'saved'], ['My projects', 'mine']]
  let active = states.find(([, key]) => key && params.get(key) === '1')?.[1] ?? ''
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
          : active === 'following' && !query.has('q') && !query.has('category')
            ? 'Follow a maker to see their projects here.'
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

function pageCollection({ list, status, more, fetchPage, render, empty }) {
  let page = 1
  let revision = 0
  async function load(reset = false) {
    const request = ++revision
    if (reset) {
      list.replaceChildren()
      page = 1
      more.hidden = true
    }
    more.disabled = true
    status.textContent = 'Loading…'
    try {
      const [rows, next] = await fetchPage(page)
      if (request !== revision) return
      list.append(...rows.map(render))
      status.textContent = list.children.length ? '' : empty
      more.hidden = !next
      if (!reset && rows.length) list.children[list.children.length - rows.length].querySelector('.entry-title')?.focus()
      page++
    } catch (error) {
      if (request !== revision) return
      status.textContent = error.message
      more.hidden = false
    }
    more.disabled = false
  }
  more.addEventListener('click', () => void load())
  return load
}

function makerCard(maker) {
  const row = projectCard({
    id: maker.project_id, author: maker.name, category: maker.category,
    title: maker.name, description: '', makerId: maker.id, strokes: maker.strokes
  })
  row.classList.add('maker-preview')
  row.querySelector('.drawing').href = `/m/${maker.id}`
  row.querySelector('.entry-title').href = `/m/${maker.id}`
  row.querySelector('.byline').remove()
  row.querySelector('.description').remove()
  return row
}

async function makers() {
  paint('makers')
  document.title = 'Makers | SilkyList'
  const search = document.getElementById('maker-query')
  search.value = params.get('q')?.slice(0, 100) ?? ''
  const load = pageCollection({
    list: document.getElementById('makers-list'),
    status: document.getElementById('makers-status'),
    more: document.getElementById('maker-more'),
    fetchPage: async page => {
      const query = new URLSearchParams({ q: search.value.trim(), page })
      const result = await api(`?${query}`, 'GET', undefined, 'makers')
      return [result.makers, result.next]
    },
    render: makerCard,
    empty: 'No makers match this search.'
  })
  document.getElementById('maker-search').addEventListener('submit', event => {
    event.preventDefault()
    const query = search.value.trim()
    history.replaceState(null, '', query ? `/makers?q=${encodeURIComponent(query)}` : '/makers')
    void load(true)
  })
  await load(true)
}

async function maker(id) {
  paint('maker')
  const profile = await api(`/${id}`, 'GET', undefined, 'makers')
  document.title = `${profile.name} | SilkyList`
  main.querySelector('h1').textContent = profile.name
  main.querySelector('.discipline').textContent = profile.project_id.startsWith('sample-') ? 'Example maker' : 'Maker'
  const status = document.getElementById('maker-status')
  if (!profile.mine) {
    const follow = element('button', '', 'button solid')
    const refresh = () => {
      follow.textContent = profile.following ? 'Following' : 'Follow maker'
      follow.setAttribute('aria-pressed', String(profile.following))
    }
    refresh()
    follow.addEventListener('click', async () => {
      follow.disabled = true
      try {
        const result = await api(`/${id}/follow`, profile.following ? 'DELETE' : 'PUT', undefined, 'makers')
        profile.following = result.following
        refresh()
        status.textContent = profile.following ? 'Their projects will appear in Following.' : 'Maker unfollowed.'
      } catch (error) {
        status.textContent = error.message
      } finally {
        follow.disabled = false
        follow.focus()
      }
    })
    main.querySelector('.actions').append(follow)
  }
  const projectStatus = element('p', '', 'status')
  projectStatus.setAttribute('role', 'status')
  const list = document.getElementById('maker-projects')
  list.before(projectStatus)
  const load = pageCollection({
    list,
    status: projectStatus,
    more: document.getElementById('maker-project-more'),
    fetchPage: async page => {
      const result = await api(`?maker=${id}&page=${page}`)
      return [result.projects, result.next]
    },
    render: projectCard,
    empty: 'This maker has no public projects yet.'
  })
  await load(true)
}

async function detail(id) {
  paint('detail')
  const project = await api(`/${id}`)
  document.title = `${project.title} | SilkyList`
  drawSilk(main.querySelector('canvas'), project.strokes)
  main.querySelector('h1').textContent = project.title
  main.querySelector('.discipline').textContent = discipline(project)
  main.querySelector('.byline').replaceWith(makerByline(project))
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
  if (/^sample-[1-4]$/.test(id)) {
    const remix = element('a', 'Remix print', 'button solid')
    remix.href = '/studio?print=' + (Number(id.at(-1)) - 1)
    actions.prepend(remix)
  }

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
  const completed = element('canvas')
  completed.width = canvas.width
  completed.height = canvas.height
  let redrawCompleted = true
  const symmetrySelect = document.getElementById('symmetry')
  const undo = document.getElementById('undo')
  const redo = document.getElementById('redo')
  const download = document.getElementById('download')
  const clear = document.getElementById('clear')
  const drawStatus = document.getElementById('draw-status')
  const inkButtons = document.getElementById('ink-buttons')
  const draftKey = `silky-draft:${edit ?? 'new'}`
  let draft
  try { draft = JSON.parse(localStorage.getItem(draftKey)) } catch {}
  let strokes = draft?.strokes ?? project?.strokes ?? []
  let undone = draft?.undone ?? []
  let ink = draft?.ink ?? inks[0]
  let stroke
  let activePointer
  let keyboardCursor
  let keyboardDrawing = false
  let paintFrame = 0

  disciplines(form.elements.category, false)
  function fillFields(fields) {
    for (const name of ['title', 'author', 'description', 'category', 'link']) {
      form.elements[name].value = fields?.[name] ?? ''
    }
  }
  fillFields(draft?.fields ?? project)
  if (edit) {
    main.querySelector('h1').textContent = 'Edit project'
    submit.textContent = 'Save changes'
  }
  for (const symmetry of symmetries) symmetrySelect.add(new Option(symmetry === 1 ? 'None' : `${symmetry}-way`, String(symmetry)))
  symmetrySelect.value = String(draft?.symmetry ?? 6)
  symmetrySelect.addEventListener('change', () => saveDraft())

  function snapshot() {
    return { strokes, undone, ink, symmetry: Number(symmetrySelect.value), fields: Object.fromEntries(new FormData(form)) }
  }

  function saveDraft() {
    try {
      localStorage.setItem(draftKey, JSON.stringify(snapshot()))
    } catch {
      formStatus.textContent = 'This browser could not save your draft.'
    }
  }

  const starters = main.querySelector('.starters')
  const blank = main.querySelector('.blank')
  function loadPrint(index) {
    if (stroke || activePointer !== undefined) return
    if ((strokes.length || undone.length) && !confirm('Replace the drawing and its undo history? Project details will stay.')) return
    strokes = sampleSilk(index)
    undone = []
    redrawCompleted = true
    saveDraft()
    requestPaint()
    drawStatus.textContent = prints[index] + ' loaded. Draw over it or undo individual strokes.'
  }
  prints.forEach((name, index) => {
    const button = element('button', name)
    const preview = element('canvas')
    preview.width = preview.height = 96
    drawSilk(preview, sampleSilk(index))
    button.prepend(preview)
    button.addEventListener('click', () => loadPrint(index))
    starters.append(button)
  })
  const choice = params.get('print')
  if (!edit && choice && /^[0-3]$/.test(choice)) {
    history.replaceState(null, '', '/studio')
    loadPrint(Number(choice))
  }

  function render() {
    blank.hidden = !!(strokes.length || stroke || keyboardCursor)
    paintFrame = 0
    if (redrawCompleted) {
      drawSilk(completed, strokes)
      redrawCompleted = false
    }
    drawSilk(canvas, stroke ? [stroke] : [])
    const ctx = canvas.getContext('2d')
    ctx.save()
    ctx.globalCompositeOperation = 'destination-over'
    ctx.drawImage(completed, 0, 0)
    ctx.restore()
    if (keyboardCursor) {
      ctx.beginPath()
      ctx.arc(keyboardCursor[0] * canvas.width, keyboardCursor[1] * canvas.height, 7, 0, 2 * Math.PI)
      ctx.strokeStyle = '#e1fc7b'
      ctx.lineWidth = 3
      ctx.stroke()
    }
    undo.disabled = clear.disabled = download.disabled = !strokes.length
    redo.disabled = !undone.length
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
      redrawCompleted = true
      undone = []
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
    if (event.pointerId !== activePointer) return
    const samples = event.getCoalescedEvents?.() ?? []
    for (const sample of samples.length ? samples : [event]) addPoint(pointerPoint(sample))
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
    button.setAttribute('aria-label', ['Citron', 'Coral', 'Sky', 'Lilac', 'Sand'][index])
    button.setAttribute('aria-pressed', String(ink === color))
    button.addEventListener('click', () => {
      ink = color
      saveDraft()
      for (const item of inkButtons.children) item.setAttribute('aria-pressed', String(item === button))
    })
    inkButtons.append(button)
  }
  undo.addEventListener('click', () => {
    if (!strokes.length || stroke) return
    undone.push(strokes.pop())
    redrawCompleted = true
    saveDraft()
    drawStatus.textContent = strokes.length ? 'Last stroke removed.' : 'Drawing is empty.'
    if (!strokes.length) canvas.focus()
    requestPaint()
  })
  redo.addEventListener('click', () => {
    if (!undone.length || stroke) return
    strokes.push(undone.pop())
    redrawCompleted = true
    saveDraft()
    drawStatus.textContent = 'Stroke restored.'
    requestPaint()
  })
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob)
    const link = element('a')
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const fileStatus = document.getElementById('file-status')
  const openFile = document.getElementById('import')
  const fileInput = document.getElementById('file')
  openFile.hidden = !!edit
  if (edit) {
    main.querySelector('.file-note').textContent = 'Export your drawing and details. Import the file in a new studio to make a separate copy.'
  }
  document.getElementById('export').addEventListener('click', () => {
    if (stroke) return
    try {
      downloadBlob(projectFile(snapshot()), 'silkylist-project.json')
      fileStatus.textContent = 'Editable project exported.'
    } catch (error) {
      fileStatus.textContent = error.message
    }
  })
  openFile.addEventListener('click', () => fileInput.click())
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0]
    if (!file || edit) return
    fileInput.value = ''
    openFile.disabled = true
    try {
      const next = await readProjectFile(file)
      if (stroke || submit.disabled) throw new Error('Finish your current action before importing.')
      const occupied = strokes.length || undone.length || Object.values(snapshot().fields).some(Boolean)
      if (occupied && !confirm('Replace this draft, including its drawing, history and project details?')) {
        fileStatus.textContent = 'Import cancelled. Your draft is unchanged.'
        return
      }
      fillFields(next.fields)
      strokes = next.strokes
      undone = next.undone
      ink = next.ink
      symmetrySelect.value = String(next.symmetry)
      for (const button of inkButtons.children) button.setAttribute('aria-pressed', String(inks[button.dataset.color] === ink))
      drawStatus.textContent = formStatus.textContent = ''
      redrawCompleted = true
      saveDraft()
      requestPaint()
      fileStatus.textContent = 'Draft imported. Review the details before publishing a copy.'
    } catch (error) {
      fileStatus.textContent = error.message
    } finally {
      openFile.disabled = false
    }
  })

  download.addEventListener('click', () => {
    const output = element('canvas')
    output.width = output.height = 1440
    drawSilk(output, strokes, '#171526')
    output.toBlob(blob => {
      if (!blob) {
        drawStatus.textContent = 'Could not export this cover.'
        return
      }
      downloadBlob(blob, 'silkylist-cover.png')
    }, 'image/png')
  })
  clear.addEventListener('click', () => {
    if (!window.confirm('Clear the drawing?')) return
    strokes = []
    undone = []
    redrawCompleted = true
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
  else if (location.pathname === '/makers') await makers()
  else if (location.pathname.startsWith('/m/')) await maker(location.pathname.slice(3))
  else if (location.pathname.startsWith('/p/')) await detail(location.pathname.slice(3))
  else await home()
} catch (error) {
  const section = element('section', undefined, 'detail-page')
  const back = element('a', 'Back to projects', 'button')
  back.href = '/#directory'
  section.append(element('h1', 'Project unavailable'), element('p', error.message, 'description'), back)
  main.replaceChildren(section)
}

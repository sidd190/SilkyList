import { categories } from './silk.mjs'
import { dress, element, mountLoom, playback, surface, today } from './loom.mjs'
import { setSound, wanted } from './sound.mjs'
import { print, spread } from './weave.mjs'

const main = document.querySelector('main')
let leave = new AbortController()

function paint(id) {
  main.replaceChildren(...['loom', 'shelf'].includes(id) ? [] : [copy(id)])
}
const copy = id => document.getElementById(`${id}-template`).content.cloneNode(true)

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

const discipline = project => project.id.startsWith('sample-') ? `${project.category}, example project` : project.category

function makerByline(project) {
  const line = element('p', 'By ', 'byline')
  const link = element('a', project.author)
  link.href = `/m/${project.makerId}`
  line.append(link)
  return line
}

// Covers are woven as they come near the screen, one per frame.
const queue = []
function weaveNext() {
  const job = queue.shift()
  if (job?.canvas.isConnected) {
    const { canvas, project } = job
    const box = canvas.getBoundingClientRect()
    const dpr = Math.min(devicePixelRatio, 1.5)
    canvas.width = Math.round(box.width * dpr)
    canvas.height = Math.round(box.height * dpr)
    print(canvas, project, { centre: [box.width < 640 ? .7 : .73, .5], fill: .56, dpr })
    canvas.classList.add('woven')
  }
  if (queue.length) requestAnimationFrame(weaveNext)
}
const covers = new WeakMap()
const nearby = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue
    nearby.unobserve(entry.target)
    if (queue.push({ canvas: entry.target, project: covers.get(entry.target) }) === 1) requestAnimationFrame(weaveNext)
  }
}, { rootMargin: '300px' })

function strip({ href, title, project, notes }) {
  const item = element('li')
  const row = element('article', undefined, 'strip')
  dress(row, project.cloth)
  const cover = element('canvas')
  cover.setAttribute('aria-hidden', 'true')
  covers.set(cover, project)
  nearby.observe(cover)
  const heading = element('h3')
  const link = element('a', title, 'entry-title')
  link.href = href
  heading.append(link)
  const words = element('div', undefined, 'words')
  words.append(heading, ...notes)
  row.append(cover, words)
  item.append(row)
  return item
}

const projectStrip = project => strip({
  href: `/p/${project.id}`, title: project.title, project,
  notes: [makerByline(project), element('p', project.description, 'description'), element('p', discipline(project), 'discipline')]
})
const makerStrip = maker => strip({
  href: `/m/${maker.id}`, title: maker.name, project: maker,
  notes: [element('p', maker.project_id.startsWith('sample-') ? 'Example maker' : maker.category, 'discipline')]
})

function pageCollection({ list, status, more, fetchPage, render, empty, signal }) {
  let page = 1
  let revision = 0
  async function load(reset = false) {
    const request = ++revision
    if (reset) {
      page = 1
      more.hidden = true
    }
    more.disabled = true
    status.textContent = 'Loading…'
    try {
      const [rows, next] = await fetchPage(page)
      if (request !== revision || signal.aborted) return
      if (reset) list.replaceChildren()
      list.append(...rows.map(render))
      status.textContent = list.children.length ? '' : empty()
      more.hidden = !next
      if (!reset && rows.length) list.children[list.children.length - rows.length].querySelector('.entry-title').focus()
      page++
    } catch (error) {
      if (request !== revision || signal.aborted) return
      status.textContent = error.message
      more.hidden = false
    }
    more.disabled = false
  }
  more.addEventListener('click', () => void load())
  return load
}

async function shelf(params, signal) {
  main.append(copy('shelf'))
  const tabs = main.querySelector('.tab-line')
  const search = document.getElementById('search')
  const select = document.getElementById('filter-category')
  const states = [['Everyone', ''], ['Following', 'following'], ['Saved', 'saved'], ['Mine', 'mine']]
  let active = states.find(([, key]) => key && params.get(key) === '1')?.[1] ?? ''
  select.add(new Option('All disciplines', ''))
  for (const category of categories) select.add(new Option(category))
  select.value = categories.includes(params.get('category')) ? params.get('category') : ''
  search.value = params.get('q')?.slice(0, 100) ?? ''

  const load = pageCollection({
    signal,
    list: document.getElementById('projects'),
    more: document.getElementById('more'),
    status: document.getElementById('feed-status'),
    render: projectStrip,
    async fetchPage(page) {
      const query = new URLSearchParams()
      if (active) query.set(active, '1')
      if (select.value) query.set('category', select.value)
      if (search.value.trim()) query.set('q', search.value.trim())
      for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.dataset.view === active))
      history.replaceState(history.state, '', `/${query.size ? `?${query}` : ''}${location.hash}`)
      query.set('page', String(page))
      const data = await api(`?${query}`)
      return [data.projects, data.next]
    },
    empty: () => search.value.trim() || select.value ? 'No projects match these filters.' : {
      saved: 'Save a project from its page to find it here.',
      mine: 'Projects published from this browser appear here.',
      following: 'Follow a maker to see their projects here.'
    }[active] ?? 'The shelf is empty. Draw a silk and publish the first project.'
  })
  for (const [label, key] of states) {
    const button = element('button', label)
    button.type = 'button'
    button.dataset.view = key
    button.addEventListener('click', () => { active = key; void load(true) })
    tabs.append(button)
  }
  select.addEventListener('change', () => void load(true))
  document.getElementById('search-form').addEventListener('submit', event => {
    event.preventDefault()
    void load(true)
  })
  await load(true)
}

async function loom({ params, signal, edit }) {
  let project
  if (edit !== undefined) {
    if (!/^[\w-]+$/.test(edit)) throw new Error('Project not found.')
    project = await api(`/${edit}`)
    if (!project.mine) throw new Error('Only the author can edit this project.')
  }
  if (signal.aborted) return
  paint('loom')
  main.append(copy('loom'))
  const select = main.querySelector('[name="category"]')
  select.add(new Option('Choose a discipline', ''))
  for (const category of categories) select.add(new Option(category))
  if (edit) {
    main.querySelector('h1').textContent = 'Edit project'
    main.querySelector('.invite p').textContent = project.title
    document.getElementById('publish').textContent = 'Details'
    document.querySelector('#project-form [type="submit"]').textContent = 'Save changes'
  }
  const choice = !edit && /^[0-5]$/.test(params.get('print') ?? '') ? Number(params.get('print')) : undefined
  if (choice !== undefined) history.replaceState(null, '', '/studio')
  mountLoom({
    edit, project, choice, signal,
    async publish(payload) {
      const result = await api(edit ? `/${edit}` : '', edit ? 'PUT' : 'POST', payload)
      return () => go(`/p/${result.id}`)
    }
  })
}

async function home({ params, signal }) {
  document.title = 'SilkyList'
  await loom({ params, signal })
  await shelf(params, signal)
}

async function studio({ params, signal }) {
  const edit = params.get('edit') ?? undefined
  document.title = `${edit ? 'Edit project' : 'Studio'} | SilkyList`
  await loom({ params, signal, edit })
}

async function makers({ params, signal }) {
  paint('makers')
  document.title = 'Makers | SilkyList'
  const search = document.getElementById('maker-query')
  search.value = params.get('q')?.slice(0, 100) ?? ''
  const load = pageCollection({
    signal,
    list: document.getElementById('makers-list'),
    status: document.getElementById('makers-status'),
    more: document.getElementById('maker-more'),
    fetchPage: async page => {
      const result = await api(`?${new URLSearchParams({ q: search.value.trim(), page })}`, 'GET', undefined, 'makers')
      return [result.makers, result.next]
    },
    render: makerStrip,
    empty: () => 'No makers match this search.'
  })
  document.getElementById('maker-search').addEventListener('submit', event => {
    event.preventDefault()
    const query = search.value.trim()
    history.replaceState(null, '', query ? `/makers?q=${encodeURIComponent(query)}` : '/makers')
    void load(true)
  })
  await load(true)
}

async function maker({ id, signal }) {
  const profile = await api(`/${id}`, 'GET', undefined, 'makers')
  if (signal.aborted) return
  paint('maker')
  dress(document.documentElement, profile.cloth)
  document.title = `${profile.name} | SilkyList`
  main.querySelector('h1').textContent = profile.name
  if (profile.project_id.startsWith('sample-')) main.querySelector('.discipline').textContent = 'Example maker'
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
        profile.following = (await api(`/${id}/follow`, profile.following ? 'DELETE' : 'PUT', undefined, 'makers')).following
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
  await pageCollection({
    signal,
    list: document.getElementById('maker-projects'),
    status: document.getElementById('maker-projects-status'),
    more: document.getElementById('maker-project-more'),
    fetchPage: async page => {
      const result = await api(`?maker=${id}&page=${page}`)
      return [result.projects, result.next]
    },
    render: projectStrip,
    empty: () => 'This maker has no public projects yet.'
  })(true)
}

async function detail({ id, signal }) {
  const project = await api(`/${id}`)
  if (signal.aborted) return
  paint('detail')
  dress(document.documentElement, project.cloth)
  document.title = `${project.title} | SilkyList`
  main.querySelector('h1').textContent = project.title
  main.querySelector('.discipline').textContent = discipline(project)
  main.querySelector('.byline').replaceWith(makerByline(project))
  main.querySelector('.description').textContent = project.description
  const actions = main.querySelector('.actions')
  const status = main.querySelector('.status')

  let playing
  const play = () => { playing = playback(weave, project.strokes, 380) }
  const { weave, wake } = surface(main.querySelector('canvas'), {
    cloth: project.cloth, signal,
    view: (width, height) => width > height
      ? { centre: [width * .67, height * .5], scale: Math.min(height, width * .62) * .47 / spread(project.strokes) }
      : { centre: [width * .5, 56 * devicePixelRatio + width * .47], scale: width * .45 / spread(project.strokes) },
    ready: play,
    redraw() { playing = undefined; weave.redraw(project.strokes) },
    tick: elapsed => playing?.tick(elapsed) ?? false
  })

  const button = (label, run, classes = 'button') => {
    const node = element('button', label, classes)
    node.type = 'button'
    node.addEventListener('click', () => run(node))
    actions.append(node)
    return node
  }
  if (project.link) {
    const visit = element('a', 'Visit project', 'button solid')
    visit.href = project.link
    visit.rel = 'noopener noreferrer'
    actions.append(visit)
  }
  if (/^sample-[1-6]$/.test(id)) {
    const remix = element('a', 'Draw over this', 'button solid')
    remix.href = `/studio?print=${Number(id.at(-1)) - 1}`
    actions.append(remix)
  }
  button('Weave again', () => { weave.clear(); play(); wake() })
  const save = button('', async node => {
    node.disabled = true
    try {
      project.saved = (await api(`/${id}/bookmark`, project.saved ? 'DELETE' : 'PUT')).saved
      label()
      status.textContent = project.saved ? 'Project saved.' : 'Project removed from Saved.'
    } catch (error) {
      status.textContent = error.message
    } finally {
      node.disabled = false
      node.focus()
    }
  })
  const label = () => {
    save.textContent = project.saved ? 'Saved' : 'Save project'
    save.setAttribute('aria-pressed', String(project.saved))
  }
  label()
  button('Copy link', async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      status.textContent = 'Project link copied.'
    } catch {
      status.textContent = 'Copy the project URL from the address bar.'
    }
  })
  if (project.mine) {
    const edit = element('a', 'Edit project', 'button')
    edit.href = `/studio?edit=${id}`
    actions.append(edit)
    button('Remove project', async node => {
      if (!confirm('Remove this project from the shelf?')) return
      node.disabled = true
      try {
        await api(`/${id}`, 'DELETE')
        go('/?mine=1#directory')
      } catch (error) {
        status.textContent = error.message
        node.disabled = false
      }
    })
  }
}

async function show() {
  leave.abort()
  leave = new AbortController()
  const { signal } = leave
  const { pathname } = location
  const params = new URLSearchParams(location.search)
  const id = pathname.slice(3)
  dress(document.documentElement, today().cloth)
  const [name, view] = pathname === '/studio' ? ['studio', studio] : pathname === '/makers' ? ['makers', makers]
    : pathname.startsWith('/m/') ? ['maker', maker] : pathname.startsWith('/p/') ? ['detail', detail] : ['home', home]
  document.body.dataset.view = name
  try {
    await view({ params, id, signal })
  } catch (error) {
    if (signal.aborted) return
    leave.abort()
    document.body.dataset.view = 'missing'
    paint('missing')
    main.querySelector('p').textContent = error.message
  }
}

function arrive(y = 0) {
  const target = location.hash && document.getElementById(location.hash.slice(1))
  if (target) target.scrollIntoView()
  else scrollTo(0, y)
}

async function swap(y) {
  const change = async () => { await show(); arrive(y) }
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change()
  const transition = document.startViewTransition(change)
  transition.ready.catch(() => {}) // skipped when another page is opened mid-way
  await transition.updateCallbackDone
}

async function go(url) {
  history.replaceState({ y: scrollY }, '')
  history.pushState(null, '', url)
  await swap(0)
  if (!location.hash) main.focus({ preventScroll: true })
}

history.scrollRestoration = 'manual'
addEventListener('popstate', event => void swap(event.state?.y))
document.addEventListener('click', event => {
  const link = event.target.closest('a[href]')
  if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.origin !== location.origin || link.target) return
  const url = new URL(link.href)
  if (link.getAttribute('href').startsWith('#')) return
  event.preventDefault()
  if (url.pathname === location.pathname && url.hash && document.getElementById(url.hash.slice(1))) {
    document.getElementById(url.hash.slice(1)).scrollIntoView({ behavior: 'smooth' })
    return
  }
  const cloth = link.closest('.strip')
  if (cloth && link.classList.contains('entry-title')) cloth.style.viewTransitionName = 'cloth'
  void go(link.href)
})

const sound = document.getElementById('sound')
function showSound(on) {
  setSound(on)
  sound.setAttribute('aria-pressed', String(on))
  sound.textContent = on ? 'Sound on' : 'Sound off'
}
sound.addEventListener('click', () => showSound(sound.getAttribute('aria-pressed') !== 'true'))
// Browsers allow audio only after a gesture, so a remembered choice waits for the first one.
if (wanted()) addEventListener('pointerdown', event => { if (event.target !== sound) showSound(true) }, { once: true })

await show()
arrive(history.state?.y)

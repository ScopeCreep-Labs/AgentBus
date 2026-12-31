const $ = id => document.getElementById(id)
const node = (tag, text, style) => {
  const element = document.createElement(tag)
  if (text !== undefined) element.textContent = text
  if (style) element.className = style
  return element
}
let token = ''
let view
let all = false
let before
let draft
let epoch = 0
let busy = false
let refreshing = false
let latest = 0
let mode = 'messages'
let board
let boardView = 'active'
let boardAfter
let boardNext

function signOut() {
  epoch++
  token = ''
  view = before = draft = undefined
  all = busy = refreshing = false
  mode = 'messages'
  board = undefined
  boardView = 'active'
  boardAfter = boardNext = undefined
  $('confirm').close()
  for (const form of document.forms) form.reset()
  for (const id of ['project', 'channels', 'members', 'messages', 'audience', 'state', 'status', 'error',
    'boardopen', 'boardworking', 'boarddone', 'boardverified', 'boardcounts']) {
    $(id).replaceChildren()
  }
  $('boardscope').textContent = ''
  $('boardstatus').textContent = ''
  $('boardcounts').hidden = true
  $('boardlive').checked = true
  $('boardview').hidden = true
  $('conversation').hidden = false
  $('boardnav').setAttribute('aria-pressed', 'false')
  $('workspace').hidden = $('exit').hidden = $('error').hidden = true
  $('login').hidden = false
  $('token').focus()
}

async function api(data) {
  const current = epoch
  const response = await fetch('/api', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(data)
  })
  const result = await response.json()
  if (current !== epoch) throw new Error('Signed out')
  if (response.status === 401) signOut()
  if (!response.ok) throw new Error(result.error)
  return result
}

// Manual actions supersede background reads. Both loaders check the job
// before rendering. Never allow a second manual action to race the first.
async function run(work, automatic = false, surface = 'messages') {
  if (busy && (automatic || !refreshing)) return
  const job = ++latest
  refreshing = automatic
  const current = epoch
  busy = true
  if (!automatic) $('error').hidden = true
  try {
    await work()
  } catch (err) {
    if (job !== latest || (current !== epoch && token)) return
    $('error').textContent = err instanceof TypeError ? 'Connection lost. Refresh or retry.' : err.message
    $('error').hidden = false
    if (surface === 'board') $('boardlive').checked = false
    else $('live').checked = false
  } finally {
    if (current === epoch && job === latest) busy = refreshing = false
  }
}

function selection(runtime) {
  const model = runtime.model
  return `Selected: ${runtime.agent ?? 'unknown'} / ${model ? `${model.providerID}/${model.id}` : 'unknown'}`
}

function message(m) {
  const item = node('article')
  const mine = m.sender.id === view.id
  const name = m.sender.display_name
  const avatar = node('span', name.slice(0, 1).toUpperCase(), mine ? 'avatar self' : 'avatar')
  avatar.setAttribute('aria-hidden', 'true')
  const text = node('div')
  const target = m.destination ? `@${m.destination}` : m.channel ? `#${m.channel}` : 'project'
  const time = new Date(m.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
  const author = node('strong', name + (mine ? ' (you)' : ''))
  author.title = m.sender.id
  text.append(author, node('small', `@${m.author} (${m.author_kind}) to ${target} · ${time}`))
  const runtime = m.sender.runtime
  if (runtime) text.append(node('code', selection(runtime)))
  text.append(node('p', m.body))
  item.append(avatar, text)
  return item
}

function renderDirectory() {
  const me = view.members.find(m => m.id === view.id)
  $('project').textContent = `${view.project} / @${me.principal}`
  $('count').textContent = `Members (${view.members.length})`
  const options = [new Option('Choose audience', ''), new Option('Entire project', 'project')]
  $('channels').replaceChildren(...view.channels.map(c => {
    const row = node('div', undefined, 'member')
    const action = c.joined ? 'Leave' : 'Join'
    const button = node('button', action)
    button.setAttribute('aria-label', `${action} ${c.name}`)
    button.onclick = () => changeChannel(c.name, action.toLowerCase())
    if (c.joined) options.push(new Option(`#${c.name}`, `#${c.name}`))
    row.append(node('span', `#${c.name} (${c.members})`), button)
    return row
  }))
  $('members').replaceChildren(...view.members.map(m => {
    const entry = node('li', m.display_name)
    entry.append(node('small', `@${m.principal} · ${m.kind} · ${m.present ? 'present' : 'presence unknown'}`))
    if (m.runtime) entry.append(node('small', selection(m.runtime)))
    if (m.attention) {
      const { remaining, pending, stalled } = m.attention
      const grant = remaining === null ? 'No current grant' : `${remaining} signals left`
      entry.append(node('small', `${grant} · ${pending} pending · ${stalled} stalled`))
    }
    if (m.id !== me.id) options.push(new Option(`${m.display_name} (@${m.principal})`, m.id))
    return entry
  }))
  const previous = $('audience').value
  $('audience').replaceChildren(...options)
  $('audience').value = options.some(o => o.value === previous) ? previous : ''
}

async function load(observe = all, cursor, automatic = false, navigate = false) {
  const job = latest
  const next = await api({ action: 'activity', all: observe, before: cursor })
  if (job !== latest) return
  if (navigate) showMessages()
  const changed = !view || all !== observe || before !== cursor
  const timeline = $('timeline')
  const atEnd = timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight < 16
  const directoryChanged = !view || JSON.stringify([view.members, view.channels]) !==
    JSON.stringify([next.members, next.channels])
  const messagesChanged = changed || JSON.stringify(next.messages) !== JSON.stringify(view.messages)
  view = next
  all = observe
  before = cursor
  $('login').hidden = true
  $('workspace').hidden = $('exit').hidden = false
  // The board keeps its own selection: a sidebar refresh must not present the
  // conversation as the active view.
  if (mode !== 'board') {
    $('mine').setAttribute('aria-pressed', String(!all))
    $('all').setAttribute('aria-pressed', String(all))
    $('heading').textContent = all ? 'All messages' : 'My messages'
    $('scope').textContent = all ? 'Project-wide observation, including direct messages. Access is logged.'
      : 'Messages you sent or received. Human members can also view direct messages.'
    $('compose').hidden = all
  }
  if (directoryChanged) renderDirectory()
  const p = view.publication
  $('state').textContent = p.paused ? `Paused: ${p.reason}` : view.events
    ? 'Publication allowed for opted-in agents.' : 'Automatic wake is off on this server.'
  $('control').hidden = !view.controls
  $('control').textContent = p.paused ? 'Resume publication' : 'Pause publication'
  $('older').hidden = !view.older
  $('refresh').textContent = before ? 'Latest messages' : 'Refresh'
  $('live').disabled = Boolean(before)
  if (messagesChanged) {
    $('messages').replaceChildren(...view.messages.map(message))
    if (!view.messages.length) $('messages').append(node('p', 'No messages yet.', 'empty'))
    if (!automatic || atEnd) timeline.scrollTop = cursor ? 0 : timeline.scrollHeight
  }
  if (!automatic || messagesChanged) $('status').textContent = before ? 'Viewing earlier messages.'
    : `Updated ${new Date().toLocaleTimeString()}`
}

function memberName(member) {
  return member ? `${member.display_name || member.principal} (@${member.principal})` : 'unknown'
}

// Zero is a real timestamp: only null and undefined are missing.
function stamp(value) {
  return value === null || value === undefined
    ? '' : new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

const present = value => value !== null && value !== undefined

// Task text is untrusted project data: every field goes through textContent.
function card(task) {
  const item = node('li', undefined, 'card')
  item.append(node('h3', task.title), node('p', task.description))
  const meta = node('dl')
  const add = (label, value, style) => meta.append(node('dt', label), node('dd', value, style))
  add('ID', task.id)
  add('Issuer', `${memberName(task.issuer)} · ${stamp(task.created_at)}`)
  if (task.claimant) add('Claimed by', `${memberName(task.claimant)} · ${stamp(task.claimed_at)}`)
  if (task.result) add('Result', task.result, 'result')
  if (present(task.done_at)) add('Completed', stamp(task.done_at))
  if (task.verifier) add('Verified by', `${memberName(task.verifier)} · ${stamp(task.verified_at)}`)
  item.append(meta)
  return item
}

function column(id, tasks) {
  const list = $(id)
  list.replaceChildren(...tasks.map(card))
  if (!tasks.length) list.append(node('li', 'No tasks on this page.', 'empty'))
}

function renderBoard() {
  const tasks = board?.tasks ?? []
  $('boardactive').setAttribute('aria-pressed', String(boardView === 'active'))
  $('boardhistory').setAttribute('aria-pressed', String(boardView === 'verified'))
  $('boardcolumns').hidden = boardView !== 'active'
  $('boardhistoryview').hidden = boardView !== 'verified'
  const shown = boardView === 'active'
    ? [['boardopen', 'open'], ['boardworking', 'working'], ['boarddone', 'done']]
    : [['boardverified', 'verified']]
  for (const [id, status] of shown) column(id, tasks.filter(task => task.status === status))
  $('boardscope').textContent = 'Read-only project board. Tasks are published, claimed, completed and verified through MCP.'
    + ` Showing ${tasks.length} task${tasks.length === 1 ? '' : 's'} on this page`
    + (boardNext ? '; more are available.' : '.')
  const counts = board?.counts
  $('boardcounts').hidden = !counts
  $('boardcounts').textContent = counts
    ? `Project totals: ${counts.open} open · ${counts.working} working · ${counts.done} done · ${counts.verified} verified.`
    : ''
  $('boardfirst').disabled = !boardAfter
  $('boardnext').hidden = !boardNext
}

// The requested view and cursor become current only after a successful
// response, so a rejected request leaves the board exactly where it was.
async function loadBoard(request = {}, automatic = false) {
  const job = latest
  const wanted = request.view ?? boardView
  const after = 'after' in request ? request.after : boardAfter
  const next = await api({ action: 'board', view: wanted, ...(after ? { after } : {}) })
  if (job !== latest) return
  board = next
  boardView = wanted
  boardAfter = after
  boardNext = next.next
  renderBoard()
  if (!automatic) $('boardstatus').textContent = `Updated ${new Date().toLocaleTimeString()}`
}

function showMessages() {
  mode = 'messages'
  $('boardview').hidden = true
  $('conversation').hidden = false
  $('boardnav').setAttribute('aria-pressed', 'false')
}

function showBoard() {
  mode = 'board'
  $('conversation').hidden = true
  $('boardview').hidden = false
  $('mine').setAttribute('aria-pressed', 'false')
  $('all').setAttribute('aria-pressed', 'false')
  $('boardnav').setAttribute('aria-pressed', 'true')
  return loadBoard()
}

// On the board a sidebar action reloads only the member's own messages; it
// never asks for the project-wide observation feed.
const sidebarObserve = () => (mode === 'board' ? false : all)

function changeChannel(channel, action) {
  run(async () => {
    await api({ action: 'channel', change: { channel, action } })
    $('join').reset()
    await load(sidebarObserve())
    if (mode !== 'board' && action === 'join' && !$('body').value) $('audience').value = `#${channel}`
    $('status').textContent = `${action === 'join' ? 'Joined' : 'Left'} #${channel}.`
  })
}
$('login').onsubmit = event => {
  event.preventDefault()
  run(async () => {
    token = $('token').value.trim()
    $('token').value = ''
    await load(false)
    $('mine').focus()
  })
}
$('exit').onclick = signOut
$('mine').onclick = () => run(() => load(false, undefined, false, true))
$('all').onclick = () => run(() => load(true, undefined, false, true))
$('boardnav').onclick = () => run(() => showBoard(), false, 'board')
$('boardactive').onclick = () => run(() => loadBoard({ view: 'active', after: undefined }), false, 'board')
$('boardhistory').onclick = () => run(() => loadBoard({ view: 'verified', after: undefined }), false, 'board')
$('boardrefresh').onclick = () => run(() => loadBoard(), false, 'board')
$('boardfirst').onclick = () => run(() => loadBoard({ after: undefined }), false, 'board')
$('boardnext').onclick = () => run(() => loadBoard({ after: boardNext }), false, 'board')
$('refresh').onclick = () => run(() => load())
$('older').onclick = () => run(() => load(all, view.older))
$('join').onsubmit = event => {
  event.preventDefault()
  changeChannel($('channel').value, 'join')
}
$('compose').onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const body = $('body').value
    if (!body.trim()) throw Error('Write a message first.')
    const to = $('audience').value
    if (!draft || draft.to !== to || draft.body !== body) draft = { to, body, key: crypto.randomUUID() }
    const destination = to === 'project' ? {} : to.startsWith('#') ? { channel: to.slice(1) } : { to, kind: 'info' }
    await api({ action: 'send', message: { ...destination, body, key: draft.key } })
    draft = undefined
    if ($('body').value === body) $('body').value = ''
    await load()
    $('status').textContent = 'Message sent.'
    $('body').focus()
  })
}
$('control').onclick = () => {
  if (busy) return
  $('question').textContent = `${$('control').textContent}?`
  $('change').reset()
  $('confirm').showModal()
}
$('cancel').onclick = () => $('confirm').close()
$('change').onsubmit = event => {
  event.preventDefault()
  const { paused, revision } = view.publication
  $('confirm').close()
  run(async () => {
    await api({ action: 'publication', paused: !paused, revision, reason: $('reason').value })
    await load(sidebarObserve())
  })
}
if (matchMedia('(max-width: 48rem)').matches) document.querySelector('details').open = false
setInterval(() => {
  if (!view || document.hidden || $('confirm').open) return
  if (mode === 'board') {
    if ($('boardlive').checked) run(() => loadBoard({}, true), true, 'board')
  } else if (!before && $('live').checked) {
    run(() => load(all, undefined, true), true, 'messages')
  }
}, 5000)
window.addEventListener('pagehide', signOut)

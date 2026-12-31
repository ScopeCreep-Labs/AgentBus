import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'
import { registry } from '../registry.ts'
import { serve } from '../service.ts'

// A unique directory keeps this trial clear of any database an earlier
// experimental schema may have left behind.
const path = `${mkdtempSync(`${tmpdir()}/web-`)}/web.sqlite`
const store = registry(path)
const server = await serve(store)
let browser
try {
  const add = (name, kind = 'agent') => store.provision(['add', 'demo', name, kind])
  const human = add('river', 'human')
  const atlas = add('atlas')
  const nova = add('nova')
  const echo = add('echo')
  store.administer(['control', 'demo', 'river', 'on'])
  store.name(atlas.token, 'Atlas')
  store.name(nova.token, 'Nova')
  store.name(human.token, 'River')
  // Two members share one display name; the handle keeps them apart.
  store.name(echo.token, 'Atlas')
  const { reporter } = store.administer(['observe', 'demo', 'atlas', 'ses_atlas'])
  store.report(reporter, { session: 'ses_atlas', agent: 'plan', model: { providerID: 'openai', id: 'gpt-6-luna' } })
  store.mailbox(atlas.token).subscribe({ channel: 'research', action: 'join' })
  store.mailbox(atlas.token).send({ to: nova.id, key: 'private', kind: 'info', body: 'Third-party message' })
  store.mailbox(atlas.token).send({ to: nova.id, key: 'question', kind: 'request', body: 'One pending request' })
  store.mailbox(atlas.token).send({ key: 'one', body: 'Which recovery cases should we test first?' })
  store.mailbox(nova.token).send({ key: 'two', body: 'I can check retries after a restart.' })

  // Board fixtures: one open, one working, one done awaiting verification and
  // one already verified. The description carries hostile markup and the done
  // result spans two lines.
  const tasks = token => store.board(token)
  const open = tasks(atlas.token).publish({ key: 'task:1', title: 'Draft the migration note',
    description: 'Cover schema v7 and the backup step.' })
  const claimed = tasks(nova.token).publish({ key: 'task:2', title: 'Check retry keys',
    description: '<img src=x onerror="alert(1)"> stays inert' })
  tasks(nova.token).claim({ key: 'claim:2', id: claimed.id })
  const finished = tasks(atlas.token).publish({ key: 'task:3', title: 'Review the board view',
    description: 'Columns, empty states and paging.' })
  tasks(nova.token).claim({ key: 'claim:3', id: finished.id })
  tasks(nova.token).done({ key: 'done:3', id: finished.id, result: 'Columns and paging verified.\nSecond line.' })
  const accepted = tasks(atlas.token).publish({ key: 'task:4', title: 'Publish the README section',
    description: 'Roles, retries and limits.' })
  tasks(nova.token).claim({ key: 'claim:4', id: accepted.id })
  tasks(nova.token).done({ key: 'done:4', id: accepted.id, result: 'README updated.' })
  tasks(atlas.token).verify({ key: 'verify:4', id: accepted.id })
  for (let i = 1; i <= 11; i++) {
    tasks(i === 11 ? echo.token : atlas.token).publish({ key: `filler:${i}`, title: `Filler ${i}`,
      description: 'Paging fixture.' })
  }
  // A zero timestamp is a real date, not a missing one.
  const epoch = new DatabaseSync(path)
  epoch.exec('PRAGMA busy_timeout=3000')
  epoch.prepare('UPDATE tasks SET created_at=0 WHERE id=?').run(open.id)
  epoch.close()
  const totals = 'Project totals: 12 open · 1 working · 1 done · 1 verified.'

  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const requests = []
  page.on('request', r => { if (r.url().endsWith('/api')) requests.push(JSON.parse(r.postData() ?? '{}')) })
  const button = name => page.getByRole('button', { name, exact: true })
  const see = text => page.getByText(text, { exact: true }).waitFor()
  const boardRequests = () => requests.filter(r => r.action === 'board')
  const boardResponse = () => page.waitForResponse(r => r.url().endsWith('/api')
    && (r.request().postData() ?? '').includes('"action":"board"'))
  const capture = async (width, height) => {
    await page.setViewportSize({ width, height })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    const folder = process.env.AGENTBUS_SCREENSHOTS || tmpdir()
    await page.screenshot({ path: `${folder}/messages-${width}.png`, fullPage: true })
  }
  await page.goto(server.url.origin)
  await page.keyboard.press('Tab')
  assert.ok(await page.locator('#token').evaluate(e => e === document.activeElement))
  await page.getByLabel('Member token').fill(human.token)
  await page.keyboard.press('Enter')
  await see('I can check retries after a restart.')
  assert.match(await page.locator('article').first().textContent(), /@atlas \(agent\) to project/)
  assert.equal(await page.getByText('Third-party message').count(), 0)
  await page.getByLabel('Auto-refresh').uncheck()
  await button('Join research').click()
  await see('Joined #research.')
  const compose = page.getByRole('textbox', { name: 'Message', exact: true })
  await compose.fill('Please compare both restart paths.')
  await button('Send').click()
  await see('Please compare both restart paths.')
  assert.equal(store.mailbox(atlas.token).list('inbox', {}).messages.at(-1).channel, 'research')
  await page.getByLabel('To', { exact: true }).selectOption('project')
  await compose.fill('Post your findings here when ready.')
  await button('Send').click()
  await see('Post your findings here when ready.')
  for (const agent of [atlas, nova, echo]) {
    assert.equal(store.mailbox(agent.token).list('inbox', {}).messages.at(-1).body, 'Post your findings here when ready.')
  }
  const cdp = await page.context().newCDPSession(page)
  const tree = await cdp.send('Accessibility.getFullAXTree')
  assert.ok(tree.nodes.some(n => n.role.value === 'navigation' && n.name.value === 'Message views'))
  await capture(1280, 900)
  await capture(390, 844)
  await capture(320, 760)
  await button('All messages').click()
  await see('Third-party message')
  await page.locator('summary#count').click()
  await see('No current grant · 1 pending · 0 stalled')
  assert.equal(await compose.isVisible(), false)
  await button('My messages').click()
  await compose.waitFor()
  await page.getByLabel('To', { exact: true }).selectOption(echo.id)
  await compose.fill('<strong>plain text</strong>')
  await button('Send').click()
  await see('<strong>plain text</strong>')
  await button('Pause publication').click()
  await page.getByLabel('Reason for the project log').fill('Manual check')
  await button('Confirm').click()
  await see('Paused: Manual check')
  await button('Resume publication').click()
  await page.getByLabel('Reason for the project log').fill('Check complete')
  await button('Confirm').click()
  await button('Pause publication').waitFor()
  await page.getByLabel('Auto-refresh').check()
  store.mailbox(echo.token).send({ key: 'refresh', body: 'New activity' })
  await page.getByText('New activity').waitFor({ timeout: 8000 })

  // Board: first page, project totals, visible ids, attribution and text safety.
  await button('All messages').click()
  await see('Third-party message')
  const [firstPage] = await Promise.all([boardResponse(), button('Task board').click()])
  const firstPayload = await firstPage.json()
  await see('Draft the migration note')
  await see('Check retry keys')
  await see('Review the board view')
  assert.equal(await page.getByText('Publish the README section').count(), 0)
  assert.equal(await page.locator('#boardcolumns img').count(), 0)
  await page.getByText('<img src=x onerror="alert(1)"> stays inert', { exact: true }).waitFor()
  assert.equal(await page.locator('#boardcounts').textContent(), totals)
  assert.equal(await page.getByText(open.id, { exact: true }).count(), 1)
  assert.match(await page.locator('#boardopen .card', { hasText: 'Draft the migration note' })
    .locator('dd').nth(1).textContent(), /\d{4}/)
  assert.match(await page.locator('#boardworking .card').first().textContent(), /@nova/)
  const result = page.locator('#boarddone .card dd.result').first()
  assert.ok((await result.textContent()).includes('\n'))
  assert.equal(await result.evaluate(e => getComputedStyle(e).whiteSpace), 'pre-wrap')
  for (const [width, height] of [[1280, 900], [390, 844], [320, 760]]) {
    await page.setViewportSize({ width, height })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.screenshot({ path: `${process.env.AGENTBUS_SCREENSHOTS || tmpdir()}/board-${width}.png`, fullPage: true })
  }

  // View changes stage only after a successful response and keep the totals.
  const viewed = boardRequests().length
  const [verifiedPage] = await Promise.all([boardResponse(), button('Verified history').click()])
  assert.equal(JSON.parse(verifiedPage.request().postData()).view, 'verified')
  await see('Publish the README section')
  await see('README updated.')
  assert.match(await page.locator('#boardverified .card').textContent(), /Claimed by.*@nova.*Verified by.*@atlas/s)
  assert.equal(await page.locator('#boardcounts').textContent(), totals)
  assert.equal(await page.locator('#boardhistoryview').isHidden(), false)
  const [activePage] = await Promise.all([boardResponse(), button('Active tasks').click()])
  assert.equal(JSON.parse(activePage.request().postData()).view, 'active')
  await see('Draft the migration note')
  assert.equal(boardRequests().length, viewed + 2)

  // Refresh repeats the current page with no cursor.
  const refreshed = boardRequests().length
  await button('Refresh board').click()
  await see('Draft the migration note')
  assert.equal(boardRequests().length, refreshed + 1)
  assert.equal(boardRequests().at(-1).after, undefined)

  // A rejected request shows the reason, keeps view and cursor, stops only the
  // board refresh and leaves the message toggle alone.
  await page.route('**/api', route => route.fulfill({ status: 409, contentType: 'application/json',
    body: JSON.stringify({ error: 'Invalid task cursor' }) }))
  const rejected = boardRequests().length
  await button('Verified history').click()
  await see('Invalid task cursor')
  assert.equal(boardRequests().length, rejected + 1)
  assert.equal(await page.locator('#boardactive').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('#boardhistory').getAttribute('aria-pressed'), 'false')
  assert.equal(await page.locator('#boardhistoryview').isHidden(), true)
  assert.equal(await page.locator('#boardcolumns').isHidden(), false)
  assert.equal(await page.getByLabel('Board auto-update').isChecked(), false)
  assert.equal(await page.getByLabel('Auto-refresh').isChecked(), true)
  await see('Draft the migration note')
  assert.equal(await page.locator('#boardcounts').textContent(), totals)
  await page.unroute('**/api')

  // Paging passes the opaque cursor back unchanged and repeats the totals.
  const cursor = firstPayload.next
  assert.equal(typeof cursor, 'string')
  const [secondPage] = await Promise.all([boardResponse(), button('Next page').click()])
  assert.equal(JSON.parse(secondPage.request().postData()).after, cursor)
  await see('Filler 8')
  assert.equal(await page.locator('#boardcounts').textContent(), totals)
  assert.match(await page.locator('#boardopen .card', { hasText: 'Filler 11' }).textContent(), /@echo/)
  await button('First page').click()
  await see('Draft the migration note')

  // A double click issues one request and advances one page.
  await page.route('**/api', async route => {
    if ((route.request().postData() ?? '').includes('"action":"board"')) {
      await new Promise(resolve => setTimeout(resolve, 400))
    }
    await route.continue()
  })
  const doubled = boardRequests().length
  await button('Next page').dblclick()
  await see('Filler 8')
  assert.equal(boardRequests().length, doubled + 1)
  await page.unroute('**/api')

  // Sidebar actions on the board never request the project-wide observation feed.
  // A failed switch must not expose the previously cached All messages view.
  await page.route('**/api', route => route.fulfill({ status: 503, contentType: 'application/json',
    body: JSON.stringify({ error: 'Activity temporarily unavailable' }) }))
  await button('My messages').click()
  await see('Activity temporarily unavailable')
  assert.equal(await page.locator('#conversation').isHidden(), true)
  await page.unroute('**/api')
  const entered = requests.length
  await page.locator('#channel').fill('boardroom')
  await button('Join').click()
  await page.getByRole('button', { name: 'Leave boardroom' }).waitFor()
  const since = requests.slice(entered)
  assert.equal(since.filter(r => r.action === 'activity' && r.all === true).length, 0)
  assert.equal(since.some(r => r.action === 'activity' && r.all === false), true)
  assert.equal(await page.locator('#boardnav').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('#mine').getAttribute('aria-pressed'), 'false')
  assert.equal(await page.locator('#all').getAttribute('aria-pressed'), 'false')
  assert.equal(await page.locator('#conversation').isHidden(), true)
  assert.equal(await page.locator('#boardview').isHidden(), false)

  await button('First page').click()
  await see('Draft the migration note')
  tasks(nova.token).claim({ key: 'manual', id: open.id })
  await button('Refresh board').click()
  await page.locator('#boardworking').getByText('Draft the migration note').waitFor()
  tasks(nova.token).done({ key: 'automatic', id: open.id, result: 'Refresh checked.' })
  await page.getByLabel('Board auto-update').check()
  await page.locator('#boarddone').getByText('Refresh checked.').waitFor({ timeout: 8000 })
  await button('My messages').click()
  await compose.waitFor()
  assert.equal(await page.getByText('Third-party message').count(), 0)

  const denied = await fetch(new URL('/api', server.url), {
    method: 'POST',
    headers: { authorization: `Bearer ${atlas.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'board', view: 'active' })
  })
  assert.equal(denied.status, 401)

  await button('Sign out').click()
  assert.equal(await page.locator('article').count(), 0)
  assert.equal(await page.locator('#boardopen li').count(), 0)
  assert.equal(await page.locator('#boardcounts').textContent(), '')
  assert.equal(await page.locator('#boardcounts').isHidden(), true)
  assert.equal(await page.locator('#boardview').isHidden(), true)
  assert.equal(await page.getByLabel('Member token').inputValue(), '')
  assert.deepEqual(errors, [])
  console.log('Browser: sign-in, views, channel, project, direct, text safety, pause, resume, board totals, ids, '
    + 'attribution, paging, refresh, rejected request, double click and sign-out passed')
} finally {
  await browser?.close()
  await server.close()
  store.close()
}

import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { deliverThreadReply, findReviewWorkspace, reviewCommand, reviewPrompt, routeAutomaticReview, waiterOwnsReply } from './listener.mjs'

const reply = (ts, extra = {}) => ({ channel: 'D1', thread_ts: '100.1', ts, user: 'U2', text: ts, ...extra })

test('appends a reply to a registered thread, after after_ts only', () => {
  const dir = mkdtempSync(`${tmpdir()}/waits-`)
  writeFileSync(`${dir}/D1-100.1.json`, JSON.stringify({ after_ts: '200.1' }))
  deliverThreadReply(reply('150.1'), dir)
  deliverThreadReply(reply('300.1'), dir)
  const lines = readFileSync(`${dir}/D1-100.1.reply`, 'utf8').trim().split('\n').map(JSON.parse)
  assert.deepEqual(lines, [{ ts: '300.1', user: 'U2', text: '300.1' }])
})

test('ignores unregistered threads and top-level messages', () => {
  const dir = mkdtempSync(`${tmpdir()}/waits-`)
  writeFileSync(`${dir}/D1-100.1.json`, JSON.stringify({ after_ts: '0' }))
  deliverThreadReply(reply('300.1', { thread_ts: '999.9' }), dir)
  deliverThreadReply(reply('100.1'), dir)
  deliverThreadReply({ channel: 'D1', ts: '300.2', user: 'U2', text: 'x' }, dir)
  assert.equal(existsSync(`${dir}/D1-100.1.reply`), false)
})

test('launches the skill with the pinned model, medium effort, and the developer-first name', () => {
  const target = "https://example.slack.com/archives/D1/p123'quoted"
  const output = execFileSync('sh', ['-c', `codex() { printf '%s\n' "$@"; }; ${reviewCommand(target)}`], { encoding: 'utf8' })
  assert.deepEqual(output.trimEnd().split('\n'), [
    '--model', 'gpt-6.1-sol', '-c', 'model_reasoning_effort=medium',
    `$pr-workflows:pr-review ${target} — keep the existing cmux workspace name.`,
  ])
})


test('reuses a unique workspace and prefers the exact thread to a PR-title match', () => {
  const target = 'https://example.slack.com/archives/C1/p100000001'
  const matchedPr = { custom_title: 'Dana-123-app42-replay' }
  const matchedThread = { description: target, custom_title: 'Review persisted after rename' }
  const urls = ['https://github.com/acme/app/pull/42']
  assert.equal(findReviewWorkspace({ workspaces: [matchedPr, matchedThread], target, urls }), matchedThread)
  assert.equal(findReviewWorkspace({ workspaces: [matchedPr], target, urls }), matchedPr)
  assert.equal(findReviewWorkspace({ workspaces: [matchedPr, matchedPr], target, urls }), null)
  assert.equal(findReviewWorkspace({ workspaces: [], target, urls }), undefined)
  assert.match(reviewPrompt({ target, followUp: true }), /^\$pr-workflows:pr-second-review /)
})

test('leaves a registered follow-up to the live watcher and retries stale registrations', () => {
  const dir = mkdtempSync(`${tmpdir()}/waits-`)
  const path = `${dir}/D1-100.1.json`
  const request = reply('300.1')
  assert.equal(waiterOwnsReply({ request, dir }), false)
  writeFileSync(path, JSON.stringify({ after_ts: '200.1', pid: process.pid }))
  assert.equal(waiterOwnsReply({ request, dir }), true)
  assert.equal(waiterOwnsReply({ request: reply('100.1'), dir }), false)
  writeFileSync(path, JSON.stringify({ after_ts: '200.1', pid: 2147483647 }))
  assert.equal(waiterOwnsReply({ request, dir }), false)
  writeFileSync(path, JSON.stringify({ after_ts: '200.1' }))
  assert.equal(waiterOwnsReply({ request, dir, now: 300_100 }), true)
  assert.equal(waiterOwnsReply({ request, dir, now: 60_000_000 }), false)
})


test('starts a first-review session and sends a follow-up to its existing terminal', async () => {
  const target = 'https://example.slack.com/archives/C1/p1001'
  const url = 'https://github.com/acme/app/pull/42'
  const parent = { ts: '100.1', user: 'U2', text: url }
  const message = { ts: '130.1', user: 'U2', text: '<@U1> please review' }
  const request = { channel: 'C1', thread_ts: parent.ts, ts: message.ts, user: message.user }
  const commands = []
  const launches = []
  let messages = [parent, message]
  let workspaces = []
  let watched = false
  let state = 'OPEN'
  const route = () => routeAutomaticReview({
    request, ownUser: 'U1', watch: () => watched, start: async (launch) => launches.push(launch),
    callSlack: async (method) => method === 'conversations.replies' ? { messages } : { permalink: target },
    run: async (command, args) => {
      commands.push([command, ...args])
      if (command === 'gh') {
        return JSON.stringify({ state, isDraft: false, title: 'RDBAZ-42 - app - replay authors', author: { login: 'dana77' }, headRefName: 'fix' })
      }
      switch (args[0]) {
        case 'workspace-group': return JSON.stringify({ groups: [{ name: 'pr-reviews', member_workspace_refs: ['workspace:1'] }] })
        case 'workspace': return JSON.stringify({ workspaces })
        case 'list-pane-surfaces': return JSON.stringify({ surfaces: [{ type: 'terminal', ref: 'surface:2' }, { type: 'browser', ref: 'surface:3' }] })
        case 'paste': return 'OK'
        default: throw new Error(args.join(' '))
      }
    },
  })
  state = 'MERGED'
  await route()
  assert.equal(launches.length, 0)
  state = 'OPEN'
  await route()
  assert.equal(launches.length, 1)
  assert.equal(launches[0].followUp, false)
  assert.equal(launches[0].target, target)
  workspaces = [{ ref: 'workspace:1', description: target }]
  await route()
  assert.equal(launches.length, 1)
  assert.equal(commands.some(([, action]) => action === 'paste'), false)
  messages = [parent, { ts: '120.1', user: 'U1', text: 'commented' }, message]
  watched = true
  await route()
  assert.equal(commands.some(([, action]) => action === 'paste'), false)
  watched = false
  await route()
  assert.deepEqual(commands.at(-1), ['cmux', 'paste', '--surface', 'surface:2', '--submit', '--', reviewPrompt({ target, followUp: true })])
  assert.equal(launches.length, 1)
  const approval = { ...message, bot_id: 'B0CDWNDAVC1', text: `<${url}|app#42>: <@U1> agent behaviour · approval gate · <${url}#issuecomment-1|Comment>` }
  messages = [parent, approval]
  workspaces = []
  await route()
  assert.equal(launches.length, 2)
  assert.equal(launches[1].approvalContext, true)
  assert.equal(launches[1].target, target)
  workspaces = [{ ref: 'workspace:1', description: target }]
  watched = true
  await route()
  assert.match(commands.at(-1).at(-1), /Explain the approval request/)
})


test('approval context explains risks before asking for a decision', () => {
  const prompt = reviewPrompt({ target: 'https://example.slack.com/archives/C1/p1001', approvalContext: true })
  assert.match(prompt, /Read the linked GitHub risk comment/)
  assert.match(prompt, /remaining risks, mitigations/)
  assert.match(prompt, /what changes, why a human decision is required, who is affected/)
  assert.match(prompt, /give a recommendation/)
  assert.match(prompt, /Approve or Raise questions/)
  assert.match(prompt, /wait for my explicit choice/)
})

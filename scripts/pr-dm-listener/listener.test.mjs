import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { openInbox } from './inbox.mjs'
import { deliverThreadReply, expireSettled, findReviewWorkspace, questionArgs, routeRequest, sessionCommand, sessionPrompt, startAnswered, waiterOwnsReply } from './listener.mjs'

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

test('starts Claude with its session id and the prompt as one shell argument', () => {
  const prompt = "/pr-workflows:pr-review it's $(here)"
  const output = execFileSync('sh', ['-c', `claude() { printf '%s\n' "$@"; }; ${sessionCommand({ session: 'abc', prompt })}`], { encoding: 'utf8' })
  assert.deepEqual(output.trimEnd().split('\n'), ['--session-id', 'abc', prompt])
})

test('starts the session as the configured agent, and as a plain session without one', () => {
  const run = (agent) => execFileSync('sh', ['-c', `claude() { printf '%s\n' "$@"; }; ${sessionCommand({ session: 'abc', prompt: 'p', agent })}`], { encoding: 'utf8' }).trimEnd().split('\n')
  assert.deepEqual(run('reviewer'), ['--agent', 'reviewer', '--session-id', 'abc', 'p'])
  assert.deepEqual(run(''), ['--session-id', 'abc', 'p'])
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


const target = 'https://example.slack.com/archives/C1/p1001'
const url = 'https://github.com/acme/app/pull/42'
const parent = { ts: '100.1', user: 'U2', text: url }
const tag = { ts: '130.1', user: 'U2', text: `<@U1> please approve ${url}` }

function world({ messages = [parent, tag], kind = 'approve', watched = false, screen = '❯ ' } = {}) {
  const inbox = openInbox(`${mkdtempSync(`${tmpdir()}/inbox-`)}/inbox`)
  const state = { inbox, messages, kind, watched, screen, pr: {}, workspaces: [], login: 'owner', judge: async () => undefined, reviews: [], posted: [], asks: [], pasted: [], started: [], expired: [], answers: {} }
  const run = async (command, args) => {
    if (command === 'gh') {
      if (args.includes('POST')) {
        state.reviews.push(args)
        return 'APPROVED'
      }
      return args[0] === 'api' ? state.login : JSON.stringify({
        state: 'OPEN', isDraft: false, reviewDecision: 'REVIEW_REQUIRED', latestReviews: [], title: 'RDBAZ-42 - app - replay authors',
        author: { login: 'dana77' }, headRefName: 'fix', ...state.pr })
    }
    if (command === 'python3') {
      if (args[0] === '-c') {
        return state.posted.push(args.at(-1))
      }
      if (args[1] === 'expire') {
        state.expired.push(args[2])
        return ''
      }
      state.asks.push(args)
      return `ask${state.asks.length}`
    }
    switch (args[0]) {
      case 'workspace-group': return JSON.stringify({ groups: [{ name: 'pr-reviews', member_workspace_refs: ['workspace:1'] }] })
      case 'workspace': return JSON.stringify({ workspaces: state.workspaces })
      case 'list-pane-surfaces': return JSON.stringify({ surfaces: [{ type: 'terminal', ref: 'surface:2' }, { type: 'browser', ref: 'surface:3' }] })
      case 'read-screen': return state.screen
      case 'paste': return state.pasted.push(args.at(-1))
      default: throw new Error(args.join(' '))
    }
  }
  const callSlack = async (method, args) => ({
    'reactions.add': {},
    'chat.postMessage': method === 'chat.postMessage' && state.posted.push(args.text),
    'conversations.replies': { messages: state.messages },
    'chat.getPermalink': { permalink: `${target}?thread_ts=100.1` },
    'users.info': { user: { profile: { first_name: 'Dana' } } },
  })[method]
  const route = async (message = tag) => {
    inbox.add({ channel: 'C1', channel_type: 'channel', thread_ts: '100.1', ...message }, 'U1', true)
    for (const [key] of inbox.pending()) {
      await routeRequest({ key, inbox, callSlack, ownUser: 'U1', autoChannels: new Set(['C1']), run, watch: () => state.watched, classify: async () => ({ choice: state.kind }), judge: (args) => state.judge(args) })
    }
  }
  const read = (id) => ({ answer: state.answers[id] ?? null })
  const settle = async (work) => {
    for (const [key, request] of inbox.asked()) {
      await work({ key, request, inbox, run, read, start: async (launch) => state.started.push(launch) })
    }
  }
  return Object.assign(state, { route, press: () => settle(startAnswered), expire: () => settle(expireSettled) })
}

test('a request becomes a question, and no session starts before he answers', async () => {
  const it = world()
  await it.route()
  await it.press()
  assert.equal(it.asks.length, 1)
  assert.deepEqual(it.started, [])
  assert.equal(it.inbox.asked()[0][1].ask, 'ask1')
  assert.ok(it.asks[0].includes('--recommend=1'))
  assert.ok(it.asks[0].includes('--stage=Dana wants your approval'))
  assert.ok(it.asks[0].includes('--question=replay authors'))
})

test('an unanswered question does not hold back the next request', async () => {
  const it = world()
  await it.route()
  const next = { ...tag, ts: '140.1', text: tag.text.replace('42', '43') }
  it.messages = [parent, tag, next]
  await it.route(next)
  assert.equal(it.inbox.asked().length, 2)
  assert.deepEqual(it.inbox.pending(), [])
})

test('the same PR asked again keeps one question', async () => {
  const it = world()
  await it.route()
  const again = { ...tag, ts: '140.1' }
  it.messages = [parent, tag, again]
  await it.route(again)
  assert.equal(it.asks.length, 1)
  assert.equal(it.inbox.asked().length, 1)
})

test('his button picks the skill, Skip starts nothing, and his own words reach the session', async () => {
  for (const [answer, expected] of [
    [{ choice: 1, text: 'Approval check' }, /^\/pr-workflows:approval-check /],
    [{ choice: 2, text: 'Full review' }, /^\/pr-workflows:pr-review /],
    [{ choice: 3, text: 'Skip' }, null],
    [{ choice: null, text: 'is it urgent?' }, /^\/pr-workflows:approval-check .*I wrote: "is it urgent\?".*ask\.py reply ask1 /],
    [{ choice: null, text: 'merged', settled: true }, null],
  ]) {
    const it = world()
    await it.route()
    it.answers.ask1 = answer
    await it.press()
    await it.press()
    assert.equal(it.started.length, expected ? 1 : 0, answer.text)
    if (expected) assert.match(it.started[0].prompt, expected)
    assert.deepEqual(it.inbox.asked(), [])
  }
})

test('asks nothing about a PR that no longer waits on him', async () => {
  for (const pr of [{ state: 'MERGED' }, { isDraft: true }, { reviewDecision: 'APPROVED' }, { latestReviews: [{ author: { login: 'owner' }, state: 'APPROVED' }] }]) {
    const it = world()
    it.pr = pr
    await it.route()
    assert.deepEqual([it.asks.length, it.inbox.pending().length], [0, 0], JSON.stringify(pr))
  }
  const review = world({ kind: 'review' })
  review.pr = { reviewDecision: 'APPROVED' }
  await review.route()
  assert.equal(review.asks.length, 1)
})

test('an open question closes itself once its PR is settled, and only then', async () => {
  const it = world()
  await it.route()
  await it.expire()
  assert.deepEqual(it.expired, [])
  it.pr = { state: 'MERGED' }
  await it.expire()
  assert.deepEqual([it.expired, it.inbox.asked()], [['ask1'], []])
})

test('an open review session gets the request itself, unless its terminal is a bare shell', async () => {
  const it = world()
  it.workspaces = [{ ref: 'workspace:1', description: target }]
  await it.route()
  assert.match(it.pasted[0], /^\/pr-workflows:approval-check /)
  assert.equal(it.asks.length, 0)
  const shell = world({ screen: 'yaniv@mac %' })
  shell.workspaces = [{ ref: 'workspace:1', description: target }]
  await shell.route()
  assert.deepEqual([shell.pasted.length, shell.asks.length], [0, 1])
})

test('a review follow-up goes to its session, or to the live watcher that already has it', async () => {
  const acknowledged = [parent, { ts: '120.1', user: 'U1', text: 'commented' }, tag]
  for (const [watched, pasted] of [[false, 1], [true, 0]]) {
    const it = world({ messages: acknowledged, kind: 'review', watched })
    it.workspaces = [{ ref: 'workspace:1', description: target }]
    await it.route()
    assert.deepEqual([it.pasted.length, it.asks.length], [pasted, 0])
    if (pasted) assert.match(it.pasted[0], /^\/pr-workflows:pr-second-review /)
  }
})

const small = { approve: { url, slug: 'acme/app', number: '42', head: 'newsha', from: 'oldsha1234', commits: ['fix <typo>'] } }

test('approves again without a question when only small changes followed his approval', async () => {
  const it = world()
  it.judge = async () => small
  await it.route()
  assert.deepEqual([it.asks.length, it.inbox.pending().length, it.inbox.asked().length], [0, 0, 0])
  assert.ok(it.reviews[0].includes('commit_id=newsha'))
  assert.equal(it.posted[0], 'Approved')
  assert.match(it.posted[1], /pull\/42\nNew since your approval: fix &lt;typo&gt;/)
})

test('asks him, with the reason, when the new changes matter or cannot be judged', async () => {
  const critical = world()
  critical.judge = async () => ({ reason: 'the new changes are large' })
  await critical.route()
  assert.deepEqual([critical.reviews.length, critical.asks.length], [0, 1])
  assert.ok(critical.asks[0].includes('--why=You approved an earlier commit. Asking again because the new changes are large.'))
  const broken = world()
  broken.judge = async () => { throw new Error('model down') }
  await broken.route()
  assert.deepEqual([broken.reviews.length, broken.asks.length], [0, 1])
})

test('one PR that needs him keeps every PR of the request unapproved', async () => {
  const both = { ...tag, text: `${tag.text} ${url.replace('42', '43')}` }
  const it = world({ messages: [parent, both] })
  it.judge = async (args) => args.url === url ? small : { reason: 'the new changes are large' }
  await it.route(both)
  assert.deepEqual([it.reviews.length, it.asks.length], [0, 1])
})

test('a review request is never approved', async () => {
  const it = world({ kind: 'review' })
  it.judge = async () => small
  await it.route()
  assert.deepEqual([it.reviews.length, it.asks.length], [0, 1])
})

test('a PR title cannot tag people or fake a link in the question', () => {
  const args = questionArgs({ who: 'Dana', kind: 'review', target, prs: [{ url, title: 'RDBAZ-1 - app - <!channel> & <https://evil.example|ok>' }] })
  assert.ok(args.includes('--question=&lt;!channel&gt; &amp; &lt;https://evil.example|ok&gt;'))
  assert.ok(args.includes('--recommend=2'))
})

test('approval context runs approval-check and asks for the decision in Slack', () => {
  const prompt = sessionPrompt({ kind: 'approve', target, urls: [url] })
  assert.ok(prompt.startsWith(`/pr-workflows:approval-check ${target} `))
  assert.ok(prompt.includes(`Only for ${url}.`))
  assert.match(prompt, /ask-yaniv/)
  assert.match(prompt, /wait for my explicit choice/)
})

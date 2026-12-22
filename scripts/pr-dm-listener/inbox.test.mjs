import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { automaticReviewThread, backfill, openInbox, reviewUrl } from './inbox.mjs'

const request = { channel: 'D1', ts: '120.000001', user: 'U2', text: 'Please review https://github.com/acme/app/pull/42' }

function inboxPath(context) {
  const dir = mkdtempSync(join(tmpdir(), 'review-inbox-'))
  context.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'inbox.json')
}

test('queues a human channel reply tagging the owner and finds the PR in its thread', async (context) => {
  const path = inboxPath(context)
  const inbox = openInbox(path)
  const reply = {
    channel: 'C1', channel_type: 'channel', ts: '130.000001', thread_ts: '120.000001',
    user: 'U2', text: '<@U1> please review the PR',
  }
  inbox.add({ ...reply, ts: '125.000001', bot_id: 'B1', text: `<@U1> ${request.text}` }, 'U1')
  inbox.add({ ...reply, ts: '126.000001', text: `<@U10> ${request.text}` }, 'U1')
  inbox.add({ ...reply, ts: '127.000001', user: 'U1' }, 'U1')
  inbox.add({ ...reply, ts: '128.000001', thread_ts: undefined, text: `<@U1> ${request.text}` }, 'U1')
  inbox.add(reply, 'U1')

  const restarted = openInbox(path)
  restarted.add(reply, 'U1')
  assert.deepEqual(restarted.pending(), [[`C1/${reply.ts}`, {
    channel: 'C1', ts: reply.ts, thread_ts: reply.thread_ts, user: 'U2',
  }]])
  const pending = restarted.pending()[0][1]
  const slack = async (method, args) => {
    assert.equal(method, 'conversations.replies')
    assert.equal(args.channel, 'C1')
    assert.equal(args.ts, reply.thread_ts)
    return { messages: [request, reply] }
  }
  assert.equal(await reviewUrl({ slack, request: pending }), 'https://github.com/acme/app/pull/42')
  assert.equal(await reviewUrl({ slack: async () => ({ messages: [reply] }), request: pending }), undefined)
})

test('recovers missed DMs, deduplicates live events, and retains only pending requests after restart', async (context) => {
  const path = inboxPath(context)
  const inbox = openInbox(path, '100.000000')
  inbox.add(request, 'U1')
  const missed = { ...request, ts: '140.000001' }
  const slack = async (method, args) => {
    if (method === 'conversations.list') {
      return args.cursor
        ? { channels: [{ id: 'D2' }] }
        : { channels: [{ id: 'D1' }], response_metadata: { next_cursor: 'second' } }
    }
    assert.equal(method, 'conversations.history')
    assert.equal(args.oldest, '100.000000')
    if (args.channel === 'D1') {
      return args.latest === '150.000000'
        ? { messages: [missed], has_more: true }
        : { messages: [request] }
    }
    return { messages: [{ ...missed, user: 'U1' }] }
  }
  await backfill({ slack, inbox, ownUser: 'U1', through: '150.000000' })
  assert.equal(inbox.scannedThrough, '150.000000')
  assert.deepEqual(inbox.pending().map(([, entry]) => entry.ts), [request.ts, missed.ts])
  inbox.finish(inbox.pending()[0][0])

  const restarted = openInbox(path)
  restarted.add(request, 'U1')
  assert.equal(restarted.scannedThrough, '150.000000')
  assert.deepEqual(restarted.pending().map(([, entry]) => entry.ts), [missed.ts])
})

test('failed history lookup leaves the previous checkpoint available for retry', async (context) => {
  const inbox = openInbox(inboxPath(context), '100.000000')
  const slack = async (method) => {
    if (method === 'conversations.list') {
      return { channels: [{ id: 'D1' }] }
    }
    throw new Error('offline')
  }
  await assert.rejects(backfill({ slack, inbox, ownUser: 'U1', through: '150.000000' }), /offline/)
  assert.equal(inbox.scannedThrough, '100.000000')
})

test('a DM with unavailable history does not block recovery in other conversations', async (context) => {
  const inbox = openInbox(inboxPath(context), '100.000000')
  const slack = async (method, { channel }) => {
    if (method === 'conversations.list') {
      return { channels: [{ id: 'D0' }, { id: 'D1' }] }
    }
    if (channel === 'D0') {
      throw Object.assign(new Error('channel not found'), { slackError: 'channel_not_found' })
    }
    return { messages: [request] }
  }
  assert.equal(await backfill({ slack, inbox, ownUser: 'U1', through: '150.000000' }), 1)
  assert.equal(inbox.scannedThrough, '150.000000')
  assert.deepEqual(inbox.pending().map(([, entry]) => entry.ts), [request.ts])
})

const parent = { ...request, text: 'https://github.com/acme/app/pull/42 and https://github.com/acme/jobs/pull/19' }
const tag = { ts: '140.000001', user: 'U2', text: '<@U1> please review both PRs' }

function threadReview(messages, trigger = tag) {
  return automaticReviewThread({
    ownUser: 'U1', request: { channel: 'C1', thread_ts: parent.ts, ...trigger },
    slack: async () => ({ messages }),
  })
}

test('routes direct requests, resolves the whole batch, and ignores FYIs and requests to the bot', async () => {
  assert.deepEqual(await threadReview([parent, tag]), {
    url: 'https://github.com/acme/app/pull/42',
    urls: ['https://github.com/acme/app/pull/42', 'https://github.com/acme/jobs/pull/19'],
    followUp: false, previouslyCommented: false,
  })
  for (const text of ['<@U1> FYI', '<@U1> FYI. <@BOT> please review', '<@U10> please review']) {
    assert.equal(await threadReview([parent, { ...tag, text }]), undefined)
  }
  assert.equal(await threadReview([tag]), undefined)
  assert.equal(await threadReview([parent, { ...tag, bot_id: 'B1' }]), undefined)
})

test('routes one recheck per comment acknowledgment, including old acknowledgments', async () => {
  const secondAsk = { ...tag, ts: '145.000001', text: '<@U1> could you re-review?' }
  const unrelated = { ...tag, ts: '138.000001', user: 'U3' }
  for (const text of ['commented *Sent using* <@U88>', 'commented: <https://github.com/acme/app/pull/42|app#42>']) {
    const messages = [parent, { ts: '130.000001', user: 'U1', text }, unrelated, tag, secondAsk]
    assert.equal((await threadReview(messages)).followUp, true)
    assert.equal((await threadReview(messages, secondAsk)).followUp, false)
    assert.equal((await threadReview(messages, unrelated)).followUp, false)
  }
  const laterComment = { user: 'U1', ts: '150.000001', text: 'commented' }
  assert.equal((await threadReview([parent, tag, laterComment])).followUp, false)
})


test('auto-review channels can receive review asks in a thread parent', (context) => {
  const inbox = openInbox(inboxPath(context))
  const parent = { channel: 'C1', channel_type: 'channel', ts: '120.000001', user: 'U2', text: `<@U1> ${request.text}` }
  inbox.add(parent, 'U1')
  assert.deepEqual(inbox.pending(), [])
  inbox.add(parent, 'U1', true)
  assert.equal(inbox.pending()[0][1].thread_ts, parent.ts)
})


test('queues only the reviewer bot approval tags and returns approval context', async (context) => {
  const inbox = openInbox(inboxPath(context))
  const approval = { channel: 'C1', channel_type: 'channel', thread_ts: parent.ts,
    ts: '170.000001', user: 'UREVIEW', bot_id: 'B0CDWNDAVC1',
    text: '<https://github.com/acme/app/pull/42|app#42>: needs approval <https://github.com/acme/app/pull/42#issuecomment-1|Risks> <@U1> to approve' }
  inbox.add({ ...approval, bot_id: 'OTHER', ts: '160.000001' }, 'U1', true)
  inbox.add(approval, 'U1')
  assert.deepEqual(inbox.pending(), [])
  inbox.add(approval, 'U1', true)
  assert.equal(inbox.pending().length, 1)
  const result = await threadReview([parent, approval], approval)
  assert.equal(result.approvalContext, true)
  assert.equal(result.url, 'https://github.com/acme/app/pull/42')
  assert.equal(await threadReview([parent, { ...approval, bot_id: 'OTHER' }], approval), undefined)
  assert.equal(await threadReview([parent, { ...approval, text: approval.text.replace('needs approval', 'changes requested') }], approval), undefined)
})

test('queues approval gates addressed to the owner and resolves their approval context', async (context) => {
  const inbox = openInbox(inboxPath(context))
  const approval = { channel: 'C1', channel_type: 'channel', thread_ts: parent.ts,
    ts: '170.000001', user: 'UREVIEW', bot_id: 'B0CDWNDAVC1',
    text: '<https://github.com/acme/app/pull/42|app#42>: <@U1> agent behaviour · approval gate · <https://github.com/acme/app/pull/42#issuecomment-1|Comment>' }
  const ignored = [
    { ...approval, bot_id: 'OTHER' },
    { ...approval, text: approval.text.replace('<@U1>', '<@U10>') },
    { ...approval, text: approval.text.replace('approval gate', 'review complete') },
    { ...approval, text: '<@U1> agent behaviour · approval gate' },
    { ...approval, text: '' },
  ]
  for (const message of ignored) {
    inbox.add(message, 'U1', true)
    assert.equal(await threadReview([parent, message], message), undefined)
  }
  inbox.add(approval, 'U1')
  assert.deepEqual(inbox.pending(), [])
  inbox.add(approval, 'U1', true)
  assert.equal(inbox.pending().length, 1)
  const result = await automaticReviewThread({
    ownUser: 'U1', request: inbox.pending()[0][1],
    slack: async () => ({ messages: [parent, approval] }),
  })
  assert.equal(result.approvalContext, true)
  assert.equal(result.url, 'https://github.com/acme/app/pull/42')
})

test('queues the multi-line approval request the reviewer bot posts once a PR is clean', async (context) => {
  const inbox = openInbox(inboxPath(context))
  const approval = { channel: 'C1', channel_type: 'channel', thread_ts: parent.ts,
    ts: '170.000001', user: 'UREVIEW', bot_id: 'B0CDWNDAVC1',
    text: '<https://github.com/acme/app/pull/42|app#42>:\n:white_check_mark: clean\n:hand: waiting for human approval · <https://github.com/acme/app/pull/42#issuecomment-1|Read what needs approval>\n:raising_hand: <@U1> please approve\n:lock: security' }
  const progress = { ...approval, ts: '160.000001', text: approval.text.replace('<@U1> please approve', 'meanwhile reviewing') }
  inbox.add(progress, 'U1', true)
  assert.deepEqual(inbox.pending(), [])
  inbox.add(approval, 'U1', true)
  assert.equal(inbox.pending().length, 1)
  const result = await threadReview([parent, approval], approval)
  assert.equal(result.approvalContext, true)
  assert.equal(result.url, 'https://github.com/acme/app/pull/42')
})

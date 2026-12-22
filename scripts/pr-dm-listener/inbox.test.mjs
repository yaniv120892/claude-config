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

function threadReview(messages, { trigger = tag, kind = 'review', classify = async () => ({ choice: kind }) } = {}) {
  return automaticReviewThread({
    ownUser: 'U1', request: { channel: 'C1', thread_ts: parent.ts, ...trigger }, classify,
    slack: async () => ({ messages }),
  })
}

test('routes by the kind of ask and resolves the whole batch', async () => {
  const batch = {
    url: 'https://github.com/acme/app/pull/42',
    urls: ['https://github.com/acme/app/pull/42', 'https://github.com/acme/jobs/pull/19'],
    followUp: false, answered: false,
  }
  assert.deepEqual(await threadReview([parent, tag]), { ...batch, approvalContext: false })
  assert.deepEqual(await threadReview([parent, tag], { kind: 'approve' }), { ...batch, approvalContext: true })
  assert.equal(await threadReview([parent, tag], { kind: 'nothing' }), undefined)
})

test('opens the request when the decision model fails, so no ask is lost', async (context) => {
  context.mock.method(console, 'error', () => {})
  const result = await threadReview([parent, tag], { classify: async () => { throw new Error('offline') } })
  assert.equal(result.approvalContext, true)
})

test('never classifies a thread the owner started or one without a PR', async () => {
  const classify = () => assert.fail('classified')
  assert.equal(await threadReview([{ ...parent, user: 'U1' }, tag], { classify }), undefined)
  assert.equal(await threadReview([tag], { classify }), undefined)
})

test('a review ask after a comment acknowledgment is a follow-up; one acknowledged later is answered', async () => {
  for (const text of ['commented *Sent using* <@U88>', 'commented: <https://github.com/acme/app/pull/42|app#42>']) {
    const before = await threadReview([parent, { ts: '130.000001', user: 'U1', text }, tag])
    assert.deepEqual([before.followUp, before.answered], [true, false])
    const after = await threadReview([parent, tag, { ts: '150.000001', user: 'U1', text }])
    assert.deepEqual([after.followUp, after.answered], [false, true])
  }
})

test('auto-review channels can receive review asks in a thread parent', (context) => {
  const inbox = openInbox(inboxPath(context))
  const parent = { channel: 'C1', channel_type: 'channel', ts: '120.000001', user: 'U2', text: `<@U1> ${request.text}` }
  inbox.add(parent, 'U1')
  assert.deepEqual(inbox.pending(), [])
  inbox.add(parent, 'U1', true)
  assert.equal(inbox.pending()[0][1].thread_ts, parent.ts)
})


test('queues every tag of the owner in an auto-review channel, bots included, whatever the wording', (context) => {
  const inbox = openInbox(inboxPath(context))
  const message = { channel: 'C1', channel_type: 'channel', thread_ts: parent.ts, ts: '170.000001', user: 'UREVIEW', bot_id: 'B1',
    text: '<https://github.com/acme/app/pull/42|app#42>:\n:white_check_mark: clean\n:raising_hand: <@U1> over to you' }
  inbox.add(message, 'U1')
  inbox.add({ ...message, text: message.text.replace('<@U1>', '<@U10>') }, 'U1', true)
  assert.deepEqual(inbox.pending(), [])
  inbox.add(message, 'U1', true)
  assert.equal(inbox.pending().length, 1)
})

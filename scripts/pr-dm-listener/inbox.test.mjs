import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { backfill, openInbox } from './inbox.mjs'

const request = { channel: 'D1', ts: '120.000001', user: 'U2', text: 'Please review https://github.com/acme/app/pull/42' }

function inboxPath(context) {
  const dir = mkdtempSync(join(tmpdir(), 'review-inbox-'))
  context.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'inbox.json')
}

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

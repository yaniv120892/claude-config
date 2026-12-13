import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { deliverThreadReply } from './listener.mjs'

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

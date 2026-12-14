import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { PR_URL } from './name.mjs'

const timestamp = () => (Date.now() / 1000).toFixed(6)

export function openInbox(path, initialTimestamp = timestamp()) {
  let state = existsSync(path)
    ? JSON.parse(readFileSync(path, 'utf8'))
    : { scannedThrough: initialTimestamp, requests: {} }
  const save = (next) => {
    writeFileSync(`${path}.tmp`, JSON.stringify(next), { mode: 0o600 })
    renameSync(`${path}.tmp`, path)
    state = next
  }
  if (!existsSync(path)) {
    save(state)
  }

  return {
    get scannedThrough() { return state.scannedThrough },
    add({ channel, ts, user, text, subtype, bot_id }, ownUser) {
      const url = text?.match(PR_URL)?.[0]
      if (!channel || !ts || !user || user === ownUser || subtype || bot_id || !url) {
        return
      }
      const key = `${channel}/${ts}`
      if (Object.hasOwn(state.requests, key)) {
        return
      }
      save({ ...state, requests: { ...state.requests, [key]: { channel, ts, user, url } } })
    },
    pending() {
      return Object.entries(state.requests).filter(([, request]) => request)
        .sort(([, first], [, second]) => first.ts.localeCompare(second.ts))
    },
    finish(key) {
      save({ ...state, requests: { ...state.requests, [key]: null } })
    },
    advance(through) {
      // Keep decisions briefly in case Socket Mode redelivers an already scanned message.
      const keepAfter = Number(through) - 86400
      const requests = Object.fromEntries(Object.entries(state.requests)
        .filter(([key, request]) => request || Number(key.split('/')[1]) >= keepAfter))
      save({ scannedThrough: through, requests })
    },
  }
}

export async function backfill({ slack, inbox, ownUser, through = (Date.now() / 1000 - 30).toFixed(6) }) {
  if (Number(through) <= Number(inbox.scannedThrough)) {
    return
  }
  for await (const { id: channel } of pages(slack, 'conversations.list', 'channels', { types: 'im' })) {
    const window = { channel, oldest: inbox.scannedThrough }
    let latest = through
    let cursor = ''
    do {
      const page = await slack('conversations.history', { ...window, latest, cursor, limit: 15 })
      for (const message of page.messages) {
        inbox.add({ ...message, channel }, ownUser)
      }
      cursor = page.response_metadata?.next_cursor ?? ''
      if (!cursor) {
        latest = page.has_more ? page.messages.at(-1)?.ts : undefined
      }
    } while (latest)
  }
  inbox.advance(through)
}

async function* pages(slack, method, items, args) {
  let cursor = ''
  do {
    const page = await slack(method, { ...args, cursor, limit: 200 })
    yield* page[items]
    cursor = page.response_metadata?.next_cursor
  } while (cursor)
}

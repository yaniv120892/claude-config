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
    add({ channel, channel_type, ts, thread_ts, user, text, subtype, bot_id }, ownUser) {
      if (!channel || !ts || !user || user === ownUser || subtype || bot_id) {
        return
      }
      const url = text?.match(PR_URL)?.[0]
      const inChannel = channel_type === 'channel' || channel_type === 'group'
      if (inChannel ? !thread_ts || thread_ts === ts || !text?.includes(`<@${ownUser}>`) : !url) {
        return
      }
      const key = `${channel}/${ts}`
      if (Object.hasOwn(state.requests, key)) {
        return
      }
      const request = inChannel ? { channel, ts, user, url, thread_ts } : { channel, ts, user, url }
      save({ ...state, requests: { ...state.requests, [key]: request } })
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

export async function reviewUrl({ slack, request }) {
  if (request.url || !request.thread_ts) {
    return request.url
  }
  for await (const { text } of pages(slack, 'conversations.replies', 'messages', {
    channel: request.channel, ts: request.thread_ts,
  })) {
    const url = text?.match(PR_URL)?.[0]
    if (url) {
      return url
    }
  }
}

export async function backfill({ slack, inbox, ownUser, through = (Date.now() / 1000 - 30).toFixed(6) }) {
  if (Number(through) <= Number(inbox.scannedThrough)) {
    return
  }
  let unavailable = 0
  for await (const { id: channel } of pages(slack, 'conversations.list', 'channels', { types: 'im' })) {
    try {
      await recoverConversation({ slack, inbox, ownUser, channel, through })
    } catch (error) {
      if (error.slackError !== 'channel_not_found') {
        throw error
      }
      // Slack can list historical DMs whose history it no longer serves.
      unavailable++
    }
  }
  inbox.advance(through)
  return unavailable
}

async function recoverConversation({ slack, inbox, ownUser, channel, through }) {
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

async function* pages(slack, method, items, args) {
  let cursor = ''
  do {
    const page = await slack(method, { ...args, cursor, limit: 200 })
    yield* page[items]
    cursor = page.response_metadata?.next_cursor
  } while (cursor)
}

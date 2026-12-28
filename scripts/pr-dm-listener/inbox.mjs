import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { askKind } from './ask-kind.mjs'
import { PR_URL } from './name.mjs'

// A tag can land in a thread this old and still be caught up on.
const THREAD_AGE = 14 * 86400
// Over 10 days of tags, real news scored 0.99 and the one request dropped by mistake 0.59.
const SURE_NOTHING = 0.8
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

  const entries = () => Object.entries(state.requests).filter(([, request]) => request)
    .sort(([, first], [, second]) => first.ts.localeCompare(second.ts))

  return {
    get scannedThrough() { return state.scannedThrough },
    add({ channel, channel_type, ts, thread_ts, user, text, subtype, bot_id }, ownUser, automatic = false) {
      const ignoredSender = !channel || !ts || !user || user === ownUser || subtype || (bot_id && !automatic)
      if (ignoredSender) {
        return
      }
      const url = text?.match(PR_URL)?.[0]
      const inChannel = channel_type === 'channel' || channel_type === 'group'
      const reviewThread = inChannel && (automatic ? (thread_ts ?? ts) : thread_ts !== ts && thread_ts)
      const shouldIgnore = inChannel ? !reviewThread || !text?.includes(`<@${ownUser}>`) : !url
      if (shouldIgnore) {
        return
      }
      const key = `${channel}/${ts}`
      if (Object.hasOwn(state.requests, key)) {
        return
      }
      const thread = inChannel ? reviewThread : thread_ts !== ts && thread_ts
      const request = { channel, ts, user, url, ...(thread && { thread_ts: thread }) }
      save({ ...state, requests: { ...state.requests, [key]: request } })
    },
    pending() {
      return entries().filter(([, request]) => !request.ask)
    },
    asked() {
      return entries().filter(([, request]) => request.ask)
    },
    update(key, request) {
      save({ ...state, requests: { ...state.requests, [key]: request } })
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

export async function requestThread({ slack, request, ownUser, skipOwnThread = false, classify = askKind }) {
  const messages = []
  for await (const message of pages(slack, 'conversations.replies', 'messages', {
    channel: request.channel, ts: request.thread_ts ?? request.ts,
  })) {
    messages.push(message)
  }
  const trigger = messages.find(({ ts, user }) => ts === request.ts && user === request.user)
  const ownThread = skipOwnThread && messages[0]?.user === ownUser
  const named = prUrls([trigger])
  const urls = named.length ? named : prUrls(messages)
  if (!trigger || ownThread || !urls.length) {
    return
  }
  const kind = await classify({ messages, trigger, ownUser, direct: request.channel.startsWith('D') }).then(settleKind, (error) => {
    // An extra question is cheap; a missed request leaves a teammate waiting.
    console.error(new Date().toISOString(), `Could not classify ${request.channel}/${request.ts}, asking anyway: ${error.message}`)
    return 'approve'
  })
  if (kind === 'nothing') {
    console.error(new Date().toISOString(), `Asks nothing, dropped: ${request.channel}/${request.ts}`)
    return
  }
  const acknowledged = messages.filter(({ user, text }) => user === ownUser && isCommentAcknowledgment(text))
    .map(({ ts }) => Number(ts))
  return {
    kind,
    urls,
    // A bot tags the owner on behalf of whoever opened the thread.
    asker: trigger.bot_id ? messages[0].user : trigger.user,
    followUp: kind === 'review' && acknowledged.some((ts) => ts < Number(trigger.ts)),
    answered: kind === 'review' && acknowledged.some((ts) => ts > Number(trigger.ts)),
  }
}

function settleKind({ choice, confidence, probabilities }) {
  if (choice !== 'nothing' || !(confidence < SURE_NOTHING)) {
    return choice
  }
  return probabilities.review > probabilities.approve ? 'review' : 'approve'
}

function prUrls(messages) {
  return [...new Set(messages.flatMap((message) => [...(message?.text ?? '').matchAll(new RegExp(PR_URL, 'g'))].map(([url]) => url)))]
}

function isCommentAcknowledgment(text = '') {
  const body = text.replace(/\s+\*Sent using\*.*$/s, '').trim()
  return /^commented(?: \+ approved)?$/i.test(body)
    || /^commented(?: \+ approved)?:\s*<?https:\/\/github\.com\/[^\s>]+\/pull\/\d+/im.test(body)
}

export async function backfill({ slack, inbox, ownUser, autoChannels = [], through = (Date.now() / 1000 - 30).toFixed(6) }) {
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
  for (const channel of autoChannels) {
    await recoverTags({ slack, inbox, ownUser, channel, through })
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

// Tags sit in thread replies, which channel history leaves out: read every thread that moved since the last scan.
async function recoverTags({ slack, inbox, ownUser, channel, through }) {
  const since = Number(inbox.scannedThrough)
  const isNew = ({ ts }) => Number(ts) > since && Number(ts) <= Number(through)
  const parents = pages(slack, 'conversations.history', 'messages', { channel, oldest: String(Number(through) - THREAD_AGE), latest: through })
  for await (const parent of parents) {
    const messages = Number(parent.latest_reply) > since
      ? pages(slack, 'conversations.replies', 'messages', { channel, ts: parent.ts, oldest: inbox.scannedThrough })
      : [parent]
    for await (const message of messages) {
      if (isNew(message)) {
        inbox.add({ ...message, channel, channel_type: 'channel' }, ownUser, true)
      }
    }
  }
}

async function* pages(slack, method, items, args) {
  let cursor = ''
  do {
    const page = await slack(method, { ...args, cursor, limit: 200 })
    yield* page[items]
    cursor = page.response_metadata?.next_cursor
  } while (cursor)
}

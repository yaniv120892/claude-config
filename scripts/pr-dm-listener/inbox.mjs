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
    add({ channel, channel_type, ts, thread_ts, user, text, subtype, bot_id }, ownUser, automatic = false) {
      const approvalRequest = automatic && approvalAsked({ text, bot_id }, ownUser)
      const ignoredSender = !channel || !ts || !user || user === ownUser || subtype || (bot_id && !approvalRequest)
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
      const request = inChannel ? { channel, ts, user, url, thread_ts: reviewThread } : { channel, ts, user, url }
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

const DIRECT_REVIEW = /^(?:[\s,:–—-]|<https?:[^>]+>)*(?:(?:please\s+)?(?:review|re[- ]review|re[- ]approve)\b|(?:can|could|would)\s+(?:you|u)\s+(?:please\s+)?(?:review|re[- ]review|re[- ]approve|take (?:a|another) look)\b|security\s*·\s*approval gate\b)/i
const REVIEW_REQUEST = /\b(?:please (?:review|re[- ]review|re[- ]approve|approve|take another look)|needs? your (?:review|approval))\b/i

function reviewAsked(text, ownUser) {
  const addressed = (text ?? '').split(`<@${ownUser}>`).slice(1).map((part) => part.split('<@')[0])
  return addressed.some((part) => DIRECT_REVIEW.test(part) || REVIEW_REQUEST.test(part))
}

function approvalAsked(message, ownUser) {
  const text = message.text ?? ''
  const approvalGate = text.includes(`<@${ownUser}>`) && /\b(?:approval gate|waiting for human approval|(?:please|you) approve)\b/i.test(text)
  const legacyApproval = /: needs (?:approval|teammate)\b/.test(text) && text.includes(`<@${ownUser}> to approve`)
  return message.bot_id === 'B0CDWNDAVC1'
    && (approvalGate || legacyApproval)
    && PR_URL.test(text)
}

export async function automaticReviewThread({ slack, request, ownUser }) {
  const messages = []
  for await (const message of pages(slack, 'conversations.replies', 'messages', {
    channel: request.channel, ts: request.thread_ts,
  })) {
    messages.push(message)
  }
  const trigger = messages.find(({ ts, user }) => ts === request.ts && user === request.user)
  const approvalContext = trigger && approvalAsked(trigger, ownUser)
  const requestedReview = approvalContext || (trigger && !trigger.bot_id && reviewAsked(trigger.text, ownUser))
  if (!requestedReview) {
    return
  }
  const urls = new Set(messages.flatMap(({ text }) => [...(text ?? '').matchAll(new RegExp(PR_URL, 'g'))]
    .map(([url]) => url)))
  const acknowledgments = messages.filter(({ user, text }) => user === ownUser && isCommentAcknowledgment(text))
  const lastAcknowledgment = acknowledgments.at(-1)
  const requester = messages[0]?.user
  const followUp = lastAcknowledgment && messages.find((message) =>
    Number(message.ts) > Number(lastAcknowledgment.ts) && message.user === requester
      && !message.bot_id && reviewAsked(message.text, ownUser))
  const url = trigger.text.match(PR_URL)?.[0] ?? urls.values().next().value
  if (url) {
    return { urls: [...urls], url, followUp: followUp?.ts === request.ts, previouslyCommented: Boolean(lastAcknowledgment), ...(approvalContext ? { approvalContext: true } : {}) }
  }
}

function isCommentAcknowledgment(text = '') {
  const body = text.replace(/\s+\*Sent using\*.*$/s, '').trim()
  return /^commented(?: \+ approved)?$/i.test(body)
    || /^commented(?: \+ approved)?:\s*<?https:\/\/github\.com\/[^\s>]+\/pull\/\d+/im.test(body)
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

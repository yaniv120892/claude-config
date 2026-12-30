import { execFile, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { changesSince, judgeAgain } from './reapprove.mjs'

const lines = (letters) => `${letters.split('').join('\n')}\n`

/** A clone where the PR was approved at `approved`, main moved on, and the author merged it and maybe pushed more. */
function repo({ mainText = lines('Abcdefgh'), after } = {}) {
  const dir = mkdtempSync(`${tmpdir()}/reapprove-`)
  const git = (...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: 'pipe' }).trim()
  const commit = (text, message) => {
    writeFileSync(`${dir}/f`, text)
    git('add', '.')
    git('commit', '-qm', message)
    return git('rev-parse', 'HEAD')
  }
  git('init', '-qb', 'main')
  commit(lines('abcdefgh'), 'base')
  git('checkout', '-qb', 'pr')
  const approved = commit(lines('abcdefgH'), 'feature')
  git('checkout', '-q', 'main')
  commit(mainText, 'from main')
  git('checkout', '-q', 'pr')
  try {
    git('merge', '-q', '-m', 'merge', 'main')
  } catch {
    commit(lines('abcdefgR'), 'merge')
  }
  const head = after ? commit(after, 'more') : git('rev-parse', 'HEAD')
  git('update-ref', 'refs/remotes/origin/main', 'main')
  const run = async (command, args) => args[2] === 'fetch' ? '' : (await promisify(execFile)(command, args)).stdout.trim()
  return { dir, approved, head, run }
}

const since = ({ dir, approved, head, run }) => changesSince({ dir, base: 'main', from: approved, to: head, run })

test('a merge of the base branch adds nothing to judge', async () => {
  assert.deepEqual(await since(repo()), { diff: '', commits: [] })
})

test('shows what the author pushed, without what the merge brought in', async () => {
  const { diff, commits } = await since(repo({ after: lines('AbcdefgX') }))
  assert.deepEqual(commits, ['more'])
  assert.match(diff, /^\+X$/m)
  assert.doesNotMatch(diff, /^\+A$/m)
})

test('a conflict solved by hand, a binary file or a long diff cannot be judged', async () => {
  assert.match((await since(repo({ mainText: lines('abcdefgM') }))).reason, /conflict/)
  assert.match((await since(repo({ after: 'a\0b' }))).reason, /binary/)
  assert.match((await since(repo({ after: 'long line\n'.repeat(9000) }))).reason, /large/)
})

const url = 'https://github.com/acme/app/pull/42'
const cleared = 'not approved: the change touches user experience'

async function judge({ reviews, dismissed = [1, 2].map((review_id) => ({ review_id, state: 'approved', dismissal_commit_id: 'c' })), status = cleared, critical = 0.05, after = lines('AbcdefgX'), pr = {} }) {
  const clone = repo({ after })
  const seen = []
  const run = async (command, args) => {
    if (command === 'git') {
      return clone.run(command, args)
    }
    const call = args.join(' ')
    if (call.includes('/reviews')) return reviews(clone).map((review) => JSON.stringify(review)).join('\n')
    if (call.includes('/timeline')) return dismissed.map((review) => JSON.stringify(review)).join('\n')
    if (call.includes('/status')) return status
    return JSON.stringify({ title: 't', state: 'OPEN', isDraft: false, headRefOid: clone.head, baseRefName: 'main', ...pr })
  }
  const classify = async ({ diff }) => {
    seen.push(diff)
    return critical
  }
  return { verdict: await judgeAgain({ url, login: 'owner', run, classify, dir: clone.dir }), seen, clone }
}

const his = ({ approved }) => [{ id: 1, commit_id: approved, body: '' }]

test('approves when the changes since his approval are not critical', async () => {
  const { verdict, clone } = await judge({ reviews: his })
  assert.deepEqual([verdict.approve.head, verdict.approve.from], [clone.head, clone.approved])
})

test('asks him when the model is not sure, or gives no answer', async () => {
  for (const critical of [0.2, 0.9, NaN]) {
    assert.ok((await judge({ reviews: his, critical })).verdict.reason, String(critical))
  }
})

test('asks him until the review bot waits only for a person', async () => {
  for (const status of ['', 'A review of this head is running.', '1 finding(s)', 'not approved: a major risk the author keeps']) {
    const { verdict, seen } = await judge({ reviews: his, status })
    assert.match(verdict.reason, /review bot/, status)
    assert.deepEqual(seen, [])
  }
})

test('leaves alone a PR he never approved, reviewed since, or whose approval a person dismissed', async () => {
  assert.equal((await judge({ reviews: () => [] })).verdict, undefined)
  assert.equal((await judge({ reviews: (clone) => [...his(clone), { id: 3, commit_id: clone.head, body: 'why?' }] })).verdict, undefined)
  assert.equal((await judge({ reviews: his, dismissed: [{ review_id: 1, state: 'approved', dismissal_message: 'no' }] })).verdict, undefined)
  assert.equal((await judge({ reviews: his, dismissed: [{ review_id: 1, state: 'changes_requested', dismissal_commit_id: 'c' }] })).verdict, undefined)
  assert.equal((await judge({ reviews: his, pr: { isDraft: true } })).verdict, undefined)
})

test('small steps add up: after an automatic approval the diff still starts at his own', async () => {
  const { verdict, clone, seen } = await judge({
    reviews: (clone) => [...his(clone), { id: 2, commit_id: clone.head, body: 'Approved again automatically: only small changes since abc.' }],
  })
  assert.equal(verdict.approve.from, clone.approved)
  assert.match(seen[0], /^\+X$/m)
})

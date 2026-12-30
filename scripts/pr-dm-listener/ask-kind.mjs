import { decideApi } from './decide-api.mjs'

const QUESTION = {
  type: 'choice',
  instructions: 'In the last message of this Slack thread about GitHub pull requests, what is OWNER asked to do?',
  criteria: {
    approve: 'Give a GitHub approval: the message asks OWNER to approve, or says the pull request needs or waits for a human, teammate or code owner approval and tags OWNER for it.',
    review: 'Review the code, or look again after fixes: the message asks OWNER for a review or re-review, or tells OWNER that their review comments are answered or fixed.',
    nothing: 'Neither. Examples: OWNER is thanked, told about a review or approval someone else gave, asked a question, told to fix or follow up on something, or only mentioned while another person is the one asked.',
  },
}

export async function askKind({ messages, trigger, ownUser, direct = false }) {
  const { decide, textBlock } = await decideApi()
  const thread = messages.filter(({ ts }) => Number(ts) <= Number(trigger.ts))
    .map(({ user, text }) => `${user === ownUser ? 'OWNER' : user}: ${(text ?? '').replaceAll(`<@${ownUser}>`, '@OWNER')}`)
  const { answers } = await decide({
    input: [...(direct ? [textBlock('This is a direct message to OWNER, so it addresses OWNER without a tag.')] : []), textBlock(`Earlier messages:\n${thread.slice(0, -1).join('\n\n') || '(none)'}`), textBlock(`Last message:\n${thread.at(-1)}`)],
    questions: { kind: QUESTION },
  })
  return answers.kind
}

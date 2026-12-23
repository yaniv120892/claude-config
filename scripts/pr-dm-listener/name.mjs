const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const TICKET = /[A-Z][A-Z0-9]+-\d+/

export const PR_URL = /https:\/\/github\.com\/([\w.-]+\/([\w.-]+))\/pull\/(\d+)/

// {Developer}-{ticket number}-{repo}{pr}-{few words}; the number is dropped when no ticket is found.
// The developer is a first name: GitHub logins carry digits (shlomo666) that are not part of it.
export const firstName = (developer) => {
  const word = developer.trim().split(/[^A-Za-z]+/).find(Boolean) ?? ''
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
}

export const shortRepo = (repo) => repo.replace(/^(bazak-platform-|bazak-|third-party-)/, '')

// Titles embed the PR as {repo}{pr} between dashes; the other parts may change when the PR is retitled.
export const hasReviewWorkspace = (titles, repo, number) =>
  titles.some((title) => `-${title}-`.includes(`-${shortRepo(repo)}${number}-`))

export function sessionName({ developer, title, branch, repo, number }) {
  const ticket = (title.match(TICKET) ?? branch.match(TICKET))?.[0]
  const short = shortRepo(repo)
  const words = slugify(subject(title).replace(TICKET, '')).split('-').slice(0, 4).join('-')
  return [firstName(developer), ticket?.split('-')[1], `${short}${number}`, words]
    .filter(Boolean)
    .join('-')
}

export const prLabel = (url) => {
  const [, , repo, number] = url.match(PR_URL)
  return `${shortRepo(repo)}#${number}`
}

export const subject = (title) => title.split(' - ').pop().replace(/^\w+(\([^)]*\))?:\s*/, '')

import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'

// The bazak plugin's cache folder is named by version, so its path is read again for each decision.
export async function decideApi() {
  const { plugins } = JSON.parse(readFileSync(`${homedir()}/.claude/plugins/installed_plugins.json`, 'utf8'))
  return import(`${plugins['bazak@bazak'][0].installPath}/skills/decide/api.mjs`)
}

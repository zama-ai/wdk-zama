// Fails unless STORIES.md and the e2e specs map one-to-one:
// - every e2e test carries exactly one `@story:<ID>` tag,
// - every tag names a criterion marked `covered`,
// - every `covered` criterion is tagged by exactly one test.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const specsDir = join(root, 'specs')

const stories = new Map()

for (const line of readFileSync(join(root, 'STORIES.md'), 'utf8').split('\n')) {
  const row = /^\|\s*([A-Z]\d+\.\d+)\s*\|.*\|\s*(covered|backlog|not-e2e[^|]*)\s*\|\s*$/.exec(line)

  if (row) {
    if (stories.has(row[1])) fail(`STORIES.md: ${row[1]} is listed twice`)

    stories.set(row[1], row[2].startsWith('not-e2e') ? 'not-e2e' : row[2])
  }
}

const errors = []
const testsByStory = new Map()

// Test declarations: test('...'), test.each(...)('...'), it('...'), including .only/.skip/.todo.
const TEST_CALL = /\b(?:test|it)(?:\.(?:only|skip|todo|concurrent))?(?:\.each\s*\([\s\S]*?\))?\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g

for (const file of readdirSync(specsDir).filter(name => name.endsWith('.e2e.test.js'))) {
  const source = readFileSync(join(specsDir, file), 'utf8')

  for (const match of source.matchAll(TEST_CALL)) {
    const title = match[2]
    const line = source.slice(0, match.index).split('\n').length
    const where = `specs/${file}:${line}`
    const tags = [...title.matchAll(/@story:([A-Z]\d+\.\d+)/g)].map(tag => tag[1])

    if (/\.(only|skip|todo)\b/.test(match[0])) errors.push(`${where}: committed .only/.skip/.todo`)

    if (tags.length !== 1) {
      errors.push(`${where}: expected exactly one @story tag, found ${tags.length} in "${title}"`)
      continue
    }

    const [id] = tags
    const status = stories.get(id)

    if (!status) errors.push(`${where}: @story:${id} is not in STORIES.md`)
    else if (status !== 'covered') errors.push(`${where}: @story:${id} is marked ${status}; mark it covered`)

    testsByStory.set(id, [...(testsByStory.get(id) ?? []), where])
  }
}

for (const [id, status] of stories) {
  const tests = testsByStory.get(id) ?? []

  if (status === 'covered' && tests.length === 0) errors.push(`STORIES.md: ${id} is marked covered but no test carries @story:${id}`)
  if (tests.length > 1) errors.push(`@story:${id} is carried by ${tests.length} tests (${tests.join(', ')}); one test per criterion`)
}

if (errors.length) fail(errors.join('\n'))

const count = status => [...stories.values()].filter(value => value === status).length

console.log(`Stories: ${count('covered')} covered, ${count('backlog')} backlog, ${count('not-e2e')} not testable end to end.`)

function fail (message) {
  console.error(message)
  process.exit(1)
}

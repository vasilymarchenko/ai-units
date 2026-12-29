// Offline test of the deliver workflow script: a stub answers in place of the agents.
// Run: node --test tests/deliver.workflow.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const FILE = new URL('../claude/plugins/vam-harness/workflows/deliver-run.js', import.meta.url)
const AsyncFunction = (async () => {}).constructor
const script = new AsyncFunction('args', 'agent', 'parallel', 'log',
  readFileSync(FILE, 'utf8').replace('export const meta', 'const meta'))

const SHA = 'a'.repeat(40)
const PLAN = {
  docPath: '/tmp/task.md',
  repo: { slug: 'example.com/owner/name', base: 'main', mainCheckout: '/tmp/name' },
  mergeMethod: 'merge',
  units: [{ id: 'one', title: 'One', scope: 'all of it', branch: 'deliver/one' }],
}
const OTHER_STEPS = {
  implement: { status: 'done', prUrl: 'https://example.com/owner/name/pull/7', headSha: SHA },
  fix: { status: 'done', headSha: 'b'.repeat(40) },
  'final-fix': { status: 'done', headSha: 'c'.repeat(40) },
  merge: { status: 'done', mergeSha: 'd'.repeat(40) },
}

const block = value => '```json\n' + JSON.stringify(value, null, 2) + '\n```'
const result = (findings, more = {}) => block({ status: 'done', reportReceived: true, reviewedSha: SHA, findings, reason: '', ...more })
const important = { severity: 'important', where: 'a.js:1', text: 'breaks', commentId: 11 }
const nit = { severity: 'nit', where: 'a.js:2', text: 'a typo', commentId: 12 }
const preExisting = { severity: 'pre_existing', where: 'b.js:3', text: 'an old bug', commentId: 13 }

// Runs the script; `answers` maps a step to what its agent returns.
async function run(answers, more = {}) {
  const calls = []
  const out = await script({ ...PLAN, ...more }, async (prompt, opts) => {
    const step = opts.label.split(':')[0]
    calls.push({ step, prompt, opts })
    return step in answers ? answers[step] : OTHER_STEPS[step]
  }, thunks => Promise.all(thunks.map(t => t())), () => {})
  return { out, calls, steps: calls.map(c => c.step), unit: out.units[0] }
}

test('every finding is counted and reaches the fix step', async () => {
  const { out, unit, calls, steps } = await run({ review: `The review is done.\n\n${result([important, nit, preExisting])}\n`, 'review-fixes': result([]) })
  assert.equal(out.status, 'merged')
  assert.deepEqual(steps, ['implement', 'review', 'fix', 'review-fixes', 'merge'])
  assert.deepEqual(unit.review, {
    status: 'done', reviewedSha: SHA, important: 1, nits: 1, commentIds: [11, 12, 13],
    summary: 'Important: a.js:1 - breaks\nNit: a.js:2 - a typo\nPre-existing: b.js:3 - an old bug', reason: '',
  })
  assert.match(calls[2].prompt, /\[11,12,13\]/)
})

test('a finding of the fix review starts the final fix', async () => {
  const { out, steps } = await run({ review: result([important]), 'review-fixes': result([nit]) })
  assert.equal(out.status, 'merged')
  assert.deepEqual(steps, ['implement', 'review', 'fix', 'review-fixes', 'final-fix', 'merge'])
})

test('a clean review goes straight to the merge', async () => {
  const { out, steps } = await run({ review: result([]) })
  assert.equal(out.status, 'merged')
  assert.deepEqual(steps, ['implement', 'review', 'merge'])
})

test('the last block counts, with CRLF and with a fence quoted in a finding', async () => {
  const skillReport = block([{ file: 'a.js', line: 1, severity: 'nit' }])
  const quoted = { ...nit, text: 'the example\n```json\n{}\n```\nis wrong' }
  const { out, unit } = await run({ review: `${skillReport}\n\n${result([quoted])}`.replace(/\n/g, '\r\n'), 'review-fixes': result([]) })
  assert.equal(out.status, 'merged')
  assert.equal(unit.review.nits, 1)
})

test('an unclosed block before the result does not hide it', async () => {
  const { out, unit } = await run({ review: `The skill returned:\n\`\`\`json\n[\n  { "file": "a.js", "summary": "cut he\n\n${result([nit])}`, 'review-fixes': result([]) })
  assert.equal(out.status, 'merged')
  assert.equal(unit.review.nits, 1)
})

const UNUSABLE = {
  'no block': ['NOTE: this skill ended without a final reply. No report is included.', /no fenced JSON block/],
  'empty text': ['', /no fenced JSON block/],
  'a cut result': [result([important]).slice(0, -10), /not closed/],
  'broken JSON': ['```json\n{"status": "done",\n```', /does not parse/],
  'a list, not a result': [block([important]), /not an object/],
  'unknown status': [block({ status: 'ok' }), /unknown status/],
  'the report did not arrive': [result([], { reportReceived: false }), /did not arrive/],
  'nothing said about the report': [result([], { reportReceived: undefined }), /did not arrive/],
  'no commit': [result([], { reviewedSha: '' }), /reviewedSha/],
  'no findings field': [result(undefined), /findings is not a list/],
  'unknown severity': [result([{ ...nit, severity: 'minor' }]), /unknown severity/],
  'a finding without a comment': [result([important, { ...nit, commentId: null }]), /a\.js:2 has no comment/],
}
for (const [name, [text, reason]] of Object.entries(UNUSABLE)) {
  for (const step of ['review', 'review-fixes']) {
    test(`${step} stops: ${name}`, async () => {
      const { out, steps } = await run({ review: result([important]), [step]: text })
      assert.equal(out.status, 'stopped')
      assert.equal(steps.at(-1), step)
      assert.equal(out.stops[0].step, step)
      assert.equal(out.stops[0].status, 'failed')
      assert.match(out.stops[0].reason, reason)
    })
  }
}

test('a blocked review and a dead agent keep their own reason', async () => {
  const blocked = await run({ review: block({ status: 'blocked', reason: 'sign-in expired' }) })
  assert.deepEqual(blocked.out.stops, [{ unit: 'one', step: 'review', status: 'blocked', reason: 'sign-in expired' }])
  const dead = await run({ review: null })
  assert.match(dead.out.stops[0].reason, /died or was skipped/)
})

test('prior and retry: a done review is reused, the stopped step runs again', async () => {
  const first = await run({ review: result([important]), 'review-fixes': 'no report' })
  const again = await run({ 'review-fixes': result([]) }, { prior: first.out.units, retry: { 'one:review-fixes': 1 } })
  assert.equal(again.out.status, 'merged')
  assert.deepEqual(again.steps, ['review-fixes', 'merge'])
  assert.match(again.calls[0].prompt, /Attempt 2.*no fenced JSON block/)
  assert.match(again.calls[0].prompt, /\[11\]/)
})

test('a plan stop keeps the finished units of the earlier run', async () => {
  const first = await run({ review: result([]) })
  const second = await run({}, { prior: first.out.units, retry: { 'one:typo': 1 } })
  assert.deepEqual(second.steps, [])
  assert.equal(second.out.stops[0].step, 'plan')
  assert.deepEqual(second.out.merged, ['one'])
  assert.deepEqual(second.out.notStarted, [])
  assert.deepEqual(second.out.units, first.out.units)
  const third = await run({}, { prior: second.out.units })
  assert.equal(third.out.status, 'merged')
  assert.deepEqual(third.steps, [])
})

test('a merge without a merge commit is not a merge', async () => {
  const { out } = await run({ review: result([]), merge: { status: 'done' } })
  assert.equal(out.status, 'stopped')
  assert.deepEqual(out.merged, [])
  assert.deepEqual(out.stops, [{ unit: 'one', step: 'merge', status: 'failed', reason: 'the step returned done without a merge commit' }])
})

test('the merge step fetches the base first and deletes the branch only after MERGED', async () => {
  const { calls } = await run({ review: result([]) })
  const { prompt } = calls.at(-1)
  const step = prompt.slice(prompt.indexOf('Your step: MERGE'))
  const at = text => { const i = step.indexOf(text); assert.ok(i >= 0, text); return i }
  assert.ok(at('git fetch origin') < at('git merge origin/main'))
  assert.ok(at('until the state is MERGED') < at('git push origin --delete'))
})

test('the review steps have no schema, ask for the Nits, and take the right target', async () => {
  const { calls } = await run({ review: result([important]), 'review-fixes': result([]) })
  for (const { step, prompt, opts } of calls) {
    if (!step.startsWith('review')) { assert.ok(opts.schema, step); continue }
    assert.equal(opts.schema, undefined, step)
    const target = step === 'review' ? OTHER_STEPS.implement.prUrl : `${SHA}..${OTHER_STEPS.fix.headSha}`
    assert.ok(prompt.includes(`\`high ${target} --include-nits --include-pre-existing\``), step)
  }
})

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const SKILL = read('claude/plugins/vam-harness/skills/deliver/SKILL.md')
const PLUGIN = JSON.parse(read('claude/plugins/vam-harness/.claude-plugin/plugin.json'))

test('the skill starts the workflow by the name that the plugin registers', () => {
  const metaName = /export const meta = \{\s*name: '([^']+)'/.exec(readFileSync(FILE, 'utf8'))[1]
  const started = [...SKILL.matchAll(/Workflow\(\{\s*name: "([^"]+)"/g)].map(m => m[1])
  assert.ok(started.length > 0)
  for (const name of started) assert.equal(name, `${PLUGIN.name}:${metaName}`)
  assert.doesNotMatch(SKILL, /scriptPath:/)
})

test('both manifests have the same version', () => {
  const entry = JSON.parse(read('.claude-plugin/marketplace.json')).plugins.find(p => p.name === PLUGIN.name)
  assert.equal(entry.version, PLUGIN.version)
})

test('every step waits out a short outage, and still stops at once on a refusal', async () => {
  const { calls, steps } = await run({ review: result([important]), 'review-fixes': result([nit]) })
  assert.deepEqual(steps, ['implement', 'review', 'fix', 'review-fixes', 'final-fix', 'merge'])
  for (const { step, prompt } of calls) {
    const rule = start => { const l = prompt.split('\n').find(x => x.startsWith(start)); assert.ok(l, `${step}: ${start}`); return l }
    const wait = rule('- A short outage')
    assert.ok(wait.includes('`git ls-remote origin HEAD`'), step)
    assert.ok(wait.includes('`gh api --hostname example.com repos/owner/name`'), step)
    assert.match(wait, /30 minutes/, step)
    assert.match(wait, /10-minute limit/, step)
    assert.match(wait, /HTTP 5xx/, step)
    assert.match(wait, /rate limit.*not a refused permission/, step)
    assert.ok(wait.includes('`gh api --hostname example.com rate_limit`'), step)
    assert.match(wait, /at least 60 seconds before each repeat, and double the pause/, step)
    const stop = rule('- Anything else outside the code')
    assert.match(stop, /expired sign-in, a refused permission, branch protection/, step)
    assert.match(stop, /do not wait.*stop at once.*"blocked"/, step)
    assert.match(rule('- If you stop with a commit that is not pushed'), /full commit id in "reason"/, step)
    assert.match(rule('- Before you stop'), /commit unfinished work.*do not push it.*unfinished/, step)
  }
})

test('a repeated step continues from a commit that was not pushed', async () => {
  const first = await run({ review: result([important]), fix: { status: 'blocked', reason: `host unreachable; commit ${SHA} is not pushed` } })
  const { out, calls } = await run({ 'review-fixes': result([]) }, { prior: first.out.units, retry: { 'one:fix': 1 } })
  assert.equal(out.status, 'merged')
  const note = calls[0].prompt.slice(calls[0].prompt.indexOf('(Attempt 2.'))
  assert.ok(note.includes(SHA))
  assert.match(note, /shared object store/)
  assert.ok(note.includes('git merge-base --is-ancestor origin/deliver/one <id>'))
  assert.match(note, /no remote branch yet.*origin\/main/)
  assert.ok(note.includes('git switch --detach <id>'))
  assert.match(note, /do not redo the work/i)
  assert.ok(!calls[1].prompt.includes('(Attempt'), 'only the retried step gets the note')
})

test('a repeated step does not bring back work that is older than the remote branch', async () => {
  const conflict = { status: 'blocked', reason: 'open conflicts; unfinished work in the worktree folder /tmp/wt-5' }
  const first = await run({ review: result([]), merge: conflict })
  const second = await run({ merge: null }, { prior: first.out.units, retry: { 'one:merge': 1 } })
  const third = await run({}, { prior: second.out.units, retry: { 'one:merge': 2 } })
  const note = third.calls[0].prompt.slice(third.calls[0].prompt.indexOf('(Attempt 3.'))
  assert.ok(note.includes('/tmp/wt-5'))
  assert.match(note, /only the newest counts/)
  assert.ok(note.includes('`git -C <folder> merge-base --is-ancestor origin/deliver/one HEAD`'))
  assert.match(note, /If a check fails.*do not use the old commit or anything from the folder/)
  assert.match(note, /unfinished.*`git commit --amend`.*not pushed/)
})

test('the merge step pushes a commit that the host does not have, and merges only that head', async () => {
  const { calls } = await run({ review: result([]) })
  const { prompt } = calls.at(-1)
  const step = prompt.slice(prompt.indexOf('Your step: MERGE'))
  const at = text => { const i = step.indexOf(text); assert.ok(i >= 0, text); return i }
  assert.ok(at('also when the branch was up to date, compare `git rev-parse HEAD`') < at('--json headRefOid'))
  assert.ok(at('--json headRefOid') < at('git push origin HEAD:refs/heads/deliver/one'))
  assert.ok(at('git push origin HEAD:refs/heads/deliver/one') < at('--match-head-commit'))
  assert.match(step, /in the Bash tool and not in PowerShell.*`gh pr merge 7 /)
})

test('the id of an unpushed commit survives a retry whose agent died', async () => {
  const reason = `host unreachable; commit ${SHA} is not pushed`
  const first = await run({ review: result([important]), fix: { status: 'blocked', reason } })
  assert.deepEqual(first.out.stops, [{ unit: 'one', step: 'fix', status: 'blocked', reason }])
  const second = await run({ fix: null }, { prior: first.out.units, retry: { 'one:fix': 1 } })
  assert.equal(second.out.status, 'stopped')
  const third = await run({ 'review-fixes': result([]) }, { prior: second.out.units, retry: { 'one:fix': 2 } })
  assert.equal(third.out.status, 'merged')
  const note = third.calls[0].prompt.slice(third.calls[0].prompt.indexOf('(Attempt 3.'))
  assert.ok(note.includes(SHA))
  assert.ok(note.indexOf(SHA) < note.indexOf('died or was skipped'), 'oldest first')
})

test('the reasons of another step do not reach a repeated step', async () => {
  const first = await run({ review: null })
  const second = await run({ review: result([important]), fix: { status: 'blocked', reason: 'host unreachable' } }, { prior: first.out.units, retry: { 'one:review': 1 } })
  const third = await run({ 'review-fixes': result([]) }, { prior: second.out.units, retry: { 'one:fix': 1 } })
  assert.match(third.calls[0].prompt, /Attempt 2.*host unreachable/)
  assert.doesNotMatch(third.calls[0].prompt, /died or was skipped/)
})

const text = SKILL.replace(/\s+/g, ' ')
const between = (from, to) => { const i = text.indexOf(from); const j = text.indexOf(to, i); assert.ok(i >= 0 && j > i, from); return text.slice(i, j) }

test('the permission preflight names every git and gh command of the actor that runs it', async () => {
  const answers = { review: result([important]), 'review-fixes': result([nit]) }
  const first = await run({ ...answers, merge: null })
  const again = await run({}, { prior: first.out.units, retry: { 'one:merge': 1 } })
  const both = between('- both: a shell loop', 'They must go through without a prompt')
  const agents = between('- the agents: `git fetch`', '- you, in steps 4 to 6:') + both
  const you = between('- you, in steps 4 to 6:', '- both: a shell loop') + both
  const commands = from => [...from.matchAll(/(?:`|until |&& )(git(?: -C \S+)? [a-z][a-z-]+|gh api|gh [a-z]+ [a-z]+)/g)]
    .map(m => m[1].replace(/ -C \S+/, ''))
  const missing = (named, listed) => [...new Set(named)].filter(c => !listed.includes(`\`${c}\``))
  const inPrompts = commands([...first.calls, ...again.calls].map(c => c.prompt).join('\n'))
  const inSteps = commands(between('## 4. Run', '## 7. Report'))
  assert.ok(inPrompts.length > 20 && inSteps.length > 10)
  assert.deepEqual(missing([...inPrompts, 'git add', 'git commit', 'sleep'], agents), [])
  assert.deepEqual(missing([...inSteps, 'sleep', 'cmp', 'diff'], you), [])
})

test('the session waits out a rate limit or a 5xx before it resumes', () => {
  const rule = between('- **A rate limit or an HTTP 5xx**', '- **An agent failed or died**')
  assert.match(rule, /`gh api --hostname <host> rate_limit`.*`core`.*`graphql`/)
  assert.match(rule, /wait 15 minutes/)
  assert.match(rule, /the kind of call that failed.*`gh api graphql --hostname <host>/)
})

test('a resume retries only the steps that stopped in the last run', () => {
  assert.match(between('- `retry`:', 'Do not use `resumeFromRunId`'), /only the steps that stopped in the last run\. Drop the key/)
})

test('the merge of the session runs in Bash, on the head that the step wanted', () => {
  const rule = between('- **The merge step was refused by a permission check.**', '- **The merge step is blocked because')
  assert.match(rule, /in the Bash tool.*`gh pr merge .*--match-head-commit/)
})

test('the fallback start compares the script before any agent runs', () => {
  const fallback = between('If the tool does not know the name', '## 5.')
  assert.match(fallback, /without `args`.*step `plan`.*`diff --strip-trailing-cr.*with the real `args`/)
})

test('the merge question says what each answer leads to', () => {
  const question = between('**The merge question.**', 'Show the plan in a few lines')
  assert.match(question, /"yes" may not be enough/)
  assert.match(question, /`Bash\(gh pr merge \*\)`/)
  assert.match(question, /tries that merge once itself.*ends after the units of the current wave/)
  assert.match(question, /stop before the merge \(nothing is started/)
})

const unitOf = (id, dependsOn = []) => ({ id, title: id, scope: 'all', branch: `deliver/${id}`, dependsOn })

test('an error of the script keeps the finished steps and names the step that was running', async () => {
  const boom = async (answers, more, at) => script({ ...PLAN, ...more }, async (prompt, opts) => {
    const step = opts.label.split(':')[0]
    if (step === at) throw new Error('budget is used up')
    return step in answers ? answers[step] : OTHER_STEPS[step]
  }, thunks => Promise.all(thunks.map(t => t())), () => {})
  const out = await boom({ review: result([important]) }, {}, 'fix')
  assert.equal(out.status, 'stopped')
  assert.deepEqual(out.stops, [{ unit: 'one', step: 'fix', status: 'failed', reason: 'the script failed inside this unit: budget is used up' }])
  const again = await run({ 'review-fixes': result([]) }, { prior: out.units, retry: { 'one:fix': 1 } })
  assert.deepEqual(again.steps, ['fix', 'review-fixes', 'merge'])
  assert.match(again.calls[0].prompt, /Attempt 2.*budget is used up/)
})

test('an error between the steps is "unknown" and keeps the finished steps', async () => {
  const prUrl = { toString: null, valueOf: null } // cannot become a string, so prNumberOf() throws
  const { out } = await run({ implement: { ...OTHER_STEPS.implement, prNumber: 0, prUrl } })
  assert.equal(out.stops[0].step, 'unknown')
  assert.equal(out.units[0].implement.status, 'done')
})

test('a unit that a re-run did not reach keeps its earlier results', async () => {
  const done = { implement: OTHER_STEPS.implement, review: { status: 'done', reviewedSha: SHA, important: 1, nits: 0, commentIds: [11], summary: '', reason: '' } }
  const stop = { unit: 'later', step: 'fix', status: 'blocked', reason: `commit ${SHA} is not pushed` }
  const prior = [{ id: 'later', title: 'later', ...done, stop }]
  const { out } = await run({ implement: null }, { units: [unitOf('first'), unitOf('later', ['first'])], prior })
  assert.deepEqual(out.notStarted, ['later'])
  assert.deepEqual(out.units.map(u => u.id), ['first', 'later'])
  assert.deepEqual(out.units[1], prior[0])
})

test('only the host says whether the branch exists', async () => {
  const first = await run({ implement: null })
  const { calls } = await run({ review: result([]) }, { prior: first.out.units, retry: { 'one:implement': 1 } })
  const [step, note] = calls[0].prompt.slice(calls[0].prompt.indexOf('Your step: IMPLEMENT')).split('(Attempt 2.')
  for (const part of [step, note]) {
    const ask = part.indexOf('`git ls-remote --heads origin refs/heads/deliver/one`')
    assert.ok(ask >= 0 && ask < part.search(/git (switch --detach|merge-base --is-ancestor) origin\/deliver\/one/))
    assert.match(part, /stale leftover, do not use it/)
  }
})

test('an expired sign-in is reported at once, and the wait loop ends on it', () => {
  const rule = between('- **An expired sign-in**', '- **Outside blocker**')
  assert.match(rule, /Do not wait, do not resume and do not sign in yourself\. Send the push notification now/)
  const wait = between('- **Outside blocker**', '- **A rate limit or an HTTP 5xx**')
  assert.doesNotMatch(wait, /\/dev\/null/)
  assert.match(wait, /HTTP 401.*exit 2/)
})

test('the preflight names the Workflow tool and what code-review runs', () => {
  const list = between('**No permission prompts on the way.**', '**Auto mode may still refuse the merge.**')
  assert.match(list, /the Workflow tool itself.*`Workflow\(vam-harness:deliver-run\)`/)
  assert.match(list, /`code-review` skill inside the review agents.*no list is complete.*`git show`.*Allow rules alone are never enough/)
})

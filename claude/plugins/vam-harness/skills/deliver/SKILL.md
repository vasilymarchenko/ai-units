---
name: deliver
description: Take a ready task document to merged pull requests with no one watching — decide whether to split it, run implement → review → fix → review of the fixes → final fix for every part through a Workflow, and merge. Questions only at the start. Use when the user hands over a finished task or plan document and says "deliver this", "take it to merge", "run it end to end", "implement, review and merge", or invokes /vam-harness:deliver.
disable-model-invocation: true
argument-hint: "<path to the task document>"
---

# Deliver

Take one task document to merged pull requests. The user is present **only at the
start**: everything that needs them is asked in one block before any work begins.
After that, nobody answers — decide by the document and the repository's own rules.

This session is the **supervisor**. It reads the document, plans, asks once, starts a
Workflow that does the work, handles stops, and reports. It writes no product code.

## What the input must be

A **finished** task document: it has been discussed and its decisions are made. Not
an idea and not a ticket title. It must say, in any form:

- the goal, and what is in and out of scope;
- what "done" looks like — acceptance criteria;
- how to see that it works (a command, a page, a scenario), unless the checks cover it.

If one of these is missing, that is a question for the start (step 3), not a reason to
guess.

## Fixed rules

- **Phases, for every pull request, in this order:** implement → review → fix → review
  of the fixes → final fix → merge. A review that finds nothing skips the fix after it.
  The final fix is the last step before the merge: its result is **not** reviewed again.
- **Models:** implementation, fixes and merge — Opus, medium effort. Reviews — Opus,
  high effort. This session must run on Opus or higher.
- **Reviews** use the built-in `code-review` skill at `high`, and post every finding, Nits
  included, as a comment on the pull request. The review of the fixes looks at what the
  fixes changed or broke, and at whether each earlier comment was really addressed. A bug
  that was there before the change (Pre-existing) gets a comment too, but the pipeline does
  not fix it, unless a fix made it worse.
- **A missing report is not a clean review.** When the report of `code-review` does not
  arrive, or a finding has no comment, the review step stops as `failed`.
- **This session merges** (through the workflow's merge step). The user's request to
  deliver is the approval for merging every pull request of this run — and only those.
- **Fewest agents that do the job.** One pull request unless step 2 gives a reason to
  split.
- **The user's checkout is not touched** until everything is merged. Every agent works
  in its own git worktree. In a repository whose tools or hooks run from the checkout,
  a half-edited checkout breaks live sessions.
- **No force-push, no rewritten history.** A branch is brought up to date by merging the
  base into it.
- **No workarounds.** A refused permission, a failed sign-in, a host that rejects this
  machine: stop, wait or report — never route around it.
- **The repository's rules win** over this skill where they differ (commit format,
  versioning, what may be installed or published).

## 1. Intake and preflight

Run from a session **whose working folder is the target repository** — the workflow's
worktrees are cut from it. If it is not, say so and stop.

1. Read the task document in full. Read the repository's `CLAUDE.md` (and what it
   points to), `README`, and `git log --oneline -15` for conventions: commit message
   style, version bumps, the merge method used so far. The workflow merges with merge
   commits or squash; a repository that rebase-merges gets squash (a branch brought up
   to date by a merge commit may not rebase cleanly).
2. Find the **checks**: the commands that must pass before a push (from the document,
   `CLAUDE.md`, `package.json`, a `tests/` script, CI config). Run them once on the base
   branch. A check that already fails on the base is a question for step 3.
3. Preflight, all at once:
   - `git fetch origin`; the base branch exists; the working folder is clean enough to
     cut worktrees from.
   - `gh auth status` shows a sign-in for the repository's host; `gh repo view <slug>
     --json viewerPermission` is `WRITE` or higher; `git ls-remote origin` works.
   - **No permission prompts on the way.** An agent's command that waits for a prompt
     hangs the run for as long as the user is away, and the workflow never returns. A prompt
     for one of your own commands after the start hangs it too. These must go through:
     - the agents: `git fetch`, `git switch`, `git add`, `git commit`, `git merge`,
       `git merge-base`, `git rev-parse`, `git diff`, `git log`, `git push`,
       `git ls-remote`, `gh pr checkout`, `gh pr create`, `gh pr view`, `gh pr comment`,
       `gh pr merge`, `gh api` (GET and POST) and the checks;
     - the `code-review` skill inside the review agents: it chooses its commands itself, so no
       list is complete. Seen in real runs: `git show`, `git grep`, `git status`,
       `git ls-files`, `git archive`, `git worktree`, `gh pr diff`, `gh pr list`, readers such
       as `cat`, `sed`, `grep` and `find`, small scripts with `node` or `python`, and the
       WebFetch tool;
     - you, in steps 4 to 6: `git ls-remote`, `gh api`, `gh pr view`, `gh pr merge`,
       `git push`, `git fetch`, `git pull`, `git worktree`, `git status`, `git cat-file`,
       `git merge-base`, `git branch`, `cmp`, `diff`, and what step 3 settles to run
       after the merges;
     - you, for the start and for every resume: the Workflow tool itself. A resume comes hours
       later, when nobody can answer its prompt;
     - both: a shell loop with `sleep` around the two probes `git ls-remote` and `gh api`
       (the wait for an outage).

     They must go through without a prompt: the session's permission mode lets them run
     (auto mode, except for the merge: see the next point; or a mode that skips prompts), or
     the `permissions.allow` rules in the user's and the project's `settings.json` cover
     them, also in the forms used here (`git -C <path> ...`, the loop). For the Workflow tool
     such a rule is `Workflow(vam-harness:deliver-run)`; it covers the start by name, not the
     fallback of step 4. Allow rules alone are never enough for `code-review`: without a mode
     that lets commands run, say so in step 3 and recommend auto mode. If you cannot tell
     that all of this goes through, it is a question for step 3.
   - **Auto mode may still refuse the merge.** It covers the other commands, but one of its
     default safety rules can refuse `gh pr merge` for a pull request that no human has
     approved. What settles it is a rule that the **user** has set, for example
     `Bash(gh pr merge *)` in `permissions.allow` of the user's settings. Look whether there
     is one; if not, step 3 asks for the approval. Never add or edit a permission rule or
     an auto-mode setting yourself.
   - The description of the `code-review` skill in this session names `--include-nits`. If it
     does not, Claude Code is too old and the reviews would lose Nits: say so and stop. If
     the session shows no description, `"${CLAUDE_CODE_EXECPATH:-claude}" --version` (in Bash)
     must be 2.1.354 or later.
   - The Workflow tool is available. Note how many agents the plan needs (step 2); if it
     is more than the session's workflow size guideline, say so at step 3 so the user can
     raise it ("Dynamic workflow size" in the app's config) before leaving.
   - If the app offers a keep-awake tool (`request_keep_awake`), plan to turn it on in
     step 4: the run outlives the user's attention.

## 2. Plan

Decide the units — one unit is one pull request. Write the plan for yourself; it becomes
the workflow's `args`.

**Default: one unit.** If the document already divides the work into pull requests or
stages, follow it. Otherwise split only for one of these reasons, and name it, with the
place in the document that shows it:

1. **One part must be on the base before another can be built or checked.** A schema
   change before the code that reads it; a contract or API before its callers; a new
   version of a tool before the code that relies on it. This is a real order of
   landing, not a convenience.
2. **The parts have value of their own and must be revertible on their own.** Each
   delivers a result the user can see and check by itself, and reverting one must not
   take the other with it — for example, a risky change next to a safe one.
3. **The parts carry different risk.** A mechanical change (a rename, a move, a
   reformat) next to a change of behaviour. Together, the behaviour change is lost in
   the noise of the mechanical one, and the reviewer cannot judge it properly. Size is
   not the problem; the mix is.

**Every unit must pass this test**, or it is not a unit — merge it back:

- it has its own goal, stated in one sentence from the document;
- with only this unit merged, the base is whole: checks pass, nothing is half-done, no
  code waits for a later pull request to become used;
- its acceptance can be checked without the other units;
- a reviewer can judge it without reading the other units.

**Not reasons to split:** the size of the diff or the number of files (an agent reviews
a large diff well); "cleaner"; layers of one feature (back end and UI of the same
behaviour — neither half can be checked alone, unless reason 1 applies); running in
parallel by itself. When in doubt, one unit: every unit costs 4–6 agents and a merge.

**Order.** A unit that needs another (reason 1) or changes the same files `dependsOn`
it, so it starts from the base *after* that merge. Units split for other reasons that
touch different files have no `dependsOn` and run in the same wave. No stacked branches.

For each unit: `id` (short, `a-z0-9-`), `title`, `scope` (which sections or items of the
document it covers — precise enough that a reviewer can call a missing item a finding),
`branch` (follow the repository's naming; otherwise `deliver/<id>`), `dependsOn`.

Count the agents: per unit up to 6 (implement, review, fix, review of the fixes, final
fix, merge).

## 3. Ask once

Collect **every** open question into one message (`AskUserQuestion`, at most four
questions; put a recommended option first). Typical ones:

- the document lacks acceptance criteria, scope or a way to verify;
- a check fails on the base branch;
- after the merges: anything the repository does next that needs a yes — install,
  release, publish, deploy, a version bump the docs leave open — when the document does
  not already say;
- a split that the document could be read either way on;
- the commands the agents need may stop on a permission prompt (step 1) — the user
  switches the permission mode or adds allow rules before leaving;
- the workflow size from step 1.

**The merge question.** In auto mode without the user's own rule for `gh pr merge` (step 1),
the block always includes one question that names the exact act: *merge the pull requests of
this run, in `<slug>`, into `<base>`, with no human review?* Fill in the repository and the
base. The question also says that "yes" may not be enough: auto mode can still refuse the
merge. Then this session tries that merge once itself, and if it is refused too, the run ends
after the units of the current wave, and the units that depend on them do not start. Only the
user's own rule settles it: `Bash(gh pr merge *)` in `permissions.allow` of their settings,
which they can add now, before they leave (the merge always runs in the Bash tool, so this
rule covers it on Windows too). Options, with these words in them:

- yes;
- stop before the merge (nothing is started: no branch, no pull request, no review, because
  this skill always merges).

Skip the question only when the user already said exactly this in the session. The request to
deliver is their approval for this skill (see the fixed rules), but a general "deliver this"
does not name a merge without human review, and that is what auto mode's check looks for. So
ask anyway. On "stop before the merge", do not start the run: say that this skill always
merges, and end there.

Show the plan in a few lines with it: the units, their order, the agent count. If
nothing is open, show the plan and go on without asking.

Then say plainly: **"From here on I will not ask anything."** — and keep to it.

## 4. Run

Turn on keep-awake if available. Start the workflow by its name; the plugin ships it:

```
Workflow({
  name: "vam-harness:deliver-run",
  args: {
    docPath:     "<absolute path of the task document>",
    repo:        { slug: "<host>/<owner>/<name>", base: "<base branch>", mainCheckout: "<absolute path of this checkout>" },
    checks:      ["<command>", "..."],
    acceptance:  "<how to see it working, from the document; empty if only the checks>",
    conventions: "<one paragraph: commit style, version bumps, PR body rules, anything the agents must follow>",
    mergeMethod: "merge" | "squash",
    units:       [{ id, title, scope, branch, dependsOn: [] }],
    retry:       {},
    prior:       []
  }
})
```

Pass `args` as a JSON object, not a string. The workflow checks the plan first (ids,
dependencies, cycles, the repository fields) and stops with step `plan` before any agent
runs if something is wrong. It runs in the background; you are notified when it ends. Do
not poll it.

**Note the run id** (`wf_...`) that the tool returns, for this start and for every resume:
each has its own, and the cleanup in step 6 needs them all.

If the tool does not know the name: read the shipped script,
`<skill base>/../../workflows/deliver-run.js` (the skill's base directory is shown when the
skill loads), and pass it whole and unchanged as `script`. Never retype it from memory,
shorten or patch it. Do not point `scriptPath` at the shipped file: the tool refuses a file
outside the session's folders. Check the passed text before any agent runs:

1. Pass the `script` without `args`. It stops at step `plan` and starts no agent. The tool
   saves the text to a file and returns its path.
2. Compare the two in Bash (in PowerShell `diff` is another command):
   `diff --strip-trailing-cr <shipped script> <returned path>`. Only a
   missing line break at the end of the file is allowed. Any other difference, or a first
   start that did not stop at `plan`: do not repair the copy, stop and report.
3. Start the run with `scriptPath` set to the returned path, with the real `args`. A
   resume uses the same path, so the script is passed only once.

Say in the report that the start went this way.

## 5. Supervise stops

The workflow returns `{status: "merged" | "stopped", stops: [{unit, step, status,
reason, earlier?}], merged, notStarted, units}`; `earlier` holds the older stops of that
unit. A wave runs to its end, so several units can stop in one run. On `stopped`, handle
**every** entry of `stops`, reading that unit's results:

- **An expired sign-in** (`git` or `gh` says that you are not signed in, HTTP 401, a refused
  key): only the user can fix it, so waiting does not help. Do not wait, do not resume and do
  not sign in yourself. Send the push notification now, stop and report: which host, the exact
  message, and that the run continues from the stopped step when they have signed in and
  say so here. Then resume.
- **Outside blocker** (network, a host rejecting this machine): the agents wait out an outage
  of up to 30 minutes themselves, so this one is longer. Wait for it in the background with
  this loop, in Bash. It probes this repository over both routes, prints every error, and
  ends by itself after about four hours:

  ```bash
  while [ $SECONDS -lt 14400 ]; do
    if out=$( { git ls-remote origin HEAD && gh api --hostname <host> repos/<owner>/<name> --silent; } 2>&1 ); then echo "host is back"; exit 0; fi
    echo "$out"
    case "$out" in *"HTTP 401"*|*"gh auth login"*|*"Authentication failed"*|*"Permission denied (publickey"*) echo "sign-in"; exit 2;; esac
    sleep 60
  done
  echo "still down"; exit 1
  ```

  Exit code 0: resume. 2: an expired sign-in, see above. 1: stop and report. Do not probe
  with the general `user` call: it can succeed while the repository is still refused. When
  the reason names a commit that is not pushed, leave the commit and its worktree as they
  are: the next attempt continues from it.
- **A rate limit or an HTTP 5xx** is an outside blocker too, but the two probes are not enough:
  they can succeed at once while the call that failed still fails. Before you resume:
  - rate limit: wait until the reset time. Take it from the reason, or read
    `gh api --hostname <host> rate_limit` (`core` for REST, `graphql` for most `gh pr`
    commands, counted apart): where `remaining` is 0, wait until `reset`;
  - no reset time (a secondary limit), or a 5xx: wait 15 minutes, and an hour if the same step
    stops this way again;
  - then run the loop above, with a probe of the kind of call that failed. For a `gh pr`
    command add `gh api graphql --hostname <host> -f
    query='{repository(owner:"<owner>",name:"<name>"){id}}'`.
- **An agent failed or died** (a flaky tool, a timeout), or the script failed inside the unit
  (the reason says so; read the run's `journal.jsonl`): resume once. Step `unknown` means that
  no step was running. It takes no `retry` key; the unit goes on after its last `done` step.
- **A review step has no usable result** (the reason says that the report did not arrive, or
  what is wrong with the result): resume once. If it stops the same way again, stop and
  report. Do not review here instead, and do not patch the script to get past it.
- **The merge step was refused by a permission check.** The user's approval lives in
  this session, and a permission check may not accept it from an agent. Run the merge
  here once, exactly as the step would, in the Bash tool and not in PowerShell (a `Bash(...)`
  rule does not cover PowerShell): `gh pr merge <number> -R <slug> --<mergeMethod>
  --match-head-commit <the head commit that the reason names>` (it names none: the `headRefOid` of
  `gh pr view`), then, only when
  `gh pr view <number> -R <slug> --json state` says MERGED, `git push origin --delete <branch>`. If it goes through, resume (the merge step
  sees the PR merged and returns done). If it is refused here too, stop and report.
- **The merge step is blocked because the PR is still queued:** wait in the background while
  it is in the queue, with a time limit of a few hours. The state alone does not show that
  the queue dropped the PR (it stays OPEN), so read both fields: `gh api graphql --hostname
  <host> -f query='{repository(owner:"<owner>",name:"<name>"){pullRequest(number:<number>)
  {state isInMergeQueue}}}'`. MERGED → resume. OPEN and not in the queue → stop and report.
- **A refused permission of any other step, branch protection, or a check that cannot
  pass for a reason outside the code**: do not resume into the same wall. Stop and
  report.
- **`plan` step**: fix the plan and resume. The result still holds the units you passed in
  `prior`.

**Resume** by starting the workflow again the same way as in step 4 (by name, or by the
returned path after the fallback) with the same `args`, plus the two fields below. Note the
new run id.

- `prior`: the `units` array the stopped run returned. Units it merged are skipped; in a
  stopped unit, steps that ended `done` are reused, and the stopped step and everything
  after it run live.
- `retry`: only the steps that stopped in the last run. Drop the key of a step that has ended
  `done` since: a key makes its step run again, with the old reasons in its prompt. (After a
  `plan` stop nothing ran, so keep the correct keys of that start. Keep them also for a unit
  in `notStarted` or with step `unknown`, when their step is not `done`.) For each stopped step,
  key `"<unit id>:<step>"`, value its attempt count
  (steps: `implement`, `review`, `fix`, `review-fixes`, `final-fix`, `merge`). The agent
  is told it is a repeat and checks what the earlier attempt left. To re-run a step that
  ended `done` (for example a review after a fix was pushed by hand), bump its key too.

Do not use `resumeFromRunId`: units of one wave start their agents in no fixed order, so
the cache may replay the wrong calls or re-run a finished unit. At most two resumes per
step.

## 6. After the merges

Run only what step 3 settled (or the document said). These run in the user's checkout,
now that everything is merged: `git pull --ff-only` on the base branch first. Anything
not settled is listed in the report as not done, never done on a guess.

### Clean up the run's worktrees

Every agent got a worktree `.claude/worktrees/<run id>-<n>` with a branch
`worktree-<run id>-<n>`. Claude Code removes at once only those where nothing changed. Do
this step yourself, from the user's checkout, and **only when the run ended `merged`**. A run
that ended `stopped` removes nothing: a worktree may hold a commit that is not pushed.

1. **Only this run's.** Take from `git worktree list --porcelain` the worktrees whose folder
   name is exactly `<run id>-<number>`, for the run ids of the first start and of every
   resume. Never touch another run's worktree, or a session's.
2. `git fetch origin`. For each pull request that this run merged, read its head commit:
   `gh pr view <number> -R <slug> --json state,headRefOid`. If the commit is not present
   locally (`git cat-file -e <commit>^{commit}`), `git fetch origin refs/pull/<number>/head`.
3. Remove a worktree only when **all** of this is true:
   - `git -C <path> status --porcelain --untracked-files=normal` prints nothing;
   - its HEAD is an ancestor of `origin/<base>` or of one of those head commits
     (`git -C <path> merge-base --is-ancestor HEAD <commit>`). After a squash merge it is
     not an ancestor of the base, so check both;
   - every ignored file in it is build or dependency output, or identical to the same file
     in the user's checkout (Claude Code copies the files that `.worktreeinclude` lists).
     `git -C <path> status --porcelain --ignored` lists them with `!!`; look inside a folder
     whose name does not say what it is, and compare the other files with `cmp`, in
     Bash. Git does not warn about ignored files when it removes a worktree.
4. `git worktree remove <path>`, without `--force`, then `git branch -d <branch>` for its
   branch `worktree-<folder name>`, never `-D`. The branch of a worktree that stays, stays
   too. A locked worktree, or any refusal by git: leave it. No unlock, no second way, no
   deleting by hand — also when git removed the worktree but left its folder on the disk.

Note everything that is left, with the reason, for the report.

## 7. Report

The user was away; the report is what they read first. In the user's language:

- **Outcome:** merged pull requests with links, or where it stopped and why.
- **Per unit, one line:** review findings (Important / Nit) of each review round, what was
  declined and why, and any Pre-existing findings, which are left to the user.
- **Decisions taken alone** by the agents (from their results).
- **Not verified:** acceptance steps that could not run unattended, anything skipped.
- **After the merges:** what ran, what is left to the user.
- **Worktrees:** after `merged`, every worktree, branch or folder of this run that is left,
  with the reason. After `stopped`, say that the worktrees stayed, and name the run ids.
- **The start,** only if the workflow did not start by its name: say that the script was
  passed whole instead, and that it was the same as the shipped one.

If the app offers a push notification tool, send one line when the run ends — merged or
stopped.

## Known limits

- One repository per run. A task that spans repositories is split by the user into one
  document per repository.
- Workflow agents are not separate sessions: the user cannot open and steer one. Progress
  is visible in `/workflows`.
- The merge approval from step 3 may still not reach the merge agent: a permission check
  judges the agent's command, and the skill cannot grant the permission. Then step 5 applies:
  one attempt in this session, then stop and report. Only the user's own rule settles it.
- `/vam-harness:deliver-run` is the workflow that this skill starts, not a command for direct
  use. Without `args` it stops at step `plan`.
- The reviews need a Claude Code version whose `code-review` has `--include-nits` and
  `--include-pre-existing`: 2.1.354 has them, 2.1.334 does not. At `high` the skill aims at no
  more than 10 findings, so a review of a large pull request may leave some out.
- A fix agent starts without the implementer's context; it works from the pull request,
  the diff and the comments.

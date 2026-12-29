# ai-units

Personal AI units — skills, and later agents and commands, kept in one repo and installed on any machine from a single source.

> **Personal project. Not affiliated with, endorsed by, or containing material
> belonging to any employer, past or present.**

Everything here is personal and project-agnostic. Only the *method* is committed:
every local fact — vault paths, repo roots, taxonomies, in-house tooling — is
resolved at runtime from environment variables and from notes that live inside
the vault, never from this tree. Units distributed by an organisation belong in
that organisation's own marketplace, not here.

## Layout

```
ai-units/
├── LICENSE                   # MIT
├── .claude-plugin/
│   └── marketplace.json      # Claude Code plugin marketplace (must sit at repo root)
├── claude/                   # everything Claude Code specific
│   └── plugins/
│       ├── vam-knowledge/    # skills, vault-agnostic
│       ├── vam-session/      # skills
│       ├── vam-harness/      # skills + a workflow started by name
│       └── vaults/           # one connector plugin per vault
│           └── vam-vault-kb/    # copy per vault; real ones need not be committed
├── tests/                    # offline tests of the scripts, run with `node --test`
└── codex/                    # reserved for Codex / other harnesses
```

One folder per AI harness. `.claude-plugin/marketplace.json` is the single
exception to that rule: Claude Code discovers a marketplace only at the repo
root, so the manifest stays there while every unit it points at lives under
`claude/`.

## Install on a fresh machine

Seven steps. Order matters in exactly one place — step 1 before step 4 — and the
reason is explained there.

**Prerequisites**

| Need | Why | Check |
|---|---|---|
| Node.js | the vault connector runs `npx` | `node -v` |
| a vault folder | any directory of markdown files | it exists |
| Claude Code | the harness | `claude --version` |

Obsidian itself is **not** a prerequisite and does not need to be running. The
connector reads the vault as plain files on disk; Obsidian is just the editor you
happen to point at the same folder. Nothing is installed inside Obsidian.

### 1. Set the vault path

In `~/.claude/settings.json`:

```json
{ "env": { "VAM_VAULT_KB": "D:\\Notes\\MyVault" } }
```

A user environment variable also works, and has the advantage of being visible to
tools outside Claude Code:

```powershell
[Environment]::SetEnvironmentVariable('VAM_VAULT_KB', 'D:\Notes\MyVault', 'User')
```

**Prefer `settings.json`.** It is read fresh at every session start. A user
environment variable reaches Claude Code only through the process environment,
which a still-running background process can keep stale across what looks like a
full restart — see *If something is wrong*.

`VAM_VAULT_KB` is the variable the shipped connector reads — that exact
name, unless you copy the connector under a new slug (see *Units* below). A
near-miss spelling is not an error: the placeholder simply falls through to the
environment, and you get the wrong vault or none.

**Do this first.** `${VAM_VAULT_KB}` is expanded when the MCP server
*launches*, not when the plugin installs, so a value set after Claude Code is
already running has no effect until the restart in step 4. Setting it now means
one restart instead of two.

### 2. Register the marketplace

```powershell
claude plugin marketplace add vasilymarchenko/ai-units
```

This adds the *listing* only; nothing is installed yet. Equivalent sources, when
the shorthand will not do — a local clone you are iterating on, or a private repo
`gh auth login` has to reach first:

```powershell
claude plugin marketplace add C:\Work\Personal\ai-units
claude plugin marketplace add https://github.com/vasilymarchenko/ai-units.git
```

### 3. Install the plugins

```powershell
claude plugin install vam-knowledge@vam-ai-units # the kb skills
claude plugin install vam-vault-kb@vam-ai-units  # mounts the vault
claude plugin install vam-session@vam-ai-units   # optional: handoffs
claude plugin install vam-harness@vam-ai-units   # optional: task document → merged PRs
```

`vam-knowledge` carries no vault of its own, so the first two are a pair — skills
alone have nothing to read. `vam-session` and `vam-harness` are independent and
need no vault.

For a second vault, copy the connector rather than installing the template
twice: [vaults.md](claude/plugins/vam-knowledge/references/vaults.md#adding-a-vault).

### 4. Restart Claude Code

The MCP server starts with the session, so this is what makes step 1 take
effect. Skipping it is the single most common reason a correct setup looks broken.

### 5. Verify the path actually resolved

```powershell
claude mcp list
```

```
plugin:vam-vault-kb:obsidian-kb: npx @bitbonsai/mcpvault@0.16.0 D:\Notes\MyVault - Connected
```

**Read the path, not the word `Connected`.** An unset variable is passed through
unexpanded and the server still reports success — a literal `${VAM_VAULT_KB}`
in that line is the tell, and it means the vault is mounted at a path that does
not exist. There is no "missing environment variable" diagnostic for
plugin-provided servers.

### 6. Nothing to bootstrap

There is no setup step for the vault itself. `save` creates `tickets/<TICKET>/` and
`knowledge/<area>/` on the first write into each, and an empty vault is the
expected starting state.

Worth knowing before the first save: a follow-up save **merges** into the note it
already wrote — read, integrate, write the whole file back — which is what keeps a
subject in one place instead of six near-duplicates. It also means a file you
edited by hand in Obsidian can be rewritten. Keeping the vault in a git repo, or
leaving Obsidian's file recovery on, gives you an undo. That is your setup, not the
skill's: `save` never runs `git`, stages nothing and commits nothing.

There is no vault contract to bootstrap either. The folder shape, the note types
and the frontmatter schema live in the skills, in this repo — never in notes inside
the vault. An earlier design kept a copy there and the two drifted. So a vault the
skills have never written to is simply empty, and that is correct.

### 7. Use it

| Say | Skill |
|---|---|
| "save this explanation in plain Ukrainian" | `vam-knowledge:save` |
| "save a draft of the security comment" | `vam-knowledge:save` |
| "update the draft" | `vam-knowledge:save` |
| "save this to knowledge" | `vam-knowledge:save` |
| "what do I have on ABC-1234" | `vam-knowledge:recall` |
| "what do I know about packages" | `vam-knowledge:recall` |
| "did I ever do something like this" | `vam-knowledge:recall` |
| "hand this off" | `vam-session:handoff` |
| `/vam-harness:deliver <task.md>` | `vam-harness:deliver` (by name only; asks once, merges, cleans up its worktrees) |

Skills trigger from intent, so invoking them by name is optional.

Every note `save` writes has one home. Work bound to one Jira issue lands in
`tickets/<TICKET>/`; lasting knowledge — how something works, a mental model, a
setup recipe — lands in `knowledge/<area>/`. Either way it sits under a hub note
that carries the subject in the user's own words plus a list of everything filed
there. `save` picks the home from the content and says why in its report line; a
save with no home in sight goes to `inbox/`. Retrieval is by hub, by open
free-text `topics`, and by full-text search — areas are flat, so there is no
taxonomy to learn and nothing to garden.

### If something is wrong

| Symptom | Likely cause |
|---|---|
| no vault tools in session | connector not installed or not enabled — `claude plugin list` |
| `${...}` in `claude mcp list` | variable unset, or set after launch without a restart |
| the **old** path in `claude mcp list` | the variable is not in `~/.claude/settings.json` under that exact name, so the stale process environment won — see below |
| notes land somewhere unexpected, or `save` stops on the vault shape | wrong vault mounted — read the path in `claude mcp list` |
| writes refused, reads fine | connector has `--read-only` in its `args` |
| a skill appears twice | same skill in `~/.claude/skills/` *and* a plugin — delete the personal copy |

**On that third row.** A changed path can survive a restart. `settings.json` `env`
is read fresh every session, but the process environment is not: a desktop app that
keeps a background process alive hands the same old environment block to the new
window. So set the value in `~/.claude/settings.json` rather than relying on a user
environment variable — settings win, and the trap cannot recur. Check the *name*
too: the connector expands one exact variable, and a near-miss spelling silently
falls through to the stale environment.

### A note on the pinned connector

The connector pins `@bitbonsai/mcpvault@0.16.0`. It is a pre-1.0, single-maintainer
package, so a minor bump may break compatibility, and `npx` would pick that up
silently at the next session start.

`@latest` works and is a legitimate choice — you get fixes without touching the
repo, at the cost of an unannounced upgrade landing between two sessions. To take
it, change the version in your connector's `.mcp.json`:

```json
"args": ["@bitbonsai/mcpvault@latest", "${VAM_VAULT_KB}"]
```

Either way the value lives in the connector plugin, so the choice is per vault.
## Units

| Plugin | Kind | Contents | Needs |
|---|---|---|---|
| `vam-knowledge` | skills | `save`, `recall` | a vault connector below |
| `vam-session` | skills | `handoff` | nothing |
| `vam-harness` | skills, workflow | `deliver`, and the `deliver-run` workflow that it starts by name | `gh` signed in, the Workflow tool, an Opus session, Claude Code 2.1.354 or later |
| `vam-vault-kb` | connector | the `obsidian-kb` MCP server; copy it per extra vault | `npx`, `VAM_VAULT_KB` |

### Skills and vaults are separate units

`mcpvault` serves exactly one vault per process, so **one vault = one MCP server
= one connector plugin** under `claude/plugins/vaults/`. `vam-knowledge` carries
no vault of its own: its skills resolve the target vault at runtime from
[`references/vaults.md`](claude/plugins/vam-knowledge/references/vaults.md) and
address it as `mcp__<vault>__*`.

That split is what makes multiple vaults work. A machine installs `vam-knowledge`
once plus the connectors for the vaults it actually has; with a single vault
installed, resolution is silent and nothing ever asks which one.

Each connector reads its path from its own variable — `VAM_VAULT_<SLUG>`, set per
machine as in step 1 above and never committed.

Adding a vault is a new connector plugin and one table row — no skill changes.
Rationale, the naming contract, the read-only trick, and the secrets rule are in
[claude/README.md](claude/README.md); the step-by-step is in
[vaults.md](claude/plugins/vam-knowledge/references/vaults.md#adding-a-vault);
the variable list is in [.env.example](.env.example).

## How installation actually works

A plugin is **not** merged into `~/.claude/skills/`. It is unpacked whole,
versioned, into the plugin cache, and Claude Code discovers skills from several
roots at once — `~/.claude/skills/`, a project's `.claude/skills/`, and every
enabled plugin's `skills/`:

```
~/.claude/plugins/cache/vam-ai-units/
├── vam-knowledge/0.7.0/          # .claude-plugin/, references/, skills/
├── vam-session/0.2.0/  
└── vam-vault-<slug>/0.1.1/      # .mcp.json
```

Consequences worth knowing:

**Keep skills in exactly one root.** A skill present both in `~/.claude/skills/`
and in a plugin appears **twice** — the plugin's namespaced as
`vam-knowledge:recall`, the personal one bare as `recall`. They do
not shadow each other; both are live and the model picks between two identical
descriptions. Once a skill lives in a plugin here, delete the personal copy.

**Which version wins: whichever `installed_plugins.json` points at.** Several
versions can sit in the cache side by side; superseded ones are tagged
`.orphaned_at` and ignored. Check with `claude plugin list`.

**`marketplace update` and `plugin update` are different things.** The first
refreshes the marketplace *listing*; the second upgrades the *installed* copy.
`claude plugin install` on an already-installed plugin is a no-op. So the
runtime can sit on an old version while `claude plugin details` — which reads the
marketplace source — cheerfully reports the new one. On a local-directory
marketplace those diverge silently. `claude plugin list` and the cache directory
are the truth.

**`${VAR}` is resolved at server launch, not at install.** The cached
`.mcp.json` keeps the placeholder verbatim:

```json
"args": ["@bitbonsai/mcpvault@0.16.0", "${VAM_VAULT_KB}"]
```

Claude Code expands it each time it starts the server, per session, from the
process environment plus `env` in `~/.claude/settings.json`. So the repo stays
machine-independent and a changed path needs no reinstall — just the new value
and a restart. Caveat: an **unset** variable is passed through unexpanded and
the server may still report connected. Verify with `claude mcp list`; a literal
`${...}` in the command line is the tell.

## Developing a unit

Skills are plain markdown; there is no build step.

1. Edit the `SKILL.md` under `claude/plugins/<plugin>/skills/<skill>/`.
2. Bump the plugin `version` in **both** `claude/plugins/<plugin>/.claude-plugin/plugin.json`
   and the matching entry in `.claude-plugin/marketplace.json` — they must agree.
3. Commit and push.
4. On each machine: `claude plugin update <plugin>@vam-ai-units`.

While iterating, work against the local clone as the marketplace source so
there is no push/pull round-trip.

## Adding a new unit

A plugin can carry `skills/`, `agents/`, `commands/`, `workflows/`, hooks, and
its own `.mcp.json`. To add one:

1. `claude/plugins/<name>/.claude-plugin/plugin.json` with `name`, `description`, `version`.
2. Content beside it in `skills/` / `agents/` / `commands/` / `workflows/`.
3. A new entry in `.claude-plugin/marketplace.json` pointing at `./claude/plugins/<name>`.

Group by dependency, not by theme: units that need the same MCP server or
external tool belong in one plugin, so installing it either works fully or
not at all.

## Non-goals

- No secrets, credentials, or tokens. `.gitignore` blocks the usual suspects;
  anything machine-specific belongs in `~/.claude/settings.local.json` or a
  user environment variable.
- No `settings.json` or company workflows — machine and company scope respectively.
  A workflow that a skill here starts ships in that plugin's `workflows/`.
- No MCP servers other than those a plugin here owns. A unit's own server
  belongs in that plugin's `.mcp.json`, parameterised with `${VAR}`; company
  servers stay in `~/.claude.json`.

## License

[MIT](LICENSE). The units are method text, not company material — reuse, fork, and
adapt them freely.

<!-- Generated/modified by AI Kilo Code 7.8.40-gratex-029, used model gti-litellm/mimo-2.6-flash -->
# kilo-git-rules

Generated/modified by AI Kilo Code 7.8.40-gratex-029, used model gti-litellm/mimo-2.6-flash

Hook-only Kilo Code plugin that enforces git deny rules over the **canonical**
bash command form. It is installed directly from this public repository by
Kilo — no npm package, no pre-install step, no `.tgz` artifacts.

## Why — with and without the plugin

Kilo's `permission.bash` rules are **anchored full-string matches**: `"git push": "deny"`
compiles to `^git push$` and matches only the literal string `git push`. Without this
plugin every variant below slips past the deny rules; with it, the same commands are
blocked on the **canonical** form:

| Command | Raw Kilo rule `"git push": "deny"` / `"git commit": "deny"` | With this plugin |
|---|---|---|
| `git push` | deny (literal — the only form raw matching catches) | blocked (`git push`) |
| `git push origin main` | **not denied — bypass** | blocked (`git push`) |
| `git -C /tmp/repo push` | **not denied — bypass (the original bug)** | blocked (`git push`) |
| `command git push`, `env git push` | **not denied — bypass** | blocked (`git push`) |
| `git commit -m x` | **not denied — bypass** | blocked (`git commit -m x`) |
| `git -C /tmp/repo commit -m x` | **not denied — bypass** | blocked (`git commit -m x`) |
| `git --color=always commit -m x` | **not denied — bypass** | blocked (`git commit -m x`) |
| `git log --oneline`, `git status` | not denied | allowed (read-only untouched) |
| `git stash push`, `git remote push` | denied under a `git * push *` rule — false positive | allowed (canonical anchors do not false-positive) |
| `ls -la` | not denied | allowed |

Every cell is asserted by `test/with-and-without-plugin.test.ts` (24 tests, ported from
roo-common's `git-push-c-flag.test.ts`, ashlin/roo-common#82) — run
`bun test test/with-and-without-plugin.test.ts`.

## Install

Add the plugin to the project's `.kilo/kilo.jsonc`:

```json
{
  "$schema": "https://app.kilo.ai/config.json",
  "plugin": [
    "git:github.com/kristianrusnak/git-normalizer-kilocode-plugin@v0.2.0"
  ]
}
```

Kilo clones this repository at the given ref, caches it under
`~/.cache/kilo/packages/git/`, and loads `src/index.ts` directly. A tag or branch
is re-checked after one hour; pin a full commit SHA instead of a tag when the
install must be immutable.

Requirements:

- a Kilo build with git plugin support (verified on `7.8.17-gratex-023`);
- `git` on `PATH` and network access on the first run (cached afterwards).

## What it does

| Hook | Used | Role |
|---|---|---|
| `tool.execute.before` | yes | deny-only enforcement: canonicalize the raw bash command; throw on a deny-rule hit **unless the current agent explicitly allows it**; throw on uncanonicalizable direct git shapes when fail-closed is on |
| `permission.ask` | no | intentionally unused — declared in the plugin contract but only partially wired, so nothing may rely on it |
| `tool.execute.after` | no | audit only (the call already ran) |

- Deny anchors come from `KILO_GIT_RULES_DENY` (comma-separated, e.g.
  `KILO_GIT_RULES_DENY="git reset, git rebase"`) — defaults to `git push` and
  `git commit` — and optional plugin options
  (`plugin: [["git:github.com/kristianrusnak/git-normalizer-kilocode-plugin@v0.2.0", { "deny": ["git reset"] }]]`).
  Every top-level command of a compound script is canonicalized and matched on
  its own, so `git add -A && git commit -m x` hits the `git commit` anchor.
- `KILO_GIT_RULES_FAIL_CLOSED` (default on; `0` disables): a direct git
  invocation whose canonicalization cannot produce a subcommand is denied.
- **The current agent's config wins**: before throwing, the plugin resolves the
  session's agent over the SDK client and that agent's merged permission
  ruleset. Only an explicit `allow` (e.g. gitagent's `bash: { "git *": allow }`)
  skips the deny anchor; `ask`, `deny`, an unknown agent and lookup failures
  fail closed. Toggle: option `{ "respectAgent": false }` or
  `KILO_GIT_RULES_RESPECT_AGENT=0`.

## Why the dependencies are vendored

Kilo does not install npm dependencies for git-hosted plugins. The runtime
therefore ships inside this repository:

- `vendor/web-tree-sitter/tree-sitter.js` + `tree-sitter.wasm` (MIT),
- `vendor/tree-sitter-bash/tree-sitter-bash.wasm`, the git-extended grammar
  fork (MIT).

`@kilocode/plugin` and `web-tree-sitter` are development dependencies only;
their imports in the runtime code are type-only and erased by Bun.

`src/normalize.ts` is a verbatim port of the canonical bundle
(`git-normalizer`), with only the runtime import specifiers rewritten to the
vendored files. The canonical bundle's own test suites run against the port in
`test/canonical/`.

## Development

```bash
bun install
bun test
bun run typecheck
```

Run order: `bun test` then `bun run typecheck`. Bun only.

Suites: `test/plugin.test.ts` (hook behaviour), `test/with-and-without-plugin.test.ts`
(permission behaviour raw vs. plugin, ported from roo-common's
`git-push-c-flag.test.ts`, ashlin/roo-common#82), `test/canonical/` (ported
canonical bundle), `test/port.test.ts`, `test/vendoring.test.ts`.

## Updating a consumer

Bump the ref in the consumer's `.kilo/kilo.jsonc`, for example from
`@v0.2.0` to `@v0.2.1`. No other install step exists.

## License

MIT. Vendored components keep their upstream MIT licenses in
`vendor/*/LICENSE`.

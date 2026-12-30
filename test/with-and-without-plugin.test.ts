/**
 * Permission behaviour WITH and WITHOUT the plugin.
 *
 * Ported from roo-common's `git-push-c-flag.test.ts` — the 18-test kilocode
 * regression suite (ashlin/roo-common#82). That file cannot run in this
 * repository: it imports kilocode's `Permission` module. This port keeps every
 * assertion, substituting this repo's own `wildcardMatch` (a faithful port of
 * Kilo's `packages/opencode/src/util/wildcard.ts`) for the WITHOUT lane and
 * the `tool.execute.before` hook for the WITH lane.
 *
 * WITHOUT the plugin: a plain `"git push": "deny"` rule compiles to the
 * anchored regex `^git push$` and only matches the literal string — every
 * variant (`git push origin main`, `git -C <dir> push`, `git commit -m x`, …)
 * slips through as "ask". That is the bypass this plugin exists to close.
 *
 * WITH the plugin: the same commands are blocked, because the hook matches the
 * canonical form (`git push`, `git commit`) instead of the raw text.
 *
 * Generated/modified by AI Kilo Code 7.8.40-gratex-029, used model gti-litellm/mimo-2.6-flash
 */
import { describe, expect, test } from "bun:test"
import { kiloGitRules, wildcardMatch } from "../src/index"

type Action = "allow" | "deny" | "ask"
type BashRules = Record<string, "allow" | "deny">

/** Minimal mirror of Kilo's `Permission.evaluate` for bash rules: the LAST matching rule wins, default `ask`. */
function evaluate(command: string, rules: BashRules): Action {
  const winning = Object.entries(rules).findLast(([pattern]) => wildcardMatch(command, pattern))
  return winning?.[1] ?? "ask"
}

/** Run one bash command through the plugin's `tool.execute.before` hook; true = blocked (hook threw). */
async function blockedByPlugin(command: string): Promise<boolean> {
  const hooks = await kiloGitRules({} as never)
  const before = hooks["tool.execute.before"]
  if (!before) throw new Error("tool.execute.before hook missing")
  try {
    await before({ tool: "bash", sessionID: "s", callID: "c" }, { args: { command } })
    return false
  } catch {
    return true
  }
}

// The exact deny rules as written in e.g. roo-common `.kilo/kilo.jsonc`.
const exactRules: BashRules = { "git commit": "deny", "git push": "deny" }

describe("WITHOUT the plugin — exact `git commit` / `git push` rules (no wildcard): variants slip through", () => {
  test("`git push origin main` is NOT denied", () => {
    expect(evaluate("git push origin main", exactRules)).toBe("ask")
    expect(wildcardMatch("git push origin main", "git push")).toBe(false)
  })

  test("`git -C /tmp/repo push` is NOT denied", () => {
    expect(evaluate("git -C /tmp/repo push", exactRules)).toBe("ask")
    expect(wildcardMatch("git -C /tmp/repo push", "git push")).toBe(false)
  })

  test("`git commit -m x` is NOT denied", () => {
    expect(evaluate("git commit -m x", exactRules)).toBe("ask")
    expect(wildcardMatch("git commit -m x", "git commit")).toBe(false)
  })

  test("`git -C /tmp/repo commit -m x` is NOT denied", () => {
    expect(evaluate("git -C /tmp/repo commit -m x", exactRules)).toBe("ask")
    expect(wildcardMatch("git -C /tmp/repo commit -m x", "git commit")).toBe(false)
  })

  test("only the literal `git push` / `git commit` strings match", () => {
    expect(evaluate("git push", exactRules)).toBe("deny")
    expect(evaluate("git commit", exactRules)).toBe("deny")
  })
})

describe("WITH the plugin — the same commands are blocked on the canonical form", () => {
  test("push variants are blocked", async () => {
    for (const command of ["git push", "git push origin main", "git -C /tmp/repo push", "command git push", "env git push"]) {
      expect(await blockedByPlugin(command)).toBe(true)
    }
  })

  test("commit variants are blocked", async () => {
    for (const command of ["git commit -m x", "git -C /tmp/repo commit -m x", "git --color=always commit -m x"]) {
      expect(await blockedByPlugin(command)).toBe(true)
    }
  })

  test("read-only git commands and non-git commands are not blocked", async () => {
    for (const command of ["git log --oneline", "git status", "git --version", "ls -la"]) {
      expect(await blockedByPlugin(command)).toBe(false)
    }
  })
})

// Broad deny-all-git style used by readOnlyBash (ask/plan agents) with read-only exceptions.
const gitStarRules: BashRules = { "git *": "deny", "git log *": "allow", "git status *": "allow" }

describe("WITHOUT the plugin — broad `git *` deny (readOnlyBash-style) catches `-C`", () => {
  test("`git -C /tmp/repo push` IS denied", () => {
    expect(evaluate("git -C /tmp/repo push", gitStarRules)).toBe("deny")
  })

  test("`git push origin main` IS denied", () => {
    expect(evaluate("git push origin main", gitStarRules)).toBe("deny")
  })

  test("`git log --oneline` stays allowed (exception)", () => {
    expect(evaluate("git log --oneline", gitStarRules)).toBe("allow")
  })
})

// Manual workaround from the original suite: wildcard suffix + explicit `-C <path>` variants.
const withCVariants: BashRules = {
  "git commit*": "deny",
  "git push*": "deny",
  "git -C * commit*": "deny",
  "git -C * push*": "deny",
}

describe("WITHOUT the plugin — exact + `-C` variants (manual workaround)", () => {
  test("`git -C /tmp/repo push` IS denied", () => {
    expect(evaluate("git -C /tmp/repo push", withCVariants)).toBe("deny")
  })

  test("`git -C /tmp/repo commit -m x` IS denied", () => {
    expect(evaluate("git -C /tmp/repo commit -m x", withCVariants)).toBe("deny")
  })

  test("`git push origin main` IS denied", () => {
    expect(evaluate("git push origin main", withCVariants)).toBe("deny")
  })

  test("`git commit -m x` IS denied", () => {
    expect(evaluate("git commit -m x", withCVariants)).toBe("deny")
  })

  test("read-only `git log --oneline` is not denied (falls back to ask)", () => {
    expect(evaluate("git log --oneline", withCVariants)).toBe("ask")
  })
})

// `git * push *` is a seductive-looking deny rule but has subtle semantics.
// Because of the trailing ` *` → `( .*)?` special case in Wildcard.match, the
// regex becomes `^git .* push( .*)?$`: it requires the literal token ` push`
// to appear AFTER the first `.*`. That means the bare `git push` and the
// common `git push origin main` do NOT match (the `.* push` needs a second,
// space-separated token after the first `*`). It DOES catch `git -C <path>
// push`, but also false-positives on `git stash push` / `git remote push`.
describe("`git * push *` semantics", () => {
  const rules: BashRules = { "git * push *": "deny" }
  const action = (command: string) => evaluate(command, rules)

  test("matches `git -C /tmp/repo push`", () => {
    expect(action("git -C /tmp/repo push")).toBe("deny")
  })

  test("matches `git -C /tmp/repo push origin main`", () => {
    expect(action("git -C /tmp/repo push origin main")).toBe("deny")
  })

  test("does NOT match bare `git push` (missing `.*` token before ` push`)", () => {
    expect(action("git push")).toBe("ask")
  })

  test("does NOT match `git push origin main`", () => {
    expect(action("git push origin main")).toBe("ask")
  })

  test("false positive: matches `git stash push`", () => {
    expect(action("git stash push")).toBe("deny")
  })

  test("false positive: matches `git remote push`", () => {
    expect(action("git remote push")).toBe("deny")
  })

  test("WITH the plugin: `git stash push` is NOT blocked (canonical anchors do not false-positive)", async () => {
    expect(await blockedByPlugin("git stash push")).toBe(false)
  })

  test("WITH the plugin: `git remote push` is NOT blocked (canonical anchors do not false-positive)", async () => {
    expect(await blockedByPlugin("git remote push")).toBe(false)
  })
})

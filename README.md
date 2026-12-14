# opencode-merge

An OpenCode plugin that adds `/merge`, the follow-up to `/ready`.

`/ready` gets a PR green. `/merge` watches it and merges it at the first moment GitHub says it is mergeable
and every check on its current head has passed.

```text
/merge 1234
/merge 1234 1235 1236
/merge https://github.com/acme/app/pull/1234
/merge
```

With no arguments it merges the PR or PRs the conversation has been working on, or the open PR for the
current branch.

## What it does

`/merge` queues a [`/goalq`](https://github.com/ryanennns/goalq) goal, so the agent keeps going across turns
until every target PR is merged or blocked. The goal tells the agent to load the bundled `merge` skill, which
defines the loop:

1. **Triage** the PR's current head with `gh pr view` and `gh pr checks`.
2. **Wait** while checks are queued or running (`gh pr checks --watch`), or while branch protection is waiting
   on something such as an approval.
3. **Update** a branch that is behind its base, the way the repo's rules say.
4. **Merge** as soon as the merge gate holds, pinned to the head it checked:
   `gh pr merge <PR> --squash --match-head-commit <sha>`. A push after the check makes the merge fail
   instead of merging an untested commit.
5. **Confirm** with `gh pr view --json state,mergedAt,mergeCommit`.

### The merge gate

A PR merges only when one triage of its current head shows all of these:

- It is open and not a draft.
- `mergeable` is `MERGEABLE` and `mergeStateStatus` is `CLEAN` (or `HAS_HOOKS`).
- Every check passed, or was skipped or neutral. None failed and none are still running.
- No reviewer has requested changes.
- For a stack, every PR above it has merged, and every PR in the stack passed the gate before the first one merged.

### What it never does

- Fix code. A failing check, a merge conflict or requested changes stops the goal and suggests `/ready`.
- Merge with `--admin`, bypass branch protection, dismiss reviews or disable checks.
- Turn on GitHub auto-merge. The agent is the one watching.
- Merge a PR it was not asked to merge.

An infrastructure failure (a dead runner, a network timeout) is re-run once. A second failure is treated
as real.

The merge method is the one you name, otherwise the first the repo allows of squash, rebase and merge
commit. A stack is always squash-merged from the top down: the top PR squashes into the branch below it,
that PR's checks run on its new head and it squashes into the next branch down, and the bottom PR merges
last into the base branch as one commit carrying the whole stack. No branch above needs a rebase or a
force-push. Repo rules in `AGENTS.md` / `CLAUDE.md` win over the skill.

## Install

Requirements:

- OpenCode V2.
- The [goalq](https://github.com/ryanennns/goalq) plugin, which provides `/goalq`.
- The GitHub CLI (`gh`), signed in.

Clone the repo, install its dependency, and add the directory to `plugins` in `opencode.json(c)`:

```sh
git clone git@github.com:ryanennns/opencode-merge.git ~/code/opencode-merge
cd ~/code/opencode-merge && npm install
```

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/Users/you/code/goalq", "/Users/you/code/opencode-merge"]
}
```

The plugin registers both the `/merge` command and the `merge` skill, so there is nothing to copy into a
skills directory. OpenCode watches config and plugin files; run `/reload` if `/merge` does not show up.

## Development

```sh
npm install
npm test
npm run typecheck
```

- `src/index.ts` registers the command and the skill.
- `src/objective.ts` builds the goal text `/merge` hands to `/goalq`.
- `src/skill.ts` reads `skills/merge/SKILL.md` and splits its frontmatter from its content.
- `skills/merge/SKILL.md` is the agent's instructions.

## License

MIT

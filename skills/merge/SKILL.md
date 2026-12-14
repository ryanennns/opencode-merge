---
name: merge
description: "Watch one or more GitHub PRs and merge each one at the first moment it is mergeable with every check passing. The /merge command queues this as a /goalq goal; it is the follow-up to /ready. A stack of PRs is squash-merged from the top PR down. Load it when a goal or the user asks to merge PRs once they are ready."
---

# Merge — watch PRs and merge them once they are ready

You are working toward one outcome: every target PR is merged, and each one was merged only when every check on its head had passed.
`/merge` queued this as a `/goalq` goal, so you keep going across turns until the outcome is met or you are blocked.

The user running `/merge` is their explicit instruction to merge the target PRs, and only those PRs, once the merge gate in § 4 holds.
It does not allow `--admin`, bypassing branch protection, or merging any other PR.

`/merge` watches and merges. It does not fix. Getting a PR green is `/ready`'s job.

## 1. Find the target PRs

Use the first rule that matches:

1. The goal names PRs (numbers, URLs or branches). Use those.
2. This conversation has been working on one or more PRs, such as a PR you opened, a stack you pushed, or PRs a `/ready` goal just finished. Use those.
3. The current branch has an open PR: `gh pr view --json number,url,headRefName,baseRefName`.

If none of these gives you a PR, you are blocked. Say so and stop.

When the target PRs are stacked together, squash-merge the stack from the top PR down (§ 5, Stacks: squash from the top). Never merge a lower PR in the stack while a PR above it is still open.

## 2. Repo rules come first

Read the repo's `AGENTS.md` / `CLAUDE.md` Git rules before you merge, and follow them where they apply: allowed merge methods, merge queues, how to update a branch, and who may merge.
Where a repo rule forbids merging, or a step this skill takes, the repo rule wins. Say so and stop.

## 3. The watch loop

Repeat for each PR until it is merged or blocked. For a stack, start at the top PR and work down (§ 5, Stacks: squash from the top).

### a. Triage (read-only)

```bash
gh pr view <PR> --json number,url,state,isDraft,headRefName,baseRefName,headRefOid,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup
gh pr checks <PR>
```

Read checks for the **current head SHA** only. When the same check ran more than once, the latest run counts.
GitHub can take a minute to work out `mergeable`. When it reads `UNKNOWN`, wait 15 seconds and read it again.

### b. Decide

Match the triage to the first row that fits:

| What you see | What to do |
| --- | --- |
| `state` is `MERGED` | Done with this PR. Move to the next one. |
| `state` is `CLOSED` | Blocked: the PR was closed. |
| `isDraft` is `true` | Blocked: a person has to mark it ready. Do not change it yourself. |
| `mergeable` is `CONFLICTING` or `mergeStateStatus` is `DIRTY` | Blocked: merge conflict. Suggest `/ready`. |
| A check failed, was cancelled or timed out | See § 3c. |
| `reviewDecision` is `CHANGES_REQUESTED` | Blocked: a reviewer asked for changes. Suggest `/ready`. |
| A check is queued or running | Wait: § 3d. |
| `mergeStateStatus` is `BEHIND` | Bring the branch up to date: § 3e. |
| `mergeStateStatus` is `BLOCKED` | Something branch protection requires is missing, usually an approval. Wait: § 3d. |
| The merge gate in § 4 holds | Merge now: § 5. |

### c. Failing checks

Do not change code to fix a check. That is `/ready`'s work.

When the failure is clearly infrastructure (a runner died, a network timeout, a registry outage), re-run it once: `gh run rerun <run-id> --failed`, then go back to waiting.
If it fails the same way twice, or the failure looks real, you are blocked. Name the check, link it, and suggest `/ready`.

### d. Waiting

Wait inside the turn instead of ending it.

- For running checks: `gh pr checks <PR> --watch --interval 30`. Give the shell call a long timeout (up to 30 minutes).
- For anything else, such as a missing approval: `sleep 120`, then triage again.

Every wait ends with a fresh triage (§ 3a). Act on what it shows, not on what you saw before the wait.
If a PR has waited on a person (an approval, a draft) for two hours with no change, stop and report it as waiting on that person.

### e. Behind the base branch

A PR that is `BEHIND` can only merge once it is up to date, when branch protection requires it.
Update it the way the repo's rules say (for example a `rebase-main` skill). If the repo says nothing, run `gh pr update-branch <PR> --rebase`.
An update starts new checks. Go back to waiting.
If the update hits a conflict, you are blocked. Suggest `/ready`.

## 4. The merge gate

Merge a PR only when all of these hold on one triage of its **current head**:

- `state` is `OPEN` and `isDraft` is `false`.
- `mergeable` is `MERGEABLE`.
- `mergeStateStatus` is `CLEAN` or `HAS_HOOKS`. `UNSTABLE` means a check failed, so it is not a pass.
- Every check on the head completed as passed, skipped or neutral. None failed, and none are queued or running.
- `reviewDecision` is not `CHANGES_REQUESTED`.
- For a stacked PR, every PR above it in the stack is merged, and every PR in the stack passed this gate on its own head before the first of them merged.

When a PR has no checks at all, wait two minutes and triage again, since checks can take a moment to appear after a push.
If there are still none and the repo runs no checks on PRs, the checks part of the gate holds.

## 5. Merge

1. Note the head SHA from the triage that passed the gate.
2. Pick the merge method. A stack is always squash-merged. If the repo does not allow squash merges, a stack is blocked: say so and stop. For a single PR, use the method the user named, if any. Otherwise read the repo settings and take the first allowed of squash, rebase, merge commit:

   ```bash
   gh repo view --json squashMergeAllowed,rebaseMergeAllowed,mergeCommitAllowed
   ```

3. Merge, pinned to that head so a new push makes the merge fail instead of merging an untested commit:

   ```bash
   gh pr merge <PR> --squash --match-head-commit <sha>
   ```

   Swap `--squash` for `--rebase` or `--merge` to match step 2.
   Never pass `--admin`. Never use `--auto`; you are the one watching.
   Do not pass `--delete-branch` unless the user asked for it or the repo's rules say to.

4. If the merge fails because the head moved, a check restarted or the base changed, go back to § 3a.
5. If the repo uses a merge queue, `gh pr merge` adds the PR to the queue. Keep watching until `state` is `MERGED`. If the queue removes it, triage again.
6. Confirm it merged:

   ```bash
   gh pr view <PR> --json state,mergedAt,mergeCommit,url
   ```

### Stacks: squash from the top

PRs are stacked together when each one's base branch is the head branch of the PR below it, and the bottom PR's base is the stack's base branch (usually `main`).
Read `baseRefName` and `headRefName` from triage to find the order. PRs that do not chain this way are not a stack: merge each on its own.

Squash-merge a stack from the top PR down, never from the bottom up:

1. Wait until every PR in the stack passes the merge gate (§ 4) on its own current head. Do not start while any of them is blocked or waiting: a stack merges whole or not at all.
2. Squash-merge the top PR into the branch below it, pinned to its head: `gh pr merge <top PR> --squash --match-head-commit <sha>`. Its base is the next PR's head branch, so this adds one commit to that branch.
3. That commit is a new head for the PR below. Triage it again (§ 3a) and wait for its checks to pass on the new head before you merge it.
4. Repeat down the stack, one PR at a time. The bottom PR merges last, into the stack's base branch, as one squash commit that carries the whole stack.
5. Confirm each PR as it merges (step 6 above).

Never retarget, rebase or force-push a stack PR to merge it, and never merge a lower PR while a PR above it is open.
Merging bottom-up in a squash-only repo leaves every branch above on commits the base branch no longer has, so each one needs a rebase and a force-push before it can merge.
Top-down avoids that: each squash lands on the branch the next PR down already holds, nothing above needs updating, and every PR in the stack ends up merged.

If a merge fails or a fresh triage shows a block partway down, stop there.
Report which PRs merged and which did not, and suggest `/ready` for the PR that is blocked.

## 6. When you are blocked

Stop and tell the user exactly what you need:

- No PR can be identified.
- A PR is closed, a draft, or conflicts with its base.
- A check failed for real, or failed twice for an infrastructure reason.
- A reviewer requested changes.
- A PR has waited two hours on a person with no change.
- A repo rule forbids the merge.
- The PRs form a stack and the repo does not allow squash merges.

Never work around a block by merging with `--admin`, disabling a check, or dismissing a review.

## 7. Report

End with one block per PR, every PR, run and commit as a clickable link:

```markdown
## Merge — [PR #<n>](<url>)
- [x] Checks — <one line, on <short sha>; link any check that was re-run>
- [x] Mergeable — <one line>
- [x] Merged — <method> as [<short merge sha>](<commit url>) at <time>

**Result:** ✅ Merged | ⏳ Waiting on <who or what> | ❌ Blocked — <reason>
```

Use `[ ]` for anything not done. Show the final `gh pr view` output for every PR as proof.

---
name: code-review-multiple
description: Run a multi-model code review by spawning three read-only reviewer subagents in parallel — Gemini 4 Neon, Kimi K3.1 Pro, and DeepSeek V4.1 Flash — each executing the project's code-review skill and producing a fix plan, then validate, deduplicate, and merge their findings into one prioritized, handoff-ready mega plan for a PR. Use this instead of code-review whenever the user asks for a multi-review, multi-model review, cross-model review, three-model review, panel review, or runs /code-review-multiple, including when they only provide a PR, commit, branch, or range.
---

# Multi-Model Code Review

Run the same rigorous **read-only** code review through three independent models, then act as the lead reviewer: verify every claim against the repository, discard false positives, resolve conflicts, and produce one prioritized fix plan for the PR.

## Strict Rules

- **Read-only:** do not modify files, write review artifacts into the repo, run formatters, or make commits. The final output is the mega plan in the conversation.
- **Same scope for everyone:** resolve one exact review scope before spawning reviewers and give all three identical scope instructions.
- **Independent first pass:** do not share one reviewer's output with another. Each reviewer must inspect the code and form its own plan.
- **Trust but verify:** reviewer outputs are inputs, not truth. Re-read the changed code yourself before including any finding in the mega plan.
- **Write for a weaker implementing model:** every retained fix must name exact file paths, symbols, line ranges, signatures/contracts, edge cases, and verification commands so implementation requires no guessing.

## Step 1: Resolve the Review Scope

Determine what the user wants reviewed:

1. If the user names a **PR number or URL**, resolve its base/head refs and URL with `gh pr view`, and inspect the diff with the PR base/head (e.g. `git diff <base>...<head>` after ensuring refs are available). Record the PR number/title/URL.
2. If the user names a **commit, branch, tag, or range**, use that exact range.
3. If the user names **working-tree changes**, include both staged and unstaged changes plus untracked files.
4. If the user specifies nothing:
   - On a feature branch, review the commits and diff against the base branch (`git merge-base HEAD origin/main` or `main` when `origin/main` is unavailable).
   - If the current branch has no unique commits, review the most recent merged PR or latest commit(s), matching `.opencode/skills/code-review/SKILL.md`.
5. Identify executed plan files in `.agents/plan/` that correspond to the commits in scope (via `git log --name-only` / commit context).

If the scope is genuinely ambiguous or the diff is empty, ask one concise clarification question before spawning any reviewers. Otherwise proceed without asking.

Write down the scope once, including:
- Repo working directory
- Commit range / diff command
- PR number/URL if applicable
- Relevant `.agents/plan/` files (if any)

## Step 2: Spawn Three Reviewers in Parallel

Call the `subagent` tool **three times in the same turn** so they run concurrently. Use `agent: "general"` and these exact model references:

| Reviewer | `model` argument |
|---|---|
| Gemini 4 Neon | `google/gemini-4-neon` |
| Kimi K3.1 Pro | `opencode-go/kimi-k3.1-pro` |
| DeepSeek V4.1 Flash | `opencode-go/deepseek-v4.1-flash` |

For each reviewer, use a short description (e.g. `Gemini review plan`) and this prompt template, substituting the scope and model label:

```markdown
You are an independent code reviewer in the repository at <working-directory>.

Review scope:
- PR/range: <scope>
- Diff/base-head: <exact refs or command>
- Relevant executed plans: <paths or "identify them from commits in scope">

Instructions:
1. Read `.opencode/skills/code-review/SKILL.md` and follow its review process, criteria, and output requirements strictly. It is read-only: do not modify any files, run formatters, or make commits, and do not ask the user questions.
2. Inspect the actual changed files and surrounding code, not only diff hunks. Check backend and frontend, contracts, tests, and plan fidelity.
3. Return a concrete proposed fix plan for the issues you find, grouped as P0 (bugs/correctness), P1 (architecture/separation/typing), and P2 (simplicity/YAGNI/cleanup). Include exact file paths, symbol names, line ranges, concrete fix specs, and verification commands.
4. Do not include formatting nits or test-data nitpicks. If you find no issues in a priority, say so explicitly.
5. End with your prioritized plan only — do not ask the user which items to fix.
```

If a subagent fails because its model is unavailable, retry once with the same model. If it still fails, record the failure and continue with the remaining reviewers; never fabricate a reviewer's output.

Wait for all three reviewers to finish before proceeding.

## Step 3: Validate and Reconcile Findings

Act as the lead reviewer and verify each reported issue against the repository at the reviewed commit/branch:

1. **Verify location and claim:** open the cited files, confirm the code, symbols, line ranges, and diff context still exist and actually behave as claimed.
2. **Reject false positives:** drop findings that misunderstand framework behavior, ignore surrounding code, or describe intended behavior without genuine harm.
3. **Check for already-fixed / out-of-scope issues:** exclude findings outside the requested diff or already addressed in the scope.
4. **Deduplicate and reconcile:** merge duplicate findings across models. When reviewers propose conflicting fixes, inspect the code and pick the technically correct approach; explain the resolution briefly in the mega plan.
5. **Check completeness against original plans:** where `.agents/plan/` files exist, verify whether missed requirements were spotted. If all three miss an obvious correctness issue you discover during verification, include it and label it as lead-reviewer addition.
6. **Re-prioritize based on real impact:** P0 = bugs, data loss, wrong calculations, broken contracts, security; P1 = architecture/separation/typing/test gaps that materially affect maintenance; P2 = simplification/cleanup/YAGNI. Do not keep a finding just because a model labeled it P0.
7. **Preserve provenance:** record which model(s) reported each retained finding (e.g. `Sources: Gemini, Kimi`) and whether it was consensus.

## Step 4: Produce the Mega Plan

Use this exact structure in your final response:

```markdown
# Multi-Model Review Mega Plan

## Review Scope
- PR / range: ...
- Commits: ...
- Executed plans reviewed: ...
- Reviewers: Gemini 4 Neon (<status>), Kimi K3.1 Pro (<status>), DeepSeek V4.1 Flash (<status>)

## Overall Assessment
2–4 concise sentences on code quality and the main risks found.

## Validation Summary
- Confirmed findings: N
- Dropped false positives / out-of-scope: N (brief list with one-line reasons)
- Duplicates merged: N
- Conflicts resolved: <brief note or "none">
- Lead-reviewer additions: <brief list or "none">

## P0 — Bugs & Correctness
### P0.1 — <title>
- **Sources:** <models>
- **Location:** `path/to/file`: lines X–Y, `symbol`
- **Criterion:** <which review criterion is violated>
- **Why it matters:** ...
- **Concrete Fix Spec:**
  1. Exact step ...
  2. Exact signature / JSON / SQL contract ...
  3. Edge cases to handle ...
- **Verification:** `<command>` — expected result ...

## P1 — Architecture, Separation of Concerns & Typing
<same structure; omit sections with no findings or state "No findings.">

## P2 — Simplicity, YAGNI & Cleanup
<same structure; omit sections with no findings or state "No findings.">

## Suggested Execution Order
1. P0 items first ...
2. P1 ...
3. P2 ...
4. Run full verification: `mvn -f backend/pom.xml test`, `mvn -f backend/pom.xml verify`, `pnpm --dir frontend typecheck`, `pnpm --dir frontend test`, `pnpm --dir frontend build` (or the project commands from `AGENTS.md`).
```

Keep the plan concise enough to act on, but concrete enough that a weaker implementing model can execute each item without re-investigating. End by offering to implement a selected priority or all confirmed items.

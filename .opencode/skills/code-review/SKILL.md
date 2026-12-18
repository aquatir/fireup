---
name: code-review
description: Execute a read-only architectural and code quality review of recent commits and executed .agents/plan files across backend and frontend, producing a prioritized, handoff-ready list of findings for a weaker implementing model.
---

# Code Review Skill

Perform a thorough, **read-only** code review of recent commits in this repository together with the corresponding executed plans in `.agents/plan/`.

## Strict Rules
- **DO NOT modify any files**, run formatters, or make commits. Your only output is the review.
- **Prioritize signal over noise**: focus on the most important changes. Do not nitpick formatting or test fixtures/test data.
- **Write for a weaker implementing model**: every finding must be concrete enough that a smaller model can implement the fix without guessing.

## Step 1: Gather Context
1. Inspect recent commits (`git log -n 10 --oneline`) and the relevant diff (`git diff <base>..HEAD` or the latest PR/merge commit). If the user did not specify a range, review the most recent merged PR or unmerged branch commits.
2. Read the corresponding plan file(s) in `.agents/plan/` that were executed in those commits.
3. Read the full changed files (backend and frontend) — do not review from diff hunks alone when surrounding context matters.

## Step 2: Review Criteria
Evaluate both **backend** and **frontend** code against:

1. **Separation of Concerns**: Each module/class/component has one clear responsibility and does not do too much (e.g., no business/projection math in React components, no persistence logic leaking into routes).
2. **Simplicity & Testability**: Code is easy to read, avoids unnecessary indirection, and core logic is isolated in pure, unit-testable functions/classes.
3. **Extendability with YAGNI**: Leaves clean seams where extension is genuinely needed, without over-engineering or speculative abstractions.
4. **Typed & Modern**: Uses strong types/discriminated unions/enums instead of magic strings or numbers (test data is fine), and uses modern APIs/idioms of the project's libraries.
5. **Correctness & Edge Cases**: Check for bugs, null/empty states, race conditions, stale closures, rounding/precision issues, and unhandled errors.
6. **Plan Fidelity & Dead Code**: Check that executed `.agents/plan/` items were fully implemented and flag leftover dead code, unused components/stores, or drift between Kotlin (`UserDocument.kt`) and TypeScript (`userDocumentSchema.ts`) contracts.

## Step 3: Output Format
Start with a brief **Review Scope** (commit range + `.agents/plan/` files reviewed) and a 2–3 sentence overall assessment.

Then list findings grouped by priority:
- **P0 — Bugs & Correctness** (must fix)
- **P1 — Architecture, Separation of Concerns & Typing** (should fix)
- **P2 — Simplicity, YAGNI & Cleanup** (nice to have)

For **each finding**, include:
- **Title & Location**: exact file path(s), symbol name, and line range.
- **Criterion**: which review criterion it violates.
- **Why it matters**: 1–2 concise sentences.
- **Concrete Fix Spec (for implementing model)**: exact target file(s), function/type/enum signatures, and step-by-step change so the implementing model does not need to guess.
- **Verification**: exact command(s) to run (e.g. `mvn -f backend/pom.xml test`, `pnpm --dir frontend test`).

End by asking which priorities/items the user wants turned into an executable fix plan.

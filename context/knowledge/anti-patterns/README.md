# Anti-patterns

Anti-patterns are recorded here **as they are discovered** — not planned in
advance. Each file describes something that was actually done in this
repository (or nearly done, and caught in review) which turned out to be
harmful, along with what to do instead.

The bar for adding a file: the wrong version has to look *reasonable*. If
nobody would plausibly write it, it does not need a warning. If a well-meaning
contributor might "fix" the correct code into the broken shape, it does.

Anti-patterns are part of the **Learn** step. When a change teaches the project
something painful, the lesson lands here rather than in a person's memory or a
buried code comment.

## Required file shape

One anti-pattern per file, named in lower-case kebab-case after the hazard
(not after the fix). Every file has these sections, in this order:

```markdown
# Anti-pattern: <short name of the harmful thing>

## The Anti-pattern
What the harmful shape is, stated in one or two sentences.

## Why It Looks Reasonable
The argument for doing it the wrong way. If there isn't one, this file
probably doesn't belong here.

## What Actually Breaks
The concrete failure. Real scenario, real consequence, grounded in this
repository — not a hypothetical.

## Do This Instead
The correct shape, with a real excerpt from this repository where one exists.

## How It Is Enforced
Whatever stops the anti-pattern from coming back: a type that omits the field,
a test, a lint rule, a review checklist item, or an explicit code comment.

## Related
Links to the Decision that rules it out and the Pattern that replaces it.

## Status
- **Created**: YYYY-MM-DD (Phase: Learn)
- **Status**: Active
- **Note**: how this was discovered
```

## Recorded anti-patterns

- [Persisting per-day state on the durable record](persisting-per-day-state-on-the-durable-record.md)
- [Inline neutral text rgba bypasses the contrast floor](inline-neutral-text-rgba-bypasses-contrast-floor.md)
- [Stale native assets survive an incremental prebuild](stale-native-assets-survive-incremental-prebuild.md)
- [Re-sending a credential after a failed link](re-sending-a-credential-after-a-failed-link.md)
- [Unconditional motion ignores the OS preference](unconditional-motion-ignores-os-preference.md)

## Related

- [Project Intent](../../intent/project-intent.md)

## Status
- **Created**: 2026-08-04 (Phase: Learn)
- **Status**: Active
- **Note**: Index and file-shape contract for this directory. Seeded with one
  real anti-pattern extracted from the Gotchas section of `AGENTS.md` and
  verified against the source.

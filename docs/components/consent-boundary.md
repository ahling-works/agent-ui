# The consent boundary

For anyone putting a control in front of an action a person must agree to.
The catalog draws a hard line between a component that *records an answer* and
a component that *gates an action*, and only one entry is allowed to own a
consent control inside its own shadow root. This page answers "which component
do I use for an approval, and why does it matter which one?"

## The rule

A consent control that lives in a shadow root disappears with the custom
element. If the element is blocked by a content policy, fails to upgrade, or
throws during render, the person loses the gate itself rather than merely its
styling — and whatever the gate was protecting is now one click away with
nothing in front of it.

So: for any product safety control, use **`aui-action-card`**. Project the
explanation through its default slot and the host-owned confirm and decline
buttons through its `actions` slot. Those controls stay light-DOM children the
host application owns, so no failure of the custom element can remove them.

## `aui-tool-call-card`

`aui-tool-call-card` shows one step an agent took. Its phases are the
library's own vocabulary, deliberately not any run protocol's:

| Phase | Meaning |
|---|---|
| `queued` | Waiting to start. |
| `running` | Working. |
| `awaiting-approval` | Needs approval before it runs. |
| `succeeded` | Done. |
| `failed` | Did not complete. |
| `declined` | The person declined this step. |
| `retrying` | An earlier attempt did not work and another is under way. |
| `cancelled` | Stopped before it finished. |

`awaiting-approval` and `declined` render approve and decline controls inside
shadow DOM, and are only for a host whose widget boundary already owns
consent — an embedded MCP App, where the iframe is the trust boundary. In an
ordinary page, do not use those two phases; use `aui-action-card`.

The card emits `aui-tool-action` with a detail of
`{ action: 'approve' | 'decline', toolName }`.

## Raw payloads stay hidden

`ToolCallCard` treats a tool's arguments and results as opt-in. Its
`showPayloads` personalization field defaults to `false`, so a card shows the
plain-language summary line until the person chooses to see the raw values.
`defaultExpanded` is the same shape for the card's own disclosure. Both are
host-set preferences, never payload-set — see [Personalization](personalization.md).

## What the guard enforces

`tools/guards/consent-boundary.test.ts` states the boundary as an **allowlist**
of exactly one entry, `ToolCallCard`, and fails the moment any other entry
renders a consent control or emits a consent decision — including a component
that does not exist yet. A denylist would go quietly blind the first time a
fourth approval-shaped component shipped.

It detects a consent control by its label, against a literal phrase list:
"approve", "decline", "deny", "reject", "confirm", "allow", "authorize",
"authorise", "consent", "permit", "run it", "don't run", "do not run", "go
ahead". Finding `ToolCallCard` is also the guard's non-vacuity proof: a
detector that matched nothing would report a perfectly clean catalog.

Answer-capture components — `ChoiceRow`, `Toggle` — do own their controls, and
that is correct. Losing one of those loses an *answer*, which can be asked
again; losing a consent gate loses the gate.

## `aui-approval-card`: more than approve/reject, still no control

`aui-approval-card` is the entry to reach for when the decision needs more
than two buttons, and it is deliberately **not** on the allowlist above. Every
affordance it gained is a named slot the host application fills, so the
boundary holds unchanged: `evidence`, `edits`, `recovery` and `actions` are all
light-DOM children the host owns. The card renders the frame and the sentence;
it never renders the control.

### The three postures, and the tier that picks one

A queue that stops for everything trains people to clear it without reading,
which spends the attention the irreversible case actually needs. `riskTier`
is how a host says how much attention a checkpoint is worth, and `hitlMode` is
how it says whether that judgement is allowed to apply at all.

| `riskTier` | `hitlMode` | Posture | What the person gets |
|---|---|---|---|
| `irreversible` (default) | either | `blocking` | Today's behaviour: a synchronous request that waits inline. |
| `medium` | `exception-only` | `queued` | Recorded for asynchronous review. Nothing runs until a reviewer decides. |
| `reversible` | `exception-only` | `auto` | An after-the-fact notice for something that already ran and can be undone. |
| any | `always-review` | `blocking` | The mode overrides the tier. |
| any | either, with `reviewReason` set | `blocking` | An escalation reason always wins. |

`posture` is **derived and read-only**. A host that could set both the tier and
the posture could state a contradiction, and the card would have to pick a
winner silently. `riskTier`, `posture`, `decision` and `execution` are all
carried as `data-` attributes on the same root element, so a variant is a
compound selector — `::part(root)` plus
`[data-risk-tier='medium'][data-decision='pending']` — rather than a nested
one. Nesting reads as containment and has to be re-cut the moment a fourth
axis arrives.

### The events, as a language-neutral contract

The backend on the other side of the queue is not required to be JavaScript.
Each event dispatches with `bubbles: true, composed: true` and a JSON-shaped
detail; nothing in the payload is a JavaScript value a non-JS runtime cannot
represent.

| Browser event | Detail | When |
|---|---|---|
| `aui-approval-queued` | `{ checkpointId: string, riskTier: string }` | Once per `checkpointId`, when the posture resolves to `queued`. The host persists the paused agent state against `checkpointId`. |
| `aui-approval-auto-applied` | `{ checkpointId: string, riskTier: string }` | Once per `checkpointId`, when the posture resolves to `auto`. The host logs the after-the-fact notice. |
| `aui-approval-edits-proposed` | `{ checkpointId: string, fields: { name: string, value: string }[] }` | On every `input`/`change` inside the projected `edits` form, while `editing="editable"`. The host carries `fields` into its own approval. |
| `aui-approval-control-returned` | `{ checkpointId: string, reason: string }` | Once, when `handoff` becomes `returned`. |

**Once per checkpoint, not once per render.** Rehydration is the whole point of
the queue: the host re-renders the same card, with the same evidence, when a
decision arrives later, and a card that re-announced would have the backend
enqueue the same checkpoint twice. De-duplication is on `checkpointId`, so a
genuinely new checkpoint in a recycled element does announce.

**None of the four is a decision**, which is exactly why this entry stays off
the allowlist. Each reports a fact the host had already set — that a checkpoint
is queued, that a reversible action was applied, that a draft changed, that
control went back. `decision` remains a host-controlled prop that this element
never mutates and never reports. The catalog-wide guard checks the same
property from the other side: no detail field of any non-allowlisted entry may
carry a consent-phrase enum value.

### Execution is not the decision

`decision` answers "did a person agree?". `execution` — `idle`, `executing`,
`succeeded`, `failed`, `retried` — answers "did the work run?". Collapsing them
loses the case that matters most: approved, ran, failed. The phase is rendered
as a **sentence**, never as a colour alone, and the `recovery` slot is where the
host projects its Retry (after a failure) or its Undo (for an auto-applied
reversible action). Both are consequential controls, so both stay light DOM.

Adding all of this cost no new live region: the execution line carries no
`role` and no `aria-live`, so the surface's two persistent channels remain the
single announcement of a state transition (#96).

## Related

- [Personalization](personalization.md) — `showPayloads` and who sets it.
- [Designed states](states.md) — the state a card shows before its phase is known.
- [Surface shell in embedded mode](../mcp-apps/surface-shell.md) — the widget boundary that may own consent.
- [`tools/guards/consent-boundary.test.ts`](../../tools/guards/consent-boundary.test.ts)

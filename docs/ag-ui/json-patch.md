# JSON Patch

For anyone applying or debugging a `STATE_DELTA`. It answers: which RFC 6902
operations are supported, what a JSON Pointer may contain, what happens when a
patch does not fit the document, and where the bounds come from. The code is
[`json-patch.ts`](../../packages/ag-ui/src/json-patch.ts).

## The two entry points

```ts
import { applyJsonPatch, safeApplyJsonPatch } from '@ahling_dev/agent-ui-ag-ui';

const result = safeApplyJsonPatch(document, operations);
if (!result.success) reportPatchFailure(result.error.operationIndex, result.error.path);
```

`applyJsonPatch` returns the patched document or throws `JsonPatchError`.
`safeApplyJsonPatch` returns a `JsonPatchResult` discriminated on `success`,
carrying the same error object. `JsonPatchError` names the failing
`operationIndex` and `path`; the index is `-1` when the failure belongs to the
document or the operation array rather than to one operation.

## Supported operations

All six RFC 6902 operations are supported, and nothing beyond them. The
operation array is validated against `JsonPatchOperationSchema` before anything
is applied, so an unknown `op` or a missing `value` fails the whole patch.

| Operation | Required fields | Notes |
|---|---|---|
| `add` | `path`, `value` | Inserts into an array, or defines an object key. |
| `remove` | `path` | The target must exist. |
| `replace` | `path`, `value` | The target must already exist. |
| `move` | `from`, `path` | Reads, removes, then adds. |
| `copy` | `from`, `path` | Reads, then adds. |
| `test` | `path`, `value` | Structural deep comparison; a mismatch fails the patch. |

## Pointers

A pointer is either the empty string, addressing the whole document, or a
string beginning with `/`. Escapes follow the standard: `~1` decodes to `/` and
`~0` to `~`, and a `~` followed by anything else is rejected. Array segments
must be `0` or a digit string with no leading zero, and must be within bounds.
The append token `-` is accepted only where an insert is legal: the `path` of
an `add`, and the destination of a `copy` or a `move`. Using it to remove,
replace, or test fails.

Patching the empty pointer replaces the whole document, so a patch may swap the
root value outright.

## Immutability and failure

The input document is never mutated. `applyJsonPatch` first deep-clones it with
`cloneJsonValue`, applies the operations to the clone, and returns the clone.
A failing operation throws before any result is returned, so a caller either
receives a fully patched document or still holds the original untouched. Values
inserted by `add`, `replace`, `copy`, and `move` are themselves cloned, so a
patched document shares no references with the operation array.

Object keys are defined with `Object.defineProperty`, so a pointer naming a
prototype-shaped key writes an ordinary own property and never reaches a
prototype.

## Bounds

The patch API inherits the JSON bounds of `cloneJsonValue`: at most
`maxJsonNodes` nodes, `maxJsonDepth` nesting levels, `maxCollectionItems` array
entries, and `maxJsonStringCharacters` per string, with finite numbers, no
cycles, and plain objects only. The `copy` operations of one patch share a
single `maxJsonNodes` budget, so a short patch cannot grow a document without
end. A document that violates one fails with a
`JsonPatchError` whose `operationIndex` is `-1`. The separate
`maxPatchOperations` cap on how many operations one event may carry is enforced
earlier, at the [event boundary](event-boundary.md), not here.

## How the reducer uses it

`STATE_DELTA` applies its operations to `snapshot.state`; `ACTIVITY_DELTA`
applies its `patch` to the addressed activity's content, and is refused
outright when no `ACTIVITY_SNAPSHOT` established that activity first. Both go
through `safeApplyJsonPatch`, so a diverged patch never throws into a host.
Instead the reducer records an `invalid-patch` issue whose path is the failing
operation index and pointer, and keeps the last synchronized value. A surface
that has drifted therefore keeps rendering the last state both sides agreed on,
and the next `STATE_SNAPSHOT` resynchronizes it.

## Related

- [Event boundary](event-boundary.md) — where patch arrays are validated and bounded.
- [Reducer](reducer.md) — what a failed patch does to a run snapshot.
- [Reference](reference.md) — patch signatures and error shape.

# Boundaries

Use this guide to decide where a change belongs. The Kit defines reusable
components and contracts. Each consuming application owns how people use them
to get work done.

## Ownership

| Concern | Owner |
|---|---|
| Components, design tokens, protocol adapters, generators, package builds | Agent UI Kit |
| Screen composition, application workflows, persistence | Consuming application |
| Identity, permissions, consent, external actions | Consuming host |

## What this repository owns

Make changes here when they belong in the shared packages. Examples include
a component, a design token, a validation rule, a generated binding, or a
package export.

## What belongs to a consumer

Consumers install matching packages from the same release.
Adoption and composition live in the consuming repository:

- Which components a screen uses, and how they are arranged.
- Margins, page layout and surrounding chrome. A component owns its own type
  and colour rank; the consumer owns the space around it.
- Product safety decisions, including which host-owned controls are projected
  into a consent surface.
- Bridging an existing product's semantic tokens onto the framework's, which is
  done once in the consuming application through the `--aui-*` cascade.

If a consumer needs something the catalog cannot express, the change here is to
the catalog or the token contract — not a product-specific variant, and not a
copy of the component in the consuming repository.

## Related

- [Workflow](workflow.md) — how work proceeds once it does belong here.
- [Repository map](repository-map.md) — where each concern lives in the tree.
- [Releasing](../contributing/gates.md) — how the artifacts consumers install are produced.

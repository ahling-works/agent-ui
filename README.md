# Agent UI Kit

  A TypeScript UI catalog for agent applications. Lit renders the components. Effect manages host lifetimes for controlled elements, A2UI surfaces, AG-UI streams and sandboxed MCP apps.

Start with [your first component](docs/components/using-components.md#install).
The example installs the coordinated packages and runs a themed review queue in the browser.

| Task | Guide |
|---|---|
| Install and compose components | [Using components](docs/components/using-components.md) |
| Try a complete workflow | [Working examples](docs/components/working-examples.md) |
| Render an A2UI surface | [A2UI quick start](docs/a2ui/quick-start.md) |
| Show a streaming run | [AG-UI quick start](docs/ag-ui/quick-start.md) |
| Serve or host MCP widgets | [MCP Apps](docs/mcp-apps/README.md) |
| Mount components with Effect | [Host guide](docs/effect/README.md) |
| Theme a surface | [Token cascade](docs/tokens/cascade.md) |
| Build surfaces in typed code | [TypeScript SDK](docs/agents/typescript-sdk.md) |
| Connect a coding agent | [Catalog MCP server and generated agent surfaces](docs/agents/README.md) |

Product composition and host-owned identity, persistence, and consent remain in
the consuming repository. Read the [consent boundary](docs/components/consent-boundary.md)
before composing approval controls.

## Develop the framework

[AGENTS.md](AGENTS.md) records repository contracts. Toolchain versions come
from `.node-version`, `package.json`; follow
[setup](docs/contributing/setup.md) for a fresh checkout.

```sh
pnpm install --frozen-lockfile
pnpm gate
pnpm docs:site
```

For a change, start with [component authoring](docs/components/authoring.md),
[verification lanes](docs/contributing/gates.md), or
[package verification](docs/contributing/gates.md). The [documentation index](docs/README.md)
routes other tasks. `pnpm docs:site` assembles the documentation, working
examples, and MCP App library in `_site/`. `pnpm docs:showcase` builds and
serves the same site locally. Build outputs are ignored and regenerated from source.

Compatibility: [`SUPPORT.md`](SUPPORT.md). Migrations:
[`UPGRADING.md`](UPGRADING.md). Licensed under Apache-2.0:
[`LICENSE`](LICENSE), [`NOTICE`](NOTICE) and
[third-party notices](THIRD-PARTY-NOTICES.md). Vulnerability reporting: [`SECURITY.md`](SECURITY.md).

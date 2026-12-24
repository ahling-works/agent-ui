# Migrating a host to Agent UI Kit

Coordinated version: 0.13.2. Install the packages from npm at this version together. Use `@ahling_dev/agent-ui-ag-ui@0.13.2` for streaming and `@ahling_dev/agent-ui-mcp-apps@0.13.2` for embedded widgets. Install `effect` 4 (`^4.1.7`) in the host yourself: it is a peer dependency, so the packages share the host's single Effect instance instead of bundling their own. Effect 3 hosts must upgrade first.

Update component and event prefixes to `aui-`, CSS variables to `--aui-*`, and the catalog ID to `aui://agent-ui/v1`. The A2UI, AG-UI, and MCP wire identifiers retain their upstream spelling. Replace generated native wrappers with scoped mounts. See [Effect hosts](docs/effect/README.md) for entry points and teardown.

# Verification

Run `pnpm gate` for type checking, public API fingerprints, guard and integration suites, package CLI and documentation checks, and a clean package build. Use `pnpm verify:packages` to install and exercise the packed tarballs in a fresh consumer.

`pnpm smoke:widgets` runs the browser sandbox and capability checks. `pnpm visual:linux` compares the catalog with its visual baselines using the pinned Playwright container; `pnpm visual:changed` checks only the components a change can redraw, as the `visual` workflow does on every pull request.

## Publish to npm

Run **npm release** in GitHub Actions on `main` with **Publish the verified tarballs to npm** off. Download the `npm-packages-*` artifact after both verification commands pass.

For the first release, an npm maintainer with access to `@ahling_dev` publishes the approved tarballs with `npm publish ./<tarball>.tgz --access public`. Publish in this order to satisfy package dependencies.

1. `@ahling_dev/agent-ui-tokens`
2. `@ahling_dev/agent-ui-mcp-apps`
3. `@ahling_dev/agent-ui-core`
4. `@ahling_dev/agent-ui-ag-ui`
5. `@ahling_dev/agent-ui-a2ui`
6. `@ahling_dev/agent-ui-sdk`
7. `@ahling_dev/agent-ui-react`
8. `@ahling_dev/agent-ui-studio`

Before registering a trusted publisher, check the [GitHub environment settings](https://github.com/ahling-works/agent-ui/settings/environments). The `npm-publish` environment must allow only the `main` branch under **Selected branches and tags**, with no tag rules.

For the next release, add a [GitHub Actions trusted publisher](https://docs.npmjs.com/trusted-publishers/) to each package in npm. Set the owner to `ahling-works`, repository to `agent-ui`, workflow filename to `npm-publish.yml`, and environment to `npm-publish`. Allow `npm publish`. Configure the publishers when ready to release. npm expires unvalidated connections after two days.

Run **npm release** on `main` with **Publish the verified tarballs to npm** on. If publishing stops partway through, select **Re-run all jobs** in the original run. The workflow skips versions whose tarball integrity matches npm and stops if an existing version has different contents.

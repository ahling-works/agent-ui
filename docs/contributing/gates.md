# Verification

Run `pnpm gate` for type checking, public API fingerprints, guard and integration suites, package CLI and documentation checks, and a clean package build. Use `pnpm verify:packages` to install and exercise the packed tarballs in a fresh consumer.

`pnpm smoke:widgets` runs the browser sandbox and capability checks. `pnpm visual:linux` compares the catalog with its visual baselines using the pinned Playwright container; `pnpm visual:changed` checks only the components a change can redraw, as the `visual` workflow does on every pull request.

## Publish to npm

The release uses npm Trusted Publishing. Configure each existing package once from a maintainer session. The repository includes a reviewed plan so the relationship cannot drift across packages.

```sh
pnpm npm:trusted-publishers
pnpm npm:trusted-publishers -- --packages=@ahling_dev/agent-ui-tokens,@ahling_dev/agent-ui-mcp-apps,@ahling_dev/agent-ui-core,@ahling_dev/agent-ui-ag-ui,@ahling_dev/agent-ui-a2ui,@ahling_dev/agent-ui-sdk,@ahling_dev/agent-ui-studio --apply
```

The second command uses `npm trust github` with `--allow-publish` for the seven currently published packages, `ahling-works/agent-ui`, `npm-publish.yml`, and the protected `npm-publish` environment. npm asks for two-factor confirmation during the first relationship. After the relationships exist, GitHub Actions receives short-lived OIDC credentials and no npm password, token, browser session, or WebAuthn approval is used during releases. Run the plan command again when the workflow or environment changes. Add a newly published package to `--packages` before its next release.

Run **npm release** in GitHub Actions on `main` with **Publish the verified tarballs to npm** off. Download the `npm-packages-*` artifact after both verification commands pass.

For an unpublished package, an npm maintainer must publish its first version once before adding its Trusted Publishing relationship. Publish in this order to satisfy package dependencies.

1. `@ahling_dev/agent-ui-tokens`
2. `@ahling_dev/agent-ui-mcp-apps`
3. `@ahling_dev/agent-ui-core`
4. `@ahling_dev/agent-ui-ag-ui`
5. `@ahling_dev/agent-ui-a2ui`
6. `@ahling_dev/agent-ui-sdk`
7. `@ahling_dev/agent-ui-react`
8. `@ahling_dev/agent-ui-studio`

Before configuring a trusted publisher, check the [GitHub environment settings](https://github.com/ahling-works/agent-ui/settings/environments). The `npm-publish` environment must allow only the `main` branch under **Selected branches and tags**, with no tag rules. The bootstrap command sets the owner and repository together as `ahling-works/agent-ui`, the workflow filename as `npm-publish.yml`, the environment as `npm-publish`, and the permission as `npm publish`.

Run **npm release** on `main` with **Publish the verified tarballs to npm** on. If publishing stops partway through, select **Re-run all jobs** in the original run. The workflow skips versions whose tarball integrity matches npm and stops if an existing version has different contents.

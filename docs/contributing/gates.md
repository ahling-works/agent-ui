# Verification

Run `pnpm gate` for type checking, public API fingerprints, guard and integration suites, package CLI and documentation checks, and a clean package build. Use `pnpm verify:packages` to install and exercise the packed tarballs in a fresh consumer.

`pnpm smoke:widgets` runs the browser sandbox and capability checks. `pnpm visual:linux` compares the catalog with its visual baselines using the pinned Playwright container; `pnpm visual:changed` checks only the components a change can redraw, as the `visual` workflow does on every pull request.

## Publish to npm

### Connect existing packages

Use the pinned Node and pnpm versions with `pnpm install --frozen-lockfile`. Check the [GitHub environment](https://github.com/ahling-works/agent-ui/settings/environments) before granting access. The `npm-publish` environment must allow only the `main` branch under **Selected branches and tags**, with no tag rules.

```sh
pnpm --silent npm:trusted-publishers
```

The plan reads public npm metadata for every package in the catalog. Check the package list and target. Each package needs a first public release by an authorized maintainer before npm supports [Trusted Publishing](https://docs.npmjs.com/trusted-publishers/). The plan lists these separately under `unpublished`. A coordinated release stops before uploading anything if a package in its source revision is missing.

From a signed-in npm maintainer terminal, run the following command when ready to release. Use `npm login --auth-type=web` if needed. Keep two-factor authentication enabled.

```sh
pnpm npm:trusted-publishers --apply
```

Setup checks all selected relationships before writing. It grants only publish permission to `ahling-works/agent-ui`, workflow `npm-publish.yml`, environment `npm-publish`. Complete npm's own prompts in your usual browser. The command reads each new grant back and skips exact matches on retry. A conflict stops setup. Inspect it with `npm trust list <package>` and review any replacement separately. Use `--packages=@ahling_dev/agent-ui-core` to limit setup to one package, or pass a comma-separated list. npm expires unvalidated connections after two days.

### Run a release

1. Open [npm release](https://github.com/ahling-works/agent-ui/actions/workflows/npm-publish.yml) on `main`. Select the source and leave both switches off for a build rehearsal. Review the source commit and the `vendor-pin.json` in the resulting artifact.
2. For the seven-package [0.14.0 release](https://github.com/ahling-works/agent-ui/pull/43), select `approved-0.14.0`. This builds commit `0868bb6` from before React joined the catalog. The publisher requires the exact approved manifest and verifies every tarball. GitHub records the workflow run on `main` and the artifact identifies the package source. For new versions use `main` and the full catalog.
3. To test access, select **Check npm publisher access only**. This prevents uploads and skips **confirm** even when **Publish** is selected. Only the protected job gets GitHub OIDC access. It runs npm with an empty home and no saved registry login. For each pending package the pinned CLI must report a successful exchange, since an unauthenticated dry run can exit successfully.
4. If GitHub did not issue an identity, check the workflow’s `id-token: write` permission. If npm returned a 4xx status during the exchange, compare the package’s trusted publisher with the repository, workflow file and environment above. The status alone cannot distinguish a missing grant from a mismatch. Keep raw diagnostics private.
5. After publication approval, run the same source with only **Publish the verified tarballs to npm** selected. The protected job repeats the access checks before the first upload.
6. Check the **confirm** job. A separate runner without publish access installs the exact versions from the public registry into an empty project and compares their integrity with the verified tarballs. If a publish run stops partway through, **Re-run all jobs** in that run. Matching versions are skipped and different bytes stop the release.

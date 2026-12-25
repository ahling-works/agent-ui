# Security

## Reporting a vulnerability

Report a suspected vulnerability through GitHub's private vulnerability
reporting on this repository — **Security** tab →
**Report a vulnerability** (or go directly to
[github.com/ahling-works/agent-ui/security/advisories/new](https://github.com/ahling-works/agent-ui/security/advisories/new)).
Never file a public issue for a suspected vulnerability; treat draft security
advisories the same way — private until a fix ships.

Include, where known:

- The affected package(s) and coordinated version (`packages-v<version>`).
- A minimal reproduction or proof of concept.
- The impact you believe it has (what an attacker gains, and against whom).
- Whether the issue is in this repository's own code or in a dependency it
  pulls in.

## Package integrity

The published packages share a version. Run `pnpm verify:packages` from the checkout to check their contents, licenses, API contracts and isolated consumers.

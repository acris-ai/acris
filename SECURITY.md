# Security policy

## Reporting a problem

Do not open a public issue for a security problem. Report it privately through GitHub instead:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Describe the problem and the steps to reproduce it.

A maintainer replies within five working days. The fix is released before the problem is made public, and
the report credits you unless you ask otherwise.

## Supported versions

Only the latest published version of the `@acrisai/*` packages receives security fixes.

## Scope

These are in scope:

- The trace server's token check.
- Secrets that reach a log, a trace, an image or a file that is shared.
- The desktop app's local API and its handling of the server token.

Agent code that a user writes, and the MCP servers that an agent connects to, are outside Acris.

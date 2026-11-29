# Changesets

Each pull request that changes a published package adds a changeset. Run `bun changeset`, pick the bump, and write one line for the changelog.

All `@acrisai/*` packages share one version. A release bumps them together, even the ones that did not change.

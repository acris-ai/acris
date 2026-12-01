# Contributing to Acris

Thank you for helping. This page covers the setup, the code rules and how a change gets released.

Open an issue before a large change, so the design can be agreed first. Small fixes can go straight to a
pull request.

## Setup

You need [Bun](https://bun.sh) 1.4 or later and Node 22.18 or later. Docker is needed only to run agents,
not for the tests.

```bash
bun install
bun run acris -- ls                       # the CLI from source
bun run server                            # the trace server from source, on 127.0.0.1:4100
bun run desktop                           # the desktop app
```

Every package runs from source without a build step. In the repository, `@acrisai/cli`, `@acrisai/gateway`
and `@acrisai/server` resolve to their `src/` folders through the `acris-source` export condition.
`tsconfig.base.json` and the root scripts set that condition. An installed package has no such condition,
so it resolves to `dist/`.

To use your checkout as the global `acris` command, build it and link it:

```bash
bun run build
cd packages/cli && bun link
```

The linked command runs `dist/`, so run `bun run build` again after you change the CLI.

An agent created by a CLI from this repository depends on `@acrisai/agent` packed from this repository's
sources, in `.acris/agent-package/` next to the agent folder. A change to the package therefore reaches such an agent before it is on
npm. An agent created by the installed CLI depends on `@acrisai/agent` from npm.

## Checks

CI runs these on Node 22 and 24. Run them before you open a pull request.

```bash
bun run format                            # formats the code with Prettier; CI runs format:check
bun run typecheck
bun run test                              # all tests on Bun; no API key needed
bun run test:node                         # the same tests on Node
bun run build                             # compiles the packages to dist/, as npm publishes them
```

`packages/cli/test/docker.test.ts` builds and runs a real agent image. It is skipped when Docker is not
running, so only CI and machines with Docker run it.

## Code rules

- **Node APIs only.** The code runs on Node and on Bun. Do not use `Bun.*` or `bun:*` modules.
- **Erasable TypeScript only.** The source runs through Node's type stripping, so enums, namespaces and
  parameter properties are not available. Import relative files with their `.ts` extension.
- **Libraries over hand-written code.** Use the standard library, or a small and well-known package, instead
  of writing the same thing by hand. The CLI, the gateway and the server use Commander, so their help comes
  from the command definitions. Keep the number of dependencies low.
- **Short comments that say why.** A comment that repeats the code is removed in review.
- **Tests need no API key and no Docker.** They use the AI SDK mock model and run on `node:test`.

## Releases

The CLI and the agent package are published to npm and share one version. The gateway and the server are
marked `private` until they are released, so Changesets skips them. The desktop app is not published.

A pull request that changes a published package adds a changeset:

```bash
bun changeset
```

Pick the bump and write one line for the changelog. A change that only touches tests, docs or the desktop
app needs no changeset.

A commit without a changeset releases nothing. A release takes three steps:

1. When changesets reach `main`, the release workflow opens a "Version packages" pull request. It collects
   every changeset since the last release, so a maintainer merges it only when a release is wanted.
2. Merging it makes the workflow stage the new version on npm. A staged version is not installable yet.
3. A maintainer approves the staged version on npmjs.com with their 2FA. npm then publishes it with
   provenance.

The workflow publishes through npm trusted publishing, so the repository holds no npm token.

## License

By contributing, you agree that your contribution is licensed under [Apache-2.0](LICENSE). Code under
`ee/` is the exception and is not open to outside contributions.

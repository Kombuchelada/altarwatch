# No server framework: TypeScript run by Node's type stripping

The server is `node:http`, `node:dgram` and `node:fs`, written in TypeScript and run by
Node 24 directly (`node server/main.ts`), with no compile step and one runtime dependency,
enshrouded-save.

## Context

The server does a handful of things: serve a built page and a few JSON routes, talk to the
Docker Engine API over a unix socket, send UDP queries, read files. It runs in a container
that people put on small home servers, often next to the game, and it should be easy to
audit, since it may hold Docker's socket.

## Decision

- **Node's own modules only.** Routing is a few `if`s in `server/http.ts`; the Docker client
  is an HTTP request over the socket and a demultiplexer for its log stream
  (`server/docker.ts`); the game query is one A2S packet (`server/probe.ts`).
- **TypeScript without a build.** Node 24 strips types at load, so the image runs the same
  `.ts` files the tests import. The code sticks to erasable syntax (no enums, no parameter
  properties) and imports with explicit `.ts` extensions. `tsc --noEmit` checks it.
- **The page is the only thing built**: React and Vite, into `dist/`, which the server
  serves with long-lived caching for hashed assets.

## Alternatives rejected

- **Express, Fastify or Hono.** Useful at scale; here they would be most of the dependency
  tree for six routes.
- **dockerode or another Docker SDK.** A large dependency for three calls and a log stream.
- **Compiling the server with tsc or a bundler.** A second build output to keep in step,
  and stack traces that point at generated code.

## Consequences

- `pnpm prune --prod` leaves enshrouded-save and nothing else in the image's
  `node_modules`.
- Security headers, body limits, same-origin checks and static file handling are written
  here and covered by `test/mirror.test.ts` over a real socket, rather than inherited.
- Node 24 or later is required, in the image and for development.

# syntax=docker/dockerfile:1
# Acris builds every TypeScript agent with this file, so agent folders carry no Dockerfile.
# The build context is the agent folder. The "agent-package" context holds the packed @acrisai/agent, or nothing.
FROM oven/bun:1.4.4-alpine AS build
ARG AGENT_NAME
ARG AGENT_DESCRIPTION=
ENV ACRIS_AGENT_NAME=$AGENT_NAME ACRIS_AGENT_DESCRIPTION=$AGENT_DESCRIPTION
WORKDIR /app/agent
# An agent made in the Acris repository points at ../.acris/agent-package/. Other agents install @acrisai/agent from npm.
COPY --from=agent-package . /app/.acris/agent-package/
COPY package.json bun.lock* package-lock.json* ./
RUN bun install
COPY . .
WORKDIR /app
# The entry file sits outside the agent folder, so `acris agent watch` can mount the folder.
RUN ln -s agent/node_modules node_modules
COPY <<EOF server.ts
import { serve } from "@acrisai/agent";
import agent from "./agent/agent";
serve(agent);
EOF
RUN bun build server.ts --target=bun --outfile=dist/server.js

FROM build AS watch
ENV PORT=8080 ACRIS_AGENT_VERSION=watch
EXPOSE 8080
CMD ["bun", "--watch", "server.ts"]

FROM oven/bun:1.4.4-alpine AS release
ARG AGENT_NAME
ARG AGENT_DESCRIPTION=
ARG AGENT_VERSION=dev
ARG GIT_SHA=
ARG BUILD_TIME=
LABEL org.opencontainers.image.title=$AGENT_NAME \
      org.opencontainers.image.version=$AGENT_VERSION \
      org.opencontainers.image.revision=$GIT_SHA \
      org.opencontainers.image.created=$BUILD_TIME \
      ai.acris.agent=$AGENT_NAME \
      ai.acris.contract=acris.agent/v1
ENV NODE_ENV=production PORT=8080 \
    ACRIS_AGENT_NAME=$AGENT_NAME ACRIS_AGENT_DESCRIPTION=$AGENT_DESCRIPTION \
    ACRIS_AGENT_VERSION=$AGENT_VERSION ACRIS_GIT_SHA=$GIT_SHA
WORKDIR /app
COPY --from=build /app/dist ./dist
USER bun
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --start-interval=1s CMD wget -qO- http://127.0.0.1:8080/health || exit 1
CMD ["bun", "dist/server.js"]

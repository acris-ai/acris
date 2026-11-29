// The app's pages and their URLs. The routes live in the URL hash, because the window loads a local file.
import { createHashHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { AppLayout } from "./app-layout";
import { CommandCenterPage } from "./features/command-center/page";
import { SettingsPage } from "./features/settings";
import { TracesPage } from "./features/traces";

const rootRoute = createRootRoute({ component: AppLayout });

const boardRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: () => <CommandCenterPage view="board" /> });

const commandRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/command",
  component: () => <CommandCenterPage view="canvas" />,
});

const tracesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/traces",
  validateSearch: (search: Record<string, unknown>): { traceId?: string } => ({
    traceId: typeof search.traceId === "string" ? search.traceId : undefined,
  }),
  component: TracesPage,
});

const settingsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/settings", component: SettingsPage });

export const router = createRouter({
  routeTree: rootRoute.addChildren([boardRoute, commandRoute, tracesRoute, settingsRoute]),
  // The packaged app loads index.html from file://, so the route lives after the #.
  history: createHashHistory(),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

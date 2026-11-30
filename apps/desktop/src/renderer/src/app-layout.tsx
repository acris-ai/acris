// The frame of the app. It shows the workspace picker until a folder is chosen.
import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useMatchRoute } from "@tanstack/react-router";
import { ActivityIcon, CircleAlertIcon, LayoutGridIcon, OrbitIcon, SettingsIcon, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/ui/sidebar";
import { WorkspacePicker } from "./features/workspace-picker";
import { api } from "./lib/api";
import { useWorkspace } from "./lib/workspace";

const NAV: { to: "/" | "/command" | "/traces" | "/settings"; label: string; icon: LucideIcon }[] = [
  { to: "/", label: "Board", icon: LayoutGridIcon },
  { to: "/command", label: "Command center", icon: OrbitIcon },
  { to: "/traces", label: "Traces", icon: ActivityIcon },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
];

/** The frame around every page: the sidebar, and the page itself once a workspace is chosen. */
export function AppLayout() {
  const workspace = useWorkspace();

  if (workspace.isPending) return <div className="app" />;
  if (!workspace.data) return <WorkspacePicker />;

  return (
    <SidebarProvider className="app h-full text-sm" style={{ "--sidebar-width": "13rem" } as CSSProperties}>
      <AppSidebar workspace={workspace.data} />
      <main className="min-w-0 flex-1 bg-background/70">
        <Outlet />
      </main>
    </SidebarProvider>
  );
}

function AppSidebar({ workspace }: { workspace: string }) {
  const matchRoute = useMatchRoute();
  const health = useQuery({ queryKey: ["health"], queryFn: api.health, refetchInterval: 5000 });

  return (
    // The whole sidebar drags the window, because macOS hides the title bar.
    <Sidebar collapsible="none" className="drag border-r pt-9">
      <SidebarHeader className="no-drag px-4 pb-2 font-semibold tracking-tight">Acris</SidebarHeader>
      <SidebarContent className="px-2">
        <SidebarMenu>
          {NAV.map(({ to, label, icon: Icon }) => (
            <SidebarMenuItem key={to} className="no-drag">
              <SidebarMenuButton asChild isActive={Boolean(matchRoute({ to }))}>
                {/* A click does not focus the link. A focused link shows its ring after any later keypress. */}
                <Link to={to} onMouseDown={(e) => e.preventDefault()}>
                  <Icon />
                  {label}
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarContent>
      <SidebarFooter className="space-y-2 px-4 text-xs text-muted-foreground">
        {health.data && !health.data.docker && (
          <div className="no-drag flex items-start gap-1.5 text-amber-600 dark:text-amber-400">
            <CircleAlertIcon className="mt-px size-3.5 shrink-0" />
            Docker is not running. Start Docker to build and run agents.
          </div>
        )}
        {health.isError && (
          <div className="flex items-start gap-1.5 text-destructive">
            <CircleAlertIcon className="mt-px size-3.5 shrink-0" />
            The Acris server is not reachable.
          </div>
        )}
        <button
          className="no-drag block w-full truncate text-left hover:text-foreground"
          title={workspace}
          onClick={() => void window.acris.openPath(workspace)}
        >
          {workspace.replace(/^\/Users\/[^/]+/, "~")}
        </button>
      </SidebarFooter>
    </Sidebar>
  );
}

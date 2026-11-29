// The bar above both views: the workspace name, the alerts, the demo switch and New agent.
import { PlusIcon } from "lucide-react";
import { folderName, type Live } from "./parts";
import { AttentionMenu, DemoSwitch, type Alert } from "./ui";

export function TopBar({ data, onDemo, alerts }: { data: Live; onDemo: () => void; alerts: Alert[] }) {
  return (
    <div className="drag absolute inset-x-0 top-0 z-30 flex h-16 items-center gap-2 px-4">
      <div className="no-drag cc-float flex h-10 items-center gap-2.5 pl-1.5 pr-4 text-[13px]">
        <span className="cc-mark">a</span>
        <span className="cc-muted">acris</span>
        <span className="cc-faint">/</span>
        <span className="font-medium">{folderName(data.infra.workspace)}</span>
      </div>
      <DemoSwitch onToggle={onDemo} />
      <div className="ml-auto flex items-center gap-2">
        <button className="no-drag cc-float flex h-10 items-center gap-1.5 px-4 text-[12.5px] font-medium" onClick={data.newAgent}>
          <PlusIcon className="size-3.5" /> New agent
        </button>
        <AttentionMenu alerts={alerts} onOpen={(a) => data.select(a.node)} />
      </div>
    </div>
  );
}

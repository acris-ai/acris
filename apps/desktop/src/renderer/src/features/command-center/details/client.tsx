// The panel for a client of the agents: this app or the acris command.
import { Command, Hero, Stack } from "../blocks";
import { inWorkspace, type Live, type Part } from "../parts";
import { Fields, Section } from "../ui";

export function ClientDetail({ part, data }: { part: Part; data: Live }) {
  if (part.id === "desktop") {
    return (
      <>
        <Hero title="This app">It manages the agents in {data.infra.workspace}.</Hero>
        <Stack>
          <Section title="Details">
            <Fields
              fields={[
                ["Workspace", data.infra.workspace],
                ["Needs a server", "No. It runs agents itself, like the acris command."],
              ]}
            />
          </Section>
        </Stack>
      </>
    );
  }
  return (
    <>
      <Hero title={data.infra.cli.onPath ? "Installed" : "Not installed"}>
        {data.infra.cli.onPath
          ? "The acris command does what this app does, from a terminal."
          : "Install the acris command to manage agents from a terminal."}
      </Hero>
      <Stack>
        {!data.infra.cli.onPath && (
          <Section title="Install it">
            <Command>npm install -g @acrisai/cli</Command>
          </Section>
        )}
        <Section title="Commands for this workspace">
          <div className="flex flex-col gap-1.5">
            <Command>{inWorkspace("acris status", data.infra.workspace)}</Command>
          </div>
        </Section>
      </Stack>
    </>
  );
}

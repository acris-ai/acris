// The panel for a client of the agents: this app or the acris command.
import { Command, Hero, Stack } from "../blocks";
import type { Live, Part } from "../parts";
import { Fields, Section } from "../ui";

export function ClientDetail({ part, data }: { part: Part; data: Live }) {
  if (part.id === "desktop") {
    return (
      <>
        <Hero title="This app">It manages the agents on this computer. The acris command sees the same agents.</Hero>
        <Stack>
          <Section title="Details">
            <Fields
              fields={[
                ["Acris home", data.infra.home],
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
        <Section title="Commands">
          <div className="flex flex-col gap-1.5">
            <Command>acris status</Command>
            <Command>acris agent ls</Command>
          </div>
        </Section>
      </Stack>
    </>
  );
}

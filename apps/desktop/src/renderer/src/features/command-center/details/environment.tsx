// The panel for an environment where agents run. Today that is only the local Docker.
import { Hero, Links, Stack, StartDocker } from "../blocks";
import type { Live, Part } from "../parts";
import { Fields, Section } from "../ui";

export function EnvDetail({ part, data }: { part: Part; data: Live }) {
  const available = part.tone !== "red";
  return (
    <>
      <Hero title={available ? "Running" : "Not running"}>
        {available ? "Agents build and run here." : "Agents cannot build or run until Docker starts."}
      </Hero>
      <Stack>
        {!available && <StartDocker />}
        <Section title="Details">
          <Fields
            fields={[
              ["Environment", part.id.slice("env:".length)],
              ["Platform", "Docker on this machine"],
              ["Agents", String(data.infra.agents.length)],
            ]}
          />
        </Section>
        <Section title="Agents">
          <Links ids={data.infra.agents.map((a) => `agent:${a.name}`)} data={data} empty="None yet." />
        </Section>
      </Stack>
    </>
  );
}

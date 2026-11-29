// The panel for a model provider, with the agents that call it.
import { Hero, Links, Stack } from "../blocks";
import { count, PROVIDERS, providerOf, type Live, type Part } from "../parts";
import { Fields, Section } from "../ui";

export function ModelDetail({ part, data }: { part: Part; data: Live }) {
  const provider = part.id.slice("model:".length);
  const key = PROVIDERS[provider]?.envKey;
  const agents = data.infra.agents.filter((a) => providerOf(a) === provider);
  const missing = agents.filter((a) => key && a.missingEnv.includes(key));
  const title = `${count(agents.length, "agent")} ${agents.length === 1 ? "uses" : "use"} it`;
  const fix = missing.length
    ? `Add ${key} to the .env of ${missing.map((a) => a.name).join(", ")}.`
    : "Each agent reads its key from its own .env.";
  return (
    <>
      <Hero title={title}>{fix}</Hero>
      <Stack>
        <Section title="Details">
          <Fields fields={[["Key", key ? `${key}, in each agent's .env` : "set by the agent"]]} />
        </Section>
        <Section title="Agents">
          <Links ids={agents.map((a) => `agent:${a.name}`)} data={data} empty="None." />
        </Section>
      </Stack>
    </>
  );
}

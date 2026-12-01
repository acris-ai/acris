// The text of an error as the agent's API, logs and traces show it.

/** The error's message. A missing API key names its env var, and says where to put it. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.name === "AI_LoadAPIKeyError") {
    const key = error.message.match(/the (\w+) environment variable/)?.[1];
    if (key) return `${key} is missing. Add it to the agent's .env file, then restart the agent.`;
  }
  return error instanceof Error ? error.message : String(error);
}

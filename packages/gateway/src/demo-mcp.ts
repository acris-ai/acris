// A small MCP server for trying the Acris gateway. `acris-gateway demo-mcp` runs it.
import { createServer } from "node:http";

// Only the gateway knows this key. Agents never see it.
export const DEMO_API_KEY = "demo-key";

const tickets = new Map([
  [1, { id: 1, customer: "alice@example.com", subject: "Invoice shows the wrong amount", status: "open" }],
  [2, { id: 2, customer: "bob@example.com", subject: "Cannot reset my password", status: "open" }],
]);

const id = { type: "object", properties: { id: { type: "number" } }, required: ["id"] };
const tools = [
  { name: "list_tickets", description: "Lists all support tickets.", inputSchema: { type: "object", properties: {} } },
  { name: "get_ticket", description: "Returns one support ticket.", inputSchema: id },
  { name: "close_ticket", description: "Closes a support ticket.", inputSchema: id },
  { name: "refund_ticket", description: "Refunds the order behind a ticket.", inputSchema: id },
];

function callTool(name: string, args: { id?: number }): unknown {
  if (name === "list_tickets") return [...tickets.values()];
  const ticket = tickets.get(Number(args.id));
  if (!ticket) throw new Error(`Ticket ${args.id} not found.`);
  if (name === "close_ticket") ticket.status = "closed";
  if (name === "refund_ticket") ticket.status = "refunded";
  return ticket;
}

function handle(message: { method: string; params?: { protocolVersion?: string; name?: string; arguments?: { id?: number } } }): unknown {
  if (message.method === "initialize") {
    return {
      protocolVersion: message.params?.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: "tickets", version: "1.0.0" },
    };
  }
  if (message.method === "tools/list") return { tools };
  if (message.method === "tools/call") {
    try {
      const output = callTool(message.params?.name ?? "", message.params?.arguments ?? {});
      return { content: [{ type: "text", text: JSON.stringify(output) }] };
    } catch (error) {
      return { content: [{ type: "text", text: (error as Error).message }], isError: true };
    }
  }
  return {};
}

export function startDemoMcp(port: number) {
  return createServer(async (req, res) => {
    const send = (status: number, body?: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    if (req.url !== "/mcp" || req.method !== "POST") return send(405);
    if (req.headers.authorization !== `Bearer ${DEMO_API_KEY}`) return send(401, { error: "Wrong API key." });

    let body = "";
    for await (const chunk of req) body += chunk;
    const message = JSON.parse(body);
    // A message without an id is a notification, which gets no reply.
    if (message.id === undefined) return send(202);
    send(200, { jsonrpc: "2.0", id: message.id, result: handle(message) });
  }).listen(port, "127.0.0.1");
}

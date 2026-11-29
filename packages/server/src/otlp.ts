// Turns an OTLP/JSON export into span rows. The AI SDK's gen_ai attributes become columns, so traces can be
// listed by agent and model without reading every attribute.
import type { SpanRow } from "./trace-store.ts";

// OTLP/JSON shapes, reduced to the fields Acris stores.
type AnyValue = {
  stringValue?: string;
  boolValue?: boolean;
  intValue?: string | number;
  doubleValue?: number;
  arrayValue?: { values?: AnyValue[] };
  kvlistValue?: { values?: KeyValue[] };
  bytesValue?: string;
};
type KeyValue = { key: string; value?: AnyValue };
type OtlpSpan = {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind?: number;
  startTimeUnixNano: string | number;
  endTimeUnixNano: string | number;
  attributes?: KeyValue[];
  events?: { name: string; timeUnixNano: string | number; attributes?: KeyValue[] }[];
  status?: { code?: number; message?: string };
};
export type ExportTraceServiceRequest = {
  resourceSpans?: {
    resource?: { attributes?: KeyValue[] };
    scopeSpans?: { spans?: OtlpSpan[] }[];
  }[];
};

/** Converts an OTLP/JSON export request into span rows. */
export function parseOtlp(body: ExportTraceServiceRequest): SpanRow[] {
  const rows: SpanRow[] = [];
  for (const rs of body.resourceSpans ?? []) {
    const resource = toRecord(rs.resource?.attributes);
    for (const ss of rs.scopeSpans ?? []) {
      for (const span of ss.spans ?? []) {
        const attrs = toRecord(span.attributes);
        rows.push({
          trace_id: toHexId(span.traceId),
          span_id: toHexId(span.spanId),
          parent_span_id: span.parentSpanId ? toHexId(span.parentSpanId) : null,
          name: span.name,
          kind: span.kind ?? 0,
          start_ns: Number(span.startTimeUnixNano),
          end_ns: Number(span.endTimeUnixNano),
          status_code: span.status?.code ?? 0,
          status_message: span.status?.message || null,
          agent: str(resource["service.name"]),
          version: str(resource["service.version"]),
          operation: str(attrs["gen_ai.operation.name"]),
          model: str(attrs["gen_ai.response.model"]) ?? str(attrs["gen_ai.request.model"]),
          input_tokens: num(attrs["gen_ai.usage.input_tokens"]),
          output_tokens: num(attrs["gen_ai.usage.output_tokens"]),
          input: str(attrs["gen_ai.tool.call.arguments"]) ?? lastMessageText(attrs["gen_ai.input.messages"]),
          output: str(attrs["gen_ai.tool.call.result"]) ?? lastMessageText(attrs["gen_ai.output.messages"]),
          attributes: JSON.stringify(attrs),
          events: JSON.stringify(
            (span.events ?? []).map((e) => ({ name: e.name, time_ns: Number(e.timeUnixNano), attributes: toRecord(e.attributes) })),
          ),
        });
      }
    }
  }
  return rows;
}

type GenAiMessage = { role: string; parts?: { type: string; content?: unknown }[] };

/** Text of the last message in a GenAI semantic-conventions message list, which is a JSON string. */
function lastMessageText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const last = (JSON.parse(value) as GenAiMessage[]).at(-1);
    const text = (last?.parts ?? []).flatMap((p) => (p.type === "text" && typeof p.content === "string" ? [p.content] : []));
    return text.join("") || null;
  } catch {
    return null;
  }
}

function toRecord(kvs: KeyValue[] | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const kv of kvs ?? []) out[kv.key] = toValue(kv.value);
  return out;
}

function toValue(v: AnyValue | undefined): unknown {
  if (!v) return null;
  if (v.stringValue !== undefined) return v.stringValue;
  if (v.boolValue !== undefined) return v.boolValue;
  if (v.intValue !== undefined) return Number(v.intValue);
  if (v.doubleValue !== undefined) return v.doubleValue;
  if (v.arrayValue) return (v.arrayValue.values ?? []).map(toValue);
  if (v.kvlistValue) return toRecord(v.kvlistValue.values);
  if (v.bytesValue !== undefined) return v.bytesValue;
  return null;
}

// The OTLP/JSON spec uses hex ids, but some exporters send base64.
function toHexId(id: string): string {
  if (/^[0-9a-f]+$/i.test(id) && (id.length === 32 || id.length === 16)) return id.toLowerCase();
  return Buffer.from(id, "base64").toString("hex");
}

function str(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

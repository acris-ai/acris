// Sends the AI SDK's spans over OTLP when an endpoint is set. Without one, the agent sends nothing.
import { OpenTelemetry } from "@ai-sdk/otel";
import { context, isSpanContextValid, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { registerTelemetry } from "ai";

let provider: TracerProvider | undefined;

/** Exports spans over OTLP when an endpoint is set, and does nothing otherwise. */
export function startTelemetry(service: { name: string; version: string }): void {
  if (provider) return;
  if (!process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT && !process.env.OTEL_EXPORTER_OTLP_ENDPOINT) return;

  provider = new TracerProvider({
    resource: resourceFromAttributes({ "service.name": service.name, "service.version": service.version }),
    // The exporter reads the OTEL_EXPORTER_OTLP_* env vars itself. The 3.x batch processor no
    // longer reads OTEL_BSP_SCHEDULE_DELAY, so it is passed in here.
    spanProcessors: [
      new BatchSpanProcessor({
        exporter: new OTLPTraceExporter(),
        scheduledDelayMillis: Number(process.env.OTEL_BSP_SCHEDULE_DELAY) || undefined,
      }),
    ],
  });
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  trace.setGlobalTracerProvider(provider);
  registerTelemetry(new OpenTelemetry({ agentSpanName: "functionId", usage: true }));
}

export async function stopTelemetry(): Promise<void> {
  await provider?.shutdown();
  provider = undefined;
}

/** The trace id of the active span, or undefined when tracing is off. */
export function activeTraceId(): string | undefined {
  const span = trace.getActiveSpan()?.spanContext();
  return span && isSpanContextValid(span) ? span.traceId : undefined;
}

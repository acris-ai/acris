// The Chat tab of an agent's panel. It sends messages to the running agent and streams the replies.
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type ToolUIPart, type UIMessage } from "ai";
import { ActivityIcon, RotateCcwIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Conversation, ConversationContent, ConversationEmptyState, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Tool, ToolContent, ToolHeader, ToolInput, ToolOutput } from "@/components/ai-elements/tool";
import { Button } from "@/components/ui/button";
import { api, type Agent } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useOpenTrace } from "@/lib/navigation";

type Metadata = { traceId?: string; version?: string };

export function ChatTab({ agent }: { agent: Agent }) {
  const openTrace = useOpenTrace();
  const [input, setInput] = useState("");
  const transport = useMemo(
    () => new DefaultChatTransport<UIMessage<Metadata>>({ api: api.chatUrl(agent.name), headers: api.chatHeaders }),
    [agent.name],
  );
  const { messages, sendMessage, status, stop, setMessages, error } = useChat<UIMessage<Metadata>>({
    id: `chat-${agent.name}`,
    transport,
  });
  const running = agent.status === "running";
  const busy = status === "submitted" || status === "streaming";

  return (
    <div className="flex h-full flex-col">
      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="text-content-container px-4">
          {messages.length === 0 && (
            <ConversationEmptyState
              title={running ? `Chat with ${agent.name}` : `${agent.name} is not running`}
              description={
                running
                  ? "Messages go to the running container. Each reply links to its trace."
                  : "Start it first. The Start button is on the Overview tab."
              }
            />
          )}
          {messages.map((message) => (
            <Message from={message.role} key={message.id}>
              <MessageContent
                className={cn(
                  "text-[0.95rem]",
                  message.role === "assistant" && "w-full",
                  message.role === "user" && "bg-neutral-200/60! dark:bg-neutral-800/60!",
                )}
              >
                {message.parts.map((part, i) => {
                  const key = `${message.id}-${i}`;
                  if (part.type === "text") return <MessageResponse key={key}>{part.text}</MessageResponse>;
                  if (part.type.startsWith("tool-")) {
                    const tool = part as ToolUIPart;
                    return (
                      <Tool key={key}>
                        <ToolHeader type={tool.type} state={tool.state} />
                        <ToolContent>
                          <ToolInput input={tool.input} />
                          <ToolOutput output={tool.output} errorText={tool.errorText} />
                        </ToolContent>
                      </Tool>
                    );
                  }
                  return null;
                })}
              </MessageContent>
              {message.role === "assistant" && message.metadata?.traceId && !(busy && message.id === messages.at(-1)?.id) && (
                <button
                  className="flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => openTrace(message.metadata!.traceId!)}
                >
                  <ActivityIcon className="size-3" /> View trace
                </button>
              )}
            </Message>
          ))}
          {busy && messages.at(-1)?.role === "user" && (
            <Message from="assistant">
              <MessageContent>
                <Shimmer className="text-sm">Thinking</Shimmer>
              </MessageContent>
            </Message>
          )}
          {error && <p className="text-sm text-destructive">{error.message}</p>}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="p-3">
        <PromptInput
          onSubmit={(message) => {
            const text = message.text?.trim();
            if (!text || !running) return;
            void sendMessage({ text });
            setInput("");
          }}
          className="*:data-[slot=input-group]:rounded-2xl"
        >
          <PromptInputTextarea
            value={input}
            disabled={!running}
            placeholder={running ? `Message ${agent.name}` : "Start the agent to chat"}
            onChange={(e) => setInput(e.currentTarget.value)}
          />
          <PromptInputFooter>
            <PromptInputTools>
              {messages.length > 0 && (
                <Button type="button" size="xsm" variant="ghost" disabled={busy} onClick={() => setMessages([])}>
                  <RotateCcwIcon /> New chat
                </Button>
              )}
            </PromptInputTools>
            <PromptInputSubmit status={status} onStop={stop} disabled={!running || (!busy && !input.trim())} />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}

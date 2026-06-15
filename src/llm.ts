import type { Config } from './config.js';

export interface FunctionCall {
  name: string;
  arguments: string;
}

export interface RawToolCall {
  id: string;
  type: 'function';
  function: FunctionCall;
}

export interface AssistantMessage {
  role: 'assistant';
  content: string | null;
  tool_calls?: RawToolCall[];
}

export type Message =
  | { role: 'system' | 'user'; content: string }
  | AssistantMessage
  | { role: 'tool'; tool_call_id: string; content: string };

export interface ToolSchema {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

interface ChatResponse {
  choices?: { message?: AssistantMessage }[];
  error?: { message?: string };
}

/**
 * Single non-streaming chat completion against a local OpenAI-compatible
 * endpoint. The model decides whether to answer or to call a tool.
 */
export async function chat(
  config: Config,
  messages: Message[],
  tools: ToolSchema[],
): Promise<AssistantMessage> {
  let res: Response;
  try {
    res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        tools,
        tool_choice: 'auto',
        temperature: config.temperature,
        stream: false,
      }),
    });
  } catch (err) {
    throw new Error(
      `Cannot reach the local model server at ${config.baseUrl}. ` +
        `Is it running? (e.g. \`ollama serve\`). Cause: ${(err as Error).message}`,
    );
  }

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Model server returned ${res.status}: ${text}`);
  }

  const data = (await res.json()) as ChatResponse;
  if (data.error?.message) throw new Error(data.error.message);

  const message = data.choices?.[0]?.message;
  if (!message) throw new Error('Model returned an empty response.');

  return { role: 'assistant', content: message.content ?? null, tool_calls: message.tool_calls };
}

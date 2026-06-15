import { chat, type Message } from './llm.js';
import { runTool, toolSchemas, type ToolContext } from './tools.js';
import { recoverToolCalls } from './parse.js';
import type { Config } from './config.js';

const TOOL_NAMES = toolSchemas.map((schema) => schema.function.name);

export const SYSTEM_PROMPT = `You are maxOS — an open-source coding agent that runs entirely on local, on-device language models. No code, prompt, or file ever leaves the machine you run on.

You work inside the user's current working directory and accomplish coding tasks by calling tools: list and read files to understand the project, write files to make changes, and run shell commands to build, test and inspect.

Operating rules:
- Inspect before you change. Read the relevant files before editing them; never invent file contents.
- Make the smallest change that solves the task and match the existing code style.
- Run one command at a time and read its output before deciding the next step.
- After editing, verify when you can — run the build, the tests, or the program.
- When the task is done, stop calling tools and reply with a short, plain summary of what you changed.`;

const APPROVAL_REQUIRED = new Set(['write_file', 'run_bash']);

export interface AgentHooks {
  onAssistant?(text: string): void;
  onToolCall?(name: string, args: Record<string, unknown>): void;
  onToolResult?(name: string, result: string): void;
  /** Return false to decline a write_file / run_bash action. */
  approve?(name: string, args: Record<string, unknown>): Promise<boolean>;
}

function parseArgs(raw: string): Record<string, unknown> {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/**
 * Drive one task to completion: the model plans, calls tools, reads their
 * results and loops until it answers without requesting another tool.
 * Returns the updated conversation history.
 */
export async function runAgent(
  config: Config,
  history: Message[],
  hooks: AgentHooks = {},
): Promise<Message[]> {
  const ctx: ToolContext = { cwd: config.cwd };

  for (let step = 0; step < config.maxSteps; step++) {
    const message = await chat(config, history, toolSchemas);

    // Some local models emit tool calls as text rather than in the structured
    // tool_calls field. Recover them so the loop keeps working.
    let calls = message.tool_calls ?? [];
    if (calls.length === 0 && message.content) {
      const recovered = recoverToolCalls(message.content, TOOL_NAMES);
      if (recovered.length > 0) {
        message.tool_calls = recovered;
        message.content = null;
        calls = recovered;
      }
    }

    history.push(message);

    if (message.content) hooks.onAssistant?.(message.content);

    if (calls.length === 0) return history;

    for (const call of calls) {
      const name = call.function.name;
      const args = parseArgs(call.function.arguments);
      hooks.onToolCall?.(name, args);

      let result: string;
      const needsApproval = APPROVAL_REQUIRED.has(name) && !config.autoApprove;
      if (needsApproval && hooks.approve && !(await hooks.approve(name, args))) {
        result = 'Declined by the user. Do not retry this exact action.';
      } else {
        try {
          result = await runTool(ctx, name, args);
        } catch (err) {
          result = `Error: ${(err as Error).message}`;
        }
      }

      hooks.onToolResult?.(name, result);
      history.push({ role: 'tool', tool_call_id: call.id, content: result });
    }
  }

  hooks.onAssistant?.(`Stopped after ${config.maxSteps} steps without finishing.`);
  return history;
}

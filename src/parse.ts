import type { RawToolCall } from './llm.js';

/**
 * Extract balanced top-level JSON objects from arbitrary text, respecting
 * string literals so braces inside strings don't break the matching.
 */
function findJsonObjects(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}') {
      if (depth > 0) {
        depth--;
        if (depth === 0 && start !== -1) {
          out.push(text.slice(start, i + 1));
          start = -1;
        }
      }
    }
  }
  return out;
}

/**
 * Many local models (e.g. qwen2.5-coder via Ollama) emit tool calls as plain
 * text in the message content — either bare JSON, fenced JSON, or wrapped in
 * Hermes-style <tool_call> tags — instead of the structured OpenAI tool_calls
 * field. Recover them so the agent can run with any reasonable local model.
 *
 * Only objects whose "name" matches a known tool are accepted, which avoids
 * mistaking ordinary JSON in a final answer for a tool call.
 */
export function recoverToolCalls(content: string, validNames: readonly string[]): RawToolCall[] {
  const tagged = [...content.matchAll(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g)].map((m) => m[1]);
  const candidates = tagged.length > 0 ? tagged : findJsonObjects(content);

  const calls: RawToolCall[] = [];
  for (const candidate of candidates) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(candidate);
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== 'object') continue;

    const obj = parsed as { name?: unknown; arguments?: unknown; parameters?: unknown };
    if (typeof obj.name !== 'string' || !validNames.includes(obj.name)) continue;

    const rawArgs = obj.arguments ?? obj.parameters ?? {};
    const args = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs);

    calls.push({
      id: `call_${calls.length}_${Date.now().toString(36)}`,
      type: 'function',
      function: { name: obj.name, arguments: args },
    });
  }
  return calls;
}

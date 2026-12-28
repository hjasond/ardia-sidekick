// A server that speaks the OpenAI chat API: a local model, a gateway, or a box on the LAN.
// Page tools still go through the chat, the same way as for Claude and Codex.
import { close, fetch, chunk, end } from "ardia/net";
import { TOOLS } from "./claude";
import type { Call, StreamEvent } from "./claude";
import type { Link, Wanted } from "./link";
import { instructions } from "./prompt";
import { fields, many, words } from "./providers";

export const TIMEOUT = 300_000;
const ROUNDS = 25;

export type Config = { baseUrl: string; model: string; apiKey?: string; effort?: string };
export type Local = {
  start(emit: (events: StreamEvent[]) => void): void;
  send(text: string, picture: string | null): void;
  result(call: Call, result: unknown): void;
  stop(): void;
};

type Msg = { role: string; content?: unknown; tool_calls?: unknown; tool_call_id?: string };
type Piece = { id: string; name: string; args: string };
type Reply = { status: number; headers: { [key: string]: string }; body?: string; id?: number };

const header = (headers: { [key: string]: string }, name: string): string => {
  const found = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  return found ? found[1] : "";
};

export function mapError(status: number, text: string): string {
  if (status === 401 || status === 403) return "The server refused the API key. Check it in Settings.";
  if (status === 404) return "That address or model wasn't found. Check the Base URL and the model name.";
  if (status >= 300 && status < 400) return "The server tried to send this request somewhere else. Sidekick stopped so the key stays on this Mac.";
  if (/timed out|timeout/i.test(text)) return "The server took too long to answer. Try again.";
  if (/couldn't be reached|ECONNREFUSED|ENOTFOUND|fetch failed|network/i.test(text)) return "The server couldn't be reached. Check the address and that it's running.";
  if (status >= 500) return "The server had a problem answering. Try again in a moment.";
  return text.trim().slice(0, 400) || "The server couldn't answer.";
}

class Sse {
  private rest = "";
  private data: string[] = [];

  push(chunk: string): string[] {
    this.rest += chunk;
    const lines = this.rest.split(/\r?\n/);
    this.rest = lines.pop() ?? "";
    return this.take(lines);
  }

  finish(): string[] {
    const last = this.rest;
    this.rest = "";
    const out = last ? this.take([last, ""]) : this.take([""]);
    return out;
  }

  private take(lines: string[]): string[] {
    const out: string[] = [];
    for (const line of lines) {
      if (!line) {
        if (this.data.length) {
          out.push(this.data.join("\n"));
          this.data = [];
        }
        continue;
      }
      if (line.startsWith(":")) continue;
      if (line.startsWith("data:")) this.data.push(line.slice(5).replace(/^ /, ""));
    }
    return out;
  }
}

export function readSse(chunks: string[]): string[] {
  const sse = new Sse();
  return [...chunks.flatMap((part) => sse.push(part)), ...sse.finish()];
}

const tools = TOOLS.map((tool) => ({ type: "function", function: { name: tool.name, description: tool.description, parameters: tool.inputSchema } }));

export function openaiLink({ model, skills }: Wanted, config: Config): Link & Local {
  let emit: (events: StreamEvent[]) => void = () => {};
  let stopped = false;
  let live = 0;
  let rounds = 0;
  let said = "";
  let messages: Msg[] = [];
  const pending = new Map<string, true>();
  const shots: { mime: string; data: string; note: string }[] = [];
  const held = new Map<number, string[]>();
  const ended = new Map<number, string | null>();
  let listening = false;
  let sse = new Sse();
  let raw = "";
  let asJson = false;
  let pieces: Piece[] = [];
  let finish = "";

  const hear = (events: StreamEvent[]) => {
    if (!stopped && events.length) emit(events);
  };

  const headers = (): { [key: string]: string } => {
    const out: { [key: string]: string } = { "content-type": "application/json" };
    if (config.apiKey) out.Authorization = `Bearer ${config.apiKey}`;
    return out;
  };

  function roomOf(usage: unknown): StreamEvent[] {
    const data = fields(usage);
    const used = typeof data.total_tokens === "number" ? data.total_tokens : (typeof data.prompt_tokens === "number" ? data.prompt_tokens : 0) + (typeof data.completion_tokens === "number" ? data.completion_tokens : 0);
    return used > 0 ? [{ kind: "room", room: { used, max: Math.max(used, 1), compact: 0 } }] : [];
  }

  function addCall(delta: unknown): void {
    const item = fields(delta);
    const index = typeof item.index === "number" ? item.index : 0;
    const piece = (pieces[index] ??= { id: "", name: "", args: "" });
    if (typeof item.id === "string" && item.id) piece.id = item.id;
    const fn = fields(item.function);
    if (typeof fn.name === "string") piece.name += fn.name;
    if (typeof fn.arguments === "string") piece.args += fn.arguments;
  }

  function fromMessage(message: { [key: string]: unknown }): void {
    const content = message.content;
    if (typeof content === "string" && content) {
      said += content;
      hear([{ kind: "text", text: content }]);
    }
    for (const item of many(message.tool_calls)) addCall(item);
  }

  function payload(data: string): void {
    if (data === "[DONE]") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }
    const body = fields(parsed);
    hear(roomOf(body.usage));
    const choice = many(body.choices)[0] ?? {};
    if (typeof choice.finish_reason === "string") finish = choice.finish_reason;
    const delta = fields(choice.delta);
    if (typeof delta.content === "string" && delta.content) {
      said += delta.content;
      hear([{ kind: "text", text: delta.content }]);
    }
    for (const item of many(delta.tool_calls)) addCall(item);
    if (choice.message) fromMessage(fields(choice.message));
  }

  function take(data: string): void {
    raw += data;
    if (!asJson) {
      const trim = raw.trimStart();
      if (trim.startsWith("{") || trim.startsWith("[")) asJson = true;
    }
    if (asJson) return;
    for (const item of sse.push(data)) payload(item);
  }

  function callsNow(): StreamEvent[] {
    const ready = pieces.filter((piece) => piece && piece.name);
    if (!ready.length) return [];
    messages.push({
      role: "assistant",
      content: said || null,
      tool_calls: ready.map((piece, index) => ({ id: piece.id || `call_${index}`, type: "function", function: { name: piece.name, arguments: piece.args || "{}" } })),
    });
    return ready.map((piece, index) => {
      const id = piece.id || `call_${index}`;
      pending.set(id, true);
      let input: { [key: string]: unknown } = {};
      try {
        input = fields(JSON.parse(piece.args || "{}"));
      } catch {
        input = {};
      }
      return { kind: "call", call: { request: "", id, method: "tools/call", name: piece.name, input } };
    });
  }

  function doneTurn(): void {
    for (const item of sse.finish()) payload(item);
    if (asJson) {
      try {
        payload(raw);
      } catch {
        hear([{ kind: "error", text: "The server sent an answer that couldn't be read." }]);
        return;
      }
    }
    const calls = callsNow();
    if (calls.length) {
      hear(calls);
      return;
    }
    hear([{ kind: "done", text: said }]);
  }

  function listen(): void {
    if (listening) return;
    listening = true;
    chunk.on((event: { id: number; data: string }) => {
      if (event.id !== live) {
        const list = held.get(event.id) ?? [];
        list.push(event.data);
        held.set(event.id, list);
        return;
      }
      take(event.data);
    });
    end.on((event: { id: number; error: string | null }) => {
      if (event.id !== live) {
        ended.set(event.id, event.error);
        return;
      }
      live = 0;
      if (stopped) return;
      if (event.error) return hear([{ kind: "error", text: mapError(0, event.error) }]);
      doneTurn();
    });
  }

  async function post(): Promise<void> {
    if (stopped) return;
    if (++rounds > ROUNDS) return hear([{ kind: "error", text: "The model kept using tools without finishing. Ask again with a shorter question." }]);
    said = "";
    pieces = [];
    finish = "";
    sse = new Sse();
    raw = "";
    asJson = false;
    listen();
    const asked: { [key: string]: unknown } = { model: config.model || model, stream: true, stream_options: { include_usage: true }, messages, tools };
    if (config.effort && config.effort !== "default") asked.reasoning_effort = config.effort;
    const body = JSON.stringify(asked);
    let started: Reply;
    try {
      started = (await fetch(`${config.baseUrl}/chat/completions`, { method: "POST", headers: headers(), body, stream: true, timeoutMs: TIMEOUT })) as Reply;
    } catch (error) {
      return hear([{ kind: "error", text: mapError(0, error instanceof Error ? error.message : String(error)) }]);
    }
    if (stopped) {
      if (started.id) close(started.id);
      return;
    }
    if (started.status >= 300 && started.status < 400 && config.apiKey) {
      if (started.id) close(started.id);
      return hear([{ kind: "error", text: mapError(started.status, "") }]);
    }
    if (started.status < 200 || started.status >= 300) {
      if (started.id) close(started.id);
      const text = typeof started.body === "string" ? started.body : "";
      return hear([{ kind: "error", text: mapError(started.status, text) }]);
    }
    const type = header(started.headers ?? {}, "content-type");
    if (type.includes("application/json")) asJson = true;
    if (!started.id) {
      if (typeof started.body === "string") take(started.body);
      return doneTurn();
    }
    live = started.id;
    for (const part of held.get(live) ?? []) take(part);
    held.delete(live);
    if (ended.has(live)) {
      const error = ended.get(live) ?? null;
      ended.delete(live);
      live = 0;
      if (error) return hear([{ kind: "error", text: mapError(0, error) }]);
      doneTurn();
    }
  }

  return {
    program: "",
    args: [],
    open: () => "",
    hear: () => [],
    ask: () => "",
    answer: () => "",
    start(next) {
      emit = next;
      stopped = false;
    },
    send(text, picture) {
      stopped = false;
      rounds = 0;
      messages = [
        { role: "system", content: `${instructions("Custom API", skills)}\n\nThe user picked your model in the chat: ${config.model || model}.` },
        {
          role: "user",
          content: picture ? [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${picture}` } }, { type: "text", text: `(The picture is what the user sees on their screen now.)\n\n${text}` }] : text,
        },
      ];
      void post();
    },
    result(call, result) {
      const data = fields(result);
      const parts = many(data.content);
      const text = parts
        .filter((part) => part.type === "text")
        .map((part) => (typeof part.text === "string" ? part.text : ""))
        .filter(Boolean)
        .join("\n");
      messages.push({ role: "tool", tool_call_id: String(call.id), content: text || (data.isError === true ? "That couldn't be done." : "") });
      for (const part of parts) {
        if (part.type === "image" && typeof part.data === "string" && part.data) shots.push({ mime: words(part.mimeType) || "image/jpeg", data: part.data, note: "This is the picture from see_page." });
      }
      pending.delete(String(call.id));
      if (pending.size || stopped) return;
      if (shots.length) {
        messages.push({
          role: "user",
          content: [...shots.map((shot) => ({ type: "image_url", image_url: { url: `data:${shot.mime};base64,${shot.data}` } })), { type: "text", text: shots.map((shot) => shot.note).join("\n") }],
        });
        shots.length = 0;
      }
      void post();
    },
    stop() {
      stopped = true;
      pending.clear();
      if (live) {
        close(live);
        live = 0;
      }
    },
  };
}

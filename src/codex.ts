import { TOOLS } from "./claude";
import type { Call, StreamEvent } from "./claude";
import { heard, say } from "./link";
import { instructions } from "./prompt";
import type { Link, Wanted } from "./link";
import { codexModels, fields, many, words } from "./providers";
import { lasting } from "./usage";
import type { Limit, Limits, Room } from "./usage";

// Codex, through its own app server: the way OpenAI made for other programs to show a Codex chat.
// https://developers.openai.com/codex/app-server
export const CODEX = "codex";
export const CODEX_ARGS = ["app-server"];
export const HELLO = { clientInfo: { name: "ardia_sidekick", title: "Sidekick for Ardia", version: "1" }, capabilities: { experimentalApi: true } };

// It reads web pages, so it gets the page tools of this plugin and nothing of its own that touches the Mac.
const OFF = ["shell_tool", "unified_exec", "apps", "plugins", "hooks", "multi_agent", "memory_tool", "browser_use", "in_app_browser", "computer_use", "image_generation", "view_image"];
const bare = (servers: string[]) => ({
  features: Object.fromEntries(OFF.map((name) => [name, false])),
  mcp_servers: Object.fromEntries(servers.map((name) => [name, { enabled: false }])),
  web_search: "live",
  project_doc_max_bytes: 0,
  notify: [],
});

const SEARCH = "Searched the web";
const seconds = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);
function limit(value: unknown): { minutes: number; limit: Limit } | null {
  const data = fields(value);
  const minutes = seconds(data.windowDurationMins);
  return typeof data.usedPercent === "number" ? { minutes, limit: { used: data.usedPercent, resets: seconds(data.resetsAt) * 1000, name: lasting(minutes) } } : null;
}
// Codex gives one or two windows, each with its own length. Up to a day counts as the short one.
export function codexLimits(value: unknown, before: Limits | null = null): Limits {
  const data = fields(value);
  // Some models have limits of their own. Those numbers aren't the plan's.
  if (before && data.limitId && data.limitId !== "codex") return before;
  const windows = [limit(data.primary), limit(data.secondary)].filter((one) => one !== null);
  const five = windows.find((one) => one.minutes > 0 && one.minutes <= 1440)?.limit ?? before?.five ?? null;
  const week = windows.find((one) => one.minutes > 1440)?.limit ?? before?.week ?? null;
  return { at: Date.now(), plan: words(data.planType) || before?.plan || "", five, week, own: {} };
}

export function codexLink({ session, model, effort, folder, private: hidden, skills }: Wanted): Link {
  let thread = "";
  let turn = 100;
  let waiting: string | null = null;
  let said = false;

  const input = (text: string, picture: string | null) => [
    ...(picture ? [{ type: "image", url: `data:image/jpeg;base64,${picture}` }] : []),
    { type: "text", text: picture ? `(The picture is what the user sees on their screen now.)\n\n${text}` : text, text_elements: [] },
  ];
  const begin = (servers: string[]) => {
    const same = { model, cwd: folder, approvalPolicy: "never", sandbox: "read-only", baseInstructions: instructions("Codex", skills), config: bare(servers) };
    return session
      ? say({ method: "thread/resume", id: "thread", params: { ...same, threadId: session, excludeTurns: true } })
      : say({ method: "thread/start", id: "thread", params: { ...same, ephemeral: hidden, serviceName: "ardia_sidekick", dynamicTools: TOOLS.map((tool) => ({ type: "function", ...tool })) } });
  };
  const start = (content: string) => say({ method: "turn/start", id: ++turn, params: { threadId: thread, model, ...(effort ? { effort } : {}), input: JSON.parse(content) } });

  // Whatever Codex itself wants to do on the Mac is turned down. Only the page tools get an answer.
  function asked(message: { [key: string]: unknown }): StreamEvent[] {
    const params = fields(message.params);
    if (message.method === "item/tool/call") return [{ kind: "call", call: { request: "", id: message.id, method: "tools/call", name: words(params.tool), input: fields(params.arguments) } }];
    const no = /requestApproval$/.test(words(message.method)) && !/permissions/.test(words(message.method));
    return [{ kind: "write", text: say(no ? { id: message.id, result: { decision: "decline" } } : { id: message.id, error: { code: -32601, message: "Not available here." } }) }];
  }

  function answered(message: { [key: string]: unknown }): StreamEvent[] {
    const result = fields(message.result);
    const problem = message.error === undefined ? "" : words(fields(message.error).message) || "Codex reported an error.";
    if (message.id === "hello") return problem ? [{ kind: "error", text: problem }] : [{ kind: "write", text: say({ method: "initialized" }) + say({ method: "config/read", id: "config", params: { includeLayers: false } }) + say({ method: "model/list", id: "models", params: { limit: 60 } }) }];
    if (message.id === "config") return problem ? [{ kind: "error", text: problem }] : [{ kind: "write", text: begin(Object.keys(fields(fields(result.config).mcp_servers))) }];
    if (message.id === "models") return problem ? [] : [{ kind: "models", models: codexModels(result.data) }];
    if (message.id === "thread") {
      if (problem) return [{ kind: "error", text: session ? "No conversation found" : problem }];
      thread = words(fields(result.thread).id);
      const line = waiting === null ? null : start(waiting);
      waiting = null;
      return line ? [{ kind: "session", id: thread }, { kind: "write", text: line }] : [];
    }
    return problem ? [{ kind: "error", text: problem }] : [{ kind: "session", id: thread }];
  }

  function told(message: { [key: string]: unknown }): StreamEvent[] {
    const params = fields(message.params);
    const item = fields(params.item);
    switch (message.method) {
      case "item/started":
        if (item.type === "reasoning") return [{ kind: "step", text: "Thought" }];
        if (item.type === "webSearch") return [{ kind: "step", text: SEARCH }];
        return item.type === "agentMessage" ? [{ kind: "break" }] : [];
      case "item/agentMessage/delta":
        said = true;
        return typeof params.delta === "string" ? [{ kind: "text", text: params.delta }] : [];
      case "item/completed": {
        if (item.type !== "webSearch") return [];
        const query = words(item.query) || words(fields(item.action).query);
        // Only now does it say what it searched for.
        return [{ kind: "step", text: query ? `Searched for ${query}` : SEARCH, instead: SEARCH }];
      }
      case "thread/tokenUsage/updated": {
        const usage = fields(params.tokenUsage);
        const room: Room = { used: seconds(fields(usage.last).totalTokens), max: seconds(usage.modelContextWindow), compact: 0 };
        return room.max ? [{ kind: "room", room }] : [];
      }
      case "account/rateLimits/updated":
        return [{ kind: "limits", info: params.rateLimits }];
      case "turn/completed": {
        const done = fields(params.turn);
        const problem = fields(done.error);
        if (done.status === "failed") return [{ kind: "error", text: [words(problem.message), typeof problem.codexErrorInfo === "string" ? problem.codexErrorInfo : Object.keys(fields(problem.codexErrorInfo)).join(" ")].filter(Boolean).join(" ") || "Codex reported an error." }];
        const last = many(done.items).findLast((one) => one.type === "agentMessage");
        const text = said ? "" : typeof last?.text === "string" ? last.text : "";
        said = false;
        return [{ kind: "done", text }];
      }
      default:
        return [];
    }
  }

  return {
    program: CODEX,
    args: CODEX_ARGS,
    open: () => say({ method: "initialize", id: "hello", params: HELLO }),
    hear(line) {
      const message = heard(line);
      if (!message) return [];
      if (message.method !== undefined) return message.id === undefined ? told(message) : asked(message);
      return answered(message);
    },
    ask(text, picture) {
      const content = JSON.stringify(input(text, picture));
      if (thread) return start(content);
      waiting = content;
      return "";
    },
    answer(call: Call, result: unknown) {
      const { content, isError } = fields(result);
      const contentItems = many(content).map((one) => (one.type === "image" ? { type: "inputImage", imageUrl: `data:${words(one.mimeType) || "image/jpeg"};base64,${one.data}` } : { type: "inputText", text: typeof one.text === "string" ? one.text : "" }));
      return say({ id: call.id, result: { contentItems, success: isError !== true } });
    },
  };
}

// Changed from Ardia's OpenCode Side Chat (Apache 2.0), see NOTICE.
import type { Control, Controls } from "./hands";
import type { Link, Wanted } from "./link";
import type { Model } from "./providers";
import type { Room } from "./usage";
import { inside, instructions, nowLine } from "./prompt";
import { COMMANDS } from "./suite";

export const PROGRAM = "claude";
export const FOLDER = "chat";
const MAX_LINE = 4 * 1024 * 1024;

export type Page = { url: string; title: string; favicon: string | null; name?: string };
export type Sent = { page: { url: string; title: string; text: string; length: number } | "same" | "unreadable" | null; highlight: string; earlier: string; tabs: { page: Page; read: { url: string; title: string; text: string; length: number } | null }[]; own?: { number: number; url: string }[]; skills?: string };
export type StreamEvent =
  | { kind: "session"; id: string }
  | { kind: "text"; text: string }
  | { kind: "break" }
  | { kind: "block"; at: number }
  | { kind: "undo"; at: number }
  | { kind: "step"; text: string; instead?: string }
  | { kind: "retry"; text: string }
  | { kind: "found"; text: string }
  | { kind: "call"; call: Call }
  | { kind: "error"; text: string }
  | { kind: "told"; id: string; data: unknown }
  | { kind: "limits"; info: unknown }
  | { kind: "write"; text: string }
  | { kind: "room"; room: Room }
  | { kind: "models"; models: Model[] }
  | { kind: "done"; text: string };

export const SERVER = "page";
const number = { type: "number", description: "Its number in the latest list from look" };
export const TOOLS = [
  { name: "look", description: "List the buttons, links, boxes and menus on the page the user asked about, each with a number to use in the other tools.", properties: {}, required: [] },
  { name: "see_page", description: "Get a picture of the part of the page the user can see: photos, videos, charts, colours and layout.", properties: { tab: { type: "number", description: "A tab you opened, by its number. Leave it out for the page the user asked about." } }, required: [] },
  { name: "read_page", description: "Read the page's text again, for example after a click changed it. With tab, read a tab opened with open_tabs instead.", properties: { tab: { type: "number", description: "The number open_tabs gave that tab" } }, required: [] },
  {
    name: "read_transcript",
    description: "Read what is said or sung in the YouTube video on the page, with the times, in one step and without asking the user. Use it first for any question about a video, also to summarize it.",
    properties: { from: { type: "string", description: "Start at this time, such as 45:00, when a long one was cut short" }, tab: { type: "number", description: "A tab you opened, by its number. Leave it out for the page the user asked about." } },
    required: [],
  },
  { name: "click", description: "Click one thing on the page. The user is asked where that is needed.", properties: { ref: number, final: { type: "boolean", description: "Set this to true when the click itself sends, posts, orders, pays, books, deletes, submits, downloads or agrees to something, whatever the button is called and in any language. The user is then always asked." } }, required: ["ref"] },
  {
    name: "type",
    description: "Type into one box, or choose from one dropdown by the choice's name. Where the user is asked, they see the exact text. It doesn't press Return.",
    properties: { ref: number, text: { type: "string" }, replace: { type: "boolean", description: "Replace what's in the box now. Without it the text is added at the end." } },
    required: ["ref", "text"],
  },
  {
    name: "open_site",
    description: "Open a website in a new tab in front of the user, and work on that page from then on.",
    properties: { url: { type: "string", description: "The full address, starting with https://" } },
    required: ["url"],
  },
  {
    name: "open_tabs",
    description: "Open one or more websites in background tabs that the user sees as small pictures beside the chat, while they stay in the chat. For when they ask for several tabs, or when you want to read or compare a few sites for them.",
    properties: { urls: { type: "array", items: { type: "string" }, description: "Up to 8 full addresses, starting with https://. The same one can be given more than once." } },
    required: ["urls"],
  },
  {
    name: "change_tabs",
    description: "Send tabs you opened earlier in this chat to another website, in place.",
    properties: { urls: { type: "array", items: { type: "string" }, description: "One full address for all of them, or one for each tab in the same order" }, tabs: { type: "array", items: { type: "number" }, description: "Their numbers. Leave this out for all of them." } },
    required: ["urls"],
  },
  {
    name: "close_tabs",
    description: "Close tabs you opened earlier in this chat. Only when the user asks for it.",
    properties: { tabs: { type: "array", items: { type: "number" }, description: "Their numbers. Leave this out for all of them." } },
    required: [],
  },
  {
    name: "switch_tab",
    description: "Bring a tab that is already open to the front, and work on that page from then on.",
    properties: { words: { type: "string", description: "The user's own words for the tab: its site or a part of its title" } },
    required: ["words"],
  },
  {
    name: "ardia",
    description: [
      "Run one of Ardia's own browser commands on the page. args is the list of what comes after the command. <sel> is a CSS selector, text=Words or an @e number from snapshot.",
      "No question asked: scroll [up|down|left|right] [pixels] [-s <sel>] (gives the text then in view; without pixels it goes one screen; -s is the part to scroll, such as a pop-up window or a list), read --scroll [-s <list>] [--limit <rows>] [--match <words>] (scrolls through a long list or feed and gathers its text), scrollintoview <sel>, hover <sel> (opens menus and tips), links [part of address] [--limit n], query <sel> [--fields name=<sel>,price=<sel>,url=<sel>@href] [--limit n] (rows from cards or a table), form (every field), text <sel>, is visible|enabled|checked <sel>, wait <sel or ms> or wait --text <words>, snapshot -i (everything to act on, with @e numbers: only right before a command below that needs one, because it shows the user that you take over the page; to just read or look, use the other tools), styles <sel>, console (messages and errors), tabs (titles of the user's other open tabs, only when they ask about their tabs).",
      "The user is asked where that is needed: press <key> (Escape, Tab, arrows and such), dblclick @e1, drag <sel> <sel> [--before|--after] (for example text=First text=Third), select @e1 <choice> [more choices], check @e1, uncheck @e1, back, forward, reload. An @e1 has to be a number from snapshot, never from look.",
    ].join(" "),
    properties: { command: { type: "string", enum: [...COMMANDS, "tabs"] }, args: { type: "array", items: { type: "string" } }, tabs: { type: "array", items: { type: "number" }, description: "Numbers of tabs you opened, to do it in all of those at once, in the background. Leave it out for the page the user asked about." } },
    required: ["command"],
  },
  { name: "press_return", description: "Press Return in one box, for example to search or send. The user is asked first, unless it is a search box on a site they allowed.", properties: { ref: number }, required: ["ref"] },
  {
    name: "read_skill",
    description: "Read a skill's full instructions before following its workflow. Pass the skill's name from the available skills list or a skill hint. Optionally pass file for a relative reference inside that skill's folder.",
    properties: {
      name: { type: "string", description: "The skill name, such as summarize or github" },
      file: { type: "string", description: "Optional relative file inside that skill's folder, such as references/extra.md" },
    },
    required: ["name"],
  },
].map(({ name, description, properties, required }) => ({ name, description, inputSchema: { type: "object", properties, required } }));
const toolName = (name: string) => `mcp__${SERVER}__${name}`;

export type Call = { request: string; id: unknown; method: string; name: string; input: { [key: string]: unknown } };

type Fields = { [key: string]: unknown };

export function claudeArgs(options: { session: string; model: string; effort: string; private?: boolean; skills?: string }): string[] {
  const args = [
    "-p",
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--permission-mode",
    "dontAsk",
    "--strict-mcp-config",
    "--mcp-config",
    JSON.stringify({ mcpServers: { [SERVER]: { type: "sdk", name: SERVER } } }),
    "--setting-sources",
    "",
    "--tools",
    "WebSearch",
    "--allowedTools",
    "WebSearch",
    ...TOOLS.map((tool) => toolName(tool.name)),
    // Claude Code puts a file in place of every @path in a question, and page text is part of the question.
    "--disallowedTools",
    "Read(//**)",
    "--model",
    options.model,
    // In place of Claude Code's own, which is about writing code: the answers are as good, and each question costs about 2,800 tokens less.
    "--system-prompt",
    `${instructions("Claude", options.skills)}\n\nThe user picked your model in the chat: ${options.model}.`,
  ];
  if (options.effort) args.push("--effort", options.effort);
  // Nothing of a private chat is ever written down, so there is nothing to go back to either.
  if (options.private) args.push("--no-session-persistence");
  else if (options.session) args.push("--resume", options.session);
  return args;
}

const attribute = (text: string) => inside(text).replace(/["\s]+/g, " ").slice(0, 500);

export function pageBlock(page: { url: string; title: string; text: string; length: number }): string {
  const cut = page.length > page.text.length ? `\n(Cut: this is the first ${page.text.length} of ${page.length} characters.)` : "";
  return `<page url="${attribute(page.url)}" title="${attribute(page.title)}">\n${inside(page.text)}${cut}\n</page>`;
}

function controlLine(item: Control): string {
  const more = [item.value && `= "${attribute(item.value)}"`, item.to && `goes to ${attribute(item.to).slice(0, 120)}`, item.near && `by "${attribute(item.near)}"`, item.state && `(${item.state})`, item.secret && "(only the user may fill this in)"];
  return [`[${item.ref}]`, item.kind, `"${attribute(item.label) || "no name"}"`, ...more].filter(Boolean).join(" ");
}

export function controlsBlock(list: Controls): string {
  const more = list.more ? `\n(${list.more} more further away on the page aren't listed.)` : "";
  return `<controls url="${attribute(list.url)}" title="${attribute(list.title)}">\n${list.items.map(controlLine).join("\n") || "(nothing to click or type in)"}${more}\n</controls>`;
}

export const resultBlock = (text: string): string => `<result>\n${inside(text)}\n</result>`;
export const newBlock = (text: string): string => `<new>\n${inside(text)}\n</new>`;
export const skillBlock = (name: string, text: string): string => `<skill name="${attribute(name)}">\n${text}\n</skill>`;

export function promptFor(text: string, page: Page | null, sent: Sent): string {
  const parts: string[] = [nowLine()];
  if (sent.earlier) parts.push(`<earlier>\n${inside(sent.earlier)}\n</earlier>\n(That is this chat so far.)`);
  if (sent.page === "same") parts.push(`(Still on ${attribute(page?.url ?? "")}, and its text hasn't changed.)`);
  else if (sent.page === "unreadable") parts.push(`(The user is on ${attribute(page?.url ?? "")}, titled "${attribute(page?.title ?? "")}", but its text couldn't be read.)`);
  else if (sent.page) {
    parts.push(pageBlock(sent.page));
  }
  for (const { page: tab, read } of sent.tabs) {
    if (!read) parts.push(`(The user also added the tab ${tab.name ? `@${attribute(tab.name)}, ` : ""}${attribute(tab.url)}, titled "${attribute(tab.title)}", but it's asleep or can't be read.)`);
    else {
      const cut = read.length > read.text.length ? `\n(Cut: this is the first ${read.text.length} of ${read.length} characters.)` : "";
      parts.push(`<tab ${tab.name ? `name="${attribute(tab.name)}" ` : ""}url="${attribute(read.url)}" title="${attribute(read.title)}">\n${inside(read.text)}${cut}\n</tab>`);
    }
  }
  if (sent.own?.length) parts.push(`(Tabs you opened that are open now: ${sent.own.map(({ number, url }) => `${number} is ${attribute(hostOf(url))}`).join(", ")}.)`);
  if (sent.highlight) parts.push(`<highlighted>\n${inside(sent.highlight)}\n</highlighted>`);
  if (sent.skills) parts.push(sent.skills);
  parts.push(text);
  return parts.join("\n\n");
}

const PICTURE = /\b(image|images|photo|photos|picture|pictures|pic|pics|screenshot|video|meme|chart|graph|logo|colou?rs?|displayed|shown|wearing|look(s|ing)? like|see)\b/i;
export const wantsPicture = (text: string): boolean => PICTURE.test(text);

// Claude Code reads an @ after a space as a file to open. A mark nobody sees in front of it keeps it an ordinary letter.
const unfiled = (text: string) => text.replace(/(^|\s)@/g, "$1\u2060@");

export function messageLine(asked: string, picture: string | null = null): string {
  const text = unfiled(asked);
  const content = picture ? [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: picture } }, { type: "text", text: `(The picture is what the user sees on their screen now.)\n\n${text}` }] : text;
  return `${JSON.stringify({ type: "user", message: { role: "user", content } })}\n`;
}

export function helloLine(): string {
  return `${JSON.stringify({ type: "control_request", request_id: ASK.start, request: { subtype: "initialize", hooks: null, sdkMcpServers: [SERVER], systemPromptSnapshot: false } })}\n`;
}

export const ASK = { start: "start", title: "title", room: "room", limits: "limits" };
export const claudeAsk = (id: string, request: Fields) => `${JSON.stringify({ type: "control_request", request_id: id, request })}\n`;
// For a question about the account only: no tools, no page, and no record of it.
export const QUIET = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--no-session-persistence", "--strict-mcp-config", "--setting-sources", "", "--tools", ""];
export const roomLine = () => claudeAsk(ASK.room, { subtype: "get_context_usage", detail: "summary" });
export const limitsLine = () => claudeAsk(ASK.limits, { subtype: "get_usage", skip_behaviors: true });
export const titleLine = (about: string) => claudeAsk(ASK.title, { subtype: "generate_session_title", description: about.slice(0, 2000), persist: false });

export function answerLine(call: Call, result: unknown): string {
  const response = { mcp_response: { jsonrpc: "2.0", id: call.id ?? 0, result } };
  return `${JSON.stringify({ type: "control_response", response: { subtype: "success", request_id: call.request, response } })}\n`;
}

export function plainAnswer(call: Call): unknown {
  if (call.method === "initialize") return { protocolVersion: textOf(call.input.protocolVersion) || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: SERVER, version: "1" } };
  return call.method === "tools/list" ? { tools: TOOLS } : {};
}

export function hostOf(url: string): string {
  const match = /^[a-z][a-z0-9+.-]*:\/\/(?:[^/?#]*@)?([^/?#@]+)/i.exec(url);
  return match ? match[1].replace(/^www\./, "") : url;
}

export class LineSplitter {
  private rest = "";

  push(chunk: string): string[] {
    this.rest += chunk;
    const lines = this.rest.split("\n");
    this.rest = lines.pop() ?? "";
    if (this.rest.length > MAX_LINE) this.rest = "";
    return lines.map((line) => line.trim()).filter((line) => line.length > 0);
  }

  finish(): string[] {
    const last = this.rest.trim();
    this.rest = "";
    return last ? [last] : [];
  }
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function fieldsOf(value: unknown): Fields {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : {};
}

function stepFor(block: Fields): string {
  const query = textOf(fieldsOf(block.input).query).replace(/\s+/g, " ").trim();
  return query ? `Searched for ${query}` : "Searched the web";
}

export function parseEvent(line: string): StreamEvent[] {
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return [];
  }
  const event = fieldsOf(raw);
  if (event.type === "control_request") {
    const request = fieldsOf(event.request);
    const message = fieldsOf(request.message);
    const params = fieldsOf(message.params);
    const tool = message.method === "tools/call";
    return [{ kind: "call", call: { request: textOf(event.request_id), id: message.id, method: textOf(message.method), name: tool ? textOf(params.name) : "", input: tool ? fieldsOf(params.arguments) : params } }];
  }
  if (event.type === "control_response") {
    const answer = fieldsOf(event.response);
    return [{ kind: "told", id: textOf(answer.request_id), data: answer.subtype === "success" ? answer.response : null }];
  }
  if (event.type === "rate_limit_event") return [{ kind: "limits", info: event.rate_limit_info }];
  if (event.parent_tool_use_id) return [];
  if (event.type === "system" && event.subtype === "init") {
    const id = textOf(event.session_id);
    return id ? [{ kind: "session", id }] : [];
  }
  if (event.type === "system" && event.subtype === "api_retry") {
    // It tries ten times, which takes three minutes. A sign-in that ran out is renewed at the first try or never.
    if (event.error === "authentication_failed") return Number(event.attempt) > 2 ? [{ kind: "error", text: "authentication_error" }] : [];
    return [{ kind: "retry", text: event.error_status ? "Claude is busy, trying again" : "No connection, trying again" }];
  }
  if (event.type === "stream_event") {
    const inner = fieldsOf(event.event);
    if (inner.type === "content_block_start") {
      const block: StreamEvent = { kind: "block", at: Number(inner.index) || 0 };
      const { type } = fieldsOf(inner.content_block);
      if (type === "thinking" || type === "redacted_thinking") return [{ kind: "step", text: "Thought" }, block];
      return type === "text" ? [block, { kind: "break" }] : [block];
    }
    // The connection broke in the middle: Claude Code writes the answer again from this part on.
    const { from_block_index: from } = fieldsOf(event.abandoned_blocks);
    if (typeof from === "number") return [{ kind: "undo", at: from }];
    const delta = fieldsOf(inner.delta);
    const text = inner.type === "content_block_delta" && delta.type === "text_delta" ? textOf(delta.text) : "";
    return text ? [{ kind: "text", text }] : [];
  }
  if (event.type === "assistant") {
    const content = fieldsOf(event.message).content;
    if (!Array.isArray(content)) return [];
    return content
      .map(fieldsOf)
      .filter((block) => block.type === "tool_use" && block.name === "WebSearch")
      .map((block): StreamEvent => ({ kind: "step", text: stepFor(block) }));
  }
  // What a web search found. Its first line only repeats what was searched for.
  if (event.type === "user") {
    const content = fieldsOf(event.message).content;
    const texts = (Array.isArray(content) ? content : []).map(fieldsOf).filter((block) => block.type === "tool_result" && block.is_error !== true).map((block) => textOf(block.content));
    return texts.filter((text) => text.startsWith("Web search results")).map((text): StreamEvent => ({ kind: "found", text: text.slice(text.indexOf("\n") + 1) }));
  }
  if (event.type === "result") {
    const text = textOf(event.result);
    if (event.is_error !== true) return [{ kind: "done", text }];
    const errors = Array.isArray(event.errors) ? event.errors.filter((item) => typeof item === "string") : [];
    return [{ kind: "error", text: text || errors.join("\n") || "Claude reported an error." }];
  }
  return [];
}

const reasons = (name: string): [RegExp, string][] => [
  [/wasn't found on PATH/i, `Ardia couldn't find ${name === "Claude" ? "Claude Code" : name} on this Mac. Settings shows how to add it.`],
  name === "Claude"
    ? [/run \/login|not logged in|login expired|oauth token|invalid api key|authentication_error|session expired/i, "Claude Code isn't signed in on this Mac. Settings shows how to sign in."]
    : [/authentication required|not logged in|unauthorized|\b401\b|sign in again|log ?in again|refresh token|invalid api key|session expired/i, `${name} isn't signed in on this Mac. You can sign in from Settings.`],
  [/session was started with|started (with|by) (a |an)?(different|another)/i, "This chat was started with another account. Start a new chat to go on."],
  [/prompt is too long|request too large|contextWindowExceeded|context window/i, `This chat got too long for ${name}. Start a new one and ask again.`],
  [/issue with the selected model|model.{0,40}(not found|not available|not supported)/i, "You can't use this model right now. Pick another one below and try again."],
  [/unknown option|argument .* is invalid/i, `${name === "Claude" ? "Claude Code" : name} on this Mac is too old for this. Update it, then try again.`],
  [/overloaded|API Error:? 5\d\d|internal server error/i, `${name} is too busy right now. Try again in a moment.`],
  [/unable to connect|connection (error|dropped|refused|failed)|httpConnectionFailed|fetch failed|timed out|ENOTFOUND|ECONN|EAI_AGAIN/i, `${name} couldn't be reached. Check your internet connection, then try again.`],
];

// These programs write their errors for a terminal. A used up plan keeps its own words, because they say when it is back.
export function inWords(text: string, name = "Claude"): string {
  if (/hit your .*limit|usage limit/i.test(text)) return text.replace(/\s*[·.]?\s+\/[a-z-]+ .*$/s, "").replace(/\s+[a-z]+(?:[A-Z][a-z]+)+$/, "").trim();
  const known = reasons(name).find(([sign]) => sign.test(text));
  return known ? known[1] : text.trim().slice(0, 400) || "Something went wrong.";
}

export function lostSession(text: string): boolean {
  return /no conversation found/i.test(text);
}

export const claudeLink = ({ session, model, effort, private: hidden, skills }: Wanted): Link => ({
  program: PROGRAM,
  args: claudeArgs({ session, model, effort, private: hidden, skills }),
  open: () => helloLine() + limitsLine(),
  hear: parseEvent,
  ask: messageLine,
  answer: answerLine,
  title: titleLine,
  room: roomLine,
  limits: limitsLine,
});

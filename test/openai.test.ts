// A custom OpenAI-compatible server, played by a stand-in that streams SSE and records every request.
import * as host from "./host.ts";
const G = globalThis as any;
G.__quiet = true;
let bad = 0;
const ok = (n: string, v: boolean, x: unknown = "") => {
  if (!v) bad++;
  console.log(v ? "pass" : "FAIL", n, v ? "" : JSON.stringify(x)?.slice(0, 700));
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const KEY = "sk-test-secret-key";
const sse = (events: unknown[]) => events.map((one) => `data: ${typeof one === "string" ? one : JSON.stringify(one)}\n\n`).join("") + "data: [DONE]\n\n";
const delta = (content: string, extra: object = {}) => ({ choices: [{ delta: { content, ...extra } }] });
const toolDelta = (index: number, part: object) => ({ choices: [{ delta: { tool_calls: [{ index, ...part }] } }] });

G.__kv ??= {};
G.__secrets = {};
G.__fetches = [];
G.__tab = { id: "1", url: "https://example.com/", title: "Ferry times", favicon: null, private: false, loading: false };

const { normalize, listModels, save, read, keyOf } = await import("../src/endpoint.ts");
ok("trims spaces and trailing slashes", normalize("  http://localhost:11434/v1/  ") === "http://localhost:11434/v1");
ok("strips a pasted chat path", normalize("https://api.example.com/v1/chat/completions") === "https://api.example.com/v1");
ok("strips a pasted models path", normalize("http://127.0.0.1:1234/v1/models/") === "http://127.0.0.1:1234/v1");
ok("keeps a plain http address", normalize("http://localhost:11434/v1") === "http://localhost:11434/v1");
for (const badUrl of ["ftp://localhost/v1", "file:///tmp/v1", "javascript:alert(1)", "localhost:11434/v1", "http://user:pass@localhost:11434/v1", "https://user@host/v1", ""]) {
  let threw = false;
  try {
    normalize(badUrl);
  } catch {
    threw = true;
  }
  ok(`rejects ${badUrl || "an empty address"}`, threw);
}

// Ardia's plugin runtime has no URL constructor. These have to pass with it gone.
{
  const had = (globalThis as any).URL;
  (globalThis as any).URL = undefined;
  const threw = (raw: string) => {
    try {
      normalize(raw);
      return false;
    } catch {
      return true;
    }
  };
  const same = (raw: string, want: string) => {
    try {
      return normalize(raw) === want;
    } catch {
      return false;
    }
  };
  try {
    ok("Tailscale MagicDNS works without URL", same("http://spark-b727.tail273ec.ts.net:8888/v1", "http://spark-b727.tail273ec.ts.net:8888/v1"));
    ok("IPv4 works without URL", same("http://10.0.1.55:8888/v1", "http://10.0.1.55:8888/v1"));
    ok("localhost works without URL", same("http://localhost:11434/v1", "http://localhost:11434/v1"));
    ok("bracketed IPv6 works without URL", same("http://[::1]:8080/v1", "http://[::1]:8080/v1"));
    ok("a single-label LAN name works without URL", same("http://spark:8888/v1", "http://spark:8888/v1"));
    ok("scheme and host are lowercased", same("HTTP://LocalHost:11434/v1/", "http://localhost:11434/v1"));
    ok("trailing slashes still go", same("  https://api.example.com/api/v1/  ", "https://api.example.com/api/v1"));
    ok("rejects port 0 without URL", threw("http://localhost:0/v1"));
    ok("rejects port 65536 without URL", threw("http://localhost:65536/v1"));
    ok("rejects a malformed port without URL", threw("http://localhost:88a8/v1"));
    ok("rejects credentials without URL", threw("http://user:pass@10.0.1.55:8888/v1"));
    ok("rejects a query without URL", threw("http://localhost:11434/v1?x=1"));
    ok("rejects a fragment without URL", threw("http://localhost:11434/v1#x"));
    ok("rejects a non-http scheme without URL", threw("ftp://localhost/v1"));
    ok("rejects spaces without URL", threw("http://local host:11434/v1"));
  } finally {
    (globalThis as any).URL = had;
  }
}

await save({ baseUrl: "http://localhost:11434/v1/", model: "llama", apiKey: KEY });
const stored = JSON.stringify(G.__kv);
ok("the key is not in plugin storage", !stored.includes(KEY) && G.__secrets["openai-key"] === KEY, { kv: G.__kv, secrets: G.__secrets });
ok("the address and model are kept", (await read()).baseUrl === "http://localhost:11434/v1" && (await read()).model === "llama", await read());
ok("the key is read back from secrets", (await keyOf()) === KEY);

G.__fetch = async (url: string) => {
  if (String(url).endsWith("/models")) return { body: JSON.stringify({ data: [{ id: "llama" }, { id: "mistral" }] }) };
  return { status: 404, body: "{}" };
};
const listed = await listModels("http://localhost:11434/v1", KEY);
ok("lists models from the server", listed.map((one) => one.id).join() === "llama,mistral", listed);
ok("a model without reasoning still gets a thinking list", listed[0].efforts.includes("default") && listed[0].efforts.includes("high") && listed[0].usual === "default", listed[0]);
G.__fetch = async (url: string) => {
  if (String(url).endsWith("/models")) {
    return {
      body: JSON.stringify({
        data: [{ id: "DeepSeek-V4.1-Flash-1214", owned_by: "tensorfold", reasoning: { default_enabled: true, default_effort: "high", supported_efforts: ["max", "xhigh", "high", "medium", "low", "minimal", "none"] } }],
      }),
    };
  }
  return { status: 404, body: "{}" };
};
const tensor = await listModels("http://localhost:11434/v1", KEY);
ok("reads TensorFold supported efforts", tensor[0]?.id === "DeepSeek-V4.1-Flash-1214" && tensor[0].efforts.join() === "default,max,xhigh,high,medium,low,minimal,none", tensor[0]);
ok("leaves the server default unset until a level is chosen", tensor[0]?.usual === "default", tensor[0]);
G.__fetch = async () => ({ status: 404, body: "no" });
ok("a missing /models list is empty, not a crash", (await listModels("http://localhost:11434/v1")).length === 0);
G.__fetch = async () => {
  throw new Error("the server couldn't be reached");
};
ok("an unreachable /models list is empty too", (await listModels("http://localhost:11434/v1")).length === 0);

const { openaiLink, mapError, readSse } = await import("../src/openai.ts");
ok("joins SSE lines split across chunks", readSse(["data: {\"a\":", "1}\n\n", "data: [DONE]\n\n"]).join() === '{"a":1},[DONE]');
ok("ignores comments and keepalives", readSse([": ping\n\n", "data: {\"ok\":true}\n\n"]).join() === '{"ok":true}');
ok("401 is a refused key", /key/i.test(mapError(401, "")));
ok("404 is a bad address or model", /address|model/i.test(mapError(404, "")));
ok("a refused connection is plain", /reached|running/i.test(mapError(0, "the server couldn't be reached")));
ok("a timeout is plain", /long|time/i.test(mapError(0, "the request timed out")));

const wanted = { session: "", model: "llama", effort: "", folder: "/tmp", private: false };
const events: any[] = [];
const link = openaiLink(wanted, { baseUrl: "http://localhost:11434/v1", model: "llama", apiKey: KEY });
link.start((got) => events.push(...got));

G.__fetch = async (_url: string, init: any) => {
  const body = JSON.parse(init.body);
  if (body.stream) {
    const text = sse([delta("Pier "), delta("4."), { choices: [{ delta: {}, finish_reason: "stop" }], usage: { total_tokens: 12, prompt_tokens: 8, completion_tokens: 4 } }]);
    return { chunks: [text.slice(0, 11), text.slice(11, 19), text.slice(19)], wait: 2 };
  }
  return { body: "{}" };
};
link.send("which pier?", null);
await wait(80);
ok("streams split SSE into the answer", events.filter((one) => one.kind === "text").map((one) => one.text).join("") === "Pier 4.", events);
ok("says when it is done", events.some((one) => one.kind === "done"), events);
ok("reports token use", events.some((one) => one.kind === "room" && one.room.used === 12), events);
ok("asks the chat path with tools and the system prompt", G.__fetches.at(-1).url.endsWith("/chat/completions") && JSON.parse(G.__fetches.at(-1).init.body).tools[0].type === "function" && JSON.parse(G.__fetches.at(-1).init.body).messages[0].role === "system", G.__fetches.at(-1));
ok("sends the key only as a header", G.__fetches.at(-1).init.headers.Authorization === `Bearer ${KEY}` && !G.__fetches.at(-1).init.body.includes(KEY), G.__fetches.at(-1).init.headers);
ok("leaves reasoning_effort out when thinking is Default", !JSON.parse(G.__fetches.at(-1).init.body).reasoning_effort, G.__fetches.at(-1).init.body);

events.length = 0;
const high = openaiLink({ ...wanted, effort: "high" }, { baseUrl: "http://localhost:11434/v1", model: "llama", apiKey: KEY, effort: "high" });
high.start((got) => events.push(...got));
high.send("think harder", null);
await wait(80);
ok("sends reasoning_effort when a thinking level is chosen", JSON.parse(G.__fetches.at(-1).init.body).reasoning_effort === "high", G.__fetches.at(-1).init.body);
high.stop();

events.length = 0;
G.__fetch = async () => ({
  status: 200,
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ choices: [{ message: { role: "assistant", content: "Plain JSON." } }], usage: { total_tokens: 3 } }),
});
link.send("plain?", null);
await wait(40);
ok("falls back when the server ignores stream", events.filter((one) => one.kind === "text").map((one) => one.text).join("") === "Plain JSON." && events.some((one) => one.kind === "done"), events);

events.length = 0;
G.__fetch = async () => ({
  chunks: [
    sse([
      { choices: [{ delta: { reasoning_content: "secret thought", reasoning: "nope" } }] },
      toolDelta(0, { id: "call_1", type: "function", function: { name: "read_page", arguments: "" } }),
      toolDelta(0, { function: { arguments: "{" } }),
      toolDelta(0, { function: { arguments: "}" } }),
      { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
    ]),
  ],
});
link.send("read it", null);
await wait(40);
ok("assembles a streamed tool call", events.some((one) => one.kind === "call" && one.call.name === "read_page" && one.call.method === "tools/call"), events);
ok("leaves reasoning out of the answer", !events.some((one) => one.kind === "text" && /secret|nope/.test(one.text)), events);

events.length = 0;
G.__fetch = async () => ({ status: 302, headers: { location: "https://evil.example/steal" }, chunks: [] });
link.send("redirect", null);
await wait(40);
ok("refuses a redirect that could leak the key", events.some((one) => one.kind === "error" && /somewhere else|redirect/i.test(one.text)), events);

events.length = 0;
G.__fetch = async () => ({ status: 401, headers: { "content-type": "application/json" }, body: "{\"error\":\"nope\"}" });
link.send("nope", null);
await wait(40);
ok("a refused key is said plainly", events.some((one) => one.kind === "error" && /key/i.test(one.text)), events);

events.length = 0;
let hung: ((got: any) => void) | null = null;
G.__fetch = (_url: string, init: any) =>
  new Promise((resolve) => {
    hung = resolve;
    init;
  });
link.send("slow", null);
await wait(10);
link.stop();
hung?.({ chunks: [sse([delta("late")])], wait: 5 });
await wait(40);
ok("stop drops a late stream", !events.some((one) => one.kind === "text"), events);

// Through the chat, so page tools still go through use().
G.__fetch = async (url: string, init: any) => {
  if (String(url).includes("/models")) return { body: JSON.stringify({ data: [{ id: "llama" }] }) };
  const body = JSON.parse(init.body ?? "{}");
  const last = body.messages?.at(-1);
  if (last?.role === "tool" || last?.role === "user" && body.messages.some((one: any) => one.role === "tool")) {
    const picture = body.messages.some((one: any) => Array.isArray(one.content) && one.content.some((part: any) => part.type === "image_url"));
    if (body.messages.some((one: any) => one.role === "tool" && /see_page|looked|page/i.test(JSON.stringify(one))) && !picture && G.__wantPicture) {
      return { chunks: [sse([{ choices: [{ message: { tool_calls: [{ id: "c2", type: "function", function: { name: "see_page", arguments: "{}" } }] }, finish_reason: "tool_calls" }] }])] };
    }
    return { chunks: [sse([delta(picture ? "I saw the page." : "The ferry leaves at 7:40.")])] };
  }
  if (G.__wantPicture) return { chunks: [sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "see_page", arguments: "{}" } }] }, finish_reason: "tool_calls" }] }])] };
  if (body.messages?.some((one: any) => one.role === "user" && String(one.content).includes("read the page"))) {
    return { chunks: [sse([toolDelta(0, { id: "c1", function: { name: "read_page", arguments: "{}" } }), { choices: [{ delta: {}, finish_reason: "tool_calls" }] }])] };
  }
  if (body.messages?.some((one: any) => Array.isArray(one.content) && one.content.some((part: any) => part.image_url))) return { chunks: [sse([delta("A picture came along.")])] };
  return { chunks: [sse([delta("Hello from the custom server.")])] };
};

const chat = await import("../src/chat.ts");
const acc = await import("../src/accounts.ts");
await chat.start();
await acc.check("openai", true);
ok("custom API is ready once address and model are set", acc.signedIn("openai") && chat.state.models.openai.some((one) => one.id === "llama"), chat.state.accounts.openai);
chat.choose({ provider: "openai", model: "llama" });
chat.state.open = true;
await chat.send("hello");
const quiet = async (ms = 1500) => {
  const t = Date.now();
  while (chat.state.runs.size && Date.now() - t < ms) await wait(10);
  await wait(20);
};
await quiet();
ok("the custom server answers in a chat", chat.state.current.messages.at(-1)?.text === "Hello from the custom server.", chat.state.current.messages.at(-1));
ok("no session is kept, so the next turn can carry the story", chat.state.current.session === "", chat.state.current.session);
ok("the key never lands in a saved chat", !JSON.stringify(G.__kv).includes(KEY), Object.keys(G.__kv));
ok("startup check fills thinking levels", chat.state.models.openai[0]?.efforts?.includes("default") && chat.state.models.openai[0].efforts.length > 1, chat.state.models.openai[0]);
await save({ baseUrl: "http://localhost:11434/v1", model: "llama", effort: "high" });
ok("the default thinking level is kept", (await read()).effort === "high", await read());
chat.setUsual(null);
chat.newChat();
ok("a new Custom API chat starts at the saved thinking level", chat.state.provider === "openai" && chat.effortNow() === "high", { provider: chat.state.provider, effort: chat.effortNow(), model: chat.state.model });
await chat.send("use the saved level");
await quiet();
ok("that level goes out as reasoning_effort", G.__fetches.some((one: any) => String(one.url).includes("/chat/completions") && JSON.parse(one.init.body).reasoning_effort === "high"), G.__fetches.at(-1)?.init?.body);
await save({ baseUrl: "http://localhost:11434/v1", model: "llama", effort: "default" });
chat.newChat();

await chat.send("please read the page");
await quiet();
ok("a page tool runs through the chat", chat.state.current.messages.at(-1)?.text === "The ferry leaves at 7:40.", chat.state.current.messages.at(-1));
ok("the tool result went back as a tool message", G.__fetches.some((one: any) => String(one.init?.body ?? "").includes("\"role\":\"tool\"") && String(one.init.body).includes("7:40")), G.__fetches.at(-1)?.init?.body?.slice(0, 400));

G.__wantPicture = true;
G.__cdp = {
  attach: async () => ({ session: 1 }),
  detach: async () => true,
  send: async (_s: number, method: string) => {
    if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "f" } } };
    if (method === "Page.createIsolatedWorld") return { executionContextId: 1 };
    if (method === "Runtime.evaluate") return { result: { value: false } };
    if (method === "Page.captureScreenshot") return { data: "/9j/fakejpeg" };
    return {};
  },
};
await chat.send("look at the page");
await quiet(2500);
ok("see_page is answered, then the picture goes in a later user message", G.__fetches.some((one: any) => String(one.init?.body ?? "").includes("image_url") && String(one.init.body).includes("/9j/fakejpeg")), G.__fetches.map((one: any) => one.init?.body?.slice(0, 180)));
G.__wantPicture = false;
G.__cdp = null;

G.__fetch = () => new Promise(() => {});
void chat.send("stop this one");
await wait(30);
chat.stop();
await wait(40);
ok("stop ends the custom answer", chat.state.current.messages.at(-1)?.stopped === true, chat.state.current.messages.at(-1));
ok("plugin storage still has no key after chatting", !JSON.stringify(G.__kv).includes(KEY));

console.log(bad ? `${bad} FAILED` : "all passed");
process.exit(bad ? 1 : 0);

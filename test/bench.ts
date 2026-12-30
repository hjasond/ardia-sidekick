import { readFileSync } from "node:fs";

const G = globalThis as any;
G.__quiet = true;
G.__fastexit = true;
G.requestAnimationFrame = () => 0;

// Boot the real Ardia UI runtime so JSX elements and flattening match production.
const native = new Proxy({}, { get: () => () => 0 });
G.__ardiaNative = native;
const rtSrc = readFileSync(process.env.RT!, "utf8")
  .replace("__MAX_NODES__", "50000")
  .replace("__FLUENT__", "[]")
  .replace(/const G = globalThis;/, "const G = arguments[0]; ");
const rtGlobal: any = { __ardiaNative: native };
new Function("globalThis", "__ardiaNative", rtSrc)(rtGlobal, native);
G.__ui = rtGlobal.__ardiaUi;

const KIND: Record<string, number> = { div: 0, text: 1, svg: 2, img: 3, widget: 4, slot: 5 };
let gen = 0;

function flattenTree(root: any): { nodes: number; bytes: number } {
  const out: any[] = [];
  const handlers: any[] = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== "object" || !("$k" in node)) {
      out.push([1, null, String(node), null, 0, null, null]);
      continue;
    }
    let h: Record<string, number> | null = null;
    if (node.$h) {
      h = {};
      for (const name of Object.keys(node.$h)) {
        h[name] = handlers.length;
        handlers.push(node.$h[name]);
      }
    }
    const children = node.$c;
    out.push([KIND[node.$k] ?? 0, node.$s || null, node.$x, h, children.length, node.$p, node.$kv]);
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
  }
  const json = JSON.stringify({ g: ++gen, n: out });
  return { nodes: out.length, bytes: Buffer.byteLength(json, "utf8") };
}

let panelDirty = false;
const panelCx = {
  notify() {
    panelDirty = true;
  },
  useState: (v: any) => [v, () => {}],
  useRef: (v: any) => ({ current: v }),
} as any;
const noopCx = {
  notify() {},
  useState: (v: any) => [v, () => {}],
  useRef: (v: any) => ({ current: v }),
} as any;

const realSetTimeout = globalThis.setTimeout;
const wait = (ms: number) => new Promise<void>((r) => realSetTimeout(r, ms));

function stats(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
  const worst = sorted[sorted.length - 1];
  return { median, p95, worst };
}

function measure(fn: () => void, runs: number, warmup = 5) {
  for (let i = 0; i < warmup; i++) fn();
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  return stats(times);
}

function measureRender(renderFn: () => any, runs: number, warmup = 5) {
  for (let i = 0; i < warmup; i++) flattenTree(renderFn());
  const totals: number[] = [];
  const builds: number[] = [];
  const flattens: number[] = [];
  let sample = { nodes: 0, bytes: 0 };
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    const tree = renderFn();
    const t1 = performance.now();
    sample = flattenTree(tree);
    const t2 = performance.now();
    builds.push(t1 - t0);
    flattens.push(t2 - t1);
    totals.push(t2 - t0);
  }
  return { total: stats(totals), build: stats(builds), flatten: stats(flattens), sample };
}

// Prepare realistic seed data BEFORE importing host/chat/main so host.ts binds the same kv.
const now = Date.now();
const para =
  '- **The setup:** the title is "After a lifetime of swearing I\'d never buy one", so you expect a *rant* and get the `opposite` of it here.\n\nPlain words follow in a normal paragraph that carries on for a line or two before it stops.\n\n';

function makeChat(id: string, turns: number, reps: number, updatedAt = now): any {
  const messages: any[] = [];
  for (let i = 0; i < turns; i++) {
    messages.push(
      {
        role: "user",
        text: `question ${i} about the page and details`,
        at: updatedAt - (turns - i) * 1000,
        page: { url: "https://example.com/", title: "Ferry times", favicon: null },
      },
      {
        role: "assistant",
        text: para.repeat(reps),
        at: updatedAt - (turns - i) * 1000 + 100,
        endedAt: updatedAt - (turns - i) * 1000 + 500,
        steps: ["Read the page"],
      },
    );
  }
  return {
    id,
    title: `Chat ${id} about Ferry times and Naoshima`,
    session: "11111111-2222-3333-4444-555555555555",
    updatedAt,
    messages,
  };
}

// Matches draw.test.ts's 30-turn chat shape
function makeDrawChat(id: string, turns = 30, updatedAt = now): any {
  const messages: any[] = [];
  for (let i = 0; i < turns; i++) {
    messages.push(
      { role: "user", text: "question " + i, at: updatedAt, page: null },
      { role: "assistant", text: para.repeat(6), at: updatedAt, endedAt: updatedAt, steps: [] },
    );
  }
  return { id, title: "t", session: "", updatedAt, messages };
}

// 100 chats totaling ~2.7 MB, with chat-0 ~38 KB
const hundredChats = Array.from({ length: 100 }, (_, i) =>
  makeChat(`chat-${i}`, i === 0 ? 23 : 17, 6, now - i * 3_600_000),
);
const totalSeedBytes = Buffer.byteLength(JSON.stringify(hundredChats), "utf8");
const chat0Bytes = Buffer.byteLength(JSON.stringify(hundredChats[0]), "utf8");

// 200 open tabs (including 4 chat tabs)
const twoHundredTabs = Array.from({ length: 200 }, (_, i) => ({
  id: `tab-${i}`,
  url: i === 0 ? "https://example.com/" : i < 5 ? "ardia://plugin/ardia-sidekick/chat" : `https://site${i}.example/article/${i}`,
  title: i < 5 && i > 0 ? "Chat" : `Article ${i} on Site ${i} — Guide`,
  favicon: null,
  private: false,
  loading: false,
  active: i === 0,
  windowId: "w1",
  lastActiveAt: now - i * 1000,
}));

Object.assign((G.__kv ??= {}), {
  open: "true",
  chats: JSON.stringify(hundredChats),
});
G.__tab = twoHundredTabs[0];
G.__more = twoHundredTabs;
G.__gone = ["1", "2", "3"];
G.__told = {
  "profiles.list": [{ id: "default", color: "plum", theme: null, default: true }],
  "settings.get": { addressBar: "toolbar", tabLayout: "sidebar", interfaceStyle: "glass", glassTintWithTheme: false, glassTintAmount: 0 },
};

let lastPid = 0;
let onHelperWrite: ((id: number, data: string) => void) | null = null;
G.__fake = {
  ids: new Set(),
  start(id: number) {
    this.ids.add(id);
    lastPid = id;
  },
  kill(id: number) {
    this.ids.delete(id);
  },
  write(id: number, data: string) {
    onHelperWrite?.(id, data);
  },
};

const host = await import("./bench-host.ts");
const { benchMetrics, resetBenchMetrics } = host;

function totalHostCalls(): number {
  return Object.values(benchMetrics.calls).reduce((a, b) => a + b, 0);
}

function summarizeCalls(): string {
  const entries = Object.entries(benchMetrics.calls)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  return entries.map(([k, v]) => `${k}=${v}`).join(", ") || "none";
}

// Measure startup load time & host calls
resetBenchMetrics();
const bootStart = performance.now();
const chat = await import("../src/chat.ts");
const { state } = chat;
await import("../src/main.ts");
while (!state.loaded) await wait(2);
const bootMs = performance.now() - bootStart;
await wait(60);
const bootCalls = totalHostCalls();
const bootBytes = benchMetrics.bytesWritten;
const bootCallsDetail = summarizeCalls();

const { default: Panel } = await import("../src/panel.tsx");
const { default: Full } = await import("../src/full.tsx");
const { default: Ears } = await import("../src/ears.tsx");
const { hearKey } = await import("../src/typing.tsx");
const { mention } = await import("../src/mention.ts");
const { ruled, RULER } = await import("../src/size/scale.ts");
const { blocks } = await import("../src/markdown.ts");
const { pressOn, reach, unselect } = await import("../src/select.ts");

type Row = {
  name: string;
  medianMs: number;
  p95Ms: number;
  detail: string;
  hostCalls: number;
  bytesWritten: number;
  callsDetail: string;
};
const results: Row[] = [];

results.push({
  name: "startup: load 100 chats (~2.7 MB) + 200 tabs",
  medianMs: bootMs,
  p95Ms: bootMs,
  detail: `loaded=${state.chats.length} chats (${(totalSeedBytes / 1024 / 1024).toFixed(2)} MB)`,
  hostCalls: bootCalls,
  bytesWritten: bootBytes,
  callsDetail: bootCallsDetail,
});

// 1. Redraw with nothing new (Panel, 30 turns, 100%)
const longChat = makeDrawChat("bench-long", 30, now);
state.current = longChat;
state.menu = null;
state.settings = false;
state.keys = false;
state.draft = "";
state.here = true;
state.open = true;

resetBenchMetrics();
const r1 = measureRender(() => Panel({}, noopCx), 50, 5);
results.push({
  name: "redraw: nothing new (Panel, 30 turns, 100%)",
  medianMs: r1.total.median,
  p95Ms: r1.total.p95,
  detail: `build=${r1.build.median.toFixed(2)}ms flatten=${r1.flatten.median.toFixed(2)}ms | ${r1.sample.nodes} nodes, ${(r1.sample.bytes / 1024).toFixed(1)} KB`,
  hostCalls: Math.round(totalHostCalls() / 55),
  bytesWritten: 0,
  callsDetail: summarizeCalls(),
});

// 1b. Redraw at 125% Interface size
ruled(RULER * 1.25, () => {});
resetBenchMetrics();
const r1b = measureRender(() => Panel({}, noopCx), 50, 5);
results.push({
  name: "redraw: nothing new (Panel, 30 turns, 125%)",
  medianMs: r1b.total.median,
  p95Ms: r1b.total.p95,
  detail: `build=${r1b.build.median.toFixed(2)}ms flatten=${r1b.flatten.median.toFixed(2)}ms | ${r1b.sample.nodes} nodes`,
  hostCalls: Math.round(totalHostCalls() / 55),
  bytesWritten: 0,
  callsDetail: summarizeCalls(),
});
ruled(RULER * 1.0, () => {});

// 2. Redraw while an answer streams (0 -> 12 KB, 40 chars per chunk)
const streamChat = makeDrawChat("bench-stream", 30, now);
const lastMsg = streamChat.messages.at(-1);
lastMsg.endedAt = undefined;
lastMsg.text = "";
state.current = streamChat;
state.runs.set(streamChat.id, {} as any);
const fullAnswer = para.repeat(52); // ~12 KB
const streamTimes: number[] = [];
const streamBuilds: number[] = [];
const streamFlattens: number[] = [];
let endStats = { nodes: 0, bytes: 0 };

lastMsg.text = fullAnswer.slice(0, 40);
flattenTree(Panel({}, noopCx));
lastMsg.text = "";

resetBenchMetrics();
let steps = 0;
// Ardia draws a growing answer 30 times a second at most. Without that time in between, every word would still be fading in at the end.
const clockNow = performance.now.bind(performance);
let passed = 0;
performance.now = () => clockNow() + passed;
for (let at = 40; at <= fullAnswer.length; at += 40) {
  passed += 33;
  lastMsg.text = fullAnswer.slice(0, at);
  const t0 = performance.now();
  const tree = Panel({}, noopCx);
  const t1 = performance.now();
  const res = flattenTree(tree);
  const t2 = performance.now();
  streamBuilds.push(t1 - t0);
  streamFlattens.push(t2 - t1);
  streamTimes.push(t2 - t0);
  steps++;
  if (at + 40 > fullAnswer.length) endStats = res;
}
const r2 = stats(streamTimes);
const r2b_ = stats(streamBuilds);
const r2f_ = stats(streamFlattens);
const r2end = measure(() => {
  lastMsg.text = fullAnswer.slice(0, fullAnswer.length - 1);
  flattenTree(Panel({}, noopCx));
  lastMsg.text = fullAnswer;
  flattenTree(Panel({}, noopCx));
}, 25, 3);
results.push({
  name: "redraw: streaming answer (0->12 KB, Panel)",
  medianMs: r2.median,
  p95Ms: r2.p95,
  detail: `build=${r2b_.median.toFixed(2)}ms flatten=${r2f_.median.toFixed(2)}ms | end=${(r2end.median / 2).toFixed(2)}ms (${endStats.nodes} nodes, ${(endStats.bytes / 1024).toFixed(1)} KB)`,
  hostCalls: Math.round(totalHostCalls() / steps),
  bytesWritten: 0,
  callsDetail: summarizeCalls(),
});
state.runs.delete(streamChat.id);
lastMsg.endedAt = now;

// 2b. Full page redraw while streaming + 1500-char draft + 200 tabs + beside tabs
const fullChat = makeDrawChat("bench-full", 30, now);
fullChat.beside = ["tab-10", "tab-11", "tab-12", "tab-13"];
const fullLast = fullChat.messages.at(-1);
fullLast.endedAt = undefined;
fullLast.text = fullAnswer.slice(0, 6000);
state.current = fullChat;
state.tab = twoHundredTabs[1];
state.runs.set(fullChat.id, {} as any);
state.keys = true;
state.draft = "word ".repeat(300);

resetBenchMetrics();
const r2b = measureRender(() => {
  fullLast.text = fullAnswer.slice(0, 6000 + (gen % 40));
  return Full({}, noopCx);
}, 40, 5);
results.push({
  name: "redraw: Full page streaming + 1500-char draft + 200 tabs",
  medianMs: r2b.total.median,
  p95Ms: r2b.total.p95,
  detail: `build=${r2b.build.median.toFixed(2)}ms flatten=${r2b.flatten.median.toFixed(2)}ms | ${r2b.sample.nodes} nodes, ${(r2b.sample.bytes / 1024).toFixed(1)} KB`,
  hostCalls: Math.round(totalHostCalls() / 45),
  bytesWritten: 0,
  callsDetail: summarizeCalls(),
});
state.runs.delete(fullChat.id);
fullLast.endedAt = now;
state.tab = twoHundredTabs[0];
state.draft = "";
state.keys = false;

// 3. Chat list open with 100 chats (Panel)
state.current = state.chats[0];
state.menu = "history";
resetBenchMetrics();
const r3 = measureRender(() => Panel({}, noopCx), 50, 5);
results.push({
  name: "chat list open: 100 chats (Panel)",
  medianMs: r3.total.median,
  p95Ms: r3.total.p95,
  detail: `build=${r3.build.median.toFixed(2)}ms flatten=${r3.flatten.median.toFixed(2)}ms | ${r3.sample.nodes} nodes, ${(r3.sample.bytes / 1024).toFixed(1)} KB`,
  hostCalls: Math.round(totalHostCalls() / 55),
  bytesWritten: 0,
  callsDetail: summarizeCalls(),
});
state.menu = null;

// 3b. Tabs menu open with 200 open tabs (Panel)
state.menu = "tabs";
resetBenchMetrics();
const r3b = measureRender(() => Panel({}, noopCx), 50, 5);
results.push({
  name: "tabs menu open: 200 open tabs (Panel)",
  medianMs: r3b.total.median,
  p95Ms: r3b.total.p95,
  detail: `build=${r3b.build.median.toFixed(2)}ms flatten=${r3b.flatten.median.toFixed(2)}ms | ${r3b.sample.nodes} nodes`,
  hostCalls: Math.round(totalHostCalls() / 55),
  bytesWritten: 0,
  callsDetail: summarizeCalls(),
});
state.menu = null;

// 4. Typing one letter in a 1,500-letter draft (hearKey -> dirty -> Panel flatten)
state.current = longChat;
state.keys = true;
state.menu = null;
state.settings = false;
const baseDraft = "word ".repeat(300);
state.draft = baseDraft;
state.line = { text: baseDraft, caret: baseDraft.length, anchor: baseDraft.length };
state.full.clear();
flattenTree(Panel({}, panelCx));
const letterKey = (ch: string) => ({
  key: ch,
  keyChar: ch,
  held: false,
  modifiers: { shift: false, control: false, alt: false, platform: false },
});
const bsKey = {
  key: "backspace",
  keyChar: null,
  held: false,
  modifiers: { shift: false, control: false, alt: false, platform: false },
};

let keyRenders = 0;
resetBenchMetrics();
const r4 = measure(() => {
  panelDirty = false;
  hearKey(letterKey("a"));
  if (panelDirty) {
    keyRenders++;
    flattenTree(Panel({}, panelCx));
  }
  panelDirty = false;
  hearKey(bsKey);
  if (panelDirty) {
    keyRenders++;
    flattenTree(Panel({}, panelCx));
  }
}, 30, 3);
results.push({
  name: "typing 1 letter in 1,500-char draft (hearKey + Panel)",
  medianMs: r4.median / 2,
  p95Ms: r4.p95 / 2,
  detail: `draft=${baseDraft.length} chars, renders=${keyRenders}/66`,
  hostCalls: Math.round(totalHostCalls() / 66),
  bytesWritten: 0,
  callsDetail: summarizeCalls(),
});
state.draft = "";
state.keys = false;
state.redraw = null;

// 5. Real chat.save() when 1 chat (~38 KB) changed out of 100 chats (~2.7 MB)
async function flushSave(): Promise<{ ms: number; bytes: number; calls: number; callsDetail: string }> {
  resetBenchMetrics();
  let captured: (() => void) | null = null;
  (globalThis as any).setTimeout = (fn: () => void, ms?: number) => {
    if (ms === 250) {
      captured = fn;
      return 999999;
    }
    return realSetTimeout(fn, ms);
  };
  chat.save();
  await Promise.resolve();
  (globalThis as any).setTimeout = realSetTimeout;
  let ms = 0;
  if (captured) {
    const t0 = performance.now();
    (captured as () => void)();
    // Writes wait for each other, so it is over when nothing new was asked for a while.
    for (let calls = -1, quiet = 0; quiet < 5; ) {
      await new Promise((go) => setImmediate(go));
      if (totalHostCalls() === calls) quiet++;
      else {
        calls = totalHostCalls();
        quiet = 0;
        ms = performance.now() - t0;
      }
    }
  }
  return { ms, bytes: benchMetrics.bytesWritten, calls: totalHostCalls(), callsDetail: summarizeCalls() };
}

// Once before: this moves all chats over from where 1.3.0 kept them
state.chats[0].title = "Migrated title";
state.chats[0].updatedAt = Date.now();
await flushSave();

const saveTimes: number[] = [];
let saveLast = { ms: 0, bytes: 0, calls: 0, callsDetail: "" };
for (let i = 0; i < 15; i++) {
  state.chats[0].title = `Updated title ${i}`;
  state.chats[0].updatedAt = Date.now();
  saveLast = await flushSave();
  saveTimes.push(saveLast.ms);
}
const r5 = stats(saveTimes);
results.push({
  name: "save: 1 chat changed (38 KB of 100 chats, 2.7 MB)",
  medianMs: r5.median,
  p95Ms: r5.p95,
  detail: `seed=${(totalSeedBytes / 1024 / 1024).toFixed(2)} MB (chat0=${(chat0Bytes / 1024).toFixed(1)} KB), wrote ${(saveLast.bytes / 1024).toFixed(1)} KB`,
  hostCalls: saveLast.calls,
  bytesWritten: saveLast.bytes,
  callsDetail: saveLast.callsDetail,
});

// 5b. save() when nothing in normal chats changed (e.g., private chat or idle 10s tick)
const noopSave = await flushSave();
results.push({
  name: "save: nothing changed (idle tick / private chat)",
  medianMs: noopSave.ms,
  p95Ms: noopSave.ms,
  detail: `wrote ${(noopSave.bytes / 1024).toFixed(1)} KB`,
  hostCalls: noopSave.calls,
  bytesWritten: noopSave.bytes,
  callsDetail: noopSave.callsDetail,
});

// 6. @ mention lookup with 200 tabs open
state.menu = null;
state.draft = "compare @art";
state.line = { text: state.draft, caret: state.draft.length, anchor: state.draft.length };
resetBenchMetrics();
const r6 = measure(() => {
  mention();
}, 100, 10);
results.push({
  name: "@ mention lookup (200 open tabs)",
  medianMs: r6.median,
  p95Ms: r6.p95,
  detail: `${mention()?.tabs.length ?? 0} matches`,
  hostCalls: Math.round(totalHostCalls() / 110),
  bytesWritten: 0,
  callsDetail: summarizeCalls(),
});
state.draft = "";

// 7. Tab switching with 200 tabs open (chat tabs + nameTabs)
resetBenchMetrics();
const r7b = measure(() => {
  const next = twoHundredTabs[1 + (gen++ % 4)];
  G.__tab = next;
  host.activeChanged.emit(next);
}, 40, 4);
await wait(40);
results.push({
  name: "tab switch: chat tabs + nameTabs (200 open tabs)",
  medianMs: r7b.median,
  p95Ms: r7b.p95,
  detail: `44 switches, spawns=${JSON.stringify(benchMetrics.spawnsByCmd)}`,
  hostCalls: Math.round(totalHostCalls() / 44),
  bytesWritten: benchMetrics.bytesWritten,
  callsDetail: summarizeCalls(),
});
G.__tab = twoHundredTabs[0];
host.activeChanged.emit(twoHundredTabs[0]);
await wait(40);

// 8. Markdown parsing of 12 KB answer
resetBenchMetrics();
const r8 = measure(() => {
  blocks(fullAnswer);
}, 40, 5);
results.push({
  name: "markdown blocks() on 12 KB answer",
  medianMs: r8.median,
  p95Ms: r8.p95,
  detail: `${blocks(fullAnswer).length} blocks`,
  hostCalls: totalHostCalls(),
  bytesWritten: 0,
  callsDetail: summarizeCalls(),
});

// 9. Text selection drag + redraw (Panel, 30 turns)
state.current = longChat;
state.menu = null;
const targetMsg = longChat.messages.at(-1);
state.redraw = () => {};
resetBenchMetrics();
const r9 = measure(() => {
  unselect();
  pressOn(targetMsg, 2, { clickCount: 1, modifiers: { shift: false } } as any);
  reach(targetMsg, 15);
  flattenTree(Panel({}, noopCx));
}, 30, 3);
unselect();
results.push({
  name: "text selection drag + redraw (Panel, 30 turns)",
  medianMs: r9.median,
  p95Ms: r9.p95,
  detail: `awake 1 msg`,
  hostCalls: Math.round(totalHostCalls() / 33),
  bytesWritten: 0,
  callsDetail: summarizeCalls(),
});

// 10. A selection over several answers, in a long chat full of steps and words among them
{
  const now = Date.now();
  const said = "The ferry to Naoshima leaves at 7:40 from pier 2 and costs 900 yen. ";
  const messages = Array.from({ length: 100 }, (_, turn) => [
    { role: "user", text: `question ${turn}`, at: now },
    { role: "assistant", text: said.repeat(3), at: now, endedAt: now, steps: Array.from({ length: 12 }, (_, step) => (step % 2 ? `Searched for ferry ${step}` : { text: said + step })) },
  ]).flat();
  Object.assign(state, { current: { ...chat.blank(false), messages }, opened: Object.fromEntries(messages.map((_, at) => [at, true])) });
  resetBenchMetrics();
  pressOn(messages.at(-9)!, 0, { clickCount: 1, modifiers: { shift: false } } as any);
  reach(messages.at(-1)!, 5);
  const r10 = measure(() => flattenTree(Panel({}, noopCx)), 60, 10);
  unselect();
  state.opened = {};
  results.push({
    name: "redraw: selection over 5 answers full of steps (Panel, 100 turns)",
    medianMs: r10.median,
    p95Ms: r10.p95,
    detail: `${messages.length} messages, 12 steps each`,
    hostCalls: Math.round(totalHostCalls() / 70),
    bytesWritten: 0,
    callsDetail: summarizeCalls(),
  });
}

// 11. Real multi-step tool run: 5 ardia hover calls on same tab -> measure tabs.hold spawns
{
  state.tab = twoHundredTabs[0];
  state.open = true;
  chat.newChat();
  const say = (event: object) => host.output.emit({ id: lastPid, stream: "stdout", data: `${JSON.stringify(event)}\n` });
  const sendTool = (name: string, input: any) =>
    new Promise<any>((done) => {
      const reqId = `bench-${Math.random()}`;
      onHelperWrite = (_pid, data) => {
        for (const line of data.split("\n").filter(Boolean)) {
          const msg = JSON.parse(line);
          if (msg.type === "control_response" && msg.response?.request_id === reqId) {
            onHelperWrite = null;
            done(msg.response.response?.mcp_response?.result ?? msg.response);
          }
        }
      };
      say({
        type: "control_request",
        request_id: reqId,
        request: {
          subtype: "mcp_message",
          server_name: "page",
          message: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: input } },
        },
      });
    });

  void chat.send("hover 5 things on this page");
  await wait(80);
  resetBenchMetrics();
  for (let i = 0; i < 5; i++) {
    await sendTool("ardia", { command: "hover", args: [`#btn-${i}`] });
  }
  await wait(40);
  const spawnsSnapshot = { ...benchMetrics.spawnsByCmd };
  const callsSummary = summarizeCalls();
  const totalCalls = totalHostCalls();
  chat.stop();
  await wait(40);
  results.push({
    name: "tabs.hold: 5 move tools on same tab (real chat.ts)",
    medianMs: 0,
    p95Ms: 0,
    detail: `spawns=${JSON.stringify(spawnsSnapshot)}`,
    hostCalls: totalCalls,
    bytesWritten: benchMetrics.bytesWritten,
    callsDetail: callsSummary,
  });
}

// Print formatted table
console.log("\n=== Sidekick Benchmark Baseline (" + (process.execArgv.includes("--jitless") ? "node --jitless" : "node JIT") + ") ===\n");
for (const r of results) {
  console.log(
    `${r.name}\n` +
      `  median: ${r.medianMs.toFixed(2)} ms  (p95: ${r.p95Ms.toFixed(2)} ms)  |  host calls/op: ${r.hostCalls}  |  bytes written: ${r.bytesWritten}\n` +
      `  detail: ${r.detail}\n` +
      `  calls:  ${r.callsDetail}`,
  );
}
process.exit(0);

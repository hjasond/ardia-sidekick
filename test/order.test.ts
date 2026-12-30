// What it says while it works folds away with the work, in the order it happened. Only its last words are the answer.
import { readFileSync } from "node:fs";
const G = globalThis as any;
{
  const native = new Proxy({}, { get: () => () => 0 });
  const source = readFileSync(process.env.RT!, "utf8").replace("__MAX_NODES__", "50000").replace("__FLUENT__", "[]").replace(/const G = globalThis;/, "const G = arguments[0]; ");
  const inside: any = { __ardiaNative: native };
  new Function("globalThis", "__ardiaNative", source)(inside, native);
  G.__ui = inside.__ardiaUi;
}
let bad = 0;
const ok = (name: string, good: boolean, more: unknown = "") => {
  if (!good) bad++;
  console.log(good ? "pass" : "FAIL", name, good ? "" : (JSON.stringify(more) ?? "").slice(0, 600));
};
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const host = await import("./host.ts");
const got: string[] = [], live = new Set<number>();
let last = 0;
const say = (event: object) => host.output.emit({ id: last, stream: "stdout", data: JSON.stringify(event) + "\n" });
G.__fake = {
  ids: new Set<number>(),
  start(id: number) { this.ids.add(id); live.add(id); last = id; },
  kill(id: number) { if (live.delete(id)) setTimeout(() => host.exit.emit({ id, code: null, signal: 15 }), 5); },
  write(_id: number, data: string) {
    for (const line of data.trim().split("\n")) {
      const message = JSON.parse(line);
      if (message.type !== "user") continue;
      const { content } = message.message;
      got.push(typeof content === "string" ? content : content[1].text);
      say({ type: "system", subtype: "init", session_id: "11111111-2222-3333-4444-555555555555" });
    }
  },
};
const stream = (event: object, more: object = {}) => say({ type: "stream_event", event, ...more });
const more = (text: string, index = 0) => stream({ type: "content_block_delta", index, delta: { type: "text_delta", text } });
const write = (text: string, index = 0) => {
  stream({ type: "content_block_start", index, content_block: { type: "text" } });
  more(text, index);
};
const think = () => stream({ type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } });
const search = (query: string) => say({ type: "assistant", message: { content: [{ type: "tool_use", name: "WebSearch", input: { query } }] } });
const found = () => say({ type: "user", message: { content: [{ type: "tool_result", content: "Web search results for it\nhttps://ferry.example/" }] } });
const tool = (name = "nothing", input = {}) => say({ type: "control_request", request_id: "r", request: { subtype: "mcp_message", message: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: input } } } });
const done = (text = "") => say({ type: "result", result: text });

G.__kv ??= {};
G.__kv.open = "true";
G.__tab = { id: "1", url: "https://example.com/", title: "Ferry times", favicon: null, private: false, loading: false };
const chat = await import("../src/chat.ts"), { state } = chat;
await import("../src/main.ts");
const { default: Panel } = await import("../src/panel.tsx");
const { pressOn, reach, selected, unselect } = await import("../src/select.ts");
await wait(100);

const cx = { notify() {}, useState: (value: any) => [value, () => {}], useRef: (value: any) => ({ current: value }) } as any;
const all = (node: any): any[] => (node && node.$c ? [node, ...node.$c.flatMap(all)] : []);
const words = (node: any): string => (node && node.$c ? node.$c.map(words).join(" ") : typeof node === "string" || typeof node === "number" ? String(node) : "");
const shown = () => words((Panel as any)({}, cx)).replace(/\s+/g, " ");
const press = (text: RegExp) => all((Panel as any)({}, cx)).filter((node) => node.$h?.click && text.test(words(node).trim())).sort((a, b) => all(a).length - all(b).length)[0].$h.click({});
const reply = () => state.current.messages.at(-1)!;
const order = (...texts: string[]) => {
  const view = shown();
  const places = texts.map((text) => view.indexOf(text));
  return places.every((place, at) => place >= 0 && (at === 0 || place > places[at - 1]));
};
const trail = () => reply().steps!.filter((step) => step !== "Read the page").map((step) => (typeof step === "string" ? step : `“${step.text}”`)).join(" > ");
const ask = async (text: string) => {
  const sent = chat.send(text);
  await wait(60);
  return sent;
};

await ask("When is the ferry?");
write("Checking the timetable.");
await wait(20);
ok("while it writes, its words are the answer so far", reply().text === "Checking the timetable.", reply());
search("ferry");
write("Now the prices.");
tool();
await wait(20);
ok("a tool without a line of its own sets them aside too", reply().text === "", reply());
search("ferry prices");
write("It leaves at 7:40.");
await wait(20);
ok("while it works, all of it shows in order", order("Working for", "Checking the timetable.", "Searched for", "Now the prices.", "It leaves at 7:40."), shown());
done("It leaves at 7:40.");
await wait(60);
ok("the work keeps its order", /^“Checking the timetable\.” > Searched.*“Now the prices\.” > Searched/.test(trail()), trail());
ok("the last words are the answer", reply().text === "It leaves at 7:40.", reply());
ok("when it's done only the answer shows", /Worked for/.test(shown()) && shown().includes("It leaves at 7:40.") && !shown().includes("timetable") && !shown().includes("prices"), shown());

const [first] = chat.textsOf(reply());
pressOn(first, 0, { clickCount: 1, modifiers: { shift: false } });
reach(reply(), 1);
ok("folded away, it isn't copied along", !selected().includes("timetable"), selected());
unselect();
press(/^Worked for/);
ok("a click opens the work, above the answer", order("Worked for", "Checking the timetable.", "Now the prices.", "It leaves at 7:40."), shown());
await wait(80);
pressOn(first, 0, { clickCount: 1, modifiers: { shift: false } });
reach(reply(), 1);
ok("opened, it can be selected together with the answer", /^Checking the timetable\.\s+Now the prices\.\s+It leaves/.test(selected()), selected());
unselect();

const drag = (owner: object, to: number) => {
  pressOn(owner, 0, { clickCount: 1, modifiers: { shift: false } });
  reach(owner, to);
};
await ask("Where from?");
write("Looking at the piers now.");
await wait(80);
drag(reply(), 2);
search("ferry piers");
write("From pier 4, on the left.");
await wait(20);
ok("what is selected stays selected when it goes to the work", selected() === "Looking at the", selected());
tool();
await wait(80);
drag(reply().steps!.at(-1) as object, 2);
done();
await wait(60);
ok("and when it comes back as the answer", reply().text === "From pier 4, on the left." && selected() === "From pier 4,", [reply(), selected()]);
unselect();

await ask("Book it");
write("Booked. Closing the page.");
tool();
done();
await wait(60);
ok("without words after the last step, the ones before it are the answer", reply().text === "Booked. Closing the page." && !trail().includes("Booked"), reply());

await ask("Is it still open?");
think();
write("Yes, until 18:00.", 1);
tool();
think();
done();
await wait(60);
ok("and no step is there twice in a row then", reply().text === "Yes, until 18:00." && trail() === "Thought", [trail(), reply().text]);

await ask("And back?");
write("The way back is", 0);
say({ type: "system", subtype: "api_retry", attempt: 1 });
stream({ type: "message_start" }, { abandoned_blocks: { from_block_index: 0 } });
write("The way back is at 18:10.", 0);
done("The way back is at 18:10.");
await wait(60);
ok("words cut off by the connection don't stay behind", reply().text === "The way back is at 18:10." && !trail().includes("“"), reply());

await ask("Which one is quicker?");
think();
await wait(20);
ok("thinking shows while it goes on", order("Working for", "Thinking") && !shown().includes("Thought"), shown());
write("I'll compare the times.", 1);
search("ferry times");
await wait(20);
ok("a search says so while it goes on", shown().includes("Searching for ferry times"), shown());
found();
await wait(20);
ok("until it has found something", shown().includes("Searched for ferry times") && !shown().includes("Searching"), shown());
think();
write("The first one.", 1);
await wait(20);
ok("then it is a step like the others", /^Thought > “I'll compare the times\.” > Searched.*> Thought$/.test(trail()) && shown().includes("Searched for ferry times") && !/Thinking|Searching/.test(shown()), [trail(), shown()]);
done("The first one.");
await wait(60);
ok("and folds away with them", reply().text === "The first one." && !shown().includes("Thought"), shown());

await ask("Open the ferry site");
state.careful = true;
think();
tool("open_site", { url: "https://ferry.example/" });
await wait(40);
ok("while a page tool waits for you, it isn't thinking", shown().includes("Waiting for you") && shown().includes("Thought") && !shown().includes("Thinking"), shown());
chat.asking()?.answer(false);
state.careful = false;
await wait(20);
done("Fine.");
await wait(60);

await ask("What does the guide say?");
write("Getting the guide.");
tool("read_skill", { name: "summarize" });
write("While it", 2);
await wait(60);
more(" loads: the fare is 900 yen.", 2);
await wait(20);
ok("a page tool that is done later doesn't cut a sentence in two", trail() === "“Getting the guide.” > Used skill: summarize" && reply().text === "While it loads: the fare is 900 yen.", [trail(), reply().text]);
const end = () => chat.asGuest({ chat: state.current, draft: "", added: [], editing: null, stick: true }, 400, () => state.scroll);
const ends = [end()];
for (const query of ["ferry", "pier"]) {
  search(query);
  ends.push(end());
}
ok("a chat page beside a site goes along with every step", new Set(ends).size === 3, ends);
say({ type: "result", is_error: true, result: "API Error: 529 overloaded" });
await wait(60);
ok("when something goes wrong, the work stays in view", reply().error === true && order("Worked for", "Getting the guide.", "900 yen", "too busy"), shown());

await ask("Compare all of them");
ok("until you ask on", !shown().includes("Getting the guide."), shown());
write("Starting with the first.");
search("first ferry");
await wait(20);
chat.stop();
await wait(60);
ok("stopped halfway, the work stays in view", shown().includes("Starting with the first."), shown());
await ask("Go on");
ok("and it is told what it had said", got.at(-1)!.includes("Starting with the first."), got.at(-1));
ok("then it folds away as well", !shown().includes("Starting with the first."), shown());
done("Fine.");
await wait(60);
process.exit(bad ? 1 : 0);

// A stand-in for a server that speaks the OpenAI chat API, to try Custom API by hand without a real model. It listens on this Mac only.
//
//   node test/server.mjs                 then use http://localhost:8790/v1 as the Base URL in Sidekick's settings
//   node test/server.mjs --key secret    the same, but it wants that key
//
// Each of its models does one thing, good or bad. Pick one in the chat and ask anything. What it is asked is printed here, without the key.
import { createServer } from "node:http";

const MODELS = {
  talker: "Says what reached it: the model, the thinking level, the page, a picture",
  reader: "Reads the page with a tool first, then answers",
  "two-tools-at-once": "Asks for two tools in one message, without streaming",
  slow: "Takes about twenty seconds, to watch it write and to try Stop",
  "text-only": "Turns down every picture",
  "no-tools": "Turns down every tool",
  "cut-off": "Stops in the middle of a sentence because of its limit",
  "broken-arguments": "Wants to close a tab, but its call can't be read. Nothing may close",
  "rate-limited": "Gives an error in the middle of an answer",
};

const nap = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const textOf = (content) => (typeof content === "string" ? content : (content ?? []).map((part) => part.text ?? "").join("\n"));
const call = (name, args, index) => ({ index, id: `call-${name}`, type: "function", function: { name, arguments: args } });

async function answer(ask, reply) {
  const { model, messages = [], tools, reasoning_effort: level } = ask;
  const json = (status, body) => reply.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  const pictures = messages.some((message) => Array.isArray(message.content) && message.content.some((part) => part.type === "image_url"));
  if (!(model in MODELS)) return json(404, { error: { message: `model "${model}" not found` } });
  if (model === "text-only" && pictures) return json(400, { error: { message: "This model does not support image input" } });
  if (model === "no-tools" && tools) return json(400, { error: { message: `${model} does not support tools` } });

  const results = messages.filter((message) => message.role === "tool").map((message) => textOf(message.content));
  if (model === "two-tools-at-once" && !results.length) {
    const calls = [call("look", "{}"), call("read_page", "{}")].map(({ index, ...one }) => one);
    return json(200, { choices: [{ message: { role: "assistant", content: "Two things at once.", tool_calls: calls }, finish_reason: "tool_calls" }] });
  }

  reply.writeHead(200, { "content-type": "text/event-stream" });
  const send = (data) => reply.write(`data: ${JSON.stringify(data)}\n\n`);
  const say = async (text, ms = 15) => {
    for (const word of text.match(/\s*\S+/g) ?? []) {
      if (reply.destroyed) return;
      send({ choices: [{ delta: { content: word } }] });
      await nap(ms);
    }
  };
  let why = "stop";
  const use = (name, args) => {
    send({ choices: [{ delta: { tool_calls: [call(name, args, 0)] } }] });
    why = "tool_calls";
  };
  const told = results.join(" / ").replace(/\s+/g, " ").slice(0, 160);

  if (model === "talker") {
    const last = textOf(messages.at(-1)?.content);
    const page = /<page url="([^"]*)"/.exec(last)?.[1];
    await say(`This is ${model}. Thinking: ${level ?? "not sent"}. Page: ${page ?? "none"}. Picture: ${pictures ? "yes" : "no"}. Tools: ${tools?.length ?? 0}. The chat so far: ${last.includes("<earlier>") ? "came along" : "nothing yet"}.`);
  } else if (model === "reader" && !results.length) {
    await say("Let me read the page.");
    use("read_page", "{}");
  } else if (model === "slow") await say(Array.from({ length: 250 }, (_, at) => (at % 25 ? "word" : `\n\n${at / 25 + 1}.`)).join(" "), 80);
  else if (model === "text-only") await say("I answered without a picture.");
  else if (model === "no-tools") await say("I answered without tools.");
  else if (model === "cut-off") {
    await say("This answer stops before it gets to the");
    why = "length";
  } else if (model === "broken-arguments" && !results.length) use("close_tabs", '{"tabs":[2]');
  else if (model === "rate-limited") {
    await say("I was just about to");
    send({ error: { message: "Rate limit reached, try again in a minute" } });
  } else await say(`The tools said: ${told}`);
  send({ choices: [{ delta: {}, finish_reason: why }] });
  send({ choices: [], usage: { total_tokens: Math.ceil(JSON.stringify(messages).length / 4) } });
  reply.end("data: [DONE]\n\n");
}

export function serve(port, key = "", tell = () => {}) {
  const server = createServer(async (request, reply) => {
    const json = (status, body) => reply.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    try {
      const given = request.headers.authorization ?? "";
      const right = !key || given === `Bearer ${key}`;
      tell(`${request.method} ${request.url}  key: ${!given ? "none" : !key ? "sent, not needed" : right ? "right" : "wrong"}`);
      if (!right) return json(401, { error: { message: "Incorrect API key provided" } });
      if (request.url === "/v1/models") return json(200, { data: Object.entries(MODELS).map(([id, owned_by]) => ({ id, owned_by, context_length: 32_000 })) });
      if (request.url !== "/v1/chat/completions" || request.method !== "POST") return json(404, { error: { message: "There is nothing here. The Base URL ends in /v1" } });
      let body = "";
      for await (const part of request) body += part;
      const ask = JSON.parse(body);
      tell(`    model: ${ask.model}, thinking: ${ask.reasoning_effort ?? "not sent"}, messages: ${ask.messages?.length}, tools: ${ask.tools?.length ?? 0}`);
      await answer(ask, reply);
    } catch (error) {
      if (reply.headersSent) reply.end();
      else json(400, { error: { message: String(error) } });
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve({ port: server.address().port, close: () => (server.closeAllConnections(), server.close()) }));
  });
}

if (process.argv[1]?.endsWith("server.mjs")) {
  const at = process.argv.indexOf("--key");
  const key = at < 0 ? "" : (process.argv[at + 1] ?? "");
  const { port } = await serve(Number(process.env.PORT ?? 8790), key, console.log);
  console.log(`Base URL: http://localhost:${port}/v1${key ? "   (it wants the key you gave)" : "   (no key needed)"}\n`);
  for (const [name, about] of Object.entries(MODELS)) console.log(`  ${name.padEnd(18)} ${about}`);
  console.log("");
}

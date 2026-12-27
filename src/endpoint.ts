// Where a custom OpenAI-compatible server is, and which model to ask. The address and the model stay in plugin storage.
// The API key, if there is one, stays in the Keychain and never in storage, a chat, or a log.
import { fetch } from "ardia/net";
import { get as secretGet, remove as secretRemove, set as secretSet } from "ardia/secrets";
import { get, set } from "ardia/storage";
import { fields, many, words } from "./providers";
import type { Model } from "./providers";

export const SECRET = "openai-key";
const PLACE = "openai";
const LOOKUP = 15_000;

export type Endpoint = { baseUrl: string; model: string };

export function normalize(raw: string): string {
  let text = raw.trim().replace(/\/+$/, "");
  text = text.replace(/\/chat\/completions$/i, "").replace(/\/models$/i, "").replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error("That isn't a web address. Use one that starts with http:// or https://.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Use an address that starts with http:// or https://.");
  if (url.username || url.password) throw new Error("Leave the user name and password out of the address.");
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.origin}${path === "/" ? "" : path}`;
}

export async function read(): Promise<Endpoint> {
  const kept = fields(await get(PLACE).catch(() => null));
  const baseUrl = typeof kept.baseUrl === "string" ? kept.baseUrl : "";
  const model = typeof kept.model === "string" ? kept.model.trim() : "";
  return { baseUrl, model };
}

export async function keyOf(): Promise<string> {
  const value = await secretGet(SECRET).catch(() => null);
  return typeof value === "string" ? value : "";
}

export async function save(next: { baseUrl: string; model: string; apiKey?: string }): Promise<Endpoint> {
  const kept = { baseUrl: normalize(next.baseUrl), model: next.model.trim() };
  if (!kept.model) throw new Error("Give the model a name.");
  await set(PLACE, kept);
  if (next.apiKey !== undefined) {
    const key = next.apiKey.trim();
    if (key) await secretSet(SECRET, key);
    else await secretRemove(SECRET);
  }
  return kept;
}

export async function configured(): Promise<boolean> {
  const { baseUrl, model } = await read();
  if (!baseUrl || !model) return false;
  try {
    normalize(baseUrl);
    return true;
  } catch {
    return false;
  }
}

const asModel = (id: string): Model => ({ id, name: id, full: id, about: "", efforts: [], usual: "", older: false });

// Some servers have no /models. Then the user types the name, and that is enough.
export async function listModels(baseUrl: string, apiKey = ""): Promise<Model[]> {
  try {
    const headers: { [key: string]: string } = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const got = (await fetch(`${normalize(baseUrl)}/models`, { headers, timeoutMs: LOOKUP })) as { status: number; body?: string };
    if (got.status < 200 || got.status >= 300 || typeof got.body !== "string") return [];
    const data = JSON.parse(got.body);
    const list = Array.isArray(data) ? data : many(fields(data).data);
    const ids = list.map((item) => words(item.id) || words(item.name)).filter(Boolean);
    return ids.filter((id, index) => ids.indexOf(id) === index).slice(0, 60).map(asModel);
  } catch {
    return [];
  }
}

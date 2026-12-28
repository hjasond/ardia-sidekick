// Where a custom OpenAI-compatible server is, and which model to ask. The address and the model stay in plugin storage.
// The API key, if there is one, stays in the Keychain and never in storage, a chat, or a log.
import { fetch } from "ardia/net";
import { get as secretGet, remove as secretRemove, set as secretSet } from "ardia/secrets";
import { get, set } from "ardia/storage";
import { fields, openaiModels } from "./providers";
import type { Model } from "./providers";

export const SECRET = "openai-key";
const PLACE = "openai";
const LOOKUP = 15_000;

export type Endpoint = { baseUrl: string; model: string; effort: string };

const BAD = "That isn't a web address. Use one that starts with http:// or https://.";
const SCHEME = "Use an address that starts with http:// or https://.";
const SECRET_IN = "Leave the user name and password out of the address.";
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4 = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const PATH = /^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$/;

function portOf(raw: string): string {
  if (!/^\d{1,5}$/.test(raw)) throw new Error("That port isn't valid. Use a number from 1 to 65535.");
  const port = Number(raw);
  if (port < 1 || port > 65535) throw new Error("That port isn't valid. Use a number from 1 to 65535.");
  return String(port);
}

function ipv6Of(raw: string): string {
  const inner = raw.toLowerCase();
  if (!/^[0-9a-f:.]+$/.test(inner) || inner.includes(":::")) throw new Error(BAD);
  const halves = inner.split("::");
  if (halves.length > 2) throw new Error(BAD);
  const parts = halves.flatMap((half) => (half ? half.split(":") : []));
  if (parts.some((part) => part.includes(".") && !IPV4.test(part))) throw new Error(BAD);
  if (parts.some((part) => !part.includes(".") && !/^[0-9a-f]{1,4}$/.test(part))) throw new Error(BAD);
  const extra = parts.some((part) => part.includes(".")) ? 1 : 0;
  if (halves.length === 1 ? parts.length + extra !== 8 : parts.length + extra > 7) throw new Error(BAD);
  return `[${inner}]`;
}

function hostOf(raw: string): string {
  if (raw.startsWith("[")) {
    if (!raw.endsWith("]")) throw new Error(BAD);
    return ipv6Of(raw.slice(1, -1));
  }
  const host = raw.toLowerCase();
  if (IPV4.test(host)) return host;
  if (host.split(".").every((label) => LABEL.test(label))) return host;
  throw new Error(BAD);
}

// Ardia's plugin runtime has no URL constructor, so this reads the address itself.
export function normalize(raw: string): string {
  const text = raw.trim();
  if (!text || /[\s\p{Cc}]/u.test(text)) throw new Error(BAD);
  if (text.includes("?") || text.includes("#")) throw new Error("Leave the query and the fragment out of the address.");
  let cleaned = text.replace(/\/+$/, "");
  cleaned = cleaned.replace(/\/chat\/completions$/i, "").replace(/\/models$/i, "").replace(/\/+$/, "");
  const parts = /^(https?):\/\/([^/]+)(\/.*)?$/i.exec(cleaned);
  if (!parts) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(cleaned)) throw new Error(SCHEME);
    throw new Error(BAD);
  }
  const authority = parts[2];
  if (authority.includes("@")) throw new Error(SECRET_IN);
  let host = authority;
  let port = "";
  if (authority.startsWith("[")) {
    const close = authority.indexOf("]");
    if (close < 0) throw new Error(BAD);
    host = authority.slice(0, close + 1);
    const rest = authority.slice(close + 1);
    if (rest) {
      if (!rest.startsWith(":")) throw new Error(BAD);
      port = portOf(rest.slice(1));
    }
  } else {
    const cut = authority.lastIndexOf(":");
    if (cut >= 0) {
      host = authority.slice(0, cut);
      port = portOf(authority.slice(cut + 1));
    }
  }
  const path = (parts[3] ?? "").replace(/\/+$/, "");
  if (path && path !== "/" && !PATH.test(path)) throw new Error(BAD);
  return `${parts[1].toLowerCase()}://${hostOf(host)}${port ? `:${port}` : ""}${path === "/" ? "" : path}`;
}

let known: Endpoint = { baseUrl: "", model: "", effort: "default" };
export const knownEffort = (): string => known.effort || "default";

export async function read(): Promise<Endpoint> {
  const kept = fields(await get(PLACE).catch(() => null));
  const baseUrl = typeof kept.baseUrl === "string" ? kept.baseUrl : "";
  const model = typeof kept.model === "string" ? kept.model.trim() : "";
  const effort = typeof kept.effort === "string" && kept.effort ? kept.effort : "default";
  return (known = { baseUrl, model, effort });
}

export async function keyOf(): Promise<string> {
  const value = await secretGet(SECRET).catch(() => null);
  return typeof value === "string" ? value : "";
}

export async function save(next: { baseUrl: string; model: string; apiKey?: string; effort?: string }): Promise<Endpoint> {
  const before = await read();
  const kept = { baseUrl: normalize(next.baseUrl), model: next.model.trim(), effort: (next.effort ?? before.effort) || "default" };
  if (!kept.model) throw new Error("Give the model a name.");
  await set(PLACE, kept);
  known = kept;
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

export const fallbackModel = (id: string): Model => openaiModels([{ id }])[0] ?? { id, name: id, full: id, about: "", efforts: ["default"], usual: "default", older: false };

// Some servers have no /models. Then the user types the name, and that is enough.
export async function listModels(baseUrl: string, apiKey = ""): Promise<Model[]> {
  try {
    const headers: { [key: string]: string } = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const got = (await fetch(`${normalize(baseUrl)}/models`, { headers, timeoutMs: LOOKUP })) as { status: number; body?: string };
    if (got.status < 200 || got.status >= 300 || typeof got.body !== "string") return [];
    const data = JSON.parse(got.body);
    return openaiModels(Array.isArray(data) ? data : fields(data).data);
  } catch {
    return [];
  }
}

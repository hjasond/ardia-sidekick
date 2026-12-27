import { spawn as run } from "node:child_process"; import { mkdirSync } from "node:fs";
const G = globalThis as any; const ev = (n: string) => { const l: any[] = ((G.__l ??= {})[n] ??= []); return { on: (f: any) => { l.push(f); return () => {}; }, emit: (p: any) => l.forEach((f) => f(p)) }; };
export const output = ev("output"), exit = ev("exit"), activeChanged = ev("activeChanged"), updated = ev("updated"), opened = ev("opened"), fired = ev("fired");
const kids: any = (G.__kids ??= {}); const kv: any = (G.__kv ??= {}); export const mounts: string[] = (G.__mounts ??= []); let next = 1, handle = 1;
const base = process.env.CHAT_CWD!;
// What the hidden-side and first-start tests set: programs that aren't there, where one is after all, and what `ardia` answers.
export const openDock = async (edge: string) => { (G.__opened ??= []).push(edge); G.__hidden = false; return true; };
let chats = 0;
// Ardia's sidebar folders, as its `apply` makes them: G.__folders is what is there.
const folders = (op: any): any => {
  const all = G.__folders as { id: string; name: string; tabs: string[]; [more: string]: any }[], no = (message: string) => ({ ok: false, results: [], error: { message } });
  const fill = (one: { tabs: string[] }) => op.urls.map((url: string) => { const id = "in" + (G.__n = (G.__n ?? 0) + 1), tab = { id, url, title: G.__quickload ? "Page" : "", favicon: null, private: false, loading: !G.__quickload }; (G.__more ??= []).push(tab); const at = one.tabs.indexOf(op.after); one.tabs.splice(at < 0 ? one.tabs.length : at + 1, 0, id); updated.emit(tab); setTimeout(() => updated.emit(Object.assign(tab, { loading: false, title: "Page " + id })), G.__loads ?? 60); return id; });
  if (op.op === "group.create") { if (op.after && G.__noafter) return no("groups don't go among tiles."); const one = { id: "g" + (G.__n = (G.__n ?? 0) + 1), tabs: [] as string[], name: op.name, icon: op.icon, collapsed: op.collapsed, pinned: op.pinned, after: op.after }; all.push(one); return { ok: true, results: [{ op: op.op, group: one.id, tabs: fill(one) }] }; }
  const one = all.find((folder) => folder.id === op.group); if (!one) return no("There's no group named that.");
  if (op.op === "open") return { ok: true, results: [{ op: "open", tabs: fill(one) }] };
  one.name = op.name; return { ok: true, results: [{ op: op.op, group: one.id }] };
};
const TELLS = ["profiles.list", "settings.get"];
export const spawn = async (c: string, a: string[], o: any) => { const id = next++; const name = c.split("/").pop()!; if (name === "claude" && a.includes("-p")) chats++; (G.__tried ??= []).push(c); if (G.__missing?.includes(name) && G.__at !== c) throw new Error(`"${c}" wasn't found on PATH`); if (G.__at === c) c = name; if (c === "ardia" && G.__cliOff) { setTimeout(() => { output.emit({ id, stream: "stderr", data: "ardia: Ardia is running, but no control socket was found for this data directory. Enable Settings › Plugins › Command Line." }); exit.emit({ id, code: 2, signal: null }); }, 5); return { id }; } if (c === "ardia" && a[1] === "apply" && G.__folders) { const op = JSON.parse(a[3]).ops[0]; if (/^(open|group)/.test(op.op)) { (G.__calls ??= []).push(["apply", { ops: [op] }]); setTimeout(() => { const told = folders(op); output.emit({ id, stream: "stdout", data: JSON.stringify(told) }); exit.emit({ id, code: told.ok ? 0 : 1, signal: null }); }, G.__slowfolder ?? 5); return { id }; } } if (c === "ardia" && TELLS.includes(a[1])) { const told = G.__told?.[a[1]]; (G.__asks ??= []).push(a[1]); setTimeout(() => { if (told) output.emit({ id, stream: "stdout", data: JSON.stringify(told) }); exit.emit({ id, code: told ? 0 : 1, signal: null }); }, 5); return { id }; } const other = G.__programs?.[c === "claude" && !a.includes("auth") ? "chat" : c]; if (other) { (G.__apps ??= new Map()).set(id, other(id, a)); return { id }; } if (G.__programs && c !== "claude" && c !== "ardia") throw new Error(`"${c}" wasn't found on PATH`); if (c === "claude" && G.__fake && (a.includes("auth") || a.includes("--tools") && a[a.indexOf("--tools") + 1] === "")) { setTimeout(() => { if (a.includes("auth")) output.emit({ id, stream: "stdout", data: JSON.stringify({ loggedIn: true, email: "sam@example.com", subscriptionType: "max" }) }); exit.emit({ id, code: 0, signal: null }); }, 5); return { id }; } if (c === "claude" && G.__fake) { G.__fake.start(id, a); return { id }; } if (c === "ardia" && a[0] === "browse" && G.__port) { (G.__browse ??= []).push(a.slice(1)); const k = run("ardia", ["browse", "--port", G.__port, ...a.slice(1).map((x, i, all) => (all[i - 1] === "tab" ? G.__target(x) : x))], { stdio: ["ignore", "pipe", "pipe"] }); kids[id] = k; for (const s of [k.stdout, k.stderr]) { s!.setEncoding("utf8"); s!.on("data", (d: string) => output.emit({ id, stream: "stdout", data: d })); } k.on("close", (code: any, signal: any) => exit.emit({ id, code, signal })); return { id }; } if (c === "ardia") { if (a[0] !== "call" || a[2] !== "--params") throw new Error("bad ardia call"); (G.__calls ??= []).push([a[1], JSON.parse(a[3])]); setTimeout(() => exit.emit({ id, code: G.__nobrowser ? 1 : 0, signal: null }), G.__fastexit ? 0 : 15); return { id }; } if (G.__quiet) return { id }; const k = run(c, a, { cwd: `${base}/${o.cwd}`, env: { HOME: process.env.HOME!, USER: process.env.USER!, PATH: process.env.PATH!, TMPDIR: process.env.TMPDIR! } }); kids[id] = k; k.stdout.setEncoding("utf8"); k.stderr.setEncoding("utf8"); k.stdout.on("data", (d) => output.emit({ id, stream: "stdout", data: d })); k.stderr.on("data", (d) => output.emit({ id, stream: "stderr", data: d })); k.on("close", (code, s) => exit.emit({ id, code, signal: s ? 15 : null })); return { id }; };
export const write = async (id: number, d: string) => { if (G.__apps?.has(id)) return G.__apps.get(id).write(d); if (G.__fake?.ids.has(id)) return G.__fake.write(id, d); kids[id]?.stdin.write(d); }, closeStdin = (id: number) => { kids[id].stdin.end(); return true; }, kill = async (id: number) => { if (G.__apps?.has(id)) return G.__apps.get(id).kill?.(); if (G.__fake?.ids.has(id)) return G.__fake.kill(id); kids[id]?.kill("SIGTERM"); };
// Ardia lets 16 of these wait at once and turns the next one away (MAX_IO_THREADS in plugins/v3/host/mod.rs, v0.2.53).
let waiting = 0; const io = async <T>(job: () => T | Promise<T>): Promise<T> => { if (waiting >= 16) throw new Error("too many calls are running for this plugin; await some first"); waiting++; try { const done = Promise.resolve(job()); done.catch(() => {}); await new Promise((r) => setImmediate(r)); return await done; } finally { waiting--; } };
export const get = (k: string) => io(() => getNow(k)), set = (k: string, v: any) => io(() => setNow(k, v)), keys = () => io(keysNow), remove = (p: string) => io(() => removeNow(p));
const getNow = async (k: string) => { if (G.__getfails?.[k]) { G.__getfails[k]--; throw new Error("busy"); } if (G.__getslow) await new Promise((r) => setTimeout(r, G.__getslow)); return stored(k); }; const stored = (k: string) => (k in kv ? JSON.parse(kv[k]) : null); const setNow = async (k: string, v: any) => { ((G.__sets ??= {})[k] ??= 0); G.__sets[k]++; if (JSON.stringify(v, (_, x) => (typeof x === "string" && !(x as any).isWellFormed() ? "\u0000half" : x)).includes("\\u0000half")) throw new Error("lone surrogate"); kv[k] = JSON.stringify(v); }, mkdirNow = async (p: string) => { mkdirSync(`${base}/${p}`, { recursive: true }); }; export const mkdir = (p: string) => io(() => mkdirNow(p));
export const active = () => (globalThis as any).__tab ?? ({ id: "1", url: "https://example.com/", title: "Ferry times", favicon: null, private: false, loading: false });
export const registerSlot = async (o: any) => { mounts.push("+" + o.slot + (o.key ? " " + o.key : "")); return handle++; }, registerDock = async (o: any) => { mounts.push("+" + o.id); return handle++; }, unregister = async (h: number) => { mounts.push("-" + h); return true; };
export const event = ev("event"), detached = ev("detached"); const P: any = (G.__page ??= { text: "Ferry to Naoshima leaves at 7:40 AM from pier 4. The fare is 2,150 yen.", highlight: null, fail: false });
export const attach = async (tab?: string) => { if (tab === "2") return { session: 2 }; if (G.__cdp) return G.__cdp.attach(tab); if (P.fail) throw new Error("no"); return { session: 1 }; }, detach = async (s: number) => (G.__cdp ? G.__cdp.detach(s) : true);
export const send = async (s: number, m: string, p: any) => ({ result: await answer(s, m, p) }); const answer = async (s: number, m: string, p: any): Promise<any> => { if (G.__cdp) return G.__cdp.send(s, m, p); if (m === "Page.getFrameTree") return { frameTree: { frame: { id: "f" } } }; if (m === "Page.createIsolatedWorld") return { executionContextId: 1 }; if (s === 2 && p?.returnByValue) return { result: { value: { url: "https://hotel.example/", title: "Hotel", text: "Check-in at the hotel is at 3 PM. Room 512.", length: 43 } } }; if (p?.returnByValue) return { result: { value: { url: "https://example.com/", title: "Ferry times", text: P.text, length: P.text.length } } }; return {}; };
export const spawns = () => chats; export const killHelper = (id: number) => kids[id].kill("SIGKILL");

export const list = () => { const all = known().filter((t) => !(G.__gone ?? []).includes(t.id)), here = active(); for (const t of [here, ...(G.__more ?? [])]) if (!all.some((o: any) => o.id === t.id) && !(G.__gone ?? []).includes(t.id)) all.push(t); return all; }; const known = (): any[] => [{ id: "1", url: "https://example.com/", title: "Ferry times", favicon: null, private: false, lastActiveAt: 3 }, { id: "2", url: "https://hotel.example/", title: "Hotel", favicon: null, private: false, lastActiveAt: 2 }, { id: "3", url: "https://secret.example/", title: "Private", favicon: null, private: true, lastActiveAt: 9 }];

export const nav: string[] = (G.__nav ??= []); const go = (url: string, id?: string) => { G.__tab = { ...active(), url, ...(id ? { id } : {}) }; (id ? activeChanged : updated).emit(G.__tab); };
export const navigate = async (id: string, url: string) => { nav.push(`go ${id} ${url}`); if (!G.__stuck) go(url); }, activate = async (id: string) => { nav.push("activate " + id); if (G.__real) { G.__tab = list().find((t: any) => t.id === id); activeChanged.emit(G.__tab); } }, open = async (url: string, how: any = {}) => { if (how.background) { const id = "back" + (G.__n = (G.__n ?? 0) + 1), tab = { id, url, title: "", favicon: null, private: false, loading: true }; nav.push("behind " + url + " after " + how.after); (G.__more ??= []).push(tab); updated.emit(tab); setTimeout(() => { if ((G.__gone ?? []).includes(id)) return; Object.assign(tab, { loading: false, title: "Page " + id }); updated.emit(tab); }, G.__loads ?? 60); return id; } const id = "new" + (G.__n = (G.__n ?? 0) + 1); nav.push("open " + url); go(url, id); return id; }, close = async (id: string) => { nav.push("close " + id); (G.__gone ??= []).push(id); closed.emit({ id }); }, closed = ev("closed"), isDark = () => true;
export const readText = async (path?: string) => { if (path !== undefined) { if (G.__files && path in G.__files) return G.__files[path]; throw new Error("no such file"); } return G.__clip ?? null; }, writeText = async (t: string) => { G.__clip = t; };

export const current = (): object => ({ dark: true, ...(G.__theme ?? {}) });
export const readDir = async (dir: string): Promise<{ name: string; kind: string }[]> => { if (G.__dirs && dir in G.__dirs) return G.__dirs[dir]; throw new Error("no such folder"); };
export const changed = ev("changed"), paths = () => ({ homeDir: "/Users/me", storageDir: "/Users/me/Library/Application Support/com.ardia.browser/PluginStorage/ardia-sidekick" }), removed: string[] = (G.__removed ??= []), keysNow = async (): Promise<string[]> => { if (G.__keysfail) { G.__keysfail--; throw new Error("busy"); } return Object.keys(kv); }, removeNow = async (p: string) => { if (p !== "chats" && !p.startsWith("chat:")) return void removed.push(p); (G.__drops ??= []).push(p); if (G.__dropfails?.[p]) { G.__dropfails[p]--; throw new Error("busy"); } const had = p in kv; delete kv[p]; return had; };

// Stand-ins for ardia/net and ardia/secrets. Tests drive them through G.__fetch and G.__secrets.
export const chunk = ev("chunk"), end = ev("end");
const live = (G.__netLive ??= new Map<number, boolean>());
let netId = 1;
export const netFetch = async (url: string, init: any = {}) => {
  (G.__fetches ??= []).push({ url, init });
  if (typeof G.__fetch !== "function") throw new Error("the server couldn't be reached");
  const got = await G.__fetch(url, init);
  if (got?.throw) throw new Error(got.throw);
  if (init.stream) {
    const id = netId++;
    live.set(id, true);
    const wait = got?.wait ?? 1;
    setTimeout(async () => {
      try {
        for (const data of got?.chunks ?? (got?.body ? [got.body] : [])) {
          if (!live.get(id)) return;
          chunk.emit({ id, data });
          if (wait) await new Promise((r) => setTimeout(r, wait));
        }
        if (live.get(id)) end.emit({ id, error: got?.error ?? null });
      } catch (error) {
        if (live.get(id)) end.emit({ id, error: error instanceof Error ? error.message : String(error) });
      } finally {
        live.delete(id);
      }
    }, 1);
    return { id, status: got?.status ?? 200, headers: got?.headers ?? { "content-type": "text/event-stream" } };
  }
  return { status: got?.status ?? 200, headers: got?.headers ?? { "content-type": "application/json" }, body: got?.body ?? "" };
};
export const netClose = (id: number) => {
  if (!live.has(id)) return false;
  live.delete(id);
  end.emit({ id, error: "the request was aborted" });
  return true;
};
const secrets = (): { [key: string]: string } => (G.__secrets ??= {});
export const secretGet = async (key: string) => (key in secrets() ? secrets()[key] : null);
export const secretSet = async (key: string, value: string) => {
  secrets()[key] = value;
};
export const secretRemove = async (key: string) => {
  const had = key in secrets();
  delete secrets()[key];
  return had;
};
export const secretKeys = async () => Object.keys(secrets());

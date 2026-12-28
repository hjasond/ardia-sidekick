import * as chrome from "ardia/chrome";
import { registerDock, registerSlot, unregister } from "ardia/chrome";
import { fired } from "ardia/shortcuts";
import { get, set } from "ardia/storage";
import { activate, active, activeChanged, close, closed, list, navigate, open, updated } from "ardia/tabs";
import { check, checkAll, greetNewcomer } from "./accounts";
import { after, nap } from "./after";
import { refresh } from "./beside";
import { SHOWN, blank, change, chatPage, drawerFits, dropPrivate, hidden, nameOfTab, newChat, onChatPage, onNewTab, openChat, ours, redraw, setOpen, start, state, stop, unedited } from "./chat";
import type { Desk, Tab } from "./chat";
import { nameTab } from "./drive";
import { askLook } from "./look";
import { freshChat, leaveKeys, takeKeys } from "./typing";

const START_PAGE = "ardia://newtab";
const LEAVE = 165;
const PATIENCE = 160;
const LATE = 120;
// There are two drawers: one for private windows, and one for all the others.
type Side = "" | "private";
const sideOf = (tab: Tab = state.tab): Side => (hidden(tab) ? "private" : "");
const wanted = new Set<Side>([""]);
const isWanted = (): boolean => wanted.has(sideOf());
let shown: number[] = [];
let work: Promise<void> = Promise.resolve();
// Whether the drawer is being closed with Cmd+E, not with its own X.
let calling = false;
// When the drawer had last been drawn as Cmd+E brought it back. Still the same the next time: it can't be told here, so it just closes.
let revived = -1;
let around: { tab: string; handle: number } | null = null;
let aroundWant: string | null = null;
let aroundWork: Promise<void> = Promise.resolve();
let turn: Promise<void> = Promise.resolve();
const swapped = new Set<string>();
const names = new Map<string, string>();
const given = new Set<string>();
// Each chat tab keeps its own chat, and so does each drawer.
const desks = new Map<string, Desk>();
// Where you were on the other side, private or not.
const homes = new Map<Side, Desk>();
const desk = (): Desk => ({ chat: state.current, draft: state.draft, added: state.added, editing: state.editing, stick: state.stick });

// An empty chat counts too: two tabs on the same one would both fill up with the first question.
const shut = (place: string): boolean => (place === "" || place === "private") && !wanted.has(place);
const taken = (place: string): boolean => [...desks].some(([other, { chat }]) => other !== place && !shut(other) && chat === state.current);
const chatIn = (tab: string): Desk["chat"] | undefined => (tab === last ? state.current : desks.get(tab)?.chat);

function sitAt(place: string, from: Map<string, Desk> = desks): void {
  const mine = from.get(place);
  if (!mine) return;
  const { draft, added, editing } = mine;
  if (mine.chat === state.current) {
    if (draft !== state.draft || added !== state.added || editing !== state.editing) change({ draft, added, editing });
    return;
  }
  // Ardia draws the chat anew here and starts it at its end, so it follows its answer again.
  change({ current: mine.chat, draft, added, editing, menu: null, stick: true, scroll: state.scroll + 1, opened: {}, shown: SHOWN, under: 0 });
}

// From a normal window to a private one, or back. Nothing comes along.
function cross(): void {
  homes.set(sideOf() ? "" : "private", desk());
  if (homes.has(sideOf())) sitAt(sideOf(), homes);
  else newChat();
  setOpen(isWanted());
}

// Private chats go with the last private window.
function sweep(all?: Listed[]): void {
  if ((all ?? (list() as Listed[])).some((tab) => hidden(tab))) return;
  for (const kept of [desks, homes]) kept.delete("private");
  wanted.delete("private");
  dropPrivate();
}

const due = () => isWanted() && drawerFits();

function queue(job: () => Promise<void>): Promise<void> {
  work = work.then(job).catch(() => {});
  return work;
}

function easeIn(wait: number): void {
  after(wait, () => {
    if (due() && !state.here) change({ here: true });
  });
}

// Ardia after 0.2.53 has its own button that hides whatever stands on the right, and remembers that. The same versions let a plugin open that side again.
const { openDock } = chrome as unknown as { openDock?: (edge: "right") => Promise<boolean> };
const showSide = async (): Promise<void> => void (await openDock?.("right").catch(() => false));

// It slides when you open or close it. On a change of tab it is simply there or not.
async function settle(jump = false): Promise<void> {
  if (due()) {
    const fresh = !shown.length;
    state.leaving = false;
    if (fresh) {
      state.here = jump;
      shown.push(await registerSlot({ slot: "dock.right", mode: "wrap", view: "src/panel.tsx" }));
      shown.push(await registerDock({ id: "ardia-sidekick.chat", title: "Sidekick", edge: "right", view: "src/ears.tsx" }));
    }
    if (jump) change({ here: true });
    else easeIn(fresh ? 120 : 0);
    return;
  }
  if (!shown.length) return;
  const asked = Date.now();
  if (jump) state.here = false;
  else await slideOut();
  state.leaving = false;
  if (due()) return easeIn(0);
  // Nothing was drawn, so Ardia's own button had hidden it and Cmd+E was meant to bring it back.
  if (!jump && openDock && calling) {
    if (state.drawn < asked) await nap(LATE);
    if (state.drawn < asked && !due() && revived !== state.drawn) {
      revived = state.drawn;
      show(true, true);
      takeKeys();
      return;
    }
  }
  state.redraw = null;
  const handles = shown;
  shown = [];
  for (const handle of handles.reverse()) await unregister(handle);
}

async function slideOut(): Promise<void> {
  // Ardia counts the time since the last drawn step, so a still panel gets one unseen step first. Without it the slide out is cut short.
  state.leaving = true;
  change({ nudge: 1 - state.nudge });
  await nap(20);
  if (!due()) {
    change({ here: false });
    await nap(LEAVE);
  }
}

// `asked` is for when you want to see it now. When it is only still open from before, a side you hid with Ardia's button stays hidden.
// `known` is for when it was read from storage just now, so it isn't written there again.
export function show(next: boolean, asked = false, side = sideOf(), known = false): void {
  if (next) wanted.add(side);
  else wanted.delete(side);
  if (side === sideOf()) setOpen(next);
  if (!side && !known) set("open", next).catch(() => {});
  void queue(async () => {
    await settle();
    if (next && asked && isWanted()) await showSide();
  });
}

function queueAround(job: () => Promise<void>): Promise<void> {
  aroundWork = aroundWork.then(job).catch(() => {});
  return aroundWork;
}

function listenAround(tab: string): Promise<void> {
  aroundWant = tab;
  return queueAround(async () => {
    if (aroundWant !== tab || around?.tab === tab) return;
    const old = around;
    around = null;
    if (old) await unregister(old.handle).catch(() => {});
    if (aroundWant !== tab) return;
    const handle = await registerSlot({ slot: "content.root", key: tab, mode: "wrap", view: "src/ears.tsx", props: { around: true } });
    if (aroundWant !== tab) {
      await unregister(handle).catch(() => {});
      return;
    }
    around = { tab, handle };
  });
}

// Nothing of this plugin may stay on a tab that left the chat: it would lie over the website there.
function letGo(): Promise<void> {
  return queueAround(async () => {
    const target = around?.tab ?? aroundWant;
    if (!target || onChatPage(find(target) ?? null)) return;
    aroundWant = null;
    const old = around;
    around = null;
    if (old) await unregister(old.handle).catch(() => {});
  });
}

type Listed = NonNullable<Tab> & { windowId?: string; pinned?: boolean; splitId?: string | null };
const find = (id: string) => (list() as Listed[]).find((tab) => tab.id === id);

// Ardia's own rename, so its row stays untouched. A name the user gives the tab wins, and a tab that leaves the chat gets its own name back.
function nameTabs(): void {
  if (!ready) return;
  const all = list() as Listed[];
  for (const tab of all) {
    const chat = chatIn(tab.id);
    const title = chat ? nameOfTab(chat) : "Chat";
    const had = names.get(tab.id);
    if (!onChatPage(tab)) {
      if (had === undefined) continue;
      names.delete(tab.id);
      if (given.has(tab.title)) void nameTab(tab.id, null).catch(() => {});
    } else if (had !== title && (had === undefined || !tab.title || given.has(tab.title))) {
      names.set(tab.id, title);
      given.add(title);
      void nameTab(tab.id, title).catch(() => names.delete(tab.id));
    }
  }
  keepSeats(all);
}

// Which chat each tab has, written down: tabs live on when Ardia restarts, and so should what's in them.
type Seats = Record<string, { chat: string; name: string }>;
let kept = "";
function keepSeats(all?: Listed[]): void {
  const seats: Seats = {};
  for (const tab of all ?? (list() as Listed[])) {
    if (!onChatPage(tab)) continue;
    const chat = chatIn(tab.id);
    if (chat?.messages.length && !chat.private) seats[tab.id] = { chat: chat.id, name: names.get(tab.id) ?? "" };
  }
  const now = JSON.stringify(seats);
  if (now === kept) return;
  kept = now;
  set("tabs", seats).catch(() => {});
}

async function takeSeats(): Promise<void> {
  const seats = ((await get("tabs").catch(() => null)) ?? {}) as Seats;
  kept = JSON.stringify(seats);
  for (const [tab, seat] of Object.entries(seats)) {
    const chat = state.chats.find((other) => other.id === seat?.chat);
    if (!chat || desks.has(tab) || !onChatPage(find(tab) ?? null)) continue;
    if (seat.name) {
      names.set(tab, seat.name);
      given.add(seat.name);
    }
    if (tab !== last) desks.set(tab, { chat, draft: "", added: [], editing: null, stick: true });
    else if (!state.current.messages.length && !state.draft) openChat(chat);
  }
}

// Ardia writes down a plugin's change of address but doesn't carry it out once a tab has loaded something, so the tab is swapped for a new one in its place.
async function swap(tab: Listed, url: string): Promise<string> {
  if (url === chatPage()) Object.assign(state, { fresh: Date.now(), stays: true });
  const next = (await open(url, { after: tab.id, windowId: tab.windowId })) as string | null;
  if (!next) throw new Error("The tab didn't open.");
  if (!tab.pinned && !tab.splitId) {
    await close(tab.id).catch(() => {});
    desks.delete(tab.id);
  }
  return next;
}

async function intoChat(tab: Listed): Promise<void> {
  if (state.current.messages.length || taken(tab.id)) newChat();
  if (!swapped.has(tab.id)) {
    await listenAround(tab.id).catch(() => {});
    Object.assign(state, { fresh: Date.now(), stays: true });
    await navigate(tab.id, chatPage());
    for (let waited = 0; waited <= PATIENCE; waited += 20) {
      if (onChatPage(find(tab.id) ?? null)) return;
      await nap(20);
    }
    if ((active() as Tab)?.id !== tab.id) return;
  }
  swapped.delete(tab.id);
  await swap(tab, chatPage());
}

async function toStart(): Promise<void> {
  const tab = active() as Listed | null;
  if (!tab || !onChatPage(tab)) return;
  leaveKeys();
  swapped.add(await swap(tab, START_PAGE));
}

function next(job: () => Promise<void>): void {
  turn = turn.then(job).catch(() => {});
}
const backToStart = () => next(toStart);

async function wholePage(): Promise<void> {
  if (isWanted()) show(false);
  const there = (list() as NonNullable<Tab>[]).find((tab) => onChatPage(tab) && desks.get(tab.id)?.chat === state.current);
  if (there) await activate(there.id);
  else {
    Object.assign(state, { fresh: Date.now(), stays: false });
    bringing = true;
    const { windowId } = (active() ?? {}) as Partial<Listed>;
    await open(chatPage(), windowId ? { windowId } : {}).catch(() => (bringing = false));
  }
}

async function toggle(): Promise<void> {
  const tab = active() as Listed | null;
  if (onChatPage(tab)) return toStart();
  if (tab && onNewTab(tab)) return intoChat(tab).catch(leaveKeys);
  const was = isWanted();
  if (was) leaveKeys();
  calling = was;
  if (!was) greetNewcomer();
  show(!was, true);
  if (!was) takeKeys();
}

const GONE = "gone";
let last = "";
// Where the settings are open: signing in opens a tab of its own, and they are still there on the way back.
let setting: string | null = null;
let front = "";
let ready = false;
let bringing = false;
function onTab(tab: Tab): void {
  arrive(tab);
  if (tab && (names.has(tab.id) || onChatPage(tab))) nameTabs();
}

function arrive(tab: Tab): void {
  if (tab && tab.id !== state.tab?.id) return;
  const chat = tab !== null && onChatPage(tab);
  const side = !chat && !onNewTab(tab);
  const place = chat ? tab.id : side ? sideOf() : "new";
  const crossing = !ours(state.current);
  const moved = tab?.id !== front;
  front = tab?.id ?? "";
  if (place === last && !crossing) {
    if (moved && !chat && !side) for (const door of state.doors.values()) after(0, door);
    return;
  }
  for (const door of state.doors.values()) after(0, door);
  if (state.settings) setting = last;
  else if (setting === last) setting = null;
  if (last !== "new" && last !== GONE) desks.set(last, desk());
  if (crossing) cross();
  last = place;
  state.settings = setting === place;
  state.bare = null;
  if (state.settings) checkAll();
  // A closed drawer has no chat of its own: it opens with the one you were just in.
  if (chat && !desks.has(place) && !bringing && taken(place)) newChat();
  else if (chat || (side && isWanted())) sitAt(place);
  if (chat) bringing = false;
  if (!side) void askLook(redraw);
  if (ready && (chat || (side && isWanted()))) greetNewcomer();
  if (crossing) sweep();
  void queue(() => settle(moved));
  if (!chat) {
    void letGo();
    return leaveKeys();
  }
  void listenAround(place).catch(() => {});
  takeKeys(true);
  redraw();
  refresh();
}

state.nameTabs = nameTabs;
state.forget = (chat) => {
  for (const kept of [desks, homes] as Map<string, Desk>[]) for (const [place, mine] of kept) if (mine.chat === chat) kept.set(place, { ...unedited(mine), stick: true, chat: blank(chat.private === true) });
  after(0, nameTabs);
};
// The chat goes along to the tab Claude opens: from its own page it moves beside the new one.
state.visit = async ({ url, id }) => {
  const here = active() as Listed | null;
  if (!isWanted()) show(true, true);
  desks.set(sideOf(), desk());
  if (id) await activate(id);
  else id = (await open(url, here ? { ...(here.pinned ? {} : { after: here.id }), windowId: here.windowId } : {})) as string;
  return id ?? "";
};
// Ardia draws a chat page once, and doesn't tell it for which tab. It is the one in front, or else the one that can be seen beside a site or in another window.
state.guest = (secret) => {
  // Fast path: the active tab is already our own chat page on this side, so no guest lookup or tabs.list() is needed.
  if (secret === hidden() && state.tab && onChatPage(state.tab) && state.tab.id === last) return null;
  const front = (state.tab as Listed | null)?.windowId;
  const tabs = (list() as (Listed & { active?: boolean })[]).filter((tab) => hidden(tab) === secret);
  const tops = tabs.filter((tab) => tab.active).sort((a, b) => Number(b.windowId === front) - Number(a.windowId === front));
  const [seen] = tops.flatMap((top) => (onChatPage(top) ? [top] : top.splitId ? tabs.filter((tab) => tab.splitId === top.splitId && onChatPage(tab)) : []));
  const theirs = seen && seen.id !== last ? desks.get(seen.id) : undefined;
  // The desk itself, not a copy: scrolling there is kept in it.
  if (theirs && theirs.chat !== state.current) return Object.assign(theirs, { tab: seen });
  // Never the chat of the other side, not even for a moment.
  return secret === hidden() ? null : { chat: blank(secret), draft: "", added: [], editing: null, stick: true, tab: seen ?? tabs[0] ?? null };
};
state.enter = () => next(toggle);
state.leavePage = backToStart;
state.toPage = () => void wholePage().catch(() => {});
state.close = () => {
  leaveKeys();
  calling = false;
  show(false);
};

fired.on((event: { command: string }) => {
  if (event.command === "ardia-sidekick.toggle") next(toggle);
  else if (event.command === "ardia-sidekick.new") {
    freshChat();
    if (onNewTab()) return next(toggle);
    if (!onChatPage()) show(true, true);
    takeKeys();
  } else if (event.command === "ardia-sidekick.stop") stop();
});

const loaded = start();
activeChanged.on(onTab);
updated.on(onTab);
closed.on((tab: { id: string }) => {
  swapped.delete(tab.id);
  names.delete(tab.id);
  desks.delete(tab.id);
  if (last === tab.id) last = GONE;
  void letGo();
  const all = list() as Listed[];
  if (ready) keepSeats(all);
  sweep(all);
});
registerSlot({ slot: "page.root", key: "ardia-sidekick/chat", mode: "replace", view: "src/full.tsx" }).catch(() => {});
registerSlot({ slot: "page.root", key: "ardia-sidekick/private", mode: "replace", view: "src/full.tsx", props: { secret: true } }).catch(() => {});
registerSlot({ slot: "omnibox.popup", mode: "wrap", view: "src/door.tsx" }).catch(() => {});
onTab(active() as Tab);
void loaded
  .then(takeSeats)
  .catch(() => {})
  .then(() => {
    ready = true;
    nameTabs();
    greetNewcomer();
    void check("openai");
    // The cards beside the chat that is already in front: until now it wasn't known which tabs are its own.
    refresh();
  });
get("open")
  .then((was: unknown) => show(was !== false, false, "", true))
  .catch(() => show(true, false, "", true));

/** @jsxImportSource ./size */
import { open } from "ardia/tabs";
import { writeText } from "ardia/clipboard";
import { Animated, Icon, Markdown } from "ardia/widgets";
import { after } from "./after";
import type { Timer } from "./after";
import { change, soon, state, textsOf } from "./chat";
import type { Message } from "./chat";
import { scaled } from "./size/scale";
import { ITEM, blocks, plain, level } from "./markdown";
import type { Block, Piece } from "./markdown";
import { isAwake, passing, pressOn, rangeIn, reach, reachEnd, selecting, wake } from "./select";
import { HUGE, SPACELESS, count, parts, rowPieces } from "./units";

const SMALL = { body: "text-[13.5px] leading-[20px]", head: "text-[15.5px] leading-[22px]", code: "text-[12.5px]", gap: "gap-x-[3.5px]", markers: [18, 34, 50, 66] };
const BIG = { body: "text-[14px] leading-[22px]", head: "text-[16px] leading-[24px]", code: "text-[13px]", gap: "gap-x-[3.5px]", markers: [18, 35, 52, 69] };
type Size = typeof SMALL;
// Whose words these are, whether they are drawn to be selected, and which of them are selected.
type Ink = { owner: object; awake: boolean; range: [from: number, to: number] | null; flow: Flow | null };
const inkOf = (owner: object, flow: Flow | null = null): Ink => ({ owner, awake: isAwake(owner), range: rangeIn(owner), flow });

// The words of an answer fade in as they come, evenly and over half a second, so the end of a growing answer is always a little see-through.
// Any faster, or with Ardia's "ease-out", a word is a third there in its first frame and all but done 100 ms later: nobody sees that.
// An Animated starts out as what it is first drawn as, so a new word is drawn once unseen, and then again to let it come.
// `done` words are there for good. The ones after that came in `fresh` groups, each lit from the second time it is drawn.
type Flow = { part: number; seen: number; done: number; turn: number; growing: boolean; fresh: { to: number; lit: number }[]; due: Timer | null };
const FADE = 500;
// By then Ardia has drawn the last step of it too.
const FADED = FADE + 50;
// A chat opened in the middle of an answer shows what is already there at once.
const MIDWAY = 120;
const flows = [new WeakMap<object, Flow>(), new WeakMap<object, Flow>()];

// The newest answer stays drawn word by word when it's done, or its lines would move a little just as you start to read.
function flowOf(owner: object, growing: boolean, big: boolean, part: number): Flow | null {
  const had = flows[+big].get(owner);
  if (had?.part === part) {
    const all = of[0]?.messages;
    if (growing || !all || all[all.length - 1] === owner) return had;
    flows[+big].delete(owner);
    return null;
  }
  if (!growing) return null;
  const flow: Flow = { part, seen: 0, done: 0, turn: 0, growing, fresh: [], due: null };
  flows[+big].set(owner, flow);
  return flow;
}

function flowOn(flow: Flow, total: number, growing: boolean): void {
  const now = performance.now();
  const { fresh } = flow;
  const before = `${flow.seen} ${flow.done} ${flow.growing} ${fresh.length}`;
  let lit = false;
  for (const group of fresh) {
    if (group.lit) continue;
    group.lit = now;
    lit = true;
  }
  while (fresh.length && now - fresh[0].lit >= FADED) flow.done = fresh.shift()!.to;
  if (!flow.seen && total > MIDWAY) flow.done = total;
  else if (total > flow.seen) fresh.push({ to: total, lit: 0 });
  // Text that turns out to be something else, like a "1." that starts a list, can have fewer words than before. What was seen stays seen, or it would blink.
  flow.seen = Math.max(flow.seen, total);
  flow.growing = growing;
  if (lit || before !== `${flow.seen} ${flow.done} ${flow.growing} ${fresh.length}`) flow.turn += 1;
  if (!fresh.length) return;
  if (!fresh[fresh.length - 1].lit) soon();
  else
    flow.due ??= after(FADED, () => {
      flow.due = null;
      soon();
    });
}

// 1 when a word is there, 0 while it is still to come, and null when it needs no fading any more.
function shown(flow: Flow | null, at: number): number | null {
  if (!flow || at < flow.done) return null;
  for (const { to, lit } of flow.fresh) if (at < to) return lit ? 1 : 0;
  return flow.growing ? 0 : null;
}

// What Ardia keeps for a box, like how far a table is scrolled, is lost when the box around it changes. `stays` leaves it as it is.
function Come(props: { ink: Ink; at: number; class: string; stays?: boolean; children?: unknown }) {
  const { flow } = props.ink;
  const seen = shown(flow, props.at);
  if (seen === null && !(flow && props.stays)) return <div class={props.class}>{props.children}</div>;
  return (
    <Animated class={props.class} opacity={seen ?? 1} durationMs={FADE} easing="linear">
      {props.children}
    </Animated>
  );
}

// Drawn once and kept, so whether it may react is asked at the click, not when it is drawn.
const free = () => !state.menu && !state.over && !selecting();

// The colour reaches over the space to the next word, except after the last one.
function Mark(props: { ink: Ink; at: number; more?: boolean }) {
  const { range } = props.ink;
  if (!range || props.at < range[0] || props.at > range[1]) return null;
  return <div class={`absolute top-0 bottom-0 left-0 bg-selection ${props.more && props.at < range[1] ? "right-[-3.5px]" : "right-0"}`} />;
}

// A message nobody has pressed on yet is woken by the first press, or by a selection that comes over it.
const sleeps = ({ owner, awake }: Ink) => (awake ? {} : { onMouseDown: () => void (state.menu || wake(owner)), onMouseMove: () => passing(owner) });

// Short enough to be one row in the side panel too.
const ONE_ROW = 40;
const behind = (ink: Ink, last: number, pieces: Piece[]) => (ink.awake && pieces.reduce((sum, piece) => sum + piece.text.length, 0) < ONE_ROW ? { onMouseMove: () => reachEnd(ink.owner, last) } : {});

const hears = ({ owner, awake }: Ink, at: number) =>
  awake ? { onMouseDown: (event: Parameters<typeof pressOn>[2]) => void (state.menu || pressOn(owner, at, event)), onMouseMove: () => void (state.menu || reach(owner, at)) } : {};

const BITS = /(?:[0-9#*]\ufe0f?\u20e3|[\w.-]+|\p{RI}\p{RI}|\p{Emoji}(?:\p{EMod}|\ufe0f\u20e3?)?(?:\u200d\p{Emoji}(?:\p{EMod}|\ufe0f)?)*|[\s\S])[\u0300-\u036f]*[，。、！？：；）」』”]*/gu;

function Word(props: { word: Piece[]; size: Size; ink: Ink; at: number; more: boolean }) {
  const { ink, at, more } = props;
  const [only] = props.word;
  if (props.word.length === 1 && !only.bold && !only.italic && !only.strike && !only.code && !only.href) {
    if (!ink.awake && !ink.range) return <div class="max-w-full">{only.text}</div>;
    return (
      <div class="relative max-w-full" {...hears(ink, at)}>
        <Mark ink={ink} at={at} more={more} />
        <div class="relative">{only.text}</div>
      </div>
    );
  }
  // Single-piece asleep formatted word (e.g. **bold**, *italic*, `code`, link) needs no outer flex wrapper.
  if (props.word.length === 1 && !ink.awake && !ink.range && !SPACELESS.test(only.text)) {
    const link = only.href && /^https?:\/\//i.test(only.href) ? only.href : null;
    const look = [
      "max-w-full",
      only.bold ? "font-semibold" : "",
      only.italic ? "italic" : "",
      only.strike ? "line-through" : "",
      only.code ? `px-[4px] rounded-[5px] bg-surface-hover ${props.size.code}` : "",
      link ? "text-accent cursor-pointer" : "",
    ]
      .filter(Boolean)
      .join(" ");
    return (
      <div class={look} onClick={link ? () => void (free() && open(link).catch(() => {})) : undefined}>
        {only.text}
      </div>
    );
  }
  // Text without spaces is one word here, so it goes in small bits that can each start a new row.
  const spaceless = props.word.some((piece) => SPACELESS.test(piece.text));
  const bits = spaceless ? props.word.flatMap((piece) => (piece.text.match(BITS) ?? []).map((text) => ({ ...piece, text }))) : props.word;
  return (
    <div class={`relative flex flex-row min-w-0 ${spaceless ? "flex-wrap" : ""}`} {...hears(ink, at)}>
      <Mark ink={ink} at={at} more={more} />
      {bits.map((piece) => {
        const link = piece.href && /^https?:\/\//i.test(piece.href) ? piece.href : null;
        const look = [
          piece.bold ? "font-semibold" : "",
          piece.italic ? "italic" : "",
          piece.strike ? "line-through" : "",
          piece.code ? `px-[4px] rounded-[5px] bg-surface-hover ${props.size.code}` : "",
          link ? "text-accent cursor-pointer" : "",
        ].join(" ");
        return (
          <div class={`relative min-w-0 ${look}`} onClick={link ? () => void (free() && open(link).catch(() => {})) : undefined}>
            {piece.text}
          </div>
        );
      })}
    </div>
  );
}

function Line(props: { pieces: Piece[]; size: Size; look?: string; ink: Ink; from: number }) {
  const { ink, from } = props;
  const whole = ink.awake || ink.range ? null : plain(props.pieces);
  const text = whole !== null && ink.flow && !SPACELESS.test(whole) ? null : whole;
  const look = props.look ?? `${props.size.body} text-foreground`;
  if (text !== null) return <div class={`w-full min-w-0 ${look}`} {...sleeps(ink)}>{text}</div>;
  const all = parts(props.pieces);
  return (
    <div class={`flex flex-row flex-wrap w-full min-w-0 ${props.size.gap} ${look}`} {...sleeps(ink)} {...behind(ink, from + all.length - 1, props.pieces)}>
      {all.map((word, at) => {
        const drawn = <Word word={word} size={props.size} ink={ink} at={from + at} more={at < all.length - 1} />;
        return shown(ink.flow, from + at) === null ? drawn : <Come ink={ink} at={from + at} class="min-w-0 max-w-full">{drawn}</Come>;
      })}
    </div>
  );
}

let copied = "";
const COPIED = 1500;

function fenceFor(text: string): string {
  if (!text.includes("~~~")) return "~~~~";
  let longest = 3;
  for (const run of text.match(/~+/g) ?? []) if (run.length > longest) longest = run.length;
  return "~".repeat(longest + 1);
}

function Code(props: { text: string; ink: Ink; from: number }) {
  const show = (text: string) => {
    copied = text;
    change({});
  };
  const copy = () => {
    if (!free()) return;
    writeText(props.text).catch(() => {});
    show(props.text);
    after(COPIED, () => void (copied === props.text && show("")));
  };
  const fence = fenceFor(props.text);
  return (
    <div class="relative w-full min-w-0 overflow-hidden" {...sleeps(props.ink)} {...hears(props.ink, props.from)}>
      <Markdown source={`${fence}\n${props.text}\n${fence}`} />
      <Mark ink={props.ink} at={props.from} />
      <div class={`absolute top-[5px] right-[5px] size-[26px] flex items-center justify-center rounded-[7px] bg-surface ${state.menu ? "" : "cursor-pointer hover:bg-surface-hover"}`} onClick={copy}>
        <Icon name={copied === props.text ? "checkmark" : "doc.on.doc"} size={12} color="muted" />
      </div>
    </div>
  );
}

// A wide table scrolls sideways by itself. Allowed both ways, or Ardia would turn a scroll down the chat into one to the side.
function Table(props: { rows: Piece[][][]; size: Size; ink: Ink; from: number }) {
  const needsIds = props.ink.awake || props.ink.range !== null || props.ink.flow !== null;
  let next = props.from;
  const starts = needsIds
    ? props.rows.map((row) =>
        row.map((cell) => {
          const start = next;
          next += parts(cell).length;
          return start;
        }),
      )
    : null;
  return (
    <div class="w-full min-w-0 rounded-[10px] border border-border overflow-x-scroll overflow-y-scroll">
      <div class={`flex flex-col w-full ${props.rows[0].length >= 3 ? `min-w-[${props.rows[0].length * 104}px]` : ""}`}>
      {props.rows.map((row, index) => (
        <div key={index} class={`flex flex-row w-full min-w-0 ${index ? "border-t border-border" : "bg-subtle"}`}>
          {row.map((cell, at) => (
            <div key={at} class="flex-1 min-w-0 px-[10px] py-[6px]">
              <Line pieces={cell} size={props.size} look={`${props.size.body} ${index ? "text-foreground" : "font-medium text-muted"}`} ink={props.ink} from={starts ? starts[index][at] : 0} />
            </div>
          ))}
        </div>
      ))}
      </div>
    </div>
  );
}

function BlockView(props: { block: Block; first: boolean; size: Size; ink: Ink; from: number }) {
  const { block, size, ink, from } = props;
  const gap = props.first ? "" : block.kind === "item" ? "mt-[6px]" : block.kind === "heading" ? "mt-[18px]" : "mt-[12px]";
  if (block.kind === "item") {
    return (
      <div class={`flex flex-row w-full min-w-0 ${gap}`}>
        <Come ink={ink} at={from} class={`shrink-0 w-[${size.markers[block.depth] + (block.digits ? block.digits * 8.5 - 5 : 0)}px] pr-[7px] text-right whitespace-nowrap ${size.body} text-muted`}>
          {block.marker}
        </Come>
        <div class="flex-1 min-w-0">
          <Line pieces={block.pieces} size={size} ink={ink} from={from} />
        </div>
      </div>
    );
  }
  if (block.kind === "heading") {
    const look = block.level <= 2 ? size.head : size.body;
    return (
      <div class={gap}>
        <Line pieces={block.pieces} size={size} look={`${look} font-semibold text-foreground`} ink={ink} from={from} />
      </div>
    );
  }
  if (block.kind === "quote") {
    return (
      <Come ink={ink} at={from} stays class={`w-full pl-[12px] border-l-2 border-border ${gap}`}>
        <Line pieces={block.pieces} size={size} look={`${size.body} text-muted`} ink={ink} from={from} />
      </Come>
    );
  }
  if (block.kind === "code") {
    return (
      <Come ink={ink} at={from} stays class={`w-full min-w-0 ${gap}`}>
        <Code text={block.text} ink={ink} from={from} />
      </Come>
    );
  }
  if (block.kind === "table") {
    return (
      <Come ink={ink} at={from} stays class={`w-full min-w-0 ${gap}`}>
        <Table rows={block.rows} size={size} ink={ink} from={from} />
      </Come>
    );
  }
  if (block.kind === "rule") return <Come ink={ink} at={from} class={`w-full h-px bg-border ${gap}`} />;
  return (
    <div class={`w-full min-w-0 ${gap}`}>
      <Line pieces={block.pieces} size={size} ink={ink} from={from} />
    </div>
  );
}

// A message is read once, a piece at a time while it grows, and each of its blocks is drawn again only when something in it changes.
// The drawer and the chat page draw at two sizes and can both be there, so each keeps its own.
type Kept = { block: Block; from: number; to: number; look: string; view: unknown };
type Read = { source: string; units: number; blocks: Kept[]; hasCode: boolean; hasItems: boolean; viewLook: string; view: unknown };
const kept = [new WeakMap<object, Read>(), new WeakMap<object, Read>()];
const saidKept = [new WeakMap<object, { look: string; view: unknown }>(), new WeakMap<object, { look: string; view: unknown }>()];
type ChatLike = { messages?: Message[] };
let of: ChatLike[] = [];

// Keep up to 3 active chats cached (drawer + normal chat page + private chat page) and evict only the oldest chat's messages.
export function keepOnly(chat: ChatLike): void {
  const at = of.indexOf(chat);
  if (at >= 0) {
    if (at > 0) {
      of.splice(at, 1);
      of.unshift(chat);
    }
    return;
  }
  of.unshift(chat);
  while (of.length > 3) {
    const gone = of.pop();
    if (gone?.messages) {
      for (const message of gone.messages.flatMap(textsOf)) {
        kept[0].delete(message);
        kept[1].delete(message);
        saidKept[0].delete(message);
        saidKept[1].delete(message);
        flows[0].delete(message);
        flows[1].delete(message);
      }
    }
  }
}

function readUp(owner: object, source: string, growing: boolean, big: boolean): Read {
  const had = kept[+big].get(owner);
  if (had && !growing && had.source === source) return had;
  const read = had && source.startsWith(had.source) ? had : { source: "", units: 0, blocks: [], hasCode: false, hasItems: false, viewLook: "", view: null };
  const done = read.source.length;
  const more = growing ? source.slice(done, done + stableLength(source.slice(done))) : source.slice(done);
  if (more) {
    let addedItem = false;
    for (const block of blocks(more)) {
      if (block.kind === "code") read.hasCode = true;
      else if (block.kind === "item") addedItem = read.hasItems = true;
      read.blocks.push({ block, from: read.units, to: (read.units += count(block)), look: "", view: null });
    }
    if (addedItem) level(read.blocks.map((one) => one.block));
    read.source += more;
    read.viewLook = "";
    read.view = null;
  }
  if (read !== had) kept[+big].set(owner, read);
  return read;
}

function lookOf({ block, from, to }: Kept, { awake, range, flow }: Ink): string {
  const part = range && range[0] < to && range[1] >= from ? `${Math.max(range[0], from)},${Math.min(range[1], to)}` : "";
  return `${scaled()} ${awake} ${range !== null} ${part} ${block.kind === "code" ? `${state.menu ? 1 : 0}:${copied === block.text}` : ""} ${block.kind === "item" && block.digits} ${flow && (to >= flow.done ? flow.turn : "word by word")}`;
}

// How much of a growing answer can't change any more: all up to the last empty line or list row that isn't inside a code block.
// Not just below a line with a | in it, because the two can still be a table.
export function stableLength(source: string): number {
  let cut = 0;
  let at = 0;
  let fence = "";
  let above = "";
  for (const line of source.split("\n")) {
    const sign = /^\s*(```+|~~~+)/.exec(line)?.[1] ?? "";
    if (fence) fence = sign.startsWith(fence) ? "" : fence;
    else if (sign) fence = sign;
    else if (at && at + line.length < source.length && (!line.trim() || (ITEM.test(line) && !above.includes("|")))) cut = at - 1;
    above = line;
    at += line.length + 1;
  }
  return cut;
}

// `part` goes up when an answer starts over, because what it said so far became part of the work.
export function Rich(props: { owner: object; source: string; growing: boolean; big?: boolean; part?: number }) {
  const { owner, source, growing, big = false, part = 0 } = props;
  const read = readUp(owner, source, growing, big);
  const tail = read.source.length < source.length ? blocks(source.slice(read.source.length)) : [];
  // A list goes on from what is kept into what isn't yet, and its numbers line up all the way.
  if (tail[0]?.kind === "item") level([...read.blocks.map((one) => one.block), ...tail]);
  const flow = flowOf(owner, growing, big, part);
  if (flow) flowOn(flow, tail.reduce((sum, block) => sum + count(block), read.units), growing);
  const ink = inkOf(owner, flow);
  const complete = !growing && read.source.length === source.length;
  const msgLook = complete ? `${scaled()}|${ink.awake ? 1 : 0}|${ink.range ? `${ink.range[0]},${ink.range[1]}` : ""}|${read.hasCode ? `${state.menu ? 1 : 0}:${copied}` : ""}|${flow ? flow.turn : ""}` : "";
  if (complete && read.viewLook === msgLook) return read.view as never;
  const size = big ? BIG : SMALL;
  const view = (block: Block, at: number, from: number) => <BlockView key={at} block={block} first={at === 0} size={size} ink={ink} from={from} />;
  let next = read.units;
  const built = (
    <div class="flex flex-col w-full min-w-0">
      {read.blocks.map((one, at) => {
        const look = lookOf(one, ink);
        if (one.look !== look) Object.assign(one, { look, view: view(one.block, at, one.from) });
        return one.view as never;
      })}
      {tail.map((block, at) => {
        const from = next;
        next += count(block);
        return view(block, read.blocks.length + at, from);
      })}
    </div>
  );
  if (complete) Object.assign(read, { viewLook: msgLook, view: built });
  return built;
}

// Your own message, just as you wrote it.
export function Said(props: { owner: object; text: string; big?: boolean }) {
  const big = props.big === true;
  const ink = inkOf(props.owner);
  const look = `${props.text}|${scaled()}|${ink.awake ? 1 : 0}|${ink.range ? `${ink.range[0]},${ink.range[1]}` : ""}`;
  const cached = saidKept[+big].get(props.owner);
  if (cached && cached.look === look) return cached.view as never;
  const size = big ? BIG : SMALL;
  let built: unknown;
  if (props.text.length > HUGE) {
    built = (
      <div class={`w-full min-w-0 ${size.body} text-foreground`} {...sleeps(ink)}>
        <Word word={rowPieces(props.text)} size={size} ink={ink} at={0} more={false} />
      </div>
    );
  } else {
    let next = 0;
    built = (
      <div class="flex flex-col w-full min-w-0">
        {props.text.split("\n").map((row, index) => {
          const pieces = rowPieces(row);
          const from = next;
          if (ink.awake || ink.range) next += parts(pieces).length;
          return row.trim() ? <Line key={index} pieces={pieces} size={size} look="text-foreground" ink={ink} from={from} /> : <div key={index}> </div>;
        })}
      </div>
    );
  }
  saidKept[+big].set(props.owner, { look, view: built });
  return built as never;
}

/** @jsxImportSource ./size */
import { Animated, Icon, TextInput } from "ardia/widgets";
import { writeText } from "ardia/clipboard";
import { open } from "ardia/tabs";
import { dark as isDark } from "./look";
import { check, flip, isShown, keyOf, learn, setUp, showSettings, signIn, signedIn, stopSigning } from "./accounts";
import { fallbackModel, keyOf as readKey, listModels, read as readEndpoint, save as saveEndpoint } from "./endpoint";
import { after } from "./after";
import { change, choose, effortOf, modelOf, onChatPage, setUsual, state, toggleCareful, toggleSkill } from "./chat";
import { CLI_OFF, cli, watchCli } from "./drive";
import { Choice, Choices, Field, Group, Header, Note, PopUp, PushButton, Row, Switch, blue } from "./form";
import { logoOf } from "./logos";
import { allSkills, refreshSkills } from "./skills";
import { smudge, smudgeSize } from "./smudge";
import { PROVIDERS, effortCalled, provider } from "./providers";
import type { Account, Id, Model, Provider } from "./providers";
import { until } from "./time";
import { takeKeys } from "./typing";
import { rests } from "./usage";
import type { Rest } from "./usage";

let copied = "";
function copy(text: string): void {
  writeText(text).catch(() => {});
  copied = text;
  change({});
  after(1400, () => {
    if (copied !== text) return;
    copied = "";
    change({});
  });
}

function Command(props: { text: string }) {
  const done = copied === props.text;
  return (
    <Field onPress={() => copy(props.text)}>
      <div class="flex-1 min-w-0 truncate font-mono text-[11px] leading-[14px] text-foreground">{props.text}</div>
      <Icon name={done ? "checkmark" : "doc.on.doc"} size={11} color={done ? "foreground" : "muted"} />
    </Field>
  );
}

const lookedFor = new Map<Id, Account["state"]>();
const lookingFor = new Set<Id>();
function again(id: Id): void {
  if (lookingFor.has(id)) return;
  const before = state.accounts[id]?.state ?? "missing";
  lookingFor.add(id);
  change({});
  void check(id, true).then(() => {
    lookingFor.delete(id);
    if (state.accounts[id]?.state === before) lookedFor.set(id, before);
    else lookedFor.delete(id);
    change({});
  });
}

const custom = { baseUrl: "", key: "", model: "", effort: "default", note: "", busy: "", hasKey: false, picking: false };
async function fillCustom(): Promise<void> {
  const kept = await readEndpoint();
  custom.baseUrl = kept.baseUrl;
  custom.model = kept.model;
  custom.effort = kept.effort || "default";
  custom.key = "";
  custom.hasKey = !!(await readKey());
  custom.note = "";
  custom.picking = false;
}

async function keepCustom(): Promise<void> {
  custom.busy = "Saving…";
  custom.note = "";
  change({});
  try {
    await saveEndpoint({ baseUrl: custom.baseUrl, model: custom.model, apiKey: custom.key ? custom.key : undefined, effort: custom.effort });
    custom.key = "";
    custom.hasKey = !!(await readKey());
    await check("openai", true);
    custom.note = signedIn("openai") ? "Ready." : state.accounts.openai?.problem || "Saved.";
  } catch (error) {
    custom.note = error instanceof Error ? error.message : String(error);
  }
  custom.busy = "";
  change({});
}

async function loadCustom(): Promise<void> {
  custom.busy = "Loading…";
  custom.note = "";
  change({});
  try {
    const models = await listModels(custom.baseUrl, custom.key || (await readKey()));
    if (models.length) {
      learn("openai", models);
      if (!custom.model) custom.model = models[0].id;
      custom.note = models.length === 1 ? "1 model." : `${models.length} models.`;
    } else custom.note = "The server didn't list models. Type the model name yourself.";
  } catch (error) {
    custom.note = error instanceof Error ? error.message : "The server didn't list models. Type the model name yourself.";
  }
  custom.busy = "";
  change({});
}

function Box(props: { value: string; placeholder: string; onChange: (value: string) => void }) {
  return <TextInput class="w-full h-[28px] px-[10px] rounded-[8px] border-0 bg-foreground/6 text-[13px] leading-[16px] text-foreground" placeholder={props.placeholder} value={props.value} onChange={props.onChange} />;
}

function Custom() {
  return (
    <div class="flex flex-col gap-[8px] w-full pl-[44px] pr-[12px] pb-[12px]">
      <Note text="A server that speaks the OpenAI API. The address and model stay on this Mac. An API key, if you need one, goes in the Keychain." />
      <Box value={custom.baseUrl} placeholder="http://localhost:11434/v1" onChange={(baseUrl) => ((custom.baseUrl = baseUrl), change({}))} />
      <Box value={custom.key} placeholder={custom.hasKey ? "API key saved in the Keychain" : "API key, if the server wants one"} onChange={(key) => ((custom.key = key), change({}))} />
      <Box value={custom.model} placeholder="Model name" onChange={(model) => ((custom.model = model), change({}))} />
      <div class="flex flex-row items-center w-full">
        <div class="flex-1 text-[13px] leading-[16px] text-foreground">Thinking</div>
        <PopUp text={effortCalled(custom.effort)} onPress={() => ((custom.picking = !custom.picking), change({}))} />
      </div>
      {custom.picking
        ? (state.models.openai.find((one) => one.id === custom.model) ?? fallbackModel(custom.model || "model")).efforts.map((effort) => (
            <Choice
              key={effort}
              text={effortCalled(effort)}
              picked={effort === custom.effort}
              onPress={() => {
                custom.effort = effort;
                custom.picking = false;
                change({});
                if (custom.baseUrl && custom.model) void saveEndpoint({ baseUrl: custom.baseUrl, model: custom.model, effort }).catch(() => {});
                if (state.usual?.provider === "openai") setUsual({ ...state.usual, effort });
                if (state.provider === "openai" && !state.current.messages.length) choose({ effort });
              }}
            />
          ))
        : null}
      {custom.note ? <Note text={custom.note} /> : null}
      <div class="flex flex-row flex-wrap items-center gap-[8px] w-full">
        <PushButton text={custom.busy === "Loading…" ? "Loading…" : "Load models"} onPress={() => void loadCustom()} />
        <PushButton text={custom.busy === "Saving…" ? "Checking…" : "Check"} strong onPress={() => void keepCustom()} />
      </div>
    </div>
  );
}

function Setup(props: { of: Provider; account: Account }) {
  const { of, account } = props;
  if (of.id === "openai") return <Custom />;
  const missing = account.state === "missing";
  return (
    <div class="flex flex-col gap-[8px] w-full pl-[44px] pr-[12px] pb-[12px]">
      {missing ? <Note text={`Paste this in Terminal to add ${of.name}. Then come back here.`} /> : null}
      {missing ? <Command text={of.install} /> : null}
      {missing && of.less ? <Note text={of.less} /> : null}
      {missing && lookedFor.get(of.id) === "missing" ? <Note text="Still not found. Did the line above finish in Terminal without an error?" /> : null}
      {!missing && of.id === "claude" ? <Note text="Paste this in Terminal to sign in. Then come back here." /> : null}
      {!missing && of.id === "claude" ? <Command text={of.signIn} /> : null}
      {!missing && of.id === "claude" && lookedFor.get(of.id) === "out" ? <Note text="Still signed out. A key that is only set in Terminal or in Claude Code’s own settings doesn’t count here." /> : null}
      <div class="flex flex-row flex-wrap items-center gap-[8px] w-full">
        <PushButton text={lookingFor.has(of.id) ? "Checking…" : "Check Again"} strong onPress={() => again(of.id)} />
        <PushButton text="How It Works" onPress={() => void open(of.guide, {}).catch(() => {})} />
      </div>
    </div>
  );
}

function standing(of: Provider, account: Account): string {
  if (state.signing === of.id) return "Finish signing in on the page that opened";
  if (account.problem) return account.problem;
  if (account.state === "checking") return "Checking…";
  if (account.state === "missing") return "Not on this Mac yet";
  if (account.state === "out") return of.id === "openai" ? "Not set up yet" : "Not signed in";
  return account.who || "Signed in";
}

export const Mark = (props: { of: Id; size: number }) => <img class={`shrink-0 size-[${props.size}px]`} src={logoOf(props.of, isDark())} />;

// Smudged until you click it, so a screenshot of this page doesn't give the address away. Until then the address isn't in the view at all.
function Address(props: { of: Id; text: string; wide?: boolean }) {
  const bare = state.bare === props.of;
  const length = Math.min(props.text.length, props.wide ? 44 : 24);
  return (
    <div class="flex flex-row w-full min-w-0">
      <div class="relative min-w-0 h-[14px] cursor-pointer" onClick={() => change({ bare: bare ? null : props.of })}>
        {bare ? <div class="min-w-0 truncate text-[11px] leading-[14px] text-muted">{props.text}</div> : <div class={`w-[${smudgeSize(length) - 12}px] h-[14px]`} />}
        <Animated class="absolute top-[-6px] left-[-6px]" opacity={bare ? 0 : 1} durationMs={140} easing="ease-out">
          <img class={`w-[${smudgeSize(length)}px] h-[29px]`} src={smudge(length, isDark())} />
        </Animated>
      </div>
    </div>
  );
}

// How much is left, like a battery: the bar runs empty.
function Left(props: { of: Rest | null; name: string; wide?: boolean }) {
  const { of, wide } = props;
  const bar = (
    <div class={`${wide ? "flex-1" : "w-full"} min-w-0 h-[4px] rounded-full bg-foreground/10 overflow-hidden`}>
      {of ? <div class={`h-full rounded-full ${of.left <= 10 ? "bg-warning" : blue()} w-[${of.left}%]`} /> : null}
    </div>
  );
  const name = <div class={`shrink-0 text-muted ${wide ? "w-[88px] truncate pr-[8px]" : ""}`}>{props.name}</div>;
  const much = <div class={`shrink-0 text-foreground ${wide ? "w-[54px] text-right" : ""}`}>{of ? `${of.left}% left` : ""}</div>;
  const when = <div class={`truncate text-muted ${wide ? "shrink-0 w-[98px] text-right" : "flex-1 min-w-0"}`}>{of?.resets ? `resets ${until(of.resets, Date.now())}` : ""}</div>;
  if (wide)
    return (
      <div class="flex flex-row items-center w-full h-[18px] text-[11px] leading-[14px]">
        {name}
        {bar}
        {much}
        {when}
      </div>
    );
  return (
    <div class="flex flex-col gap-[4px] w-full text-[11px] leading-[14px]">
      <div class="flex flex-row items-center gap-[6px] w-full">
        {name}
        {when}
        {much}
      </div>
      {bar}
    </div>
  );
}

function LimitsOf(props: { of: Id; wide?: boolean }) {
  const limits = props.of === "claude" ? state.limits : state.others[props.of];
  const all = rests(limits, Date.now());
  const waiting = !all.length && props.of === "claude" && state.reading;
  const rows: { name: string; of: Rest | null }[] = waiting ? ["5 hours", "Week"].map((name) => ({ name, of: null })) : all.map((of) => ({ name: of.name, of }));
  if (!rows.length) return null;
  return (
    <div class={`flex flex-col w-full pl-[44px] pr-[12px] pb-[12px] ${props.wide ? "" : "gap-[8px]"}`}>
      {rows.map(({ name, of }) => (
        <Left key={name} name={name} of={of} wide={props.wide} />
      ))}
    </div>
  );
}

function Person(props: { of: Provider; first: boolean; wide?: boolean }) {
  const { of } = props;
  const account: Account = state.accounts[of.id] ?? { state: "checking", who: "", plan: "", problem: "", at: 0 };
  const signing = state.signing === of.id;
  const hasSetup = account.state === "missing" || (of.id === "claude" && account.state === "out") || of.id === "openai";
  const wide = state.setup === of.id && hasSetup;
  const setUp = () => change({ setup: wide ? null : of.id });
  const act = () => {
    if (signing) return <PushButton text="Cancel" onPress={stopSigning} />;
    if (account.state === "missing") return <PushButton text={wide ? "Close" : "Set Up"} onPress={setUp} />;
    if (account.state === "out") return <PushButton text={wide ? "Close" : of.id === "openai" ? "Set Up" : "Sign In"} onPress={of.id === "claude" || of.id === "openai" ? setUp : () => void signIn(of.id)} />;
    if (account.state === "broken") return <PushButton text="Try Again" onPress={() => void check(of.id, true)} />;
    if (of.id === "openai") return <PushButton text={wide ? "Close" : "Change"} onPress={setUp} />;
    return null;
  };
  const named = account.state === "in" && !signing && !account.problem && account.who.includes("@");
  return (
    <div class="flex flex-col w-full">
      <Row
        first={props.first}
        icon={<Mark of={of.id} size={20} />}
        title={of.name}
        more={[account.state === "in" ? account.plan : "", of.trial ? "Experimental" : ""].filter(Boolean).join(" · ")}
        note={named ? "" : standing(of, account)}
        under={named ? <Address of={of.id} text={account.who} wide={props.wide} /> : null}
      >
        {act()}
      </Row>
      {account.state === "in" && !signing ? <LimitsOf of={of.id} wide={props.wide} /> : null}
      {wide && !signing ? <Setup of={of} account={account} /> : null}
    </div>
  );
}

const LAST = "Last used";
function NewChats(props: { on: Provider[] }) {
  const { usual, picking } = state;
  const model = usual ? modelOf(usual) : undefined;
  const efforts = model?.efforts ?? [];
  const several = props.on.length > 1;
  const flipTo = (what: "model" | "effort") => () => change({ picking: picking === what ? null : what });
  const all = props.on.flatMap((of) => state.models[of.id].filter((one) => isShown(of.id, one)).map((one) => ({ of: of.id, one })));
  return (
    <Group>
      <Row title="Default model" first>
        <PopUp text={model?.name ?? LAST} icon={usual && model && several ? <Mark of={usual.provider} size={13} /> : null} onPress={flipTo("model")} />
      </Row>
      {picking === "model" ? (
        <Choices>
          <Choice text={LAST} picked={!model} onPress={() => setUsual(null)} />
          {all.map(({ of, one }) => (
            <Choice
              key={keyOf(of, one)}
              text={one.name}
              icon={several ? <Mark of={of} size={13} /> : null}
              picked={usual?.provider === of && usual.model === one.id}
              onPress={() => setUsual({ provider: of, model: one.id, effort: usual?.effort ?? state.effort })}
            />
          ))}
        </Choices>
      ) : null}
      {usual && efforts.length > 1 ? (
        <Row title="Thinking">
          <PopUp text={effortCalled(effortOf(usual))} onPress={flipTo("effort")} />
        </Row>
      ) : null}
      {usual && efforts.length > 1 && picking === "effort" ? (
        <Choices>
          {efforts.map((effort) => (
            <Choice key={effort} text={effortCalled(effort)} picked={effort === effortOf(usual)} onPress={() => setUsual({ ...usual, effort })} />
          ))}
        </Choices>
      ) : null}
    </Group>
  );
}

function Models(props: { of: Provider; named: boolean; first: boolean }) {
  const { of } = props;
  const all = state.models[of.id];
  const usual = all.filter((model) => !model.older || isShown(of.id, model));
  const older = all.filter((model) => !usual.includes(model));
  const list: Model[] = state.older ? [...usual, ...older] : usual;
  return (
    <div class={`flex flex-col w-full ${props.first ? "" : "mt-[20px]"}`}>
      {props.named ? (
        <div class="flex flex-row items-center gap-[6px] w-full px-[13px] pb-[6px]">
          <Mark of={of.id} size={12} />
          <Note text={of.name} />
        </div>
      ) : null}
      <Group>
        {list.map((model, index) => (
          <Row key={keyOf(of.id, model)} first={index === 0} title={model.name} note={model.about} onPress={() => flip(of.id, model)}>
            <Switch on={isShown(of.id, model)} />
          </Row>
        ))}
        {older.length ? (
          <Row title={state.older ? "Hide older models" : `${older.length} older ${older.length === 1 ? "model" : "models"}`} onPress={() => change({ older: !state.older })}>
            <Icon name={state.older ? "chevron.up" : "chevron.down"} size={11} color="muted" />
          </Row>
        ) : null}
      </Group>
    </div>
  );
}

export function openSettings(): void {
  showSettings();
  void fillCustom().then(() => change({}));
  void refreshSkills(true).then((changed) => changed && change({}));
  if (!state.keys) takeKeys();
}

export function openSetup(id: Id): void {
  setUp(id);
  if (id === "openai") void fillCustom().then(() => change({}));
  if (!state.keys) takeKeys();
}

export function leave(): void {
  change({ settings: false, setup: null, bare: null, picking: null });
  if (state.keys || onChatPage()) takeKeys(true);
}

export function Back() {
  return (
    <div class={`flex flex-row items-center gap-[7px] h-[28px] pl-[7px] pr-[10px] rounded-[8px] cursor-pointer hover:bg-surface-hover`} onClick={leave}>
      <Icon name="chevron.left" size={11} color="muted" />
      <div class="text-[13px] font-semibold text-foreground">Settings</div>
    </div>
  );
}

function Skills() {
  return (
    <div class="flex flex-col w-full">
      <Header text="Skills" note="Short guides for one job or one website. Type / to call one. Otherwise they're used when they fit." />
      <Group>
        {allSkills().map((skill, index) => (
          <Row key={skill.name} first={index === 0} title={`/${skill.name}`} more={skill.source === "user" ? "Yours" : skill.siteSpecific ? "Site" : ""} note={skill.description} onPress={() => toggleSkill(skill.name)}>
            <Switch on={!state.disabledSkills[skill.name]} />
          </Row>
        ))}
      </Group>
      <div class="px-[13px] pt-[8px]">
        <Note text="To add your own, put its folder with a SKILL.md in ~/.config/ardia/sidekick/skills." />
      </div>
    </div>
  );
}

// The same page beside a website and in the chat's own tab. Only the room around it differs.
function Boosted() {
  if (cli.on !== false) return null;
  watchCli();
  return (
    <div class="flex flex-col w-full">
      <Header text="Command Line is off" />
      <Group>
        <Row first title={CLI_OFF.title} note={CLI_OFF.note} />
      </Group>
    </div>
  );
}

export function Settings(props: { wide?: boolean }) {
  const on = PROVIDERS.filter((of) => signedIn(of.id) && state.models[of.id].length);
  return (
    <div class="flex-1 min-h-0 w-full overflow-y-scroll">
      <div class={`flex flex-col items-center w-full ${props.wide ? "px-[24px] pt-[12px] pb-[40px]" : "px-[12px] pb-[24px]"}`}>
        <div class="flex flex-col w-full max-w-[600px]">
          <Header text="Accounts" first />
          <Group>
            {PROVIDERS.map((of, index) => (
              <Person key={of.id} of={of} first={index === 0} wide={props.wide} />
            ))}
          </Group>
          <Boosted />
          {on.length ? <Header text="New chats" /> : null}
          {on.length ? <NewChats on={on} /> : null}
          <Header text="On websites" />
          <Group>
            <Row first title="Ask before every step" note="Off, pages and links just open, and a card asks once for each site before it clicks or types there. Sending, buying, deleting and the like are always asked." onPress={toggleCareful}>
              <Switch on={state.careful} />
            </Row>
          </Group>
          {on.length ? <Header text="Model menu" note="The models you can pick from in a chat." /> : null}
          {on.map((of, index) => (
            <Models key={of.id} of={of} named={on.length > 1} first={index === 0} />
          ))}
          <Skills />
        </div>
      </div>
    </div>
  );
}

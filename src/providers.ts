// Who can answer: Claude Code, Codex and Antigravity, each through its own program on this Mac and its own sign-in,
// or a custom OpenAI-compatible server. This plugin never sees a password. An optional API key for that server
// is kept in the Keychain, never in plugin storage.
export type Id = "claude" | "codex" | "antigravity" | "openai";
export type Model = { id: string; name: string; full: string; about: string; efforts: string[]; usual: string; older: boolean; room?: number };
export type Account = { state: "checking" | "missing" | "out" | "in" | "broken"; who: string; plan: string; problem: string; at: number };
export type Provider = { id: Id; name: string; program: string; site: string; install: string; signIn: string; guide: string; less: string; trial?: boolean };

export const PROVIDERS: Provider[] = [
  {
    id: "claude",
    name: "Claude",
    program: "claude",
    site: "https://claude.ai/",
    install: "curl -fsSL https://claude.ai/install.sh | bash",
    signIn: "claude auth login",
    guide: "https://code.claude.com/docs/en/setup",
    less: "",
  },
  {
    id: "codex",
    name: "Codex",
    program: "codex",
    site: "https://chatgpt.com/",
    install: "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
    signIn: "codex login",
    guide: "https://developers.openai.com/codex/cli",
    less: "",
    trial: true,
  },
  {
    id: "antigravity",
    name: "Antigravity",
    program: "agy",
    site: "https://antigravity.google/",
    install: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
    signIn: "agy login",
    guide: "https://antigravity.google/docs/cli",
    less: "It answers about the page you’re on, but can’t open tabs, scroll or click.",
    trial: true,
  },
  {
    id: "openai",
    name: "Custom API",
    program: "",
    site: "",
    install: "",
    signIn: "",
    guide: "",
    less: "A server that speaks the OpenAI API, such as Ollama, LM Studio, vLLM or a gateway.",
  },
];
export const provider = (id: Id): Provider => PROVIDERS.find((one) => one.id === id) ?? PROVIDERS[0];
export const isId = (value: unknown): value is Id => PROVIDERS.some((one) => one.id === value);

const claude = (id: string, name: string, full: string, about: string, efforts = ["low", "medium", "high"]): Model => ({ id, name, full, about, efforts, usual: "medium", older: false });
// What the menu shows until Claude Code has told which models this account really has.
export const FIRST: Model[] = [
  claude("fable", "Fable 5.2", "claude-fable-5-2", "For your toughest challenges"),
  claude("opus", "Opus 5.6", "claude-opus-5-6", "For complex work and everyday tasks"),
  claude("sonnet", "Sonnet 5.6", "claude-sonnet-5-6", "Most efficient for simpler tasks"),
  claude("haiku", "Haiku 5.5", "claude-haiku-5-5", "Fastest for quick answers", []),
];

type Fields = { [key: string]: unknown };
export const fields = (value: unknown): Fields => (value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : {});
export const words = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 200) : "");
export const many = (value: unknown): Fields[] => (Array.isArray(value) ? value.map(fields) : []);

const NAMES: { [effort: string]: string } = { default: "Default", none: "Off", minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", extra: "Extra high", max: "Max", ultra: "Ultra" };
export const OPENAI_EFFORTS = ["default", "none", "minimal", "low", "medium", "high", "xhigh", "max"];
export const effortCalled = (effort: string): string => NAMES[effort] ?? (effort ? effort[0].toUpperCase() + effort.slice(1) : "");

const once = (models: Model[]): Model[] => models.filter((model, index) => model.id && model.name && models.findIndex((other) => other.id === model.id) === index).slice(0, 60);

// Claude Code's own list. "default" is one of the others under another name, so it is left out.
export function claudeModels(list: unknown): Model[] {
  return once(
    many(list)
      .filter((item) => item.value !== "default" && item.disabled !== true)
      .map((item) => {
        const efforts = item.supportsEffort === true && Array.isArray(item.supportedEffortLevels) ? item.supportedEffortLevels.map(words).filter(Boolean) : [];
        return { id: words(item.value), name: words(item.displayName), full: words(item.resolvedModel) || words(item.value), about: words(item.description), efforts, usual: efforts.includes("medium") ? "medium" : (efforts[0] ?? ""), older: item.overflow === true };
      }),
  );
}

// How many tokens a chat can have. There is no agreed name for it.
const ROOM = ["context_length", "max_model_len", "max_context_length", "context_window", "context_size"];
const roomIn = (item: Fields): number => [...ROOM.map((name) => item[name]), fields(item.meta).n_ctx].find((size): size is number => typeof size === "number" && size > 0) ?? 0;

// A custom server may advertise reasoning.supported_efforts. "default" means leave reasoning_effort out, so a server that doesn't know the field still answers.
export function openaiModels(list: unknown): Model[] {
  return once(
    many(list).map((item) => {
      const id = words(item.id) || words(item.name);
      const reasoning = fields(item.reasoning);
      const advertised = Array.isArray(reasoning.supported_efforts) ? reasoning.supported_efforts.map(words).filter((effort) => effort && effort !== "default") : [];
      const efforts = ["default", ...(advertised.length ? advertised : OPENAI_EFFORTS.filter((effort) => effort !== "default"))];
      return { id, name: id, full: id, about: words(item.owned_by), efforts: efforts.filter((effort, index) => efforts.indexOf(effort) === index), usual: "default", older: false, ...(roomIn(item) ? { room: roomIn(item) } : {}) };
    }),
  );
}

export function codexModels(list: unknown): Model[] {
  return once(
    many(list)
      .filter((item) => item.hidden !== true)
      .map((item) => {
        const id = words(item.model) || words(item.id);
        return { id, name: words(item.displayName) || id, full: id, about: words(item.description), efforts: many(item.supportedReasoningEfforts).map((one) => words(one.reasoningEffort)).filter(Boolean), usual: words(item.defaultReasoningEffort), older: false };
      }),
  );
}

// An option of a session: its choices come as one list, or in groups.
export function choicesOf(options: unknown, id: string): { now: string; list: { value: string; name: string; about: string }[] } {
  const option = many(options).find((one) => one.id === id) ?? {};
  const flat = many(option.options).flatMap((one) => (Array.isArray(one.options) ? many(one.options) : [one]));
  return { now: words(option.currentValue), list: flat.map((one) => ({ value: words(one.value), name: words(one.name) || words(one.value), about: words(one.description) })).filter((one) => one.value) };
}

export function antigravityModels(options: unknown): Model[] {
  const efforts = choicesOf(options, "thought_level");
  return once(choicesOf(options, "model").list.map(({ value, name, about }) => ({ id: value, name, full: value, about, efforts: efforts.list.map((one) => one.value), usual: efforts.now, older: false })));
}

export const PLANS: { [plan: string]: string } = { max_5x: "Max 5x", max_20x: "Max 20x", max: "Max", pro: "Pro", plus: "Plus", team: "Team", enterprise: "Enterprise", free: "Free", go: "Go", business: "Business", edu: "Edu", apiKey: "API key" };
export const planCalled = (plan: string): string => PLANS[plan] ?? plan.replace(/[_-]+/g, " ").replace(/^./, (first) => first.toUpperCase());

export function claudeAccount(answer: unknown, now: number): Account {
  const data = fields(answer);
  const key = data.authMethod !== "claude.ai" && words(data.authMethod) !== "";
  if (data.loggedIn !== true) return { state: "out", who: "", plan: "", problem: "", at: now };
  return { state: "in", who: words(data.email) || (key ? "Signed in with a key" : ""), plan: planCalled(words(data.planTier) || words(data.subscriptionType)), problem: "", at: now };
}

export function codexAccount(answer: unknown, now: number): Account {
  const data = fields(answer);
  const account = fields(data.account);
  const none = data.account === null || data.account === undefined;
  if (none && data.requiresOpenaiAuth !== false) return { state: "out", who: "", plan: "", problem: "", at: now };
  const plan = account.type === "chatgpt" ? words(account.planType) : "";
  return { state: "in", who: words(account.email) || (account.type === "apiKey" ? "Signed in with an API key" : ""), plan: plan && plan !== "unknown" ? `ChatGPT ${planCalled(plan)}` : "", problem: "", at: now };
}

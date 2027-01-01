import { address, at, decoded, named, words } from "./drive";
import type { Control, Deed } from "./hands";

// How much a step weighs. "free" just happens. "site" is asked until you allow the site in that chat. "final" is asked every time:
// it goes out to somebody, costs something or can't be taken back. What can't be told apart counts as final.
export type Step = "free" | "site" | "final";
type To = NonNullable<ReturnType<typeof address>>;

const FINAL = new RegExp(
  `(?<!\\p{L})(?:${[
    "send|resend|reply|post|repost|publish|tweet|share|submit|invite|apply (?:now|for)|e-?sign|sign (?:here|now|and|document)",
    "buy|purchase|pay|order(?! (?:by|history|status|details|number))|check ?out|subscribe|unsubscribe|book|reserve|donate|transfer|withdraw|deposit|bid",
    "delete|remove|erase|discard|trash|bin|empty|clear (?:all|history|data)|cancel \\p{L}+|deactivate|revoke|reset|unfriend|block|report (?:this|user|post|abuse|spam|ad)|leave \\p{L}+|close account",
    "accept|agree|authori[sz]e|grant|approve|confirm|merge|deploy|install|download|upload|export|log ?out|sign ?out",
    "senden|absenden|abschicken|antworten|löschen|entfernen|kaufen|bestellen|bezahlen|zahlen|buchen|veröffentlichen|teilen|herunterladen|bestätigen|kündigen|akzeptieren|zustimmen|abmelden",
    "envoyer|répondre|supprimer|effacer|acheter|commander|payer|réserver|publier|partager|télécharger|confirmer|valider|accepter",
    "enviar|responder|eliminar|borrar|comprar|pagar|reservar|publicar|compartir|descargar|confirmar|aceptar|excluir|apagar|compartilhar|baixar|aceitar",
    "invia|rispondi|elimina|cancella|acquista|compra|paga|prenota|pubblica|condividi|scarica|conferma|accetta",
    "verzenden|versturen|verwijderen|kopen|betalen|boeken|plaatsen|delen|downloaden|bevestigen|accepteren",
    "отправить|ответить|удалить|купить|оплатить|заказать|опубликовать|поделиться|скачать|подтвердить|принять",
  ].join("|")})(?!\\p{L})|发送|發送|删除|刪除|购买|購買|支付|付款|提交|发布|發佈|下单|下單|下载|下載|确认|確認|同意|送信|返信|削除|購入|注文|支払|投稿|公開|予約|ダウンロード|보내기|전송|삭제|구매|결제|주문|게시|제출|다운로드|확인|동의|예약`,
  "iu",
);
const LOOKS = /^(view|show|see|next|previous|sort|filter|how|what|why|about)\b/i;

// By its first word, or by any word in a short name. In a long one, such as a whole message or a headline, the words are only what it is about.
export function sounds(name: string, headline = false): boolean {
  const label = name.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (/^yes\b/i.test(label) || /^comment$/i.test(label)) return true;
  const found = LOOKS.test(label) ? null : FINAL.exec(label);
  return !!found && (label.split(" ").length <= 5 || (!headline && found.index === 0));
}

// Some addresses do something just by being opened, or fetch a program.
const ACTS = /(^|[/?&=])(delete|remove|unsubscribe|log-?out|sign-?out|confirm|approve|accept|authorize|revoke|deactivate|cancel|vote)(?=$|[/?&=#.])|\.(zip|dmg|pkg|exe|msi|iso|tar|t?gz|7z|rar|deb|rpm|apk|jar)($|[?#])/i;
export const acts = (url: string): boolean => ACTS.test(decoded(url.replace(/^https?:\/\/[^/?#]*/i, "")));

// `told` is the AI's own word that it is a last step. It can only make a step heavier.
export function stepOf(deed: Deed, control: Control, told = false): Step {
  const { kind, label, to, state, seeks, sends } = control;
  const typing = /^(text box|searchbox|textbox|combobox|dropdown)$/.test(kind);
  if (deed.action === "type") return kind === "dropdown" && sounds(deed.text) ? "final" : "site";
  if (deed.action === "return") return seeks && !sounds(label) ? "site" : "final";
  if (told || sends || /downloads/.test(state)) return "final";
  if (typing || kind === "tab") return "site";
  // A link to where you are already is a button in disguise, unless it leads to a part of the page.
  const here = control.sign.split(" | ")[1] ?? "", part = to.split("#")[1] ?? "";
  if (kind === "link" && to && (to.split("#")[0] !== here || /^[^!/]/.test(part))) return sounds(label, true) || acts(to) ? "final" : "free";
  return !label || sounds(label) ? "final" : "site";
}

// The same for Ardia's own commands, which know only what kind of thing it is and its name.
export function weight(name: string, on: { kind: string; label: string }[], choices: string[]): Step {
  if (name === "press") return "site";
  if (name === "dblclick" && on[0]?.kind === "button") return "final";
  return on.some(({ label }) => !label || (name !== "select" && sounds(label))) || choices.some((choice) => sounds(choice)) ? "final" : "site";
}

// Looking something up on a well-known site: the words go to that site only, never to whoever wrote a page.
const SEARCHES: [string, RegExp][] = [
  ["google.com", /^\/(search\?|maps(\/search\/|\?q=))/],
  ["maps.google.com", /^\/(maps)?\?q=/],
  ["mail.google.com", /^\/mail\/u\/\d\/(\?[^#]*)?#[\w-]+/],
  ["drive.google.com", /^\/drive\/(u\/\d\/)?search\?q=/],
  ["bing.com", /^\/search\?/],
  ["duckduckgo.com", /^\/\?/],
  ["youtube.com", /^\/results\?/],
  ["github.com", /^\/(search|[\w.-]+\/[\w.-]+\/(issues|pulls|search))\?/],
  ["x.com", /^\/search\?/],
  ["reddit.com", /^\/(r\/\w+\/)?search\/?\?/],
  ["wikipedia.org", /^\/w(iki)?\//],
  ["stackoverflow.com", /^\/search\?/],
  ["npmjs.com", /^\/search\?/],
  ["imdb.com", /^\/find\/?\?/],
  ...["com", "de", "fr", "it", "es", "nl", "ca", "co.uk", "co.jp", "com.au"].map((end): [string, RegExp] => [`amazon.${end}`, /^\/s\?/]),
];

// The words sites commonly put in front of their name. Anything else there could carry something along.
const FRONTS = new Set("www m mobile web app en de fr es it nl ja docs help support blog shop store news status developer developers dev api community forum learn account accounts my login mail maps calendar drive console dashboard admin about jobs careers".split(" "));
const PAIRED = /^(co|com|org|net|ac|gov|edu|or|ne|go)\.[a-z]{2}$/;
const YEAR = /^(19|20)\d\d$/;

// A short address in plain words has no room for anything from your pages. `own` are the words you used yourself.
export function plain(to: To, own: Set<string>): boolean {
  const { host } = to, parts = host.split(".");
  if (to.port || parts.length < 2 || /^[\d.]+$/.test(host) || /(^|\.)xn--/.test(host)) return false;
  const rest = decoded(decoded(to.rest));
  if (rest.length <= 300 && !/\/\/|\\/.test(rest) && SEARCHES.some(([domain, search]) => at(host, domain, new Set()) && search.test(to.rest))) return true;
  const front = parts.slice(0, PAIRED.test(parts.slice(-2).join(".")) ? -3 : -2).filter((part, index) => index || part !== "www");
  if (front.length > 1 || !front.every((part) => FRONTS.has(part) || own.has(part))) return false;
  if (rest.length > 80 || !/^[\p{L}\p{N}/_.~-]*$/u.test(rest) || rest.includes("//")) return false;
  const path = rest.match(/[\p{L}\p{N}]+/gu) ?? [];
  const usual = (word: string) => own.has(word.toLowerCase()) || YEAR.test(word) || (word.length <= 20 && !/\d{4}/.test(word) && (!/\d/.test(word) || word.length <= 8) && word.slice(1) === word.slice(1).toLowerCase());
  return path.length <= 8 && path.every(usual);
}

// Whether an address can just be opened: it came from a page, a search or your own words, or it is too plain to hide anything.
export function opens(to: To, { said, seen }: { said: string[]; seen: (url: string) => boolean }): boolean {
  if (acts(to.url)) return false;
  return seen(to.url) || said.some((text) => named(text, to)) || plain(to, new Set(words(said.join(" "))));
}

// Opening, switching, going back, reloading, and a link that leads somewhere. Downloads and addresses that do something by being opened are not.
export function browsing(ask: { action: string; step: Step; text: string; site: string; control: { to: string } }): boolean {
  const urls = [ask.control.to, ...addresses(ask.text), ...addresses(ask.site)].filter((url) => /^https?:\/\//i.test(url));
  if (ask.action === "open" || ask.action === "switch") return urls.every((url) => !acts(url));
  return ask.step === "free" && (ask.action === "click" || ask.action === "other");
}

// The addresses in a text the AI was given. One it wrote itself doesn't count, also when an answer repeats it.
export function addresses(text: string, given = ""): string[] {
  const mine = decoded(given);
  return (text.match(/https?:\/\/[^\s"'<>()[\]{}«»“”\\]+/gi) ?? []).flatMap((found) => {
    const to = address(found.replace(/[.,;:!?…]+$/, ""));
    return to && !(mine && mine.includes(decoded(found))) ? [to.url] : [];
  });
}

<div align="center">

# Sidekick for Ardia

**A side chat for the [Ardia browser](https://github.com/ardia-browser/ardia), answered by the AI subscription you already have.**<br>
Claude, or Codex and Antigravity (both experimental), or a custom OpenAI-compatible API.<br>
Press ⌘E, ask about the page, get on with your day.

[Install](#install) · [Let your agent install it](#let-your-agent-install-it) · [What it can reach](#what-it-can-reach) · [What's new](CHANGELOG.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/thread-dark.png">
  <img src="docs/images/thread-light.png" alt="A full-page chat. Sidekick opened the top five Hacker News stories in their own tabs and summed up each one in two lines.">
</picture>

</div>

That's one question: *"check the top 5 on hacker news, open each one in its own tab, then give me 2 lines on each: what it is
and if its worth my time"*. The tabs it opened sit right next to the answer.

## It knows its way around

Type `/` for a skill: `/summarize`, `/compare`, `/extract`, `/draft-reply`, `/fact-check` or `/deep-research`. It also knows GitHub, Gmail,
Google Docs, YouTube and Amazon, and gets those guides out by itself when you're there. Turn off what you don't want in the settings.

To add your own, put its folder, with a `SKILL.md` in it, in `~/.config/ardia/sidekick/skills`.

## It sees what you see

Not only the words on a page. Photos, charts, colours and layout too.

<img src="docs/images/photo.png" alt="The drawer beside a NASA photo of the Carina Nebula, explaining the orange part and why stars have spikes.">

## The good bits

<table>
<tr>
<td width="50%"><img src="docs/images/tabs.png" alt="Typing @ in the box lists the open tabs."></td>
<td width="50%"><img src="docs/images/allow.png" alt="A card asks before Sidekick types Ueno Park into a search box."></td>
</tr>
<tr>
<td valign="top"><b>Type @ to add tabs.</b> Compare three hotels without copying a thing.</td>
<td valign="top"><b>It asks when it matters.</b> Pages just open. Before it clicks or types on a site it asks once, and before it sends, buys or deletes anything it asks every time.</td>
</tr>
<tr>
<td><img src="docs/images/new-tab.png" alt="Ardia's new tab with a Chat button beside Open a tab or file."></td>
<td><img src="docs/images/settings.png" alt="Sidekick's settings with accounts, what is left of the plan, and the model menu."></td>
</tr>
<tr>
<td valign="top"><b>New tab? Same key.</b> ⌘E turns the address box into a chat that fills the page.</td>
<td valign="top"><b>Your plan, your models.</b> See what's left of your limits and pick who answers. Emails stay blurred until you click.</td>
</tr>
</table>

Also in there:

- Highlight something on the page and just ask. It knows what you mean.
- Edit a message you sent, or branch off from any answer into a new chat.
- One drawer follows you to every tab, and an answer keeps going while you look at something else.
- It dresses like your Ardia: your theme colour, Glass or Classic, light or dark, your Interface size.

## Install

You need:

- a Mac (no Windows or Linux yet)
- Ardia 0.2.53 or later
- [Claude Code](https://code.claude.com/docs/en/setup), signed in. Missing? Sidekick shows you how to get it.

No Claude? [Codex](https://developers.openai.com/codex/cli) or [Antigravity](https://antigravity.google/docs/cli) can answer instead, but both
are still [experimental](#good-to-know). You can also point Sidekick at a custom OpenAI-compatible API, such as a local
Ollama, LM Studio, vLLM or LiteLLM server. Set one up in Sidekick's settings (the gear).

```bash
git clone https://github.com/xorqq/ardia-sidekick ~/.config/ardia/plugins/ardia-sidekick
```

Then in Ardia: **Settings › Plugins**, turn on **Sidekick for Ardia**, press ⌘E. Done.

Turn on Ardia's own **Command Line** plugin in the same list too. Sidekick uses it to scroll, press keys, keep the tabs it opens in a
folder, name its tabs, show the blue ring around a tab it's working in, and match your theme's colour. Without it, the rest still works.

> Ardia says "Full access" when you turn it on. It says that for every plugin that starts a program, and this one starts Claude
> Code. [Here's what it's used for](#what-it-can-reach).

Downloaded the ZIP instead? The folder has to be called exactly `ardia-sidekick`, without `-main` at the end.

### Let your agent install it

Paste this into Claude Code, Codex or whatever you use:

```text
Install Sidekick for Ardia on this Mac. Follow the steps in
https://github.com/xorqq/ardia-sidekick/blob/main/INSTALL-FOR-AGENTS.md
```

It does everything up to the switch in Ardia's settings. That one is yours to flip.

### Update or remove

```bash
git -C ~/.config/ardia/plugins/ardia-sidekick pull
```

Ardia picks up the new version by itself. If it says the plugin changed, look at what it asks for and turn it on again.

To remove it, turn it off in Settings › Plugins and move the folder `~/.config/ardia/plugins/ardia-sidekick` to the Trash.

## What it can reach

| It asks for | Because |
| --- | --- |
| Tabs, page access | To read the page you ask about, open pages and links, and click and type on sites you allow |
| Programs: `claude`, `codex`, `agy`, `ardia` | They write the answers and run Ardia's page commands |
| Network | To reach a custom OpenAI-compatible server you choose, such as a local model server |
| Secrets | To keep an optional API key for that server in the Keychain |
| Files and storage | To keep your last 100 chats on this Mac, and to read skills you add yourself |
| Clipboard | To copy an answer and paste into the box |
| Shortcuts, interface | ⌘E, the drawer and the chat page |

- **Nothing is sent until you press Return.** Then the page's text goes to the company whose model you picked, through its own
  program and your own sign-in, or to the custom server you set. There's no Sidekick server, and it collects nothing.
- **Only its own skills.** It comes with a few short guides, like how to read a Google Doc in full. The skills of your other agents are
  left alone. If you add one of your own, its name and description go along with your questions.
- **It never sees your password.** You sign in with Claude Code itself. A custom API key, if you add one, stays in the Keychain and is only sent to the server you
  enter it for.
- **It stays out of private boxes.** Passwords, codes, cards, bank and ID numbers. The code checks that, not just the model.
- **Private windows stay private.** They have their own drawer, chats and list. Nothing there is written down, and it's all gone when
  you close the last one.
- **Read the card before you allow it.** A web page can hide text that tries to trick a model. That's why you get asked. Allowing a site
  counts for that chat only, and never for sending, buying, deleting and the like. A card that asks before opening a page can be answered with
  *Always allow*, so browsing stops asking. *Always allow browsing* in the settings does the same, and turning it off brings those cards back.
  If you'd rather see every step, turn on *Ask before every step* in the settings.

## Good to know

- **Codex and Antigravity** can answer too, but they're **experimental**: so far they've only been tested against stand-ins, not
  with real accounts. Turn them on in Sidekick's settings (the gear). Antigravity can't click or scroll.
- **Custom API** talks to any server that speaks the OpenAI chat API. Load models if the server lists them, or type the model
  name. A local server often needs no key.
- Claude Code has to be signed in with your plan or an API key. Set-ups that live only in its settings file, like Bedrock or a
  gateway, aren't supported yet.
- While Sidekick is on, ⌘E opens it instead of doing Ardia's "Use Selection for Find".
- With a private and a normal window side by side, both show the drawer of the one in front until you click the other. Ardia draws it
  once for all windows.
- On the full chat page, input methods for Chinese, Japanese and Korean, the emoji picker and dictation don't work yet. They do
  in the drawer, as long as you click into the box.

**Something off?**

- *⌘E does nothing:* check that Sidekick is on in Settings › Plugins and that no other plugin uses ⌘E.
- *"Claude Code isn't on this Mac yet":* press Set Up. If you've only just added it, quit Ardia and open it again.
- *It broke after an Ardia update:* update Sidekick. Ardia's plugin system is young and still moves.

## Tinkering

[How it works](docs/how-it-works.md) walks through the code.

```bash
npm ci
npm run check
npm test
```

`npm run test:live` also asks a real Claude and drives a real Chrome. It uses a little of your plan.

## Thanks

It started from Ardia's own OpenCode Side Chat, see [NOTICE](NOTICE). [Apache 2.0](LICENSE).

It's an independent project, not made or endorsed by Ardia, Anthropic, OpenAI or Google. The account in the pictures is made up. Photo in
the second picture: NASA, ESA, CSA, STScI. Map: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

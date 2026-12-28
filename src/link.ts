import type { Call, StreamEvent } from "./claude";

// One running program that answers a chat. Each speaks its own language; the chat only knows this.
// A custom API has no program: the chat talks to it through the local hooks on the same object.
// `room` is how many tokens the model can hold, where that is known.
export type Wanted = { session: string; model: string; effort: string; folder: string; private: boolean; skills?: string; room?: number };
export type Link = {
  program: string;
  args: string[];
  open(): string;
  hear(line: string): StreamEvent[];
  ask(text: string, picture: string | null): string;
  answer(call: Call, result: unknown): string;
  // Only Claude Code makes titles and tells these when asked. The others tell by themselves, or not at all.
  title?(about: string): string;
  room?(): string;
  limits?(): string;
};

export const say = (message: { [key: string]: unknown }): string => `${JSON.stringify(message)}\n`;

export function heard(line: string): { [key: string]: unknown } | null {
  try {
    const message = JSON.parse(line);
    return message !== null && typeof message === "object" && !Array.isArray(message) ? message : null;
  } catch {
    return null;
  }
}

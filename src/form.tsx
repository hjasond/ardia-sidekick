/** @jsxImportSource ./size */
// The parts Ardia's own settings are made of, with its sizes (v0.2.53): crates/ardia-ui/src/primitives/list/row.rs and list.rs,
// controls/forms.rs and controls/buttons.rs. Colours come from the browser theme, so they change along with it. The few that
// plugins aren't told are the fixed ones in crates/ardia-theme/src/tokens.rs. Its real switches and menus are macOS's own, and out of reach here.
import { Animated, Icon } from "ardia/widgets";
import { dark as isDark } from "./look";

type Kids = { children?: unknown };
const lit = () => (isDark() ? "bg-foreground/10 hover:bg-foreground/14" : "bg-foreground/6 hover:bg-foreground/9");
// What stands on a strong button, as Ardia's `on_go`. The theme's own background is see-through in Glass, and would come out grey.
export const onInk = (): "#000000" | "#ffffff" => (isDark() ? "#000000" : "#ffffff");
export const blue = () => (isDark() ? "bg-[#0a84ff]" : "bg-[#007aff]");

export const Note = (props: { text: string }) => <div class="w-full text-[11px] leading-[14px] text-muted">{props.text}</div>;

export function Header(props: { text: string; note?: string; first?: boolean }) {
  return (
    <div class={`flex flex-col gap-[2px] w-full px-[13px] mb-[8px] ${props.first ? "mt-[8px]" : "mt-[24px]"}`}>
      <div class="text-[13px] leading-[16px] font-semibold text-foreground">{props.text}</div>
      {props.note ? <Note text={props.note} /> : null}
    </div>
  );
}

export const Group = (props: Kids) => <div class="flex flex-col w-full rounded-[12px] border border-foreground/5 bg-subtle">{props.children as never}</div>;
export const Divider = () => <div class="h-px mx-[12px] bg-border" />;

export function Row(props: { title: string; more?: string; note?: string; under?: unknown; icon?: unknown; first?: boolean; onPress?: () => void } & Kids) {
  return (
    <div class="flex flex-col w-full">
      {props.first ? null : <Divider />}
      <div class={`relative flex flex-row items-center gap-[12px] w-full min-h-[40px] px-[12px] py-[8px] ${props.onPress ? "cursor-pointer" : ""}`} onClick={props.onPress}>
        {(props.icon ?? null) as never}
        <div class="flex flex-col flex-1 min-w-0 gap-[2px]">
          <div class="flex flex-row items-center gap-[6px] w-full text-[13px] leading-[16px]">
            <div class={`text-foreground ${props.more ? "shrink-0" : "min-w-0 truncate"}`}>{props.title}</div>
            {props.more ? <div class="flex-1 min-w-0 truncate text-muted">{props.more}</div> : null}
          </div>
          {props.note ? <Note text={props.note} /> : null}
          {(props.under ?? null) as never}
        </div>
        {props.children as never}
      </div>
    </div>
  );
}

export function Switch(props: { on: boolean }) {
  const off = isDark() ? "bg-foreground/14" : "bg-foreground/10";
  return (
    <div class={`relative shrink-0 w-[26px] h-[15px] rounded-full ${props.on ? blue() : off}`}>
      <Animated class="absolute top-[1px] size-[13px] rounded-full bg-white border-[0.5px] border-[rgba(0,0,0,0.12)]" x={props.on ? 12 : 1} durationMs={130} easing="ease-out" />
    </div>
  );
}

export function PopUp(props: { text: string; icon?: unknown; onPress: () => void }) {
  const hover = isDark() ? "hover:bg-foreground/14" : "hover:bg-foreground/9";
  return (
    <div class={`shrink min-w-0 flex flex-row items-center gap-[4px] h-[28px] max-w-[55%] pl-[6px] pr-[2px] mr-[-2px] rounded-[8px] text-[13px] leading-[16px] text-foreground cursor-pointer ${hover}`} onClick={() => props.onPress()}>
      {(props.icon ?? null) as never}
      <div class="min-w-0 truncate">{props.text}</div>
      <div class="shrink-0 w-[10px] h-[14px] flex items-center justify-center">
        <Icon name="chevron.up.chevron.down" size={9} color="muted" />
      </div>
    </div>
  );
}

// What a popup button offers, laid out in the group under it.
export function Choice(props: { text: string; picked: boolean; icon?: unknown; onPress: () => void }) {
  return (
    <div class="flex flex-row items-center gap-[7px] w-full h-[28px] px-[8px] rounded-[7px] text-[13px] leading-[16px] text-foreground cursor-pointer hover:bg-surface-hover" onClick={() => props.onPress()}>
      <div class="shrink-0 w-[14px] flex items-center justify-center">{props.picked ? <Icon name="checkmark" size={10} color="foreground" /> : null}</div>
      {(props.icon ?? null) as never}
      <div class="flex-1 min-w-0 truncate">{props.text}</div>
    </div>
  );
}
export const Choices = (props: Kids) => (
  <div class="flex flex-col w-full">
    <Divider />
    <div class="flex flex-col w-full p-[4px]">{props.children as never}</div>
  </div>
);

export function PushButton(props: { text: string; strong?: boolean; onPress: () => void }) {
  const look = props.strong ? `bg-foreground/92 text-[${onInk()}] hover:bg-foreground` : `text-foreground ${lit()}`;
  return (
    <div class={`shrink-0 flex items-center justify-center h-[28px] px-[10px] rounded-[8px] text-[13px] leading-[16px] cursor-pointer ${look}`} onClick={() => props.onPress()}>
      {props.text}
    </div>
  );
}

export const Field = (props: Kids & { onPress: () => void }) => (
  <div class={`flex flex-row items-center gap-[8px] w-full h-[28px] pl-[10px] pr-[8px] rounded-[8px] cursor-pointer ${lit()}`} onClick={() => props.onPress()}>
    {props.children as never}
  </div>
);

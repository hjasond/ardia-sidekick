/** @jsxImportSource ./size */
import type { ViewContext } from "ardia/ui";
import { Modal, NativeSlot } from "ardia/widgets";
import { after } from "./after";
import { drawerFits, onChatPage, state } from "./chat";
import { escape, hearKey, takeKeys } from "./typing";

type Spot = { x: number; y: number };
type Props = { around?: boolean; windowId?: string };

let pressed: Spot = { x: 0, y: 0 };

// A click on the chat page can take the keyboard away, so take it back, but not after dragging over text to pick it.
function clicked(at: Spot): void {
  if (Math.abs(at.x - pressed.x) + Math.abs(at.y - pressed.y) > 4) return;
  // In the settings a text field that was clicked keeps it.
  after(0, () => void (onChatPage() && (state.keys || !state.settings) && takeKeys(true)));
}

// Its own view on purpose: a key that lands while a view is being redrawn is lost, and this one hardly ever is.
export default function Ears(props: Props, cx: ViewContext<Props>) {
  state.ears.set(`${props.around ? "page" : "side"} ${props.windowId ?? ""}`, () => cx.notify());
  const mine = props.around ? onChatPage() : state.open && drawerFits();
  return (
    <div
      class="relative size-full"
      onKeyDown={hearKey}
      onMouseDown={props.around ? (at: Spot) => void (pressed = at) : undefined}
      onMouseUp={props.around ? clicked : undefined}
    >
      {props.around ? <NativeSlot /> : null}
      {mine && state.grab ? (
        <div class="absolute top-0 left-0 size-[1px] overflow-hidden opacity-0">
          <Modal key={`take-${state.grab}`} open onConfirm={() => takeKeys(true)} onDismiss={escape} />
        </div>
      ) : null}
    </div>
  );
}

import { type MouseEvent, type PointerEvent, type SyntheticEvent, useRef } from 'react';

/** How long a finger rests before it counts as a long press (Android's own timeout). */
export const LONG_PRESS_MS = 500;
/** How far it may drift meanwhile, in CSS pixels, before it counts as a scroll. */
const DRIFT = 10;
/** How soon after the finger lifts a click still belongs to the long press. */
const CLICK_AFTER_MS = 400;

/**
 * Whether the event happened on the pressed element itself. React passes up the events
 * of what it holds even when they happen elsewhere: the menu a press opens (a sheet at
 * the end of the page) and its dialogs. Those are theirs.
 */
function onElement(event: SyntheticEvent): boolean {
  const target = event.target;
  return (
    target instanceof Element &&
    event.currentTarget.contains(target) &&
    target.closest('dialog, [role="menu"]') === null
  );
}

/**
 * A long press on touch, or a right click with a mouse (the context menu key too), calls
 * `onLongPress`; a tap that ends a long press then opens nothing. Spread the handlers on
 * the element pressed. A long press needs a button as well (see NovelCard), for keyboards
 * and screen readers.
 */
export function useLongPress(onLongPress: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const origin = useRef<{ x: number; y: number } | null>(null);
  // Set once a press opened something, until the click its lifting may send.
  const swallowClick = useRef(false);

  const cancel = () => {
    clearTimeout(timer.current);
    origin.current = null;
  };

  return {
    onPointerDown(event: PointerEvent) {
      if (!onElement(event)) return;
      swallowClick.current = false;
      if (event.pointerType === 'mouse' || !event.isPrimary) return;
      origin.current = { x: event.clientX, y: event.clientY };
      timer.current = setTimeout(() => {
        origin.current = null;
        swallowClick.current = true;
        onLongPress();
      }, LONG_PRESS_MS);
    },
    onPointerMove(event: PointerEvent) {
      const start = origin.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > DRIFT) cancel();
    },
    onPointerUp() {
      cancel();
      if (swallowClick.current) {
        setTimeout(() => {
          swallowClick.current = false;
        }, CLICK_AFTER_MS);
      }
    },
    onPointerCancel: cancel,
    // Android's WebView sends this on a long press as well; opening twice changes nothing.
    onContextMenu(event: MouseEvent) {
      if (!onElement(event)) return;
      event.preventDefault();
      cancel();
      onLongPress();
    },
    onClickCapture(event: MouseEvent) {
      if (!swallowClick.current || !onElement(event)) return;
      swallowClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}

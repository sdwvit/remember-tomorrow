import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function ContextMenu({ x, y, close, children }: {
  x: number;
  y: number;
  close: () => void;
  children: ReactNode;
}) {
  const menu = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) {
        close();
      }
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", escape, true);
    };
  }, [close]);

  return createPortal(
    <div
      ref={menu}
      role="menu"
      className="menu__context-menu"
      style={{
        [x > window.innerWidth / 2 ? "right" : "left"]: Math.min(x, window.innerWidth - x),
        [y > window.innerHeight / 2 ? "bottom" : "top"]: Math.min(y, window.innerHeight - y),
      }}
    >
      {children}
    </div>,
    document.body,
  );
}

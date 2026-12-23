import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// One scrollbar look for the whole game (ui.css). No component stylesheet may restyle it.
const src = resolve(__dirname, "../../../src");
const css = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) {
      return css(resolve(d, e.name));
    }
    if (e.name.endsWith(".css")) {
      return [resolve(d, e.name)];
    }
    return [];
  });

describe("shared scrollbar style", () => {
  it("is defined once, for every element, in components/common/ui.css", () => {
    const ui = readFileSync(resolve(src, "components/common/ui.css"), "utf8");
    expect(ui).toMatch(/\*::-webkit-scrollbar-thumb/);
    expect(ui).toMatch(/\*::-webkit-scrollbar-track/);
    for (const f of css(src)) {
      if (!f.endsWith("components/common/ui.css")) {
        expect(readFileSync(f, "utf8"), f).not.toMatch(/scrollbar/);
      }
    }
  });
  it("the thumb cannot vanish: no vertical border, a minimum length", () => {
    const ui = readFileSync(resolve(src, "components/common/ui.css"), "utf8");
    const thumb = /\*::-webkit-scrollbar-thumb\s*{([^}]*)}/.exec(ui)![1];
    expect(thumb).toMatch(/border-width:\s*0 2px/);
    expect(thumb).toMatch(/min-height:\s*28px/);
  });
  it("narrow window: the menu keeps its centre column reachable", () => {
    const m = readFileSync(resolve(src, "screens/menu/MainMenu/MainMenu.css"), "utf8");
    expect(m).toMatch(/zoom:\s*var\(--menu-k/);
    expect(m).toMatch(/data-menu-races="0"\][^}]*display:\s*none/);
    expect(m).toMatch(/\.menu__main\s*{\s*overflow:\s*auto hidden/);
  });
});

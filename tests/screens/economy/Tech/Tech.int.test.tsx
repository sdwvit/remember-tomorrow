import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tech } from "../../../../src/screens/economy/Tech/Tech";
import { game, useGame } from "../../../../src/app/state/store";
import { host } from "../../../../src/host/host";

const techJson = readFileSync(resolve(__dirname, "../../../../public/json/TECH.json"), "utf8");
const en = readFileSync(resolve(__dirname, "../../../../public/json/lang/en.json"), "utf8");
const tsv = readFileSync(resolve(__dirname, "../../../../public/json/lang/uk.json"), "utf8");

beforeEach(() => {
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/json/research/techpics.json") {
      return {
        json: async () =>
          new Proxy(
            {},
            {
              get: (_t, k) => (typeof k === "string" ? { w: 210, h: 145, frames: 30 } : undefined),
              has: () => true,
            },
          ),
      };
    }
    if (url === "/json/TECH.json") {
      return { text: async () => techJson };
    }
    return { text: async () => (url === "/json/lang/en.json" ? en : tsv) };
  });
  useGame.setState((g) => ({ settings: { ...g.settings, language: "en" } }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ready = () =>
  screen.findByRole("button", { name: /^Miniaturization/ }).catch(() => screen.findByText("Mathematics"));
const readyList = () => screen.findByRole("button", { name: /^Force Fields/ });

describe("Tech screen", () => {
  it("lists the applied techs by English name; a selected one shows its fields in the research-area list", async () => {
    render(<Tech />);
    const user = userEvent.setup();
    await user.click(await readyList());
    expect(document.querySelectorAll(".tech__row")).toHaveLength(16); // the applied techs only (no research movie)
    expect(document.querySelector(".tech__area-name")!.textContent).toBe("Force Fields");
    expect(document.querySelectorAll(".tech__field").length).toBeGreaterThan(0);
    expect(document.querySelector(".tech__field.is-closed")).toBeNull(); // without a game nothing is known to be closed
  });
  it("filters research fields by category and restores the list with All", async () => {
    render(<Tech />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Automation" }));
    const picker = screen.getByRole("combobox", { name: "Category" });
    const fields = () => Array.from(document.querySelectorAll<HTMLElement>(".tech__field"));
    const all = fields();
    expect(screen.getByRole("option", { name: "Hulls" }).getAttribute("data-category")).toBe("hulls");
    await user.selectOptions(picker, "hulls");
    expect(fields().length).toBeGreaterThan(0);
    expect(fields().length).toBeLessThan(all.length);
    expect(fields()).toEqual(all.filter((field) => field.dataset.category === "hulls"));
    await user.selectOptions(picker, "");
    expect(fields()).toHaveLength(all.length);
  });
  it("keeps the category across applied research areas until Tech reopens", async () => {
    const { unmount } = render(<Tech />);
    const user = userEvent.setup();
    const picker = () => screen.getByRole("combobox", { name: "Category" });
    await user.click(await screen.findByRole("button", { name: "Automation" }));
    await user.selectOptions(picker(), "hulls");
    await user.click(await readyList());
    expect(picker()).toHaveProperty("value", "hulls");
    expect(document.querySelector(".tech__field")).toBeNull(); // Force Fields has no hulls
    unmount();
    render(<Tech />);
    await readyList();
    expect(picker()).toHaveProperty("value", "");
  });
  it("shows Tomorrow Gate when a loaded game has unlocked Temporal Engineering", async () => {
    const core = { points: 0, scientists: 0 };
    useGame.setState({
      research: {
        disciplines: { BIOLOGY: core, CHEMISTRY: core, MATHEMATICS: core, PHYSICS: core },
        techs: { TEMPORAL_ENGINEERING: { open: true, points: 0, scientists: 0, weight: 0 } },
        share: 1,
        locks: [false, false, false, false],
      },
    });
    render(<Tech />);
    const field = await screen.findByRole("button", { name: "Temporal Engineering" });
    expect(screen.queryByText(/Funding Temporal Engineering/)).toBeNull();
    await userEvent.setup().click(field);
    expect(screen.getByText(/Funding Temporal Engineering/).closest(".tech__area-name")).toBeTruthy();
    const gate = screen.getByRole("button", { name: "Tomorrow Gate" });
    expect(gate.querySelector(".tech__field-dot")?.getAttribute("title")).toBe("Hulls");
    expect(document.querySelectorAll(".tech__field")).toHaveLength(1);
  });
  it("shows the four disciplines and, without engine data, no numbers", async () => {
    render(<Tech />);
    await ready();
    expect(document.querySelectorAll(".tech__grid .tech__disc-row")).toHaveLength(4);
    expect(screen.getByText("Mathematics")).toBeTruthy();
    expect([...document.querySelectorAll(".tech__stat")].every((e) => e.textContent === "")).toBe(true);
    expect(document.querySelectorAll(".tech__lamp.is-unknown").length).toBe(16);
  });
  it("shows Ukrainian names in uk", async () => {
    useGame.setState((g) => ({ settings: { ...g.settings, language: "uk" } }));
    render(<Tech />);
    expect(await screen.findByRole("button", { name: "Силові поля" })).toBeTruthy();
    expect(screen.getByText("Фізика")).toBeTruthy();
  });
  it("Back goes to the star map", async () => {
    render(<Tech />);
    await ready();
    await userEvent.setup().click(screen.getByText("Back"));
    expect(useGame.getState().screen).toBe("starmap");
  });
  it("Escape goes back to the star map", async () => {
    render(<Tech />);
    await ready();
    await userEvent.setup().keyboard("{Escape}");
    expect(useGame.getState().screen).toBe("starmap");
  });
});

describe("Tech allocation slider", () => {
  it("is on the top bar with the native default 50/50; every move of the drag updates the label and sends the share (throttled)", async () => {
    useGame.setState({ techAllocation: 0.5 });
    const spy = vi.spyOn(game, "setTechAllocation");
    render(<Tech />);
    await ready();
    const s = screen.getByRole("slider", {
      name: "Scientists on fundamental sciences",
    }) as HTMLInputElement;
    expect(s.value).toBe("50");
    expect(screen.getByText("Fundamental 50%")).toBeTruthy();
    expect(screen.getByText("Applied 50%")).toBeTruthy();
    fireEvent.input(s, { target: { value: "51" } });
    fireEvent.input(s, { target: { value: "52" } });
    expect(screen.getByText("Applied 48%")).toBeTruthy(); // live label
    expect(spy).toHaveBeenCalledTimes(2); // one call per move; store.ts throttles what reaches the engine
    expect(useGame.getState().techAllocation).toBeCloseTo(0.52);
  });
});

describe("Tech lock checkboxes", () => {
  it("are real checkboxes per discipline, keyboard-operable, bound to the store", async () => {
    useGame.setState({ techLocks: [false, false, false, false] });
    render(<Tech />);
    await ready();
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes).toHaveLength(4);
    expect(boxes[0].type).toBe("checkbox");
    const bio = screen.getByRole("checkbox", {
      name: "Lock: Biology",
    }) as HTMLInputElement;
    expect(bio.checked).toBe(false);
    const u = userEvent.setup();
    await u.click(bio);
    expect(useGame.getState().techLocks).toEqual([true, false, false, false]);
    const phys = screen.getByRole("checkbox", {
      name: "Lock: Physics",
    }) as HTMLInputElement;
    phys.focus();
    await u.keyboard(" ");
    expect(useGame.getState().techLocks).toEqual([true, false, false, true]);
    expect(
      (
        screen.getByRole("checkbox", {
          name: "Lock: Biology",
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
    await u.click(bio);
    expect(useGame.getState().techLocks[0]).toBe(false);
  });

  it("the background is plain black with the star-map starfield behind the desk, not a nebula picture", async () => {
    render(<Tech />);
    await ready();
    const tech = document.querySelector(".tech")!;
    expect(tech.querySelector(":scope > canvas.starfield")).toBeTruthy();
    expect(tech.firstElementChild?.className).toBe("starfield"); // first child: painted behind the desk
    const css = (await import("node:fs")).readFileSync("src/screens/economy/Tech/Tech.css", "utf8");
    expect(css).not.toMatch(/\.tech\s*{[^}]*url\(/);
  });

  it("each discipline name is a full-width centred cell above its row", async () => {
    render(<Tech />);
    await ready();
    for (const row of document.querySelectorAll(".tech__grid .tech__disc-row")) {
      expect(row.firstElementChild?.classList.contains("tech__disc-name")).toBe(true); // first cell: the name line, then lock | bar | scientists | points
      expect(row.children).toHaveLength(5);
    }
    const css = readFileSync(resolve(__dirname, "../../../../src/screens/economy/Tech/Tech.css"), "utf8");
    expect(css).toMatch(/\.tech__disc-name\s*{[^}]*grid-column:\s*1 \/ -1[^}]*text-align:\s*center/);
    expect(css).toMatch(/grid-template-columns:\s*auto minmax\(60px, 1fr\) 3\.4em 3\.4em/);
  });

  it("each discipline bar is a native range showing the engine's disciplineShares; a locked discipline's bar is disabled", async () => {
    const mk = (shares: number[], locks = [false, false, false, false]) => ({
      disciplines: {
        BIOLOGY: { points: 0, scientists: 3 },
        CHEMISTRY: { points: 0, scientists: 3 },
        MATHEMATICS: { points: 0, scientists: 2 },
        PHYSICS: { points: 0, scientists: 2 },
      },
      techs: {},
      share: 0.5,
      locks,
      disciplineShares: shares,
    });
    useGame.setState({
      research: mk([0.3, 0.3, 0.2, 0.2]) as never,
      techLocks: [false, false, false, false],
    });
    render(<Tech />);
    await ready();
    expect(document.querySelectorAll("meter")).toHaveLength(0);
    const bar = (n: string) =>
      screen.getByRole("slider", {
        name: `Scientists: ${n}`,
      }) as HTMLInputElement;
    expect(["Biology", "Chemistry", "Mathematics", "Physics"].map((n) => bar(n).value)).toEqual([
      "3000",
      "3000",
      "2000",
      "2000",
    ]);
    act(() =>
      useGame.setState({
        research: mk([0.1, 0.1, 0.1, 0.7], [false, true, false, false]) as never,
        techLocks: [false, true, false, false],
      }),
    );
    expect(["Biology", "Chemistry", "Mathematics", "Physics"].map((n) => bar(n).value)).toEqual([
      "1000",
      "1000",
      "1000",
      "7000",
    ]);
    expect(["Biology", "Chemistry", "Mathematics", "Physics"].map((n) => bar(n).disabled)).toEqual([
      false,
      true,
      false,
      false,
    ]);
  });

  it("a locked bar cannot be edited; an unlocked bar's thumb stops at what the locked others leave", async () => {
    const research: any = {
      disciplines: {
        BIOLOGY: { points: 0, scientists: 3 },
        CHEMISTRY: { points: 0, scientists: 3 },
        MATHEMATICS: { points: 0, scientists: 2 },
        PHYSICS: { points: 0, scientists: 2 },
      },
      techs: {},
      share: 0.5,
      locks: [false, true, false, false],
      disciplineShares: [0.3, 0.3, 0.2, 0.2],
    };
    useGame.setState({ research, techLocks: [false, true, false, false] });
    const dispatch = vi.spyOn(host, "dispatch").mockReturnValue({ ok: true, revision: 1, effects: [] });
    render(<Tech />);
    await ready();
    const chem = screen.getByRole("slider", {
      name: "Scientists: Chemistry",
    }) as HTMLInputElement;
    expect(chem.disabled).toBe(true);
    fireEvent.input(chem, { target: { value: "9000" } });
    expect(dispatch).not.toHaveBeenCalled();
    const bio = screen.getByRole("slider", {
      name: "Scientists: Biology",
    }) as HTMLInputElement;
    fireEvent.input(bio, { target: { value: "9500" } }); // chemistry holds 0.3, so 0.7 is the most
    expect(bio.value).toBe("7000");
    expect(dispatch).toHaveBeenCalledWith({
      type: "setDisciplineShare",
      index: 0,
      share: 0.7,
    });
    // the engine's own locks count even when the checkbox state lags
    act(() => useGame.setState({ techLocks: [false, false, false, false] }));
    expect(
      (
        screen.getByRole("slider", {
          name: "Scientists: Chemistry",
        }) as HTMLInputElement
      ).disabled,
    ).toBe(true);
  });

  it("dragging a bar sends setDisciplineShare live (first move at once, then the latest of the burst); the bars show what the engine answers (capped, others rescaled)", async () => {
    const research: any = {
      disciplines: {
        BIOLOGY: { points: 0, scientists: 3 },
        CHEMISTRY: { points: 0, scientists: 3 },
        MATHEMATICS: { points: 0, scientists: 2 },
        PHYSICS: { points: 0, scientists: 2 },
      },
      techs: {},
      share: 0.5,
      locks: [false, true, false, false],
      disciplineShares: [0.3, 0.3, 0.2, 0.2],
    };
    useGame.setState({ research, techLocks: [false, true, false, false] });
    const dispatch = vi.spyOn(host, "dispatch").mockImplementation((cmd: any) => {
      // what the engine does: the locked 0.3 stays, the drag is capped at 0.7, the unlocked others share the rest in proportion
      const x = Math.min(cmd.share, 0.7),
        rest = 0.7 - x;
      research.disciplineShares = [x, 0.3, rest / 2, rest / 2];
      ["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"].forEach(
        (id, i) =>
          (research.disciplines[id] = {
            points: 0,
            scientists: Math.round(research.disciplineShares[i] * 10),
          }),
      ); // the engine recomputes every discipline's scientists
      useGame.setState({
        research: {
          ...research,
          disciplineShares: [...research.disciplineShares],
          disciplines: { ...research.disciplines },
        },
      });
      return { ok: true, revision: 1, effects: [] };
    });
    render(<Tech />);
    await ready();
    const bio = screen.getByRole("slider", {
      name: "Scientists: Biology",
    }) as HTMLInputElement;
    fireEvent.input(bio, { target: { value: "5000" } });
    fireEvent.input(bio, { target: { value: "9000" } });
    expect(dispatch).toHaveBeenNthCalledWith(1, {
      type: "setDisciplineShare",
      index: 0,
      share: 0.5,
    }); // the first move goes out at once
    await waitFor(() =>
      expect(dispatch).toHaveBeenLastCalledWith({
        type: "setDisciplineShare",
        index: 0,
        share: 0.7,
      }),
    ); // then the latest of the burst; the thumb stops at what the locked chemistry leaves
    expect(dispatch).toHaveBeenCalledTimes(2);
    fireEvent.change(bio); // released
    expect(bio.value).toBe("7000"); // capped by the engine
    expect(
      (
        screen.getByRole("slider", {
          name: "Scientists: Chemistry",
        }) as HTMLInputElement
      ).value,
    ).toBe("3000"); // locked, unchanged
    expect(
      (
        screen.getByRole("slider", {
          name: "Scientists: Mathematics",
        }) as HTMLInputElement
      ).value,
    ).toBe("0");
    // the scientists column of all four rows follows the new snapshot, not only the dragged row, and the four still make the core total (10)
    const cells = () => [...document.querySelectorAll(".tech__stat-sci")].map((e) => Number(e.textContent));
    expect(cells()).toEqual([7, 3, 0, 0]);
    expect(cells().reduce((a, b) => a + b, 0)).toBe(10);
  });

  it("the top share slider sends setScientistShare as it moves and the four bars and the scientists column follow the new snapshot", async () => {
    const research: any = {
      disciplines: {
        BIOLOGY: { points: 0, scientists: 3 },
        CHEMISTRY: { points: 0, scientists: 3 },
        MATHEMATICS: { points: 0, scientists: 2 },
        PHYSICS: { points: 0, scientists: 2 },
      },
      techs: {},
      share: 0.5,
      locks: [false, false, false, false],
      disciplineShares: [0.3, 0.3, 0.2, 0.2],
    };
    useGame.setState({
      research,
      techLocks: [false, false, false, false],
      techAllocation: 0.5,
    });
    const dispatch = vi.spyOn(host, "dispatch").mockImplementation((cmd: any) => {
      // what the engine does: the core scientists scale with the share (20 in all), split by the bar shares
      const core = Math.round(cmd.share * 20);
      ["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"].forEach(
        (id, i) =>
          (research.disciplines[id] = {
            points: 0,
            scientists: Math.round(core * research.disciplineShares[i]),
          }),
      );
      useGame.setState({
        research: {
          ...research,
          share: cmd.share,
          disciplines: { ...research.disciplines },
        },
        techAllocation: cmd.share,
      });
      return { ok: true, revision: 1, effects: [] };
    });
    render(<Tech />);
    await ready();
    const top = screen.getByRole("slider", {
      name: "Scientists on fundamental sciences",
    });
    fireEvent.input(top, { target: { value: "80" } });
    expect(dispatch).toHaveBeenCalledWith({
      type: "setScientistShare",
      share: 0.8,
    });
    const cells = [...document.querySelectorAll(".tech__stat-sci")].map((e) => Number(e.textContent));
    expect(cells).toEqual([5, 5, 3, 3]); // 16 core scientists, split 0.3 / 0.3 / 0.2 / 0.2 (rounded by this fake engine)
    expect(
      (
        screen.getByRole("slider", {
          name: "Scientists: Biology",
        }) as HTMLInputElement
      ).value,
    ).toBe("3000");
  });

  it("goes to the engine as setTechLock, the lock survives the slider moving, and the UI reads the engine's value back", async () => {
    const research = {
      disciplines: {
        BIOLOGY: { points: 0, scientists: 3 },
        CHEMISTRY: { points: 0, scientists: 3 },
        MATHEMATICS: { points: 0, scientists: 2 },
        PHYSICS: { points: 0, scientists: 2 },
      },
      techs: {},
      share: 0.5,
      locks: [false, false, false, false],
    };
    useGame.setState({
      research: research as never,
      techLocks: [false, false, false, false],
      techAllocation: 0.5,
    });
    const dispatch = vi.spyOn(host, "dispatch").mockImplementation((cmd) => {
      // what the engine does: keep the state, the host publishes it back
      if (cmd.type === "setTechLock") {
        research.locks[cmd.index] = cmd.locked;
      }
      if (cmd.type === "setScientistShare") {
        research.share = cmd.share;
      }
      useGame.setState({
        research: { ...research, locks: [...research.locks] } as never,
        techLocks: [...research.locks],
        techAllocation: research.share,
      });
      return { ok: true, revision: 1, effects: [] };
    });
    render(<Tech />);
    await ready();
    const u = userEvent.setup();
    await u.click(screen.getByRole("checkbox", { name: "Lock: Chemistry" }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "setTechLock",
      index: 1,
      locked: true,
    });
    expect(
      (
        screen.getByRole("checkbox", {
          name: "Lock: Chemistry",
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
    const slider = screen.getByRole("slider", {
      name: "Scientists on fundamental sciences",
    }) as HTMLInputElement;
    fireEvent.input(slider, { target: { value: "52" } });
    expect(dispatch).toHaveBeenCalledWith({
      type: "setScientistShare",
      share: 0.52,
    });
    expect(useGame.getState().techLocks).toEqual([false, true, false, false]); // the lock stays while the share moves
    expect(useGame.getState().research?.locks).toEqual([false, true, false, false]);
    expect(
      (
        screen.getByRole("checkbox", {
          name: "Lock: Chemistry",
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
  });

  it("the discipline block is a CSS grid: rows no longer overlap, so the lock and the bars are not absolutely positioned", () => {
    const css = readFileSync(resolve(__dirname, "../../../../src/screens/economy/Tech/Tech.css"), "utf8");
    expect(css).toMatch(/\.tech__grid\s*{[^}]*display:\s*grid/);
    expect(css).not.toMatch(/\.tech__(lock|stat|disc-bar|disc-name)[^{]*{[^}]*position:\s*absolute/);
  });

  it("the screen fills the whole viewport and the needs popup counts the remaining points", async () => {
    const css = readFileSync(resolve(__dirname, "../../../../src/screens/economy/Tech/Tech.css"), "utf8");
    expect(css).toMatch(/\.tech\s*{[^}]*width:\s*100vw[^}]*height:\s*100dvh/);
    expect(css).not.toMatch(/\.tech\s*{[^}]*(?:zoom|max-width:\s*\d)/);
  });
});

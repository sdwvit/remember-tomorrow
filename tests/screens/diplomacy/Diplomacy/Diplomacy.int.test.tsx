import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Diplomacy } from "../../../../src/screens/diplomacy/Diplomacy/Diplomacy";
import { useGame } from "../../../../src/app/state/store";
import { host } from "../../../../src/host/host";
import { Diplomacy as DiplomacyEngine } from "../../../../src/game/engine/diplomacy";
import { AudioHost, resetPlayer } from "../../../../src/audio";
import { trackUrl } from "../../../../src/audio/tracks";

const en = readFileSync(resolve(__dirname, "../../../../public/json/lang/en.json"), "utf8");
const tsv = readFileSync(resolve(__dirname, "../../../../public/json/lang/uk.json"), "utf8");

// The real engine relations (engine/diplomacy.ts) behind a stubbed host.dispatch: the store gets the view after every command, as the host's publish does.
let eng: DiplomacyEngine;
beforeEach(() => {
  vi.stubGlobal("fetch", async (url: string) => ({
    text: async () => (url === "/json/lang/en.json" ? en : tsv),
  }));
  eng = new DiplomacyEngine(
    [
      {
        name: "Sharatars",
        enemies: ["Humans", "Erians"],
        allies: [],
        partners: [],
        partnerLevel: {},
        knownby: [],
        scientific: [],
      },
    ],
    6,
  ); // the Sharatars are at war with us;
  vi.spyOn(host, "dispatch").mockImplementation((cmd) => {
    if (cmd.type === "talkTo") {
      return {
        ok: false,
        revision: 1,
        error: { code: "refused", message: "no script is running" },
      };
    } // no race script: the screen's own audience opens
    const c = cmd as {
      type: "meetRace" | "proposeAlliance" | "breakAgreement" | "stopJointResearch";
      race: string;
    };
    const e = eng.index(c.race);
    const err = c.type === "meetRace" ? eng.meet(e) : eng[c.type](e);
    useGame.setState({ diplomacy: eng.view() });
    return err
      ? { ok: false, revision: 1, error: { code: "refused", message: err } }
      : { ok: true, revision: 1, effects: [] };
  });
  useGame.setState((g) => ({
    settings: { ...g.settings, language: "en" },
    diplomacy: eng.view(),
    diplomacyReply: null,
    screen: "diplomacy",
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const meet = (ru: string) =>
  act(() => {
    host.dispatch({ type: "meetRace", race: ru });
  });

const btn = (name: string) => screen.getByText(name).closest(".button") as HTMLElement; // PlateButton is a div, not a native button
const side = () => document.querySelector(".dip__panel") as HTMLElement;
const off = (name: string) => btn(name).classList.contains("is-disabled");

describe("Diplomacy screen", () => {
  it("distinguishes eliminated and merged empires from unmet ones", () => {
    const diplomacy = eng.view();
    diplomacy.entries[0].fate = "Eliminated";
    diplomacy.entries[1].fate = "Merged";
    useGame.setState({ diplomacy });
    render(<Diplomacy />);
    for (const label of ["Eliminated", "Merged"]) {
      expect(screen.getByText(label).closest("button")?.disabled).toBe(true);
    }
    expect(screen.getAllByText("Not met")).toHaveLength(6);
  });

  it("lists the nine empires in the fixed order, ours in its place, the others unmet at first", async () => {
    render(<Diplomacy />);
    expect(document.querySelectorAll(".dip__cell").length).toBe(9);
    const names = [...document.querySelectorAll(".dip__name")].map((n) => n.textContent);
    expect(names).toEqual([
      "Sharatars",
      "Erians",
      "Drils",
      "Gavakens",
      "Loganes",
      "Magellanians",
      "Humans",
      "Vagalars",
      "Urgans",
    ]); // always this order; our own race (Humans here) stays in its place
    const first = document.querySelectorAll(".dip__cell")[0];
    expect(first.textContent).toContain("Sharatars");
    expect(first.textContent).toContain("Not met");
    expect(document.querySelector('.dip__cell img[src="/ui/common/races/SHARA.jpg"]')).not.toBeNull();
    expect(screen.queryByRole("region", { name: "Audience" })).toBeNull();
    expect(document.querySelector(".dip__cell.is-selected")).toBe(document.querySelector(".dip__cell.is-own")); // entering the screen selects our own empire
    expect(off("Start conversation")).toBe(true); // our own empire: the summary is shown, talking is off
    meet("Erians");
    expect(screen.getByRole("button", { name: /Erians/ }).textContent).toContain("Neutral");
  });

  it("lists the selected empire's wars, including wars between other races", async () => {
    const u = userEvent.setup();
    meet("Sharatars");
    render(<Diplomacy />);
    const wars = () => side().querySelector(".dip__facts .dip__col .dip__wars")?.textContent;
    await u.click(screen.getByRole("button", { name: /Sharatars/ }));
    expect(side().querySelector(".dip__attitude")?.closest(".dip__col")).toHaveTextContent("At war with");
    expect(wars()).toMatch(/(Humans, Erians|Erians, Humans)/);
    await u.click(document.querySelector(".dip__cell.is-own") as HTMLElement);
    expect(wars()).toBe("Sharatars");
  });

  it("picking a cell only selects it: a read-only summary and a Start button, no audience; our own empire cannot be talked to", async () => {
    const u = userEvent.setup();
    render(<Diplomacy />);
    const own = document.querySelector(".dip__cell.is-own") as HTMLElement;
    expect(own.textContent).toContain("Your empire");
    expect(own.querySelector('img[src="/ui/common/races/HUMAN.jpg"]')).not.toBeNull();
    await u.click(own);
    expect(own).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("region", { name: "Audience" })).toBeNull();
    const side = document.querySelector(".dip__panel") as HTMLElement;
    expect(side.textContent).toContain("Humans");
    expect(side.querySelector(".dip__facts")?.textContent).toMatch(/Colonies.*Fleets/); // our own empire shows its size, no relations
    expect(side.textContent).not.toContain("Attitude");
    expect(side.textContent).not.toMatch(/\d\/\d/);
    expect(side.querySelector("input[type=range]")).toBeNull();
    expect(screen.queryByText("Propose alliance")).toBeNull(); // the actions come with a conversation
    expect(off("Start conversation")).toBe(true);
    const dispatch = vi.mocked(host.dispatch);
    dispatch.mockClear();
    await u.click(btn("Start conversation"));
    expect(screen.queryByRole("region", { name: "Audience" })).toBeNull();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("Start conversation opens the audience, End conversation goes back to the summary with the cell still selected", async () => {
    const u = userEvent.setup();
    render(<Diplomacy />);
    meet("Erians");
    const cell = screen.getByRole("button", { name: /Erians/ });
    await u.click(cell);
    expect(screen.queryByRole("region", { name: "Audience" })).toBeNull();
    expect(side().textContent).toContain("5/9");
    expect(off("Start conversation")).toBe(false);
    await u.click(btn("Start conversation"));
    expect(screen.getByRole("region", { name: "Audience" })).toBeInTheDocument();
    expect(btn("Propose alliance")).toBeTruthy();
    await u.click(btn("End conversation"));
    expect(screen.queryByRole("region", { name: "Audience" })).toBeNull();
    expect(cell).toHaveAttribute("aria-pressed", "true");
    expect(btn("Start conversation")).toBeTruthy();
    await u.click(screen.getByRole("button", { name: /Sharatars/ })); // another pick leaves any conversation
    expect(screen.queryByRole("region", { name: "Audience" })).toBeNull();
  });

  it("an unmet empire cannot be talked to; a met one at war cannot be offered an alliance", async () => {
    const u = userEvent.setup();
    render(<Diplomacy />);
    const unmet = screen.getByRole("button", { name: /Erians/ });
    expect((unmet as HTMLButtonElement).disabled).toBe(true); // not met: the cell cannot be picked
    await u.click(unmet);
    expect(screen.queryByRole("button", { name: "Start conversation" })).toBeNull(); // nothing got selected
    meet("Sharatars");
    await u.click(screen.getByRole("button", { name: /Sharatars/ }));
    expect(off("Start conversation")).toBe(false);
    await u.click(btn("Start conversation"));
    expect(screen.getByRole("region", { name: "Audience" }).textContent).toContain("1/9");
    expect(off("Propose alliance")).toBe(true);
  });

  it("proposes an alliance, then stops joint research and breaks the agreement", async () => {
    const u = userEvent.setup();
    render(<Diplomacy />);
    meet("Erians");
    await u.click(screen.getByRole("button", { name: /Erians/ }));
    await u.click(btn("Start conversation"));
    expect(screen.getByRole("region", { name: "Audience" }).textContent).toContain("5/9");
    expect(off("Break the military agreement")).toBe(true); // nothing to break yet
    await u.click(btn("Propose alliance"));
    expect(screen.getByRole("status")).toHaveTextContent("Agree");
    expect(screen.getByRole("region", { name: "Audience" }).textContent).toContain("9/9");
    expect(off("Propose alliance")).toBe(true); // already allied
    expect(off("Stop joint scientific research")).toBe(false);
    await u.click(btn("Stop joint scientific research"));
    expect(off("Stop joint scientific research")).toBe(true);
    await u.click(btn("Break the military agreement"));
    expect(screen.getByRole("region", { name: "Audience" }).textContent).toContain("5/9");
    expect(off("Propose alliance")).toBe(false);
    await u.click(btn("End conversation"));
    expect(screen.queryByRole("region", { name: "Audience" })).toBeNull();
  });

  it("shows an engine refusal with its reason", async () => {
    const u = userEvent.setup();
    render(<Diplomacy />);
    meet("Erians");
    await u.click(screen.getByRole("button", { name: /Erians/ }));
    await u.click(btn("Start conversation"));
    act(() => {
      useGame.setState({ diplomacyReply: "Refuse: refused" });
    });
    expect(screen.getByRole("status")).toHaveTextContent("Refuse: refused");
  });

  it("Esc ends the conversation first and then leaves the screen; Exit leaves at once", async () => {
    const u = userEvent.setup();
    render(<Diplomacy />);
    meet("Erians");
    await u.click(screen.getByRole("button", { name: /Erians/ }));
    await u.click(btn("Start conversation"));
    await u.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: "Audience" })).toBeNull();
    expect(useGame.getState().screen).toBe("diplomacy"); // the empire stays selected
    await u.keyboard("{Escape}");
    expect(useGame.getState().screen).toBe("starmap");
    useGame.setState({ screen: "diplomacy" });
    await u.click(btn("Back"));
    expect(useGame.getState().screen).toBe("starmap");
  });

  it("outside a conversation the audience describes the race with the native text (en, uk); a conversation swaps it for the reply box", async () => {
    const u = userEvent.setup();
    render(<Diplomacy />);
    await u.click(document.querySelector(".dip__cell.is-own") as HTMLElement); // our own empire has its description too
    await waitFor(() => expect(side().querySelector(".dip__about")!.textContent).toMatch(/^A young race/));
    expect(side().querySelector(".dip__about")!.textContent).not.toContain("\\n"); // no raw escapes, no heading line
    meet("Sharatars");
    await u.click(screen.getByRole("button", { name: /Sharatars/ }));
    expect(side().querySelector(".dip__about")!.textContent).toMatch(/^Cat people/);
    act(() => {
      useGame.setState((g) => ({
        settings: { ...g.settings, language: "uk" },
      }));
    });
    expect(side().querySelector(".dip__about")!.textContent).toMatch(/[а-яіїє]/i);
    expect(side().querySelector(".dip__about")!.textContent).not.toMatch(/^Cat people/);
    act(() => {
      useGame.setState((g) => ({
        settings: { ...g.settings, language: "en" },
      }));
    });
    await u.click(btn("Start conversation"));
    expect(side().querySelector(".dip__about")).toBeNull();
    const v = side().querySelector(".dip__clip video") as HTMLVideoElement; // the native clip replaces the photo for the conversation
    expect(v.getAttribute("src")).toBe("/videos/SHARA.webm");
    expect(v.getAttribute("poster")).toBe("/ui/common/races/SHARA.jpg");
    expect(v.loop && v.muted).toBe(true);
    expect(side().querySelector(".dip__clip img")).toBeNull();
    act(() => {
      v.dispatchEvent(new Event("error"));
    }); // a missing file keeps the photo
    expect(side().querySelector(".dip__clip video")).toBeNull();
    expect(side().querySelector(".dip__clip img.dip__photo.is-large")).not.toBeNull();
    await u.click(btn("End conversation"));
    expect(side().querySelector(".dip__clip img.dip__photo.is-large")).not.toBeNull(); // the photo again outside a conversation
  });

  it("every empire has a native description in both languages", async () => {
    const { loadRaceTexts, raceDescription } = await import("../../../../src/game/diplomacy/diplomacy");
    const { RACES: EMPIRES } = await import("../../../../src/game/engine/races");
    const tx = await loadRaceTexts();
    for (const e of EMPIRES) {
      for (const l of ["en", "uk"] as const) {
        expect(raceDescription(tx, e.name, l).length, `${e.name} ${l}`).toBeGreaterThan(40);
      }
    }
  });

  it("fills the viewport", () => {
    expect(
      readFileSync(resolve(__dirname, "../../../../src/screens/diplomacy/Diplomacy/Diplomacy.css"), "utf8"),
    ).toMatch(/\.dip \{[^}]*width: 100vw;\s*height: 100dvh/);
  });
});

describe("Diplomacy music", () => {
  it("the list keeps the ordinary playlist, a started conversation plays that empire's theme, ending it brings the screen music back", async () => {
    const u = userEvent.setup();
    const plays: string[] = [];
    const p = resetPlayer(
      {
        createContext: () =>
          ({
            currentTime: 0,
            destination: 0,
            state: "running",
            resume: async () => {},
            suspend: async () => {},
            createGain: () => ({
              gain: {
                value: 1,
              },
              connect() {},
              disconnect() {},
            }),
            createBufferSource: () => ({
              buffer: null,
              loop: false,
              connect() {},
              start() {},
              stop() {},
              onended: null,
            }),
            decodeAudioData: async (b: ArrayBuffer) => b,
          }) as never,
        fetchBytes: async (url) => {
          plays.push(url);
          return new ArrayBuffer(1);
        },
      },
      () => 0,
    );
    useGame.setState({ playerRace: "Humans" });
    render(
      <>
        <AudioHost />
        <Diplomacy />
      </>,
    );
    p.unlock();
    await waitFor(() => expect(p.nowPlaying()).toBe(trackUrl("rif11")));
    meet("Sharatars");
    await u.click(screen.getByRole("button", { name: /Sharatars/ })); // our own race leads the list; the Sharatars follow
    await act(async () => {});
    expect(p.nowPlaying()).toBe(trackUrl("rif11")); // a mere selection keeps the screen music
    await u.click(btn("Start conversation"));
    await waitFor(() => expect(p.nowPlaying()).toBe(trackUrl("shara")));
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    }); // Esc ends the conversation
    await waitFor(() => expect(p.nowPlaying()).toBe(trackUrl("rif11")));
  });
});

it("previews unification and requires confirmation before committing concessions", async () => {
  const u = userEvent.setup();
  meet("Erians");
  const diplomacy = eng.view();
  const entry = diplomacy.entries.find((e) => e.race === "Erians")!;
  entry.merger = {
    missing: [],
    score: 65,
    factors: [["Continuous alliance", 20]],
    wars: ["Sharatars"],
    conflicts: [],
    compensation: 1500,
    canPay: false,
  };
  useGame.setState({ diplomacy });
  render(<Diplomacy />);
  await u.click(screen.getByRole("button", { name: /Erians/ }));
  expect(screen.queryByText("Unification")).toBeNull();
  expect(screen.getByText(/Personality · Diplomatic · Merger willingness \+10/)).toBeTruthy();
  act(() =>
    useGame.setState({
      dialog: {
        speaker: 3,
        speakerRace: 1,
        speakerCode: "ERIAN",
        waitForChoice: true,
        parts: [],
        text: "Politics",
        options: [{ value: 7, label: "in_the_favorable", labelParts: ["in_the_favorable"] }],
      },
    }),
  );
  const proposal = () => screen.getByRole("button", { name: /merger of our states/ });
  await u.dblClick(proposal());
  await u.click(btn("Back to Politics"));
  await u.dblClick(proposal());
  expect(screen.getByText(/65 \/ 80/)).toBeTruthy();
  expect(screen.getByText(/Inherited wars.*Sharatars/)).toBeTruthy();
  expect(off("Compensation · 1500 Metal")).toBe(true);
  const dispatch = vi.mocked(host.dispatch);
  dispatch.mockClear();
  await u.click(btn("Planetary autonomy"));
  expect(dispatch).not.toHaveBeenCalled();
  dispatch.mockReturnValueOnce({ ok: true, revision: 2, effects: [] });
  await u.click(btn("Confirm · Planetary autonomy"));
  expect(dispatch).toHaveBeenCalledWith({ type: "proposeMerger", race: "Erians", terms: "autonomy" });
});

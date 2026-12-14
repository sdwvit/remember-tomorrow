import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ProgressSlider, clamp01, sliderHue } from "./ProgressSlider";

const setup = (props: Partial<Parameters<typeof ProgressSlider>[0]> = {}) => {
  const onChange = vi.fn();
  render(
    <ProgressSlider
      label="Share"
      value={0.25}
      onChange={onChange}
      left="L"
      right="R"
      {...props}
    />,
  );
  return {
    el: screen.getByRole("slider", { name: "Share" }) as HTMLInputElement,
    onChange,
  };
};
const vars = () => (document.querySelector(".pslider") as HTMLElement).style;
const drag = (el: HTMLElement, n: number) =>
  fireEvent.input(el, { target: { value: String(n) } });

describe("ProgressSlider (native range input)", () => {
  it("is an <input type=range> 0..100 showing the value, fill and hue (blue at 0, green at 1)", () => {
    const { el } = setup();
    expect(el.tagName).toBe("INPUT");
    expect([el.type, el.min, el.max, el.value]).toEqual([
      "range",
      "0",
      "100",
      "25",
    ]);
    expect(vars().getPropertyValue("--v")).toBe("25%");
    expect(vars().getPropertyValue("--hue")).toBe(String(sliderHue(0.25)));
    expect(sliderHue(0)).toBe(215);
    expect(sliderHue(1)).toBe(120);
  });
  it("onChange fires on every move of a drag, with the live value, and the fill follows", () => {
    const { el, onChange } = setup();
    drag(el, 40);
    drag(el, 60);
    expect(onChange.mock.calls.map((c) => c[0])).toEqual([0.4, 0.6]);
    expect(vars().getPropertyValue("--v")).toBe("60%");
  });
  it("after the release it shows the value it is given again (an engine that caps the move wins)", () => {
    const { el } = setup();
    drag(el, 90);
    expect(vars().getPropertyValue("--v")).toBe("90%");
    fireEvent.change(el); // the native change = released
    expect(vars().getPropertyValue("--v")).toBe("25%");
  });
  it("cap stops the thumb and the reported value at the most it may reach", () => {
    const { el, onChange } = setup({ cap: 0.7 });
    drag(el, 95);
    expect(el.value).toBe("70");
    expect(onChange).toHaveBeenLastCalledWith(0.7);
  });
  it("step sets the resolution: 0.0001 gives a 0..10000 range", () => {
    const { el, onChange } = setup({ step: 0.0001, value: 0.5 });
    expect([el.max, el.value]).toEqual(["10000", "5000"]);
    drag(el, 1234);
    expect(onChange).toHaveBeenLastCalledWith(0.1234);
  });
  it("disabled blocks the native input and sends nothing", () => {
    const { el, onChange } = setup({ disabled: true });
    expect(el.disabled).toBe(true);
    drag(el, 50);
    expect(onChange).not.toHaveBeenCalled();
  });
  it("clamp01", () => {
    expect([clamp01(-1), clamp01(2), clamp01(NaN), clamp01(0.3)]).toEqual([
      0, 1, 0, 0.3,
    ]);
  });
  it("the css styles the track, fill and thumb for WebKit and Gecko", () => {
    const css = readFileSync(resolve(__dirname, "ProgressSlider.css"), "utf8");
    for (const p of [
      "::-webkit-slider-runnable-track",
      "::-webkit-slider-thumb",
      "::-moz-range-track",
      "::-moz-range-progress",
      "::-moz-range-thumb",
    ])
      expect(css).toContain(p);
  });
});

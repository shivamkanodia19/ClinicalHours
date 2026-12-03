// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, useState } from "react";
import { cleanup, click, focus, mount, type as typeInto } from "@/test-utils/dom";
import { PlaceInput, filterPlaceSuggestions } from "./PlaceInput";

afterEach(cleanup);

function Harness({ names }: { names: string[] }) {
  const [v, setV] = useState("");
  return <PlaceInput id="p" value={v} onChange={setV} suggestions={names} />;
}
const options = () => Array.from(document.querySelectorAll('[role="option"] button')).map((b) => b.textContent);

describe("PlaceInput (weekly shift Place field, Ruth)", () => {
  const names = ["Mount Carmel East", "OhioHealth Riverside", "Nationwide Children's"];

  it("shows saved, own and recent places as soon as the field is focused", () => {
    const { container } = mount(<Harness names={names} />);
    expect(options()).toEqual([]);
    focus(container.querySelector("input")!);
    expect(options()).toEqual(names);
  });

  it("narrows while typing and fills the field when one is picked", () => {
    const { container } = mount(<Harness names={names} />);
    const input = container.querySelector("input")!;
    focus(input);
    typeInto(input, "riverside");
    expect(options()).toEqual(["OhioHealth Riverside"]);
    const pick = document.querySelector('[role="option"] button')!;
    // mousedown is what picks (it lands before blur closes the list)
    act(() => {
      pick.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    });
    expect((container.querySelector("input") as HTMLInputElement).value).toBe("OhioHealth Riverside");
    click(document.body);
  });

  it("filters by normalized text and never offers exactly what is typed", () => {
    expect(filterPlaceSuggestions(names, "mt carmel")).toEqual([]);
    expect(filterPlaceSuggestions(names, "children")).toEqual(["Nationwide Children's"]);
    expect(filterPlaceSuggestions(names, "Nationwide Children's")).toEqual([]);
    expect(filterPlaceSuggestions([], "")).toEqual([]);
  });
});

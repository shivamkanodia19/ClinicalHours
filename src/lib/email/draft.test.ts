import { describe, expect, it } from "vitest";
import { draftPayload, draftProblem, type Draft } from "./draft";

const base: Draft = { mode: "custom", subject: "Hi", body: "Hello {{first_name}}", buttonLabel: "", buttonPath: "" };

describe("email draft", () => {
  it("sends only template for the ready-made note", () => {
    expect(draftPayload({ ...base, mode: "back_online" })).toEqual({ template: "back_online" });
  });
  it("adds the button only when it is filled in", () => {
    expect(draftPayload(base)).toEqual({ template: "custom", subject: "Hi", body: "Hello {{first_name}}" });
    expect(draftPayload({ ...base, buttonLabel: "Go", buttonPath: "/opportunities" })).toMatchObject({ button_label: "Go", button_path: "/opportunities" });
  });
  it("explains what is missing", () => {
    expect(draftProblem(base)).toBeNull();
    expect(draftProblem({ ...base, subject: " " })).toMatch(/subject/);
    expect(draftProblem({ ...base, body: "" })).toMatch(/message/);
    expect(draftProblem({ ...base, buttonLabel: "Go" })).toMatch(/both/);
    expect(draftProblem({ ...base, buttonLabel: "Go", buttonPath: "https://evil.example" })).toMatch(/starting with \//);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const custom = vi.fn();
const success = vi.fn();
const dismiss = vi.fn();
vi.mock("sonner", () => ({ toast: { custom: (...a: unknown[]) => custom(...a), success: (...a: unknown[]) => success(...a), dismiss: (...a: unknown[]) => dismiss(...a) } }));
vi.mock("./ListingSurvey", () => ({ ListingSurvey: () => null }));
vi.mock("@/lib/stickiness/storage", () => ({ surveySkipped: () => false }));

import { SURVEY_DELAY_MS, cancelHoursSurvey, offerSurveyAfterHours } from "./hoursFollowUp";

describe("Hours-page survey timing (round 6, Mia and Leo)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    custom.mockClear();
    success.mockClear();
    dismiss.mockClear();
  });
  afterEach(() => {
    cancelHoursSurvey();
    vi.useRealTimers();
  });

  it("waits until the 12-second success toast has gone", () => {
    expect(SURVEY_DELAY_MS).toBeGreaterThan(12_000);
    offerSurveyAfterHours("opp-1", "Mercy General");
    vi.advanceTimersByTime(12_000);
    expect(custom).not.toHaveBeenCalled();
    vi.advanceTimersByTime(SURVEY_DELAY_MS - 12_000);
    expect(custom).toHaveBeenCalledTimes(1);
  });

  it("is dropped when the student leaves the page first", () => {
    offerSurveyAfterHours("opp-1", "Mercy General");
    cancelHoursSurvey();
    vi.advanceTimersByTime(SURVEY_DELAY_MS * 2);
    expect(custom).not.toHaveBeenCalled();
  });

  it("logging again replaces the waiting survey instead of stacking two", () => {
    offerSurveyAfterHours("opp-1", "Mercy General");
    offerSurveyAfterHours("opp-2", "Hope Clinic");
    vi.advanceTimersByTime(SURVEY_DELAY_MS);
    expect(custom).toHaveBeenCalledTimes(1);
    expect(custom.mock.calls[0][1]).toMatchObject({ id: "survey-opp-2" });
  });

  it("answering confirms with 'Thanks, noted.'; skipping does not", () => {
    offerSurveyAfterHours("opp-1", "Mercy General", 0);
    vi.advanceTimersByTime(1);
    const render = custom.mock.calls[0][0] as () => { props: { onDone: (answered: boolean) => void } };
    const { onDone } = render().props;
    onDone(false);
    expect(success).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalledWith("survey-opp-1");
    onDone(true);
    expect(success).toHaveBeenCalledWith("Thanks, noted.", expect.anything());
  });
});

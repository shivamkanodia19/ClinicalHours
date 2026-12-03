import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const custom = vi.fn();
const success = vi.fn();
const dismiss = vi.fn();
const answers = vi.hoisted(() => ({ value: {} as Record<string, string> | null }));
vi.mock("sonner", () => ({ toast: { custom: (...a: unknown[]) => custom(...a), success: (...a: unknown[]) => success(...a), dismiss: (...a: unknown[]) => dismiss(...a) } }));
vi.mock("./ListingSurvey", () => ({ ListingSurvey: () => null }));
vi.mock("@/lib/stickiness/storage", () => ({ surveySkipped: () => false }));
vi.mock("@/lib/stickiness/data", () => ({ fetchAnsweredFor: () => Promise.resolve(answers.value) }));

import { SURVEY_DELAY_MS, cancelHoursSurvey, offerSurveyAfterHours, resetShownSurveys } from "./hoursFollowUp";

describe("Hours-page survey timing (round 6 Mia and Leo; round 7 Ruth: it must show, once, and say thanks)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    custom.mockClear();
    success.mockClear();
    dismiss.mockClear();
    answers.value = {};
    resetShownSurveys();
  });
  afterEach(() => {
    cancelHoursSurvey();
    vi.useRealTimers();
  });

  it("waits until the 12-second success toast has gone, then shows", async () => {
    expect(SURVEY_DELAY_MS).toBeGreaterThan(12_000);
    offerSurveyAfterHours("opp-1", "Mercy General");
    await vi.advanceTimersByTimeAsync(12_000);
    expect(custom).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(SURVEY_DELAY_MS - 12_000);
    expect(custom).toHaveBeenCalledTimes(1);
  });

  it("is dropped when the student leaves the page first", async () => {
    offerSurveyAfterHours("opp-1", "Mercy General");
    cancelHoursSurvey();
    await vi.advanceTimersByTimeAsync(SURVEY_DELAY_MS * 2);
    expect(custom).not.toHaveBeenCalled();
  });

  it("logging again replaces the waiting survey instead of stacking two", async () => {
    offerSurveyAfterHours("opp-1", "Mercy General");
    offerSurveyAfterHours("opp-2", "Hope Clinic");
    await vi.advanceTimersByTimeAsync(SURVEY_DELAY_MS);
    expect(custom).toHaveBeenCalledTimes(1);
    expect(custom.mock.calls[0][1]).toMatchObject({ id: "survey-opp-2" });
  });

  it("shows once per place: a second log at the same place does not ask again", async () => {
    offerSurveyAfterHours("opp-1", "Mercy General");
    await vi.advanceTimersByTimeAsync(SURVEY_DELAY_MS);
    offerSurveyAfterHours("opp-1", "Mercy General");
    await vi.advanceTimersByTimeAsync(SURVEY_DELAY_MS);
    expect(custom).toHaveBeenCalledTimes(1);
  });

  it("does not show when both questions are answered, or when the answers cannot be read (no toast that renders nothing)", async () => {
    answers.value = { taking_volunteers: "yes", how_applied: "email" };
    offerSurveyAfterHours("opp-1", "Mercy General");
    await vi.advanceTimersByTimeAsync(SURVEY_DELAY_MS);
    answers.value = null;
    offerSurveyAfterHours("opp-2", "Hope Clinic");
    await vi.advanceTimersByTimeAsync(SURVEY_DELAY_MS);
    expect(custom).not.toHaveBeenCalled();
  });

  it("answering confirms with 'Thanks, noted.'; skipping does not", async () => {
    offerSurveyAfterHours("opp-1", "Mercy General", 0);
    await vi.advanceTimersByTimeAsync(1);
    const render = custom.mock.calls[0][0] as () => { props: { onDone: (answered: boolean) => void } };
    const { onDone } = render().props;
    onDone(false);
    expect(success).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalledWith("survey-opp-1");
    onDone(true);
    expect(success).toHaveBeenCalledWith("Thanks, noted.", expect.anything());
  });
});

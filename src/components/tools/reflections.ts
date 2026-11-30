/**
 * Shared data + matching helpers for the reflection-based Premium tools
 * (AAMC Competency Tracker, Secondary Essay Coach).
 *
 * Reflections live in two places, mirroring HourTracker.tsx:
 * - signed in: `experience_entries.moment` (one combined reflection per entry)
 * - guest:     localStore REFLECTIONS + ACTIVITY_LOGS (browser only)
 */
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { localSelect, TABLES } from "@/lib/localStore";
import { ALL_COMPETENCIES, SECONDARY_ARCHETYPES } from "@/lib/premium";

export interface ToolReflection {
  id: string;
  /** Full reflection text (all prompts joined). */
  text: string;
  /** Best single passage to quote (what they learned, else what happened). */
  excerpt: string;
  organization: string | null;
  date: string | null;
  competencyTags: string[];
  isMeaningful: boolean;
}

interface LocalReflection {
  id: string;
  activity_log_id: string;
  what_happened: string | null;
  what_stood_out: string | null;
  what_learned: string | null;
  competency_tags?: string[] | null;
  is_meaningful?: boolean;
  created_at: string;
}

interface LocalActivityLog {
  id: string;
  custom_organization_name: string | null;
  session_date: string;
}

function loadLocal(): ToolReflection[] {
  const logs = new Map<string, LocalActivityLog>();
  localSelect<LocalActivityLog>(TABLES.ACTIVITY_LOGS).forEach((l) => logs.set(l.id, l));
  return localSelect<LocalReflection>(TABLES.REFLECTIONS).map((r) => {
    const log = logs.get(r.activity_log_id);
    const parts = [r.what_happened, r.what_stood_out, r.what_learned].filter(Boolean) as string[];
    return {
      id: r.id,
      text: parts.join(" "),
      excerpt: r.what_learned || r.what_happened || parts[0] || "",
      organization: log?.custom_organization_name ?? null,
      date: log?.session_date ?? r.created_at ?? null,
      competencyTags: r.competency_tags ?? [],
      isMeaningful: !!r.is_meaningful,
    };
  });
}

/** Loads the current user's reflections (account if signed in, browser otherwise). */
export function useToolReflections() {
  const { user, isReady } = useAuth();
  const [reflections, setReflections] = useState<ToolReflection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!isReady) return;
    let cancelled = false;

    async function run() {
      setLoading(true);
      setError(false);
      if (!user) {
        if (!cancelled) {
          setReflections(loadLocal());
          setLoading(false);
        }
        return;
      }
      const { data, error: err } = await supabase
        .from("experience_entries")
        .select("id, entry_date, moment, custom_organization_name, opportunities:opportunity_id (name)")
        .eq("user_id", user.id)
        .not("moment", "is", null)
        .order("entry_date", { ascending: false });
      if (cancelled) return;
      if (err) {
        setError(true);
        setReflections([]);
      } else {
        setReflections(
          (data ?? [])
            .filter((row) => (row.moment ?? "").trim().length > 0)
            .map((row) => {
              const rowAny = row as Record<string, unknown>;
              const org =
                (row.opportunities as { name?: string } | null)?.name ||
                (rowAny.custom_organization_name as string | null) ||
                null;
              const text = row.moment ?? "";
              // Combined reflections are joined with " — " in HourTracker; quote the last part (what they learned).
              const parts = text.split(" — ").filter(Boolean);
              return {
                id: row.id,
                text,
                excerpt: parts[parts.length - 1] || text,
                organization: org,
                date: row.entry_date ?? null,
                competencyTags: [],
                isMeaningful: false,
              };
            }),
        );
      }
      setLoading(false);
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [user, isReady]);

  return { reflections, loading, error, isGuest: !user };
}

// ─── Competency matching ──────────────────────────────────────────────────────

const COMPETENCY_PATTERNS: Array<[string, RegExp]> = [
  ["Empathy and Compassion", /empath|compassion|caring|comfort|patient.*feel/],
  ["Teamwork and Collaboration", /team|collaborat|together|group|colleague/],
  ["Oral Communication", /communicat|explain|listen|spoke|convers/],
  ["Commitment to Learning and Growth", /learn|grew|growth|improv|develop/],
  ["Ethical Responsibility to Self and Others", /ethic|moral|right thing|dilemma|honest/],
  ["Resilience and Adaptability", /resilien|adapt|challeng|overcame|difficult/],
  ["Service Orientation", /serv|help|volunteer|communit|give back/],
  ["Reliability and Dependability", /reliab|depend|on time|responsib|trust/],
  ["Self-Awareness", /self.*aware|reflect|realiz.*about myself|understood.*myself/],
  ["Understanding Others", /divers|cultur|understand.*other|perspectiv|different background/],
  ["Interpersonal Skills", /interperson|relat|connect|rapport|bond/],
  ["Scientific Inquiry", /research|experiment|data|hypothes|lab/],
  ["Critical Thinking", /critical|analy[sz]|evaluat|reason|logic/],
  ["Written Communication", /writ|essay|document|report|record/],
  ["Human Behavior", /behavio|psych|mental|emotion|motivat/],
  ["Living Systems", /\bbio|anatomy|physio|\bcell|organ\b|body/],
  ["Quantitative Reasoning", /statistic|quantit|number|calculat|measur/],
];

const KNOWN_COMPETENCIES = new Set<string>(ALL_COMPETENCIES.map((c) => c.name));

/**
 * Competencies a reflection demonstrates: explicit tags when present, otherwise a
 * keyword match on the text. Short reflections (under 20 chars) are not tagged.
 */
export function competenciesFor(r: ToolReflection): string[] {
  if (r.competencyTags.length > 0) return r.competencyTags;
  const text = r.text.toLowerCase();
  if (text.length <= 20) return [];
  const tags = COMPETENCY_PATTERNS.filter(([name, re]) => KNOWN_COMPETENCIES.has(name) && re.test(text)).map(
    ([name]) => name,
  );
  return tags.length > 0 ? tags : ["Commitment to Learning and Growth"];
}

// ─── Secondary prompt classification ─────────────────────────────────────────

type ArchetypeId = (typeof SECONDARY_ARCHETYPES)[number]["id"];

const ARCHETYPE_KEYWORDS: Record<ArchetypeId, string[]> = {
  diversity: ["divers", "background", "perspective", "culture", "cultural", "identity", "contribute", "inclusi", "underserved", "community"],
  adversity: ["challenge", "adversity", "obstacle", "overcome", "overcame", "hardship", "difficult", "setback", "struggle"],
  leadership: ["leader", "leadership", "led", "initiative", "organiz", "mentor"],
  service: ["service", "serve", "serving", "volunteer", "community", "underserved", "helping", "others"],
  why_school: ["why", "our school", "our program", "our institution", "mission", "fit", "attend", "here"],
  research: ["research", "scientific", "inquiry", "hypothes", "lab", "project", "discover"],
  ethical: ["ethic", "dilemma", "moral", "integrity", "right thing", "values", "conflict"],
  gap_year: ["gap", "time off", "since graduat", "since college", "between", "year off", "growth year"],
  teamwork: ["team", "teamwork", "collaborat", "group", "colleague", "together"],
  failure: ["fail", "failure", "mistake", "learned from", "fell short", "regret", "growth"],
  goals: ["goal", "future", "career", "vision", "plan", "aspire", "ideal", "specialty", "years from now"],
  clinical: ["clinical", "patient", "encounter", "hospital", "physician", "shadow", "care"],
};

/** Archetype matches for a prompt, best first (max 3). Empty when nothing matches. */
export function classifyPrompt(prompt: string) {
  const p = prompt.toLowerCase();
  return SECONDARY_ARCHETYPES.map((a) => ({
    archetype: a,
    score: ARCHETYPE_KEYWORDS[a.id].reduce((s, k) => (p.includes(k) ? s + 1 : s), 0),
  }))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((m) => m.archetype);
}

const STOPWORDS = new Set(
  "about after again their there these those would could should which while where what when your yours with from that this have been were they them into than then also very more most some such only other describe please tell explain share discuss experience experiences school medical medicine".split(
    " ",
  ),
);

/** Ranks reflections by keyword overlap with the prompt and its archetypes. */
export function matchReflections(prompt: string, archetypeIds: ArchetypeId[], reflections: ToolReflection[], limit = 4) {
  const promptWords = prompt
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 4 && !STOPWORDS.has(w));
  const keywords = [...new Set([...promptWords, ...archetypeIds.flatMap((id) => ARCHETYPE_KEYWORDS[id])])];
  return reflections
    .map((r) => {
      const text = r.text.toLowerCase();
      const score = keywords.reduce((s, k) => (text.includes(k) ? s + 1 : s), 0) + (r.isMeaningful ? 0.5 : 0);
      return { reflection: r, score };
    })
    .filter((m) => m.score >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Generic essay structures per archetype (writing guidance, not AI output). */
export const ARCHETYPE_OUTLINES: Record<ArchetypeId, string[]> = {
  diversity: [
    "Name one specific part of your background, identity or experience. Avoid listing several.",
    "Show a moment where that perspective changed how you saw a patient, peer or problem.",
    "Explain what you would bring to classmates and patients because of it.",
    "Tie it to the school's community or patient population.",
  ],
  adversity: [
    "Set up the challenge briefly and concretely, in two or three sentences.",
    "Spend most of the essay on what you did: decisions, help you sought, setbacks.",
    "Describe the outcome honestly, even if it was mixed.",
    "Close with a skill or insight you still use and how it applies to medicine.",
  ],
  leadership: [
    "Open with the situation that needed a leader and your role in it.",
    "Show one decision you made and how you brought others along.",
    "Give a measurable or visible result.",
    "Reflect on what kind of leader you want to be on a care team.",
  ],
  service: [
    "Start with a specific person or moment from your service work.",
    "Explain why you kept showing up: commitment over time, not one-off hours.",
    "Show what you learned about the community's needs.",
    "Connect it to the kind of physician you intend to be.",
  ],
  why_school: [
    "Pick two or three specific programs, values or opportunities at this school.",
    "Link each one to something you have already done.",
    "Explain what you would contribute as well as what you would gain.",
    "End with a concrete picture of yourself as a student there.",
  ],
  research: [
    "State the question your project asked in plain language.",
    "Describe your own contribution: methods you ran, problems you solved.",
    "Share the result and what it taught you about scientific thinking.",
    "Connect inquiry to how you will approach clinical questions.",
  ],
  ethical: [
    "Describe the dilemma and the competing values at stake.",
    "Walk through how you weighed the options and who you consulted.",
    "State what you did and what happened.",
    "Reflect on what you would do the same or differently now.",
  ],
  gap_year: [
    "Summarize what you did and why you chose it.",
    "Highlight one or two experiences with the most growth.",
    "Show skills or perspective you gained that coursework could not give you.",
    "Explain how it makes you ready for medical school now.",
  ],
  teamwork: [
    "Set the scene: the team, the goal and your role.",
    "Show a moment of friction or difficulty and how you handled it.",
    "Credit others while making your contribution clear.",
    "Connect it to working on an interprofessional care team.",
  ],
  failure: [
    "Own the failure plainly. Do not disguise a strength as a weakness.",
    "Explain what you did immediately afterwards.",
    "Show the change in habits or thinking that followed.",
    "Give evidence that the lesson stuck.",
  ],
  goals: [
    "Describe the patients, setting or problems you want to work on.",
    "Ground it in experiences that pointed you there.",
    "Stay open: show direction without locking into one specialty.",
    "Link your goals to what the school offers.",
  ],
  clinical: [
    "Open in the moment: one patient encounter, described concretely.",
    "Explain what you observed or did, staying within your role.",
    "Reflect on what it taught you about patients, care or yourself.",
    "Connect the lesson to why you want to practice medicine.",
  ],
};

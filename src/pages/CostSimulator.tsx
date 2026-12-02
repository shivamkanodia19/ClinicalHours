import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ToolLayout, ToolPanel } from "@/components/tools/ToolLayout";
import { TOOLS, getTool } from "@/components/tools/tools";
import { Section, SectionHeading } from "@/components/layout/Section";
import { RowList, Row } from "@/components/layout/RowList";
import { DataLabel } from "@/components/layout/DataLabel";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { APPLICATION_COSTS } from "@/lib/premium";
import { primaryFee } from "@/lib/applicationFees";
import { absoluteUrl } from "@/lib/site";
import { trackToolUsed } from "@/lib/tracking";
import { cn } from "@/lib/utils";

const TOOL = getTool("costs")!;
const TRANSCRIPT_FEE = 15;
const FAP_AMCAS_CAP = 1068;

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const clampInt = (v: string, min: number, max: number) => {
  const n = parseInt(v, 10);
  if (Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
};

// Total for the calculator's default inputs (used in the FAQ copy so it never drifts from the math).
const DEFAULT_TOTAL =
  APPLICATION_COSTS.amcas_first +
  19 * APPLICATION_COSTS.amcas_additional +
  20 * APPLICATION_COSTS.secondary_avg +
  APPLICATION_COSTS.mcat +
  APPLICATION_COSTS.casper_base +
  3 * APPLICATION_COSTS.casper_additional +
  APPLICATION_COSTS.preview +
  APPLICATION_COSTS.msar +
  8 * 500 +
  2 * TRANSCRIPT_FEE;

const FAQ: Array<{ q: string; a: string }> = [
  {
    q: "How much does it cost to apply to medical school?",
    a: `It depends mostly on how many schools you apply to. With the defaults in this calculator (20 MD schools, ${usd(
      APPLICATION_COSTS.secondary_avg,
    )} average secondaries, the MCAT, CASPer and 8 in-person interviews at $500 each) the estimate is about ${usd(DEFAULT_TOTAL)}. Secondary fees and interview travel are usually the largest items after the primary application.`,
  },
  {
    q: "How are AMCAS fees calculated?",
    a: `This calculator uses ${usd(APPLICATION_COSTS.amcas_first)} for the first school and ${usd(
      APPLICATION_COSTS.amcas_additional,
    )} for each additional school. AACOMAS (DO) uses ${usd(APPLICATION_COSTS.aacomas_first)} plus ${usd(
      APPLICATION_COSTS.aacomas_additional,
    )} per additional school, and TMDSAS (Texas) is a flat ${usd(APPLICATION_COSTS.tmdsas_flat)}. Fees change each cycle, so confirm current amounts with each application service.`,
  },
  {
    q: "Are secondary fees included?",
    a: "Yes. Most schools charge a secondary fee after you submit your primary. Enter your expected average and the calculator multiplies it by your MD and DO school count.",
  },
  {
    q: "What does the AAMC Fee Assistance Program cover?",
    a: `If you qualify for FAP, AMCAS fees for up to 20 schools are waived (modeled here as up to ${usd(
      FAP_AMCAS_CAP,
    )}) and the MCAT fee is reduced. Many schools also waive their secondary fee for FAP recipients, which this calculator does not assume. Check the AAMC site for current eligibility and benefits.`,
  },
  {
    q: "Is this calculator free?",
    a: "Yes. The cost calculator is free and does not require an account. Nothing you enter is saved or sent anywhere.",
  },
];

function NumberField({
  id,
  label,
  value,
  onChange,
  min = 0,
  max,
  hint,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max: number;
  hint?: string;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        className="mt-1.5 tabular-nums"
        value={value}
        onChange={(e) => onChange(clampInt(e.target.value, min, max))}
      />
      {hint && <p className="mt-1 text-meta text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ToggleRow({
  id,
  label,
  hint,
  checked,
  onChange,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <div className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-4">
        <label htmlFor={id} className="min-w-0 cursor-pointer">
          <span className="block text-ui font-medium text-foreground">{label}</span>
          {hint && <span className="block text-meta tabular-nums text-muted-foreground">{hint}</span>}
        </label>
        <Switch id={id} checked={checked} onCheckedChange={onChange} />
      </div>
      {checked && children}
    </div>
  );
}

function CostRow({ label, amount, tone }: { label: string; amount: number; tone?: "success" }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-2.5 text-ui ${tone === "success" ? "text-success" : "text-muted-foreground"}`}>
      <span className="min-w-0">{label}</span>
      <span className={cn("shrink-0 tabular-nums", tone !== "success" && "text-foreground")}>
        {tone === "success" ? `−${usd(amount)}` : usd(amount)}
      </span>
    </div>
  );
}

const CostSimulator = () => {
  const [mdSchools, setMdSchools] = useState(20);
  const [doSchools, setDoSchools] = useState(0);
  const [txSchools, setTxSchools] = useState(0);
  const [paSchools, setPaSchools] = useState(0);
  const [dentalSchools, setDentalSchools] = useState(0);
  const [secondaryAvg, setSecondaryAvg] = useState<number>(APPLICATION_COSTS.secondary_avg);
  const [interviews, setInterviews] = useState(8);
  const [interviewCost, setInterviewCost] = useState(500);
  const [takingMCAT, setTakingMCAT] = useState(true);
  const [takingCASPer, setTakingCASPer] = useState(true);
  const [casperPrograms, setCasperPrograms] = useState(10);
  const [msar, setMsar] = useState(true);
  const [transcripts, setTranscripts] = useState(2);
  const [feeAssistance, setFeeAssistance] = useState(false);

  const costs = useMemo(() => {
    const amcas = mdSchools > 0 ? APPLICATION_COSTS.amcas_first + Math.max(0, mdSchools - 1) * APPLICATION_COSTS.amcas_additional : 0;
    const aacomas = doSchools > 0 ? APPLICATION_COSTS.aacomas_first + Math.max(0, doSchools - 1) * APPLICATION_COSTS.aacomas_additional : 0;
    const tmdsas = txSchools > 0 ? APPLICATION_COSTS.tmdsas_flat : 0;
    const caspa = primaryFee(APPLICATION_COSTS.caspa_first, APPLICATION_COSTS.caspa_additional, paSchools);
    const aadsas = primaryFee(APPLICATION_COSTS.aadsas_first, APPLICATION_COSTS.aadsas_additional, dentalSchools);
    const secondaries = (mdSchools + doSchools) * secondaryAvg;
    const mcat = takingMCAT ? APPLICATION_COSTS.mcat : 0;
    const casper = takingCASPer
      ? APPLICATION_COSTS.casper_base +
        Math.max(0, casperPrograms - APPLICATION_COSTS.casper_free_programs) * APPLICATION_COSTS.casper_additional
      : 0;
    const preview = APPLICATION_COSTS.preview;
    const msarCost = msar ? APPLICATION_COSTS.msar : 0;
    const interviewTotal = interviews * interviewCost;
    const transcriptTotal = transcripts * TRANSCRIPT_FEE;

    let total = amcas + aacomas + tmdsas + caspa + aadsas + secondaries + mcat + casper + preview + msarCost + interviewTotal + transcriptTotal;
    let feeAssistanceSavings = 0;
    if (feeAssistance) {
      feeAssistanceSavings = Math.min(amcas, FAP_AMCAS_CAP) + (takingMCAT ? APPLICATION_COSTS.mcat : 0);
      total -= feeAssistanceSavings;
    }
    const applying = amcas + aacomas + tmdsas + caspa + aadsas + secondaries;
    return { amcas, aacomas, tmdsas, caspa, aadsas, secondaries, mcat, casper, preview, msarCost, interviewTotal, transcriptTotal, feeAssistanceSavings, total, applying };
  }, [mdSchools, doSchools, txSchools, paSchools, dentalSchools, secondaryAvg, interviews, interviewCost, takingMCAT, takingCASPer, casperPrograms, msar, transcripts, feeAssistance]);

  // tool_used once, after the visitor has actually changed an input and paused.
  const firstRender = useRef(true);
  const tracked = useRef(false);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (tracked.current) return;
    const t = setTimeout(() => {
      tracked.current = true;
      trackToolUsed("costs", "estimate", { md: mdSchools, do: doSchools, tx: txSchools, fap: feeAssistance });
    }, 1500);
    return () => clearTimeout(t);
  }, [costs, mdSchools, doSchools, txSchools, feeAssistance]);

  const schoolCount = mdSchools + doSchools + txSchools + paSchools + dentalSchools;

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: "Medical School Application Cost Calculator",
      url: absoluteUrl("/costs"),
      applicationCategory: "EducationalApplication",
      operatingSystem: "Any",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      description: TOOL.description,
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];

  return (
    <ToolLayout
      title={TOOL.name}
      icon={TOOL.icon}
      tier={TOOL.tier}
      width="narrow"
      description="Put in how many schools you're applying to and get an itemized estimate for primaries, secondaries, tests and interviews, with or without AAMC Fee Assistance."
      seo={{
        title: "Health professions application cost calculator (AMCAS, AACOMAS, TMDSAS, CASPA, AADSAS)",
        description:
          "Free calculator for the full cost of applying to medical school: AMCAS, AACOMAS, TMDSAS, CASPA and AADSAS fees, secondaries, MCAT, CASPer, interviews and AAMC Fee Assistance savings.",
        path: "/costs",
        jsonLd,
      }}
    >
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <ToolPanel title="Schools" description="How many programs you plan to apply to.">
            <div className="grid gap-4 sm:grid-cols-3">
              <NumberField id="md" label="MD (AMCAS)" value={mdSchools} onChange={setMdSchools} max={60} />
              <NumberField id="do" label="DO (AACOMAS)" value={doSchools} onChange={setDoSchools} max={40} />
              <NumberField id="tx" label="Texas (TMDSAS)" value={txSchools} onChange={setTxSchools} max={15} />
              <NumberField id="pa" label="PA (CASPA)" value={paSchools} onChange={setPaSchools} max={40} />
              <NumberField id="dental" label="Dental (AADSAS)" value={dentalSchools} onChange={setDentalSchools} max={40} />
            </div>
            <p className="mt-3 text-meta text-muted-foreground">
              CASPA {usd(APPLICATION_COSTS.caspa_first)} first program, {usd(APPLICATION_COSTS.caspa_additional)} each additional. AADSAS{" "}
              {usd(APPLICATION_COSTS.aadsas_first)} first, {usd(APPLICATION_COSTS.aadsas_additional)} each additional. Fees as of the 2026-27 cycle, from
              the official CASPA and ADEA AADSAS help pages. Programs can add supplemental fees, which are not included.
            </p>
          </ToolPanel>

          <ToolPanel title="Tests and resources">
            <div className="divide-y divide-border">
              <ToggleRow id="mcat" label="MCAT registration" hint={usd(APPLICATION_COSTS.mcat)} checked={takingMCAT} onChange={setTakingMCAT} />
              <ToggleRow
                id="casper"
                label="CASPer"
                hint={`${usd(APPLICATION_COSTS.casper_base)} + ${usd(APPLICATION_COSTS.casper_additional)} per program after ${APPLICATION_COSTS.casper_free_programs}`}
                checked={takingCASPer}
                onChange={setTakingCASPer}
              >
                <div className="mt-3 max-w-[10rem]">
                  <NumberField id="casper-programs" label="CASPer programs" value={casperPrograms} onChange={setCasperPrograms} min={1} max={40} />
                </div>
              </ToggleRow>
              <ToggleRow id="msar" label="MSAR subscription" hint={usd(APPLICATION_COSTS.msar)} checked={msar} onChange={setMsar} />
            </div>
            <p className="mt-3 text-meta text-muted-foreground">PREview ({usd(APPLICATION_COSTS.preview)}) is always included.</p>
          </ToolPanel>

          <ToolPanel title="Secondaries, interviews and transcripts">
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField
                id="secondary"
                label="Average secondary fee ($)"
                value={secondaryAvg}
                onChange={setSecondaryAvg}
                max={300}
                hint={`Typically ${usd(APPLICATION_COSTS.secondary_min)}–${usd(APPLICATION_COSTS.secondary_max)}`}
              />
              <NumberField id="interviews" label="Expected interviews" value={interviews} onChange={setInterviews} max={40} />
              <NumberField
                id="interview-cost"
                label="Average cost per interview ($)"
                value={interviewCost}
                onChange={setInterviewCost}
                max={3000}
                hint="Use $0 for virtual interviews"
              />
              <NumberField id="transcripts" label="Transcript orders" value={transcripts} onChange={setTranscripts} max={10} hint={`${usd(TRANSCRIPT_FEE)} each`} />
            </div>
          </ToolPanel>

          <div
            className={cn(
              "rounded-lg border p-4 transition-[background-color,border-color] duration-150 sm:p-6",
              feeAssistance ? "border-success bg-success-soft" : "border-border bg-surface",
            )}
          >
            <div className="flex items-center gap-4">
              <Switch id="fap" checked={feeAssistance} onCheckedChange={setFeeAssistance} />
              <label htmlFor="fap" className="min-w-0 cursor-pointer">
                <span className="block text-ui font-medium text-foreground">AAMC Fee Assistance Program (FAP)</span>
                <span className="block text-meta text-muted-foreground">
                  Models AMCAS fees waived (up to {usd(FAP_AMCAS_CAP)}) and the MCAT fee covered.
                </span>
              </label>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="space-y-4 lg:sticky lg:top-[calc(var(--nav-height)+1.5rem)]">
            <ToolPanel>
              <DataLabel as="p">Estimated total</DataLabel>
              <p className="mt-1 text-h1 font-semibold tabular-nums text-foreground" aria-live="polite">
                {usd(costs.total)}
              </p>
              <p className="mt-1 text-meta tabular-nums text-muted-foreground">
                {schoolCount} school{schoolCount === 1 ? "" : "s"} · applications and secondaries {usd(costs.applying)}
              </p>

              <div className="mt-5 divide-y divide-border border-t border-border">
                {costs.amcas > 0 && <CostRow label={`AMCAS (${mdSchools} school${mdSchools === 1 ? "" : "s"})`} amount={costs.amcas} />}
                {costs.aacomas > 0 && <CostRow label={`AACOMAS (${doSchools} school${doSchools === 1 ? "" : "s"})`} amount={costs.aacomas} />}
                {costs.tmdsas > 0 && <CostRow label="TMDSAS" amount={costs.tmdsas} />}
                {costs.caspa > 0 && <CostRow label={`CASPA (${paSchools} program${paSchools === 1 ? "" : "s"})`} amount={costs.caspa} />}
                {costs.aadsas > 0 && <CostRow label={`AADSAS (${dentalSchools} school${dentalSchools === 1 ? "" : "s"})`} amount={costs.aadsas} />}
                {costs.secondaries > 0 && <CostRow label={`Secondaries (${mdSchools + doSchools} × ${usd(secondaryAvg)})`} amount={costs.secondaries} />}
                {costs.mcat > 0 && <CostRow label="MCAT" amount={costs.mcat} />}
                {costs.casper > 0 && <CostRow label="CASPer" amount={costs.casper} />}
                <CostRow label="PREview" amount={costs.preview} />
                {costs.msarCost > 0 && <CostRow label="MSAR" amount={costs.msarCost} />}
                {costs.interviewTotal > 0 && <CostRow label={`Interviews (${interviews} × ${usd(interviewCost)})`} amount={costs.interviewTotal} />}
                {costs.transcriptTotal > 0 && <CostRow label="Transcripts" amount={costs.transcriptTotal} />}
                {costs.feeAssistanceSavings > 0 && <CostRow label="Fee Assistance savings" amount={costs.feeAssistanceSavings} tone="success" />}
              </div>

              {costs.feeAssistanceSavings > 0 && (
                <p className="mt-4 text-ui text-success">
                  FAP saves you about <span className="tabular-nums">{usd(costs.feeAssistanceSavings)}</span> on AMCAS and MCAT fees.
                </p>
              )}
              <p className="mt-4 text-meta text-muted-foreground">
                These are estimates. Fees change every cycle, so check current amounts with AAMC, AACOM and TMDSAS.
              </p>
            </ToolPanel>

            <div className="inset-text">
              <p className="text-ui font-semibold text-foreground">Still getting hours in?</p>
              <p className="mt-1 text-ui text-muted-foreground">
                <Link to="/opportunities" className="link">
                  Find volunteering and shadowing near you
                </Link>{" "}
                and{" "}
                <Link to="/clinical-hours-tracker" className="link">
                  log the hours as you go
                </Link>
                .
              </p>
            </div>
          </div>
        </div>
      </div>

      <Section spacing="md" divider className="mt-16" aria-labelledby="cost-faq">
        <SectionHeading id="cost-faq" title="Questions about application costs" />
        <Accordion type="single" collapsible className="max-w-3xl">
          {FAQ.map((f, i) => (
            <AccordionItem key={f.q} value={`q${i}`}>
              <AccordionTrigger className="text-left">{f.q}</AccordionTrigger>
              <AccordionContent className="text-muted-foreground">{f.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Section>

      <Section spacing="sm" divider aria-labelledby="more-tools">
        <SectionHeading id="more-tools" as="h3" title="More tools" />
        <RowList aria-labelledby="more-tools">
          {TOOLS.filter((t) => ["hours", "opportunities", "amcas"].includes(t.id)).map((t) => (
            <Row
              key={t.id}
              to={t.href}
              title={t.task}
              description={t.tagline}
              trailing={<DataLabel className="whitespace-nowrap">{t.tier === "premium" ? "Premium" : "Free"}</DataLabel>}
            />
          ))}
        </RowList>
      </Section>
    </ToolLayout>
  );
};

export default CostSimulator;

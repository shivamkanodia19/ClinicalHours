import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { budgetLine, campaignHealth, campaignLabel, pct, rate, share, type Budget, type CampaignRow } from "@/lib/email/delivery";
import { EmailComposer } from "./EmailComposer";
import { EmailRecipients } from "./EmailRecipients";

type Kind = "announcement" | "reminder" | "digest" | "openings" | "verification" | "password_reset";

interface Status {
  configured: boolean;
  api_key: boolean;
  from: boolean;
  reply_to: boolean;
  postal_address: boolean;
}
interface StatusResponse {
  status: Status;
  audiences: Record<string, { eligible: number } | null>;
  sample?: { subject: string; html: string; text: string };
  /** null until the delivery migration is applied. */
  delivery?: {
    budget: Budget;
    webhook: boolean;
    campaigns: CampaignRow[];
    problems: Array<{ email: string; reason: string; created_at: string }>;
  } | null;
}
const TEMPLATES: Array<{ kind: Kind; label: string }> = [
  { kind: "announcement", label: "We're back (announcement)" },
  { kind: "reminder", label: "Follow-up / deadline reminder" },
  { kind: "digest", label: "Weekly summary" },
  { kind: "openings", label: "New places near you" },
  { kind: "verification", label: "Email verification" },
  { kind: "password_reset", label: "Password reset" },
];

/** Reads the message out of a failed functions.invoke without throwing. */
async function invoke<T>(name: string, body: Record<string, unknown>): Promise<{ data?: T; error?: string }> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let msg = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      const j = ctx ? await ctx.json() : null;
      if (j?.error) msg = String(j.error);
    } catch {
      // keep the generic message
    }
    return { error: msg };
  }
  return { data: data as T };
}

/** Admin > Email: is email set up, who would get what, preview the templates, send a test, send the announcement. */
export default function AdminEmailTab() {
  const [info, setInfo] = useState<StatusResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>("announcement");
  const [preview, setPreview] = useState<StatusResponse["sample"]>();
  /** Delivery row whose recipients are open ("kind|campaign"). */
  const [openRow, setOpenRow] = useState<string | null>(null);
  const load = useCallback(async (k: Kind) => {
    const { data, error } = await invoke<StatusResponse>("email-status", { preview: k });
    if (error || !data) {
      setLoadError(error ?? "Could not load email status");
      return;
    }
    setLoadError(null);
    setInfo(data);
    setPreview(data.sample);
  }, []);

  useEffect(() => {
    void load(kind);
  }, [kind, load]);

  const configured = !!info?.status.configured;

  const check = (ok: boolean, label: string, how: string) => (
    <li className="flex items-center gap-2 text-ui">
      <Badge variant={ok ? "success" : "warning"}>{ok ? "Set" : "Missing"}</Badge>
      <span className="font-medium">{label}</span>
      {!ok && <span className="text-muted-foreground">{how}</span>}
    </li>
  );

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="font-sans text-h3 font-semibold">Setup</h2>
        {loadError && <p className="text-ui text-destructive" role="alert">{loadError}. Deploy the email-status function first.</p>}
        {info && (
          <>
            <p className="text-ui text-muted-foreground">
              {configured ? "Email is configured. Sends go out through Resend." : "Email is not configured yet. Every send is a no-op until these are set."}
            </p>
            <ul className="space-y-1.5">
              {check(info.status.api_key, "RESEND_API_KEY", "supabase secrets set RESEND_API_KEY=...")}
              {check(info.status.from, "EMAIL_FROM", "an address on your verified Resend domain")}
              {check(info.status.reply_to, "EMAIL_REPLY_TO", "where replies should land")}
            </ul>
            <p className="text-ui text-muted-foreground">
              Would reach today: {Object.entries(info.audiences).map(([k, v]) => `${k} ${v ? v.eligible : "?"}`).join(", ")}.
            </p>
          </>
        )}
      </section>

      {info?.delivery && (
        <section className="space-y-3">
          <h2 className="font-sans text-h3 font-semibold">Delivery</h2>
          <p className="text-ui text-muted-foreground">{budgetLine(info.delivery.budget)}</p>
          {!info.delivery.webhook && (
            <p className="text-ui text-muted-foreground">
              <Badge variant="warning">Missing</Badge> Delivery reports are off, so bounces and spam complaints are not recorded. Add the Resend webhook and set
              RESEND_WEBHOOK_SECRET.
            </p>
          )}
          {info.delivery.campaigns.length === 0 ? (
            <p className="text-ui text-muted-foreground">Nothing sent in the last 30 days.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-ui">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="py-1.5 pr-4 font-medium">Email</th>
                    <th className="py-1.5 pr-4 font-medium">Sent</th>
                    <th className="py-1.5 pr-4 font-medium">Delivered</th>
                    <th className="py-1.5 pr-4 font-medium">Bounced</th>
                    <th className="py-1.5 pr-4 font-medium">Spam reports</th>
                    <th className="py-1.5 pr-4 font-medium">No report yet</th>
                    <th className="py-1.5 pr-4 font-medium" title="Estimate: Apple Mail opens every email by itself">Opened</th>
                    <th className="py-1.5 pr-4 font-medium">Clicked</th>
                    <th className="py-1.5 pr-4 font-medium" title="Visited ClinicalHours signed in within 7 days after the email">Used the site</th>
                    <th className="py-1.5 font-medium">Last sent</th>
                  </tr>
                </thead>
                <tbody>
                  {info.delivery.campaigns.map((c) => {
                    const rowKey = `${c.kind}|${c.campaign}`;
                    const open = openRow === rowKey;
                    return (
                    <tr key={rowKey} className={`border-t border-border ${open ? "bg-muted/50" : ""}`}>
                      <td className="py-1.5 pr-4">
                        <button
                          type="button"
                          className="text-left font-medium underline decoration-border underline-offset-4 hover:decoration-foreground"
                          aria-expanded={open}
                          aria-controls="email-recipients"
                          onClick={() => setOpenRow(open ? null : rowKey)}
                        >
                          {campaignLabel(c)}
                        </button>{" "}
                        {campaignHealth(c) === "stop" && <Badge variant="warning">Stop and check</Badge>}
                      </td>
                      <td className="py-1.5 pr-4">{c.total}{c.failed > 0 ? ` (+${c.failed} failed)` : ""}</td>
                      <td className="py-1.5 pr-4">{c.delivered}</td>
                      <td className="py-1.5 pr-4">{c.bounced}{c.bounced > 0 ? ` (${pct(rate(c.bounced, c.total))})` : ""}</td>
                      <td className="py-1.5 pr-4">{c.complained}</td>
                      <td className="py-1.5 pr-4">{c.waiting}</td>
                      <td className="py-1.5 pr-4">{share(c.opened, c.total)}</td>
                      <td className="py-1.5 pr-4">{share(c.clicked, c.total)}</td>
                      <td className="py-1.5 pr-4">{share(c.visited, c.total)}</td>
                      <td className="py-1.5">{c.last_sent ? new Date(c.last_sent).toLocaleDateString() : ""}</td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {info.delivery.campaigns.length > 0 && !openRow && (
            <p className="text-meta text-muted-foreground">Click an email to see who got it and what happened to each one.</p>
          )}
          {(() => {
            const c = info.delivery.campaigns.find((x) => `${x.kind}|${x.campaign}` === openRow);
            return c ? (
              <div id="email-recipients">
                <EmailRecipients key={openRow} campaign={c} invoke={invoke} onChanged={() => void load(kind)} />
              </div>
            ) : null;
          })()}
          <p className="text-meta text-muted-foreground">
            Opened is an estimate (Apple Mail opens every email by itself), and only counts mail sent after Dec 6, 2026. Clicked leaves out
            mail scanners. Used the site means the student visited ClinicalHours signed in within 7 days. No one can see whether an email
            landed in the inbox or the spam folder; Delivered only means their mail server accepted it.
          </p>
          <p className="text-meta text-muted-foreground">
            Stop a campaign if bounces pass 2% or anyone reports spam. Replies from students go to the reply-to inbox, not here.
          </p>
          {info.delivery.problems.length > 0 && (
            <details className="text-ui">
              <summary className="cursor-pointer font-medium">Do-not-mail list ({info.delivery.problems.length})</summary>
              <ul className="mt-2 space-y-1 text-muted-foreground">
                {info.delivery.problems.map((p) => (
                  <li key={p.email}>
                    {p.email}: {p.reason === "complaint" ? "reported spam" : p.reason === "bounce" ? "bounced" : "added by hand"},{" "}
                    {new Date(p.created_at).toLocaleDateString()}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-sans text-h3 font-semibold">Template preview</h2>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Email templates">
          {TEMPLATES.map((t) => (
            <Button key={t.kind} size="sm" variant={t.kind === kind ? "default" : "outline"} onClick={() => setKind(t.kind)} role="tab" aria-selected={t.kind === kind}>
              {t.label}
            </Button>
          ))}
        </div>
        {preview ? (
          <div className="space-y-2">
            <p className="text-ui"><span className="text-muted-foreground">Subject:</span> {preview.subject}</p>
            <iframe title="Email preview" sandbox="" srcDoc={preview.html} className="h-[640px] w-full rounded-md border border-border bg-white" />
          </div>
        ) : (
          <p className="text-ui text-muted-foreground">Loading preview...</p>
        )}
      </section>

      <EmailComposer invoke={invoke} configured={configured} onSent={() => void load(kind)} />
    </div>
  );
}

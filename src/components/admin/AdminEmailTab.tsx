import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

type Kind = "announcement" | "reminder" | "digest" | "openings" | "verification";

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
}
interface DryRun {
  eligible: number;
  already_sent: number;
  remaining: number;
  would_send_now: number;
}

const TEMPLATES: Array<{ kind: Kind; label: string }> = [
  { kind: "announcement", label: "We're back (announcement)" },
  { kind: "reminder", label: "Follow-up / deadline reminder" },
  { kind: "digest", label: "Weekly summary" },
  { kind: "openings", label: "New places near you" },
  { kind: "verification", label: "Email verification" },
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
  const [dry, setDry] = useState<DryRun | null>(null);
  const [limit, setLimit] = useState(100);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState<"test" | "send" | "dry" | null>(null);
  const [result, setResult] = useState<string | null>(null);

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

  const runDry = async () => {
    setBusy("dry");
    const { data, error } = await invoke<DryRun>("send-announcement", { template: "back_online", dry_run: true, limit });
    setBusy(null);
    if (error || !data) return toast.error(error ?? "Dry run failed");
    setDry(data);
  };

  const sendTest = async () => {
    setBusy("test");
    const { data, error } = await invoke<{ ok: boolean; error?: string }>("send-announcement", { template: "back_online", test_to: true });
    setBusy(null);
    if (error) return toast.error(error);
    if (data?.ok) toast.success("Test sent to your own address.");
    else toast.error(data?.error ?? "Test did not send");
  };

  const send = async () => {
    setBusy("send");
    const { data, error } = await invoke<{ sent: number; failed: number; skipped: number; deferred: number; errors: string[] }>("send-announcement", {
      template: "back_online",
      confirm: "SEND",
      limit,
    });
    setBusy(null);
    setConfirm("");
    if (error || !data) return toast.error(error ?? "Send failed");
    setResult(`Sent ${data.sent}, failed ${data.failed}, already sent ${data.skipped}, held back by limits ${data.deferred}.${data.errors?.length ? ` First error: ${data.errors[0]}` : ""}`);
    void runDry();
  };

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
              {check(info.status.postal_address, "EMAIL_POSTAL_ADDRESS", "required in the footer before any announcement")}
            </ul>
            <p className="text-ui text-muted-foreground">
              Would reach today: {Object.entries(info.audiences).map(([k, v]) => `${k} ${v ? v.eligible : "?"}`).join(", ")}.
            </p>
          </>
        )}
      </section>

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

      <section className="space-y-4">
        <h2 className="font-sans text-h3 font-semibold">Announcement: "We're back"</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="email-limit">Max recipients per run</Label>
            <Input id="email-limit" type="number" min={1} max={500} value={limit} onChange={(e) => setLimit(Number(e.target.value) || 1)} className="mt-1 w-32" />
          </div>
          <Button variant="outline" onClick={() => void runDry()} disabled={busy !== null}>
            {busy === "dry" ? "Checking..." : "Dry run (sends nothing)"}
          </Button>
          <Button variant="outline" onClick={() => void sendTest()} disabled={!configured || busy !== null}>
            {busy === "test" ? "Sending..." : "Send test to me"}
          </Button>
        </div>
        {dry && (
          <p className="text-ui" role="status">
            {dry.eligible} people can get this. {dry.already_sent} already got it. {dry.remaining} left. This run would send {dry.would_send_now}.
          </p>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="email-confirm">Type SEND to enable the button</Label>
            <Input id="email-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="mt-1 w-40" autoComplete="off" />
          </div>
          <Button onClick={() => void send()} disabled={!configured || confirm !== "SEND" || busy !== null}>
            {busy === "send" ? "Sending..." : "Send announcement"}
          </Button>
        </div>
        {!configured && <p className="text-meta text-muted-foreground">Sending is disabled until email is configured.</p>}
        {result && <p className="text-ui" role="status">{result}</p>}
        <p className="text-meta text-muted-foreground">
          Free Resend plans allow 100 emails a day. Run it once a day with the limit at 100 and it resumes where it left off; anyone already emailed is skipped.
        </p>
      </section>
    </div>
  );
}

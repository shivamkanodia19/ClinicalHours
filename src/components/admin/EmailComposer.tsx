import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { draftPayload, draftProblem, type Draft } from "@/lib/email/draft";

type Invoke = <T>(name: string, body: Record<string, unknown>) => Promise<{ data?: T; error?: string }>;

interface DryRun {
  eligible: number;
  already_sent: number;
  remaining: number;
  would_send_now: number;
  sample?: { subject: string; html: string; text: string };
}

const EMPTY: Draft = { mode: "custom", subject: "", body: "", buttonLabel: "", buttonPath: "" };
const DRAFT_KEY = "admin_email_draft_v1";

function loadDraft(): Draft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

/** Admin > Email: write a message to every student who gets announcements, see exactly what lands, test, then send in daily batches. */
export function EmailComposer({ invoke, configured, onSent }: { invoke: Invoke; configured: boolean; onSent?: () => void }) {
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [dry, setDry] = useState<DryRun | null>(null);
  const [previewErr, setPreviewErr] = useState<string | null>(null);
  const [view, setView] = useState<"desktop" | "phone" | "text">("desktop");
  const [limitText, setLimitText] = useState("100");
  const limit = Math.min(500, Math.max(1, Math.floor(Number(limitText)) || 1));
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState<"test" | "send" | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const seq = useRef(0);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // Wrap the selected text in markers (or insert a placeholder), keeping the selection on the text.
  const wrap = (before: string, after: string, placeholder: string) => {
    const el = bodyRef.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const picked = value.slice(a, b) || placeholder;
    const next = value.slice(0, a) + before + picked + after + value.slice(b);
    set({ body: next });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + before.length, a + before.length + picked.length);
    });
  };
  const addLink = () => {
    const url = window.prompt("Link address (https://...)", "https://www.clinicalhours.org/");
    if (!url) return;
    if (!/^https?:\/\//i.test(url.trim())) return toast.error("Links need to start with https://");
    wrap("[", `](${url.trim()})`, "link text");
  };
  const addList = () => {
    const el = bodyRef.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const lines = (value.slice(a, b) || "First item\nSecond item").split("\n").map((l) => (l.startsWith("- ") ? l : `- ${l}`));
    const pre = a > 0 && !value.slice(0, a).endsWith("\n\n") ? (value.slice(0, a).endsWith("\n") ? "\n" : "\n\n") : "";
    set({ body: value.slice(0, a) + pre + lines.join("\n") + "\n\n" + value.slice(b) });
    requestAnimationFrame(() => el.focus());
  };

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const problem = draftProblem(draft);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // drafts are a convenience only
    }
  }, [draft]);

  // Live preview: the real renderer on the server, with the counts, a moment after typing stops.
  useEffect(() => {
    if (problem) {
      setPreviewErr(null);
      return;
    }
    const n = ++seq.current;
    // The old counts describe the old text. Drop them until the new preview is back.
    setDry(null);
    const t = setTimeout(async () => {
      const { data, error } = await invoke<DryRun>("send-announcement", { ...draftPayload(draft), dry_run: true, limit });
      if (n !== seq.current) return;
      if (error || !data) return setPreviewErr(error ?? "Preview failed");
      setPreviewErr(null);
      setDry(data);
    }, 600);
    return () => clearTimeout(t);
  }, [draft, limit, problem, invoke]);

  const sendTest = async () => {
    setBusy("test");
    const { data, error } = await invoke<{ ok: boolean; error?: string }>("send-announcement", { ...draftPayload(draft), test_to: true });
    setBusy(null);
    if (error) return toast.error(error);
    if (data?.ok) toast.success("Test sent to your own address. Check the inbox and the spam folder.");
    else toast.error(data?.error ?? "Test did not send");
  };

  const send = async () => {
    setBusy("send");
    const { data, error } = await invoke<{ sent: number; failed: number; skipped: number; deferred: number; errors: string[] }>("send-announcement", {
      ...draftPayload(draft),
      confirm: "SEND",
      limit,
    });
    setBusy(null);
    setConfirm("");
    if (error || !data) return toast.error(error ?? "Send failed");
    const line =
      `Sent ${data.sent ?? 0}, failed ${data.failed ?? 0}, already had it ${data.skipped ?? 0}, held back for a later run ${data.deferred ?? 0}.` +
      (data.errors?.length ? ` First error: ${data.errors[0]}` : "");
    setResult(line);
    if (!data.sent && (data.failed ?? 0) > 0) toast.error("Nothing was sent. See the error below.");
    onSent?.();
    setDraft((d) => ({ ...d })); // refresh the counts
  };

  const sample = dry?.sample;
  const preheader = draft.mode === "custom" ? draft.body.trim().split(/\n\s*\n/)[0]?.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*+/g, "").replace(/\s+/g, " ").slice(0, 90) : "";

  return (
    <section className="space-y-5" aria-labelledby="composer-h">
      <header className="space-y-1">
        <h2 id="composer-h" className="font-sans text-h3 font-semibold">Email students</h2>
        <p className="text-ui text-muted-foreground">
          Goes to every verified student who has announcements on and has not unsubscribed. Each email gets an unsubscribe link automatically.
        </p>
      </header>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Start from">
        <Button size="sm" variant={draft.mode === "custom" ? "default" : "outline"} onClick={() => set({ mode: "custom" })}>
          Write your own
        </Button>
        <Button size="sm" variant={draft.mode === "back_online" ? "default" : "outline"} onClick={() => set({ mode: "back_online" })}>
          "We're back" template
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* Editor */}
        <div className="space-y-4">
          {draft.mode === "custom" ? (
            <>
              <div>
                <Label htmlFor="em-subject">Subject</Label>
                <Input id="em-subject" value={draft.subject} maxLength={150} onChange={(e) => set({ subject: e.target.value })} className="mt-1" placeholder="Type a subject" />
                <p className="mt-1 text-meta text-muted-foreground">{draft.subject.length}/150. Under about 60 shows in full on phones.</p>
              </div>
              <div>
                <Label htmlFor="em-body">Message</Label>
                <div className="mt-1 flex flex-wrap gap-1" role="toolbar" aria-label="Formatting">
                  <Button type="button" size="sm" variant="outline" className="h-8 w-8 p-0 font-bold" title="Bold" aria-label="Bold" onClick={() => wrap("**", "**", "bold text")}>
                    B
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-8 w-8 p-0 italic" title="Italic" aria-label="Italic" onClick={() => wrap("*", "*", "italic text")}>
                    I
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-8 px-2" onClick={addLink}>
                    Link
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-8 px-2" onClick={addList}>
                    List
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-8 px-2" onClick={() => wrap("{{first_name}}", "", "")}>
                    First name
                  </Button>
                </div>
                <Textarea
                  ref={bodyRef}
                  id="em-body"
                  value={draft.body}
                  onChange={(e) => set({ body: e.target.value })}
                  className="mt-1 min-h-[260px] font-sans"
                  placeholder="Type your message. Start with Hi {{first_name}}, and leave a blank line between paragraphs."
                />
                <p className="mt-1 text-meta text-muted-foreground">
                  Select text and use the buttons, or type <code>**bold**</code>, <code>*italic*</code>, <code>[text](https://...)</code>, or start lines with{" "}
                  <code>- </code> for a list. Blank line = new paragraph. The first paragraph is the inbox preview line.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="em-btn-label">Button text (optional)</Label>
                  <Input id="em-btn-label" value={draft.buttonLabel} maxLength={40} onChange={(e) => set({ buttonLabel: e.target.value })} className="mt-1" placeholder="e.g. Sign in now" />
                </div>
                <div>
                  <Label htmlFor="em-btn-path">Button link</Label>
                  <Input id="em-btn-path" value={draft.buttonPath} onChange={(e) => set({ buttonPath: e.target.value })} className="mt-1" placeholder="e.g. /auth" />
                </div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setDraft(EMPTY)}>
                Clear draft
              </Button>
            </>
          ) : (
            <p className="text-ui text-muted-foreground">The ready-made note that tells past students the site is back. Preview it on the right.</p>
          )}
        </div>

        {/* Preview */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-sans text-h4 font-semibold">Preview</h3>
            <div className="flex gap-1" role="tablist" aria-label="Preview size">
              {(["desktop", "phone", "text"] as const).map((v) => (
                <Button key={v} size="sm" variant={view === v ? "secondary" : "ghost"} role="tab" aria-selected={view === v} onClick={() => setView(v)}>
                  {v === "desktop" ? "Desktop" : v === "phone" ? "Phone" : "Plain text"}
                </Button>
              ))}
            </div>
          </div>

          {problem ? (
            <p className="rounded-md border border-dashed border-border p-6 text-ui text-muted-foreground">{problem}</p>
          ) : previewErr ? (
            <p className="text-ui text-destructive" role="alert">{previewErr}</p>
          ) : sample ? (
            <div className="space-y-2">
              {/* Inbox row, as it shows in a mail list */}
              <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-ui">
                <p className="font-semibold">ClinicalHours</p>
                <p className="truncate">
                  <span className="font-medium">{sample.subject}</span>
                  {preheader ? <span className="text-muted-foreground"> · {preheader}</span> : null}
                </p>
              </div>
              {view === "text" ? (
                <pre className="max-h-[640px] overflow-auto whitespace-pre-wrap rounded-md border border-border bg-background p-4 text-ui">{sample.text}</pre>
              ) : (
                <div className={cn("mx-auto overflow-hidden rounded-md border border-border bg-white", view === "phone" ? "w-[375px] max-w-full" : "w-full")}>
                  <iframe title="Email preview" sandbox="" srcDoc={sample.html} className="h-[640px] w-full" />
                </div>
              )}
              <p className="text-meta text-muted-foreground">Shown with the sample name "Alex". Real emails use each student's first name.</p>
            </div>
          ) : (
            <p className="text-ui text-muted-foreground">Loading preview...</p>
          )}
        </div>
      </div>

      {/* Send */}
      <div className="space-y-3 border-t border-border pt-5">
        {dry && !problem && (
          <p className="text-ui" role="status">
            {dry.eligible} students can get this. {dry.already_sent} already got it. {dry.remaining} left. This run would send {dry.would_send_now}.
          </p>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <Button variant="outline" onClick={() => void sendTest()} disabled={!configured || !!problem || busy !== null}>
            {busy === "test" ? "Sending..." : "Send test to me"}
          </Button>
          <div>
            <Label htmlFor="em-limit">Max this run</Label>
            <Input id="em-limit" type="number" min={1} max={500} value={limitText} onChange={(e) => setLimitText(e.target.value)} onBlur={() => setLimitText(String(limit))} className="mt-1 w-28" />
          </div>
          <div>
            <Label htmlFor="em-confirm">Type SEND to confirm</Label>
            <Input id="em-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="mt-1 w-36" autoComplete="off" />
          </div>
          <Button onClick={() => void send()} disabled={!configured || !!problem || !!previewErr || !dry || dry.would_send_now < 1 || confirm !== "SEND" || busy !== null}>
            {busy === "send" ? "Sending..." : !dry ? "Send" : dry.would_send_now < 1 ? "Nothing to send now" : `Send to ${Math.min(dry.would_send_now, limit)}`}
          </Button>
        </div>
        {!configured && <p className="text-meta text-muted-foreground">Sending is off until email is configured (see Setup above).</p>}
        {configured && problem && <p className="text-ui text-destructive" role="status">Can't send yet: {problem}</p>}
        {result && <p className="text-ui" role="status">{result}</p>}
        <p className="text-meta text-muted-foreground">
          Resend's free plan allows 100 emails a day, and 15 of those are kept for password resets and confirmations, so one run sends at most 85. Each
          run picks up where the last stopped and never emails anyone twice. Editing the
          subject or message makes it a new email, so everyone becomes eligible again.
        </p>
      </div>
    </section>
  );
}

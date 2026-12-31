import { Fragment, useCallback, useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  campaignLabel,
  describeActivity,
  engagementLines,
  recipientFilters,
  recipientStatus,
  type ActivityRow,
  type CampaignRow,
  type RecipientFilter,
  type RecipientRow,
} from "@/lib/email/delivery";

type Invoke = <T>(name: string, body: Record<string, unknown>) => Promise<{ data?: T; error?: string }>;

interface CheckResult {
  checked: number;
  updated: { delivered: number; bounced: number; complained: number };
  still_waiting: number;
  lookup_errors: number;
  next_offset: number;
  done: boolean;
}

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";

/** What one student did after the email: their link clicks, then what they did on the site in the next 7 days. */
function RecipientActivity({ id, invoke }: { id: string; invoke: Invoke }) {
  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void invoke<{ rows: ActivityRow[] }>("email-delivery", { action: "activity", id }).then(({ data, error: err }) => {
      if (!live) return;
      if (err || !data) setError(err ?? "Could not load activity");
      else setRows(data.rows);
    });
    return () => {
      live = false;
    };
  }, [id, invoke]);
  if (error) return <p className="text-meta text-destructive">{error}</p>;
  if (!rows) return <p className="text-meta text-muted-foreground">Loading...</p>;
  const items = rows.map((a) => ({ a, d: describeActivity(a) })).filter((x) => x.d);
  if (!items.length) return <p className="text-meta text-muted-foreground">No clicks and no signed-in visits in the 7 days after this email.</p>;
  return (
    <ol className="space-y-1 text-meta">
      {items.map(({ a, d }, i) => (
        <li key={i} className="flex flex-wrap gap-x-2">
          <span className="whitespace-nowrap text-muted-foreground">{when(a.at)}</span>
          <span className="font-medium">{d!.label}</span>
          {d!.where && <span className="break-all text-muted-foreground">{d!.where}</span>}
          {d!.bot && <span className="text-muted-foreground">(probably a mail scanner, not counted)</span>}
        </li>
      ))}
    </ol>
  );
}

/**
 * Detail for one row of the Delivery table: every recipient with their status, filterable, plus a button that asks
 * Resend for the status of emails with no report yet (mail sent before the webhook, or events it missed).
 */
export function EmailRecipients({ campaign, invoke, onChanged }: { campaign: CampaignRow; invoke: Invoke; onChanged: () => void }) {
  const [filter, setFilter] = useState<RecipientFilter>("all");
  const [rows, setRows] = useState<RecipientRow[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const key = { kind: campaign.kind, campaign: campaign.campaign };

  const load = useCallback(
    async (offset: number) => {
      setLoading(true);
      const { data, error: err } = await invoke<{ rows: RecipientRow[] }>("email-delivery", {
        action: "recipients",
        ...key,
        status: filter === "all" ? undefined : filter,
        offset,
      });
      setLoading(false);
      if (err || !data) return setError(err ?? "Could not load recipients");
      setError(null);
      setRows((prev) => (offset === 0 ? data.rows : [...prev, ...data.rows]));
      setMore(data.rows.length === 50);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [campaign.kind, campaign.campaign, filter, invoke],
  );

  useEffect(() => {
    void load(0);
  }, [load]);

  const checkWithResend = async () => {
    const totals = { delivered: 0, bounced: 0, complained: 0, waiting: 0, errors: 0 };
    let offset = 0;
    for (let round = 0; round < 60; round++) {
      setChecking(`Checked ${totals.delivered + totals.bounced + totals.complained + totals.waiting} so far...`);
      const { data, error: err } = await invoke<CheckResult>("email-delivery", { action: "check", ...key, offset });
      if (err || !data) {
        setError(err ?? "Check failed");
        break;
      }
      totals.delivered += data.updated.delivered;
      totals.bounced += data.updated.bounced;
      totals.complained += data.updated.complained;
      totals.waiting += data.still_waiting;
      totals.errors += data.lookup_errors;
      offset = data.next_offset;
      if (data.done) break;
    }
    setChecking(
      `Resend says: ${totals.delivered} delivered, ${totals.bounced} bounced, ${totals.complained} spam reports, ${totals.waiting} still without a report` +
        (totals.errors ? ` (${totals.errors} lookups failed, try again later)` : "") + ".",
    );
    onChanged();
    void load(0);
  };

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4" aria-live="polite">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-sans text-ui font-semibold">{campaignLabel(campaign)}</h3>
          <p className="text-meta text-muted-foreground">Last 30 days. Problems are listed first.</p>
        </div>
        {campaign.waiting > 0 && (
          <Button variant="outline" size="sm" onClick={() => void checkWithResend()} disabled={!!checking && checking.endsWith("...")}>
            {checking?.endsWith("...") ? "Checking..." : `Check ${campaign.waiting} with Resend`}
          </Button>
        )}
      </div>
      {checking && <p className="text-ui" role="status">{checking}</p>}

      <div className="flex flex-wrap gap-2" aria-label="Filter recipients">
        {recipientFilters(campaign).map((f) => (
          <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
            {f.label} ({f.count})
          </Button>
        ))}
      </div>

      {error && <p className="text-ui text-destructive" role="alert">{error}</p>}

      {rows.length === 0 && !loading && !error ? (
        <p className="text-ui text-muted-foreground">No one in this group.</p>
      ) : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Recipients">
          <table className="w-full text-left text-ui">
            <caption className="sr-only">Recipients of {campaignLabel(campaign)}</caption>
            <thead className="text-muted-foreground">
              <tr>
                <th scope="col" className="py-1.5 pr-4 font-medium">Student</th>
                <th scope="col" className="py-1.5 pr-4 font-medium">Status</th>
                <th scope="col" className="py-1.5 pr-4 font-medium">After the email</th>
                <th scope="col" className="py-1.5 pr-4 font-medium">Sent</th>
                <th scope="col" className="py-1.5 pr-4 font-medium">Last update</th>
                <th scope="col" className="py-1.5 font-medium"><span className="sr-only">Open in Resend</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const s = recipientStatus(r);
                const lines = engagementLines(r);
                const open = openId === r.id;
                return (
                  <Fragment key={r.id}>
                  <tr className="border-t border-border align-top">
                    <td className="py-2 pr-4">
                      <div>{r.full_name || "No name"}</div>
                      <div className="text-meta text-muted-foreground">{r.email ?? "Account deleted"}</div>
                    </td>
                    <td className="py-2 pr-4">
                      <Badge variant={s.tone === "success" ? "success" : s.tone === "warning" ? "warning" : "secondary"}>{s.label}</Badge>
                      {s.detail && s.tone !== "muted" && <div className="mt-1 max-w-sm text-meta text-muted-foreground">{s.detail}</div>}
                    </td>
                    <td className="py-2 pr-4">
                      {lines.length ? (
                        <div className="text-meta">{lines.join(" · ")}</div>
                      ) : (
                        <div className="text-meta text-muted-foreground">Nothing yet</div>
                      )}
                      <button
                        type="button"
                        className="text-meta text-muted-foreground underline underline-offset-4 hover:text-foreground"
                        aria-expanded={open}
                        onClick={() => setOpenId(open ? null : r.id)}
                      >
                        {open ? "Hide activity" : "See activity"}
                      </button>
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4">{when(r.claimed_at)}</td>
                    <td className="whitespace-nowrap py-2 pr-4">{when(r.event_at)}</td>
                    <td className="py-2">
                      {r.provider_id && (
                        <a
                          href={`https://resend.com/emails/${encodeURIComponent(r.provider_id)}`}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex items-center gap-1 text-meta text-muted-foreground underline"
                        >
                          Resend <ExternalLink className="h-3 w-3" aria-hidden />
                        </a>
                      )}
                    </td>
                  </tr>
                  {open && (
                    <tr className="bg-muted/40">
                      <td colSpan={6} className="px-3 py-3">
                        <RecipientActivity id={r.id} invoke={invoke} />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {loading && <p className="text-meta text-muted-foreground">Loading...</p>}
      {more && !loading && (
        <Button variant="ghost" size="sm" onClick={() => void load(rows.length)}>
          Show more
        </Button>
      )}
    </div>
  );
}

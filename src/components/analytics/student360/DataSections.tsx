import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BellRing, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { parseDirApplication } from "@/components/tracker/DirectoryStatus";
import type { Profile360 } from "@/lib/analytics/student360";
import { JOURNAL_PRIVACY_NOTE, pathLabel } from "@/lib/analytics/student360Logic";
import { fmtDate, fmtDateTime, fmtNumber, humanize } from "@/lib/analytics/format";
import { Facts, Nothing, Section, SubHead } from "./Section";

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const SLUG_RE = /^[a-z0-9-]{3,120}$/;

function PlaceLink({ slug, name }: { slug: unknown; name: unknown }) {
  const label = s(name) || "Removed place";
  return slug ? (
    <Link to={`/opportunities/${s(slug)}`} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-brand-soft">{label}</Link>
  ) : (
    <span className="font-medium">{label}</span>
  );
}

/** Current directory status for the student's saved places, in one request (same RPC the student's own tracker uses). */
function useDirectoryStatuses(slugs: string[]) {
  const key = useMemo(() => [...new Set(slugs.filter((x) => SLUG_RE.test(x)))].sort().slice(0, 200), [slugs]);
  return useQuery({
    queryKey: ["admin-student-dir-status", key],
    enabled: key.length > 0,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("tracker_directory_status", { p_slugs: key });
      if (error) throw error;
      const obj = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
      return Object.fromEntries(key.map((k) => [k, parseDirApplication(obj[k])]));
    },
  });
}

export function SavedSection({ p }: { p: Profile360 }) {
  const dir = useDirectoryStatuses(p.saved.map((r) => s(r.slug)).filter(Boolean));
  const total = p.counts.saved ?? p.saved.length;
  return (
    <Section title="Saved places and tracker" count={total} hint={p.counts.saved_with_bell ? `${p.counts.saved_with_bell} with the bell on` : undefined} id="saved">
      {p.saved.length === 0 ? <Nothing /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 pr-3 font-normal">Place</th><th className="py-1 pr-3 font-normal">Their status</th>
                <th className="py-1 pr-3 font-normal">Saved</th><th className="py-1 pr-3 font-normal">Directory now</th><th className="py-1 font-normal">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border align-top">
              {p.saved.map((r) => {
                const d = dir.data?.[s(r.slug)];
                return (
                  <tr key={s(r.id)}>
                    <td className="py-1.5 pr-3">
                      <PlaceLink slug={r.slug} name={r.name} />
                      <p className="text-xs text-muted-foreground">{s(r.location)}</p>
                    </td>
                    <td className="py-1.5 pr-3">
                      {humanize(s(r.status) || "saved")}
                      {r.applied ? <Badge variant="success" className="ml-1.5">Applied{r.applied_on ? ` ${fmtDate(s(r.applied_on))}` : ""}</Badge> : null}
                      {r.bell ? <BellRing className="ml-1.5 inline h-3.5 w-3.5 text-brand-soft" aria-label="Alerts bell on" /> : null}
                      {r.deadline ? <p className="text-xs text-muted-foreground">Deadline {fmtDate(s(r.deadline))}</p> : null}
                    </td>
                    <td className="py-1.5 pr-3 whitespace-nowrap text-muted-foreground">
                      {fmtDate(s(r.created_at))}
                      {r.updated_at && s(r.updated_at) > s(r.created_at) ? <p className="text-xs">edited {fmtDate(s(r.updated_at))}</p> : null}
                    </td>
                    <td className="py-1.5 pr-3 whitespace-nowrap">
                      {d ? humanize(d.status) : dir.isLoading ? "…" : r.baseline_status ? `${humanize(s(r.baseline_status))} (last check)` : <span className="text-muted-foreground">unknown</span>}
                    </td>
                    <td className="max-w-[18rem] break-words py-1.5 text-muted-foreground">{s(r.notes) || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {total > p.saved.length && <p className="pt-1 text-xs text-muted-foreground">Showing the latest {p.saved.length} of {total}. The export has more.</p>}
        </div>
      )}
      <div>
        <SubHead count={p.own_places.length}>Their own places (not in the directory)</SubHead>
        {p.own_places.length === 0 ? <Nothing /> : (
          <ul className="mt-1 divide-y divide-border">
            {p.own_places.map((r) => (
              <li key={s(r.id)} className="py-1.5 text-sm">
                <span className="font-medium">{s(r.organization_name)}</span>
                <span className="text-muted-foreground"> · {humanize(s(r.status))}{r.role_title ? ` · ${s(r.role_title)}` : ""}{r.location ? ` · ${s(r.location)}` : ""} · added {fmtDate(s(r.created_at))}</span>
                {r.notes ? <span className="block break-words text-muted-foreground">{s(r.notes)}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

export function HoursSection({ p }: { p: Profile360 }) {
  const total = p.counts.hours_total ?? 0;
  const goal = Number(p.profile.hours_goal ?? 0);
  return (
    <Section title="Hours" count={`${fmtNumber(total)}h · ${p.counts.hours_entries ?? p.hours.length} entries`} id="hours" defaultOpen={false}>
      <Facts
        items={[
          ["Total logged", `${fmtNumber(total)} h`],
          ["Hours goal", goal ? `${goal} h${total ? ` (${Math.min(100, Math.round((total / goal) * 100))}% there)` : ""}` : null],
          ["Application year", p.profile.application_cycle ? s(p.profile.application_cycle) : null],
          ["Self-reported hours", p.profile.clinical_hours != null ? s(p.profile.clinical_hours) : null],
          ["Path", pathLabel(s(p.profile.pre_med_track))],
        ]}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <SubHead>Totals by place</SubHead>
          {p.hours_by_place.length === 0 ? <Nothing /> : (
            <ul className="mt-1 divide-y divide-border">
              {p.hours_by_place.map((r) => (
                <li key={s(r.place)} className="flex justify-between gap-3 py-1 text-sm">
                  <span className="min-w-0 truncate" title={s(r.place)}>{s(r.place)}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{fmtNumber(Number(r.hours))} h · {s(r.entries)}×</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <SubHead>By care type</SubHead>
          {p.hours_by_care.length === 0 ? <Nothing /> : (
            <ul className="mt-1 divide-y divide-border">
              {p.hours_by_care.map((r) => (
                <li key={s(r.care_level)} className="flex justify-between gap-3 py-1 text-sm">
                  <span>{s(r.care_level) === "unset" ? "Not set" : s(r.care_level).toUpperCase()}</span>
                  <span className="tabular-nums text-muted-foreground">{fmtNumber(Number(r.hours))} h · {s(r.entries)}×</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-medium">All hours entries ({p.hours.length}{(p.counts.hours_entries ?? 0) > p.hours.length ? ` of ${p.counts.hours_entries}` : ""}), with notes</summary>
        {p.hours.length === 0 ? <Nothing /> : (
          <ul className="mt-1 divide-y divide-border">
            {p.hours.map((r) => (
              <li key={s(r.id)} className="py-1.5 text-sm">
                <span className="tabular-nums text-muted-foreground">{fmtDate(s(r.entry_date))}</span>{" "}
                <span className="font-medium">{s(r.place) || "Unspecified"}</span>
                <span className="text-muted-foreground"> · {fmtNumber(Number(r.hours))}h{r.activity_type ? ` · ${humanize(s(r.activity_type))}` : ""}{r.care_level ? ` · ${s(r.care_level).toUpperCase()}` : ""}{r.supervisor_name ? ` · supervisor ${s(r.supervisor_name)}` : ""}</span>
                {r.note ? <span className="block break-words text-muted-foreground">{s(r.note)}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </details>
      <div>
        <SubHead count={p.shifts.length}>Recurring shifts</SubHead>
        {p.shifts.length === 0 ? <Nothing /> : (
          <ul className="mt-1 divide-y divide-border">
            {p.shifts.map((r) => (
              <li key={s(r.id)} className="py-1 text-sm">
                <span className="font-medium">{s(r.place)}</span>
                <span className="text-muted-foreground"> · {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][Number(r.weekday)] ?? "?"} {s(r.start_time).slice(0, 5)} · {fmtNumber(Number(r.hours))}h · from {fmtDate(s(r.starts_on))}{r.ends_on ? ` to ${fmtDate(s(r.ends_on))}` : ""}{r.paused ? " · paused" : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

export function JournalSection({ p }: { p: Profile360 }) {
  const total = p.counts.journal ?? p.journal.length;
  return (
    <Section title="Journal" count={total} hint="dates and word counts only" id="journal" defaultOpen={false}>
      <p className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-muted-foreground">{JOURNAL_PRIVACY_NOTE}.</p>
      {p.journal.length === 0 ? <Nothing /> : (
        <ul className="divide-y divide-border">
          {p.journal.map((r) => (
            <li key={s(r.id)} className="flex flex-wrap items-center gap-x-2 py-1 text-sm">
              <span className="tabular-nums text-muted-foreground">{fmtDate(s(r.entry_date))}</span>
              <span>{s(r.place) || "No place"}</span>
              <span className="text-xs text-muted-foreground">{s(r.words)} words</span>
              {r.most_meaningful ? <Badge variant="soft" className="gap-1"><Star className="h-3 w-3" aria-hidden="true" />Most Meaningful</Badge> : null}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function EmailPremiumSection({ p }: { p: Profile360 }) {
  const prefs = p.email_prefs;
  const on = (k: string) => (prefs ? (prefs[k] ? "On" : "Off") : "No row (defaults)");
  return (
    <Section title="Email, Premium and alerts" count={`${p.counts.emails ?? p.email_log.length} emails`} id="email" defaultOpen={false}>
      <Facts
        items={[
          ["Unsubscribed from all", prefs ? (prefs.unsubscribed_all ? "Yes" : "No") : "No row"],
          ["Announcements", on("announcements")],
          ["Reminders", on("reminders")],
          ["Weekly digest", on("weekly_digest")],
          ["Openings", on("openings")],
          ["Saved-place alerts", on("saved_alerts")],
          ["Marketing opt-in (profile)", p.profile.email_opt_in === null || p.profile.email_opt_in === undefined ? null : p.profile.email_opt_in ? "Yes" : "No"],
          ["Premium", p.header.is_premium ? `Yes${p.profile.premium_source ? ` (${humanize(s(p.profile.premium_source))})` : ""}` : "No"],
        ]}
      />
      <div>
        <SubHead count={p.subscriptions.length}>Subscriptions</SubHead>
        {p.subscriptions.length === 0 ? <Nothing /> : (
          <ul className="mt-1 divide-y divide-border">
            {p.subscriptions.map((r, i) => (
              <li key={i} className="py-1 text-sm">{humanize(s(r.plan_type))} · {humanize(s(r.status))} · renews/ends {fmtDate(s(r.current_period_end))}{r.cancel_at_period_end ? " · cancels at period end" : ""}</li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <SubHead count={p.email_log.length}>Emails we sent</SubHead>
        {p.email_log.length === 0 ? <Nothing /> : (
          <ul className="mt-1 divide-y divide-border">
            {p.email_log.map((r) => (
              <li key={s(r.id)} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1 text-sm">
                <span className="min-w-0 break-words">{s(r.subject) || humanize(s(r.kind))}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{humanize(s(r.kind))} · {s(r.status)} · {fmtDateTime(s(r.created_at))}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <SubHead count={p.counts.alerts ?? p.alerts.length}>Opening alerts ({p.counts.alerts_unseen ?? 0} unseen)</SubHead>
        {p.alerts.length === 0 ? <Nothing /> : (
          <ul className="mt-1 divide-y divide-border">
            {p.alerts.map((r) => (
              <li key={s(r.id)} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1 text-sm">
                <span><PlaceLink slug={r.slug} name={r.place} /> <span className="text-muted-foreground">{humanize(s(r.from_status) || "unknown")} → {humanize(s(r.to_status))}</span></span>
                <span className="shrink-0 text-xs text-muted-foreground">{fmtDate(s(r.created_at))} · {r.seen_at ? "seen" : "not seen"}{r.emailed_at ? " · emailed" : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

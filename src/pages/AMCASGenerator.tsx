import { useState, useEffect } from "react";
import { PremiumGate } from "@/components/PremiumGate";
import { ToolLayout, ToolPanel, ToolStat } from "@/components/tools/ToolLayout";
import { AmcasPreview } from "@/components/tools/ToolPreviews";
import { getTool } from "@/components/tools/tools";
import { EmptyState } from "@/components/layout/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FileText, Plus, Sparkles, Loader2, Star, RotateCcw, Copy, Check, Save, PencilLine } from "lucide-react";
import { AMCAS_CATEGORIES } from "@/lib/premium";
import { localInsert, localSelect, localUpdate, TABLES } from "@/lib/localStore";
import { trackToolUsed } from "@/lib/tracking";
import { cn } from "@/lib/utils";

const TOOL = getTool("amcas")!;

interface AMCASDraft {
  id: string;
  activity_type: string | null;
  amcas_category: string | null;
  organization_name: string | null;
  position_title: string | null;
  start_date: string | null;
  end_date: string | null;
  total_hours: number | null;
  description_draft: string | null;
  is_most_meaningful: boolean;
  meaningful_draft: string | null;
  user_notes: string | null;
  version: number;
  created_at: string;
}

const EMPTY_FORM = {
  amcas_category: "",
  organization_name: "",
  position_title: "",
  start_date: "",
  end_date: "",
  total_hours: "",
  is_most_meaningful: false,
};

function CharCounter({ text, max }: { text: string; max: number }) {
  const len = text.length;
  const pct = (len / max) * 100;
  const color = pct > 100 ? "text-destructive" : pct > 90 ? "text-warning" : "text-muted-foreground";
  return (
    <span className={cn("text-xs tabular-nums", color)} aria-live="polite">
      {len} / {max}
    </span>
  );
}

function GeneratingBlock({ label, rows }: { label: string; rows: number }) {
  return (
    <div className="rounded-[0.625rem] border border-border bg-surface-raised p-4" aria-busy="true">
      <div className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-brand-soft" aria-hidden="true" />
        {label}
      </div>
      <div className="space-y-2">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className={cn("h-3", i === rows - 1 ? "w-2/3" : "w-full")} />
        ))}
      </div>
    </div>
  );
}

const AMCASGeneratorContent = ({ onAdd }: { onAdd: (open: () => void) => void }) => {
  const { toast } = useToast();
  const [drafts, setDrafts] = useState<AMCASDraft[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [editingDraft, setEditingDraft] = useState<AMCASDraft | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generatingMeaningful, setGeneratingMeaningful] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  function loadDrafts() {
    setDrafts(localSelect<AMCASDraft>(TABLES.AMCAS_DRAFTS));
  }

  useEffect(() => {
    loadDrafts();
    onAdd(() => setShowAdd(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleAdd() {
    const newDraft = localInsert<Partial<AMCASDraft>>(TABLES.AMCAS_DRAFTS, {
      amcas_category: form.amcas_category,
      organization_name: form.organization_name,
      position_title: form.position_title,
      activity_type: null,
      start_date: form.start_date || null,
      end_date: form.end_date || null,
      total_hours: parseFloat(form.total_hours) || null,
      is_most_meaningful: form.is_most_meaningful,
      description_draft: "",
      meaningful_draft: null,
      user_notes: null,
      version: 1,
    });

    setShowAdd(false);
    toast({ title: "Activity added" });
    loadDrafts();
    setEditingDraft(newDraft as unknown as AMCASDraft);
    setForm(EMPTY_FORM);
  }

  function handleSaveDraft(draft: AMCASDraft) {
    localUpdate<AMCASDraft>(TABLES.AMCAS_DRAFTS, draft.id, {
      description_draft: draft.description_draft,
      meaningful_draft: draft.meaningful_draft,
      user_notes: draft.user_notes,
    });
    toast({ title: "Draft saved" });
    loadDrafts();
  }

  async function handleGenerate(target: "description" | "meaningful" = "description") {
    if (!editingDraft) return;

    const isDesc = target === "description";
    if (isDesc) setGenerating(true);
    else setGeneratingMeaningful(true);

    try {
      const { data, error } = await supabase.functions.invoke("generate-amcas-description", {
        body: {
          activity_name: editingDraft.organization_name || "",
          activity_type: editingDraft.amcas_category || editingDraft.activity_type || "",
          role: editingDraft.position_title || "",
          hours_per_week: null,
          total_hours: editingDraft.total_hours,
          is_most_meaningful: isDesc ? false : editingDraft.is_most_meaningful,
          user_notes: editingDraft.user_notes || "",
          ...(target === "meaningful" && { max_chars: 1325, essay_type: "most_meaningful" }),
        },
      });

      if (error) throw error;

      if (data?.description) {
        const maxChars = isDesc ? 700 : 1325;
        const text = data.description.slice(0, maxChars);
        if (isDesc) {
          setEditingDraft({ ...editingDraft, description_draft: text });
        } else {
          setEditingDraft({ ...editingDraft, meaningful_draft: text });
        }
        trackToolUsed("amcas", isDesc ? "generate_description" : "generate_meaningful");
        toast({ title: `${isDesc ? "Description" : "Essay"} generated` });
      } else {
        throw new Error("No description returned from AI");
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Generation failed";
      toast({ title: "Generation failed", description: message, variant: "destructive" });
    } finally {
      if (isDesc) setGenerating(false);
      else setGeneratingMeaningful(false);
    }
  }

  async function handleCopy(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      trackToolUsed("amcas", "copy");
      setTimeout(() => setCopied(null), 2000);
    } catch {
      toast({ title: "Couldn't copy", description: "Select the text and copy it manually.", variant: "destructive" });
    }
  }

  const meaningfulCount = drafts.filter((d) => d.is_most_meaningful).length;
  const generatedCount = drafts.filter((d) => d.description_draft && d.description_draft.length > 0).length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <ToolStat icon={FileText} label="Activities (AMCAS allows 15)" value={`${drafts.length}`} />
        <ToolStat icon={Star} label="Most Meaningful (up to 3)" value={`${meaningfulCount} / 3`} tone="premium" />
        <ToolStat icon={Sparkles} label="Descriptions drafted" value={generatedCount} tone="success" />
      </div>

      <ToolPanel
        title="Activities"
        description="Drafts are saved in this browser."
        icon={FileText}
        bodyClassName={drafts.length > 0 ? "p-0 sm:p-0" : undefined}
      >
        {drafts.length === 0 ? (
          <EmptyState
            variant="plain"
            icon={FileText}
            title="No activities yet"
            description="Add an activity, jot a few notes about what you did, and generate a 700-character first draft."
            action={
              <Button onClick={() => setShowAdd(true)} className="gap-1.5">
                <Plus className="h-4 w-4" aria-hidden="true" /> Add your first activity
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-border">
            {drafts.map((draft) => (
              <li key={draft.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-foreground">{draft.organization_name || "Unnamed activity"}</span>
                    {draft.is_most_meaningful && (
                      <Badge variant="premium" className="gap-1">
                        <Star className="h-3 w-3" aria-hidden="true" /> Most Meaningful
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {draft.amcas_category && <span className="break-words">{draft.amcas_category}</span>}
                    {draft.position_title && <span>{draft.position_title}</span>}
                    {draft.total_hours ? <span className="tabular-nums">{draft.total_hours} hrs</span> : null}
                    {draft.description_draft ? (
                      <span className="tabular-nums text-success">{draft.description_draft.length}/700 chars</span>
                    ) : (
                      <span>No draft yet</span>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {draft.description_draft && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9"
                      aria-label={copied === draft.id ? "Copied" : "Copy description"}
                      onClick={() => handleCopy(draft.description_draft || "", draft.id)}
                    >
                      {copied === draft.id ? (
                        <Check className="h-4 w-4 text-success" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )}
                    </Button>
                  )}
                  <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditingDraft(draft)}>
                    <PencilLine className="h-3.5 w-3.5" aria-hidden="true" /> Edit and generate
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </ToolPanel>

      {/* Add Activity Dialog */}
      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add an AMCAS activity</DialogTitle>
            <DialogDescription>Use the same organization and role you will enter in AMCAS.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="amcas-category">Experience type</Label>
              <Select value={form.amcas_category} onValueChange={(v) => setForm({ ...form, amcas_category: v })}>
                <SelectTrigger id="amcas-category" className="mt-1.5">
                  <SelectValue placeholder="Select a category" />
                </SelectTrigger>
                <SelectContent>
                  {AMCAS_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="amcas-org">Organization</Label>
                <Input id="amcas-org" className="mt-1.5" value={form.organization_name} onChange={(e) => setForm({ ...form, organization_name: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="amcas-role">Position or role</Label>
                <Input id="amcas-role" className="mt-1.5" value={form.position_title} onChange={(e) => setForm({ ...form, position_title: e.target.value })} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="amcas-start">Start date</Label>
                <Input id="amcas-start" type="date" className="mt-1.5" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="amcas-end">End date</Label>
                <Input id="amcas-end" type="date" className="mt-1.5" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="amcas-hours">Total hours</Label>
                <Input id="amcas-hours" type="number" min={0} inputMode="decimal" className="mt-1.5" value={form.total_hours} onChange={(e) => setForm({ ...form, total_hours: e.target.value })} />
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-premium/20 bg-premium/5 p-3">
              <Switch checked={form.is_most_meaningful} onCheckedChange={(v) => setForm({ ...form, is_most_meaningful: v })} />
              <span>
                <span className="block text-sm font-medium text-foreground">Most Meaningful</span>
                <span className="block text-xs text-muted-foreground">You can mark up to 3 activities. Each gets an extra 1,325-character essay.</span>
              </span>
            </label>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setShowAdd(false)}>
                Cancel
              </Button>
              <Button onClick={handleAdd} disabled={!form.amcas_category || !form.organization_name.trim()}>
                Add activity
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit / Generate Dialog */}
      <Dialog open={!!editingDraft} onOpenChange={(open) => !open && setEditingDraft(null)}>
        <DialogContent className="max-h-[85dvh] max-w-3xl overflow-y-auto">
          {editingDraft && (
            <>
              <DialogHeader>
                <DialogTitle>{editingDraft.organization_name || "Activity"}</DialogTitle>
                <DialogDescription className="flex flex-wrap items-center gap-2">
                  {editingDraft.amcas_category && <span>{editingDraft.amcas_category}</span>}
                  {editingDraft.position_title && <span>· {editingDraft.position_title}</span>}
                  {editingDraft.total_hours ? <span className="tabular-nums">· {editingDraft.total_hours} hrs</span> : null}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-5">
                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="amcas-notes">Your notes</Label>
                    <span className="text-xs text-muted-foreground">Optional. Specifics make better drafts.</span>
                  </div>
                  <Textarea
                    id="amcas-notes"
                    rows={3}
                    value={editingDraft.user_notes || ""}
                    onChange={(e) => setEditingDraft({ ...editingDraft, user_notes: e.target.value })}
                    placeholder="e.g. Ran patient intake on Saturday shifts, learned to take vitals, worked with the cardiology team…"
                    className="text-sm"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <Label htmlFor="amcas-desc">Activity description</Label>
                    <CharCounter text={editingDraft.description_draft || ""} max={700} />
                  </div>
                  {generating ? (
                    <GeneratingBlock label="Drafting your description…" rows={6} />
                  ) : (
                    <Textarea
                      id="amcas-desc"
                      rows={8}
                      value={editingDraft.description_draft || ""}
                      onChange={(e) => setEditingDraft({ ...editingDraft, description_draft: e.target.value })}
                      placeholder="Your role, responsibilities, specific impact and a brief reflection…"
                    />
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" className="gap-1.5" onClick={() => handleGenerate("description")} disabled={generating}>
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      {editingDraft.description_draft ? "Regenerate" : "Generate draft"}
                    </Button>
                    {editingDraft.description_draft && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1.5"
                        onClick={() => setEditingDraft({ ...editingDraft, description_draft: "" })}
                        disabled={generating}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Clear
                      </Button>
                    )}
                  </div>
                </div>

                {editingDraft.is_most_meaningful && (
                  <div className="rounded-xl border border-premium/20 bg-premium/5 p-4">
                    <div className="mb-1.5 flex items-center justify-between">
                      <Label htmlFor="amcas-meaningful">Most Meaningful essay</Label>
                      <CharCounter text={editingDraft.meaningful_draft || ""} max={1325} />
                    </div>
                    {generatingMeaningful ? (
                      <GeneratingBlock label="Drafting your essay…" rows={8} />
                    ) : (
                      <Textarea
                        id="amcas-meaningful"
                        rows={10}
                        value={editingDraft.meaningful_draft || ""}
                        onChange={(e) => setEditingDraft({ ...editingDraft, meaningful_draft: e.target.value })}
                        placeholder="The moment that changed you, the impact you made and how you grew…"
                      />
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => handleGenerate("meaningful")} disabled={generatingMeaningful}>
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        {editingDraft.meaningful_draft ? "Regenerate" : "Generate essay"}
                      </Button>
                      {editingDraft.meaningful_draft && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => setEditingDraft({ ...editingDraft, meaningful_draft: "" })}
                          disabled={generatingMeaningful}
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Clear
                        </Button>
                      )}
                    </div>
                  </div>
                )}

                <p className="text-xs text-muted-foreground">
                  AI drafts are a starting point. Rewrite them in your own voice and check every detail before you submit.
                </p>

                <div className="flex items-center justify-between border-t border-border pt-4">
                  <Button variant="outline" onClick={() => setEditingDraft(null)}>
                    Cancel
                  </Button>
                  <Button
                    className="gap-1.5"
                    onClick={() => {
                      handleSaveDraft(editingDraft);
                      setEditingDraft(null);
                    }}
                    disabled={generating || generatingMeaningful}
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" /> Save draft
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

const AMCASGenerator = () => {
  const [openAdd, setOpenAdd] = useState<(() => void) | null>(null);
  return (
    <ToolLayout
      title={TOOL.name}
      icon={TOOL.icon}
      tier={TOOL.tier}
      description="Draft your 700-character Work & Activities descriptions and 1,325-character Most Meaningful essays, then edit them in your own voice."
      seo={{
        title: "AMCAS Work & Activities description writer",
        description:
          "Draft 700-character AMCAS Work & Activities descriptions and 1,325-character Most Meaningful essays from your notes. Edit, copy and save drafts.",
        path: "/amcas",
      }}
      actions={
        openAdd ? (
          <Button className="gap-1.5" onClick={openAdd}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add activity
          </Button>
        ) : undefined
      }
    >
      <PremiumGate
        featureName={TOOL.name}
        description="Turn your notes into polished first drafts for every AMCAS activity."
        highlights={[
          "700-character activity descriptions",
          "1,325-character Most Meaningful essays",
          "Character counters, copy and saved drafts",
        ]}
        showPreview
        previewContent={
          <div className="grid gap-4 md:grid-cols-2">
            <AmcasPreview />
            <AmcasPreview className="hidden md:block" />
          </div>
        }
      >
        <AMCASGeneratorContent onAdd={(fn) => setOpenAdd(() => fn)} />
      </PremiumGate>
    </ToolLayout>
  );
};

export default AMCASGenerator;

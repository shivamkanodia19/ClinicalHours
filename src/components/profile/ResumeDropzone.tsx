import { useRef, useState } from "react";
import { FileText, Loader2, Trash2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { logger } from "@/lib/logger";
import { logFileAccess } from "@/lib/auditLogger";
import { sanitizeErrorMessage } from "@/lib/errorUtils";
import { trackFeature } from "@/lib/tracking";
import { cn } from "@/lib/utils";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT = ["pdf", "doc", "docx"];

interface Props {
  userId: string;
  /** Current storage path in profiles.resume_url. */
  path: string | null;
  /** Persist the new path (or null when removed). Resolves true on success. */
  onChange: (path: string | null) => Promise<boolean>;
}

export function ResumeDropzone({ userId, path, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sessionName, setSessionName] = useState<string | null>(null);

  const ext = path?.split(".").pop()?.toLowerCase() ?? "";
  const shownName = sessionName ?? (path ? `Resume.${ext || "pdf"}` : null);

  const upload = async (file: File) => {
    const fileExt = file.name.split(".").pop()?.toLowerCase();
    if (!fileExt || !ALLOWED_EXT.includes(fileExt)) {
      toast.error("Please use a PDF, DOC or DOCX file.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("That file is over 5 MB. Choose a smaller one.");
      return;
    }
    setBusy(true);
    try {
      const filePath = `${userId}/${Math.random()}.${fileExt}`;
      const { error } = await supabase.storage.from("resumes").upload(filePath, file);
      if (error) throw error;
      const previous = path;
      if (await onChange(filePath)) {
        setSessionName(file.name);
        trackFeature("profile", "resume_uploaded", { ext: fileExt, kb: Math.round(file.size / 1024) });
        // Best effort: drop the replaced file so old resumes do not pile up.
        if (previous) void supabase.storage.from("resumes").remove([previous]);
      }
    } catch (err) {
      logger.error("Resume upload failed", err);
      toast.error(sanitizeErrorMessage(err) || "Could not upload the resume. Try again in a moment.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const download = async () => {
    if (!path) return;
    try {
      const { data, error } = await supabase.storage.from("resumes").createSignedUrl(path, 300);
      if (error || !data?.signedUrl) throw error ?? new Error("no url");
      logFileAccess("resume", path);
      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      logger.error("Resume link failed", err);
      toast.error("Could not open the resume. Try again in a moment.");
    }
  };

  const remove = async () => {
    if (!path) return;
    const previous = path;
    if (await onChange(null)) {
      setSessionName(null);
      trackFeature("profile", "resume_removed");
      void supabase.storage.from("resumes").remove([previous]);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) void upload(f);
      }}
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-md border border-dashed px-3 py-2 transition-colors",
        over ? "border-primary bg-accent" : "border-border-strong bg-surface-sunken",
      )}
    >
      <input
        ref={inputRef}
        id="resume-file"
        type="file"
        accept=".pdf,.doc,.docx"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
        }}
      />
      {busy ? (
        <p className="flex items-center gap-2 text-ui text-muted-foreground" aria-live="polite">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Uploading…
        </p>
      ) : path && shownName ? (
        <>
          <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <button type="button" onClick={download} className="link min-w-0 truncate text-ui" title="Open resume">
            {shownName}
          </button>
          <div className="ml-auto flex gap-1">
            <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-meta" onClick={() => inputRef.current?.click()}>
              Replace
            </Button>
            <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-meta text-destructive" onClick={remove} aria-label="Remove resume">
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </div>
        </>
      ) : (
        <>
          <UploadCloud className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <p className="text-ui text-muted-foreground">Drop a PDF or DOCX here, or</p>
          <Button type="button" variant="outline" size="sm" className="h-7 px-2.5 text-meta" onClick={() => inputRef.current?.click()}>
            Choose file
          </Button>
          <span className="text-meta text-muted-foreground">Up to 5 MB.</span>
        </>
      )}
    </div>
  );
}

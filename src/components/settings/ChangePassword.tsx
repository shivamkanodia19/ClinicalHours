import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { validatePasswordStrength } from "@/lib/inputValidation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

/** Signed-in password change (or first password for a Google account). No email needed. */
export function ChangePassword() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const check = validatePasswordStrength(password);
    if (!check.valid) return setError(check.error ?? "Password needs at least 8 characters with both letters and numbers.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setSaving(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (updateError) {
      setError(
        /reauth|recent/i.test(updateError.message)
          ? "For safety, sign out and sign back in, then change your password."
          : "Couldn't change your password. Try again.",
      );
      return;
    }
    setPassword("");
    setConfirm("");
    toast.success("Password changed");
  };

  return (
    <form onSubmit={submit} className="grid max-w-sm gap-3" noValidate>
      <div className="grid gap-1.5">
        <Label htmlFor="new-password">New password</Label>
        <Input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="confirm-password">Confirm new password</Label>
        <Input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      {error && <p role="alert" className="text-ui text-destructive">{error}</p>}
      <div>
        <Button type="submit" variant="outline" size="sm" disabled={saving || !password}>
          {saving && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden />} Change password
        </Button>
      </div>
    </form>
  );
}

import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Bell, CalendarPlus } from "lucide-react";
import { format } from "date-fns";
import { enUS } from "date-fns/locale";
import { downloadIcsFile, createOpportunityReminder } from "@/lib/calendar";
import { useAuth } from "@/hooks/useAuth";
import { trackFeature } from "@/lib/tracking";
import { useAccountGate } from "@/components/opportunities/SignInPrompt";
import { INTENT_EVENTS } from "@/components/opportunities/PendingIntentRunner";
import { EmailReachHint } from "@/components/profile/EmailReachHint";
import { useEmailConfigured } from "@/hooks/useEmailConfigured";

interface ReminderDialogProps {
  opportunityId: string;
  opportunityName: string;
  opportunityLocation?: string;
  opportunityDescription?: string;
  opportunityWebsite?: string;
  /** Signed-in user id. Omit for signed-out visitors: they can still add to their calendar. */
  userId?: string;
}

export function ReminderDialog({
  opportunityId,
  opportunityName,
  opportunityLocation,
  opportunityDescription,
  opportunityWebsite,
  userId,
}: ReminderDialogProps) {
  const [open, setOpen] = useState(false);
  // The student tapped "email me a reminder" signed out; after sign-up the runner asks us to open (see PendingIntentRunner).
  useEffect(() => {
    const onOpen = (e: Event) => {
      if ((e as CustomEvent).detail === opportunityId) setOpen(true);
    };
    window.addEventListener(INTENT_EVENTS.openReminder, onOpen);
    return () => window.removeEventListener(INTENT_EVENTS.openReminder, onOpen);
  }, [opportunityId]);
  const [date, setDate] = useState<Date | undefined>(undefined);
  const [time, setTime] = useState("09:00");
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const { user, isGuest } = useAuth();
  const { ensure, gate } = useAccountGate();
  const signedIn = !!user && !!userId && !isGuest;
  // Only ask once the dialog is open. While email sending is off, the email option is hidden.
  const { configured: emailConfigured } = useEmailConfigured({ enabled: open });

  // Get user's timezone
  const getUserTimezone = () => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      return "UTC";
    }
  };

  // Format timezone abbreviation (e.g., "EST", "PST")
  const getTimezoneAbbr = () => {
    try {
      const now = new Date();
      const formatter = new Intl.DateTimeFormat("en-US", {
        timeZoneName: "short",
        timeZone: getUserTimezone(),
      });
      const parts = formatter.formatToParts(now);
      const timeZoneName = parts.find((part) => part.type === "timeZoneName");
      return timeZoneName?.value || getUserTimezone();
    } catch {
      return getUserTimezone();
    }
  };

  const userTimezone = getUserTimezone();
  const timezoneAbbr = getTimezoneAbbr();

  const handleSetReminder = async () => {
    if (!signedIn) {
      // Close this dialog first so the sign-in prompt is the only one on screen.
      if (!date) {
        toast({ title: "Please select a date", variant: "destructive" });
        return;
      }
      setOpen(false);
      ensure("get an email reminder", { trigger: "reminder", pending: { action: "reminder", opportunityId } });
      return;
    }

    if (!date) {
      toast({
        title: "Please select a date",
        variant: "destructive",
      });
      return;
    }

    setSaving(true);

    try {
      const [hours, minutes] = time.split(":").map(Number);
      const reminderDate = new Date(date);
      reminderDate.setHours(hours, minutes, 0, 0);

      const { error } = await supabase.from("reminders").insert({
        user_id: userId!,
        opportunity_id: opportunityId,
        remind_at: reminderDate.toISOString(),
      });

      if (error) throw error;
      trackFeature("reminder", "set", { source: "listing" });

      // Format with timezone info
      const formattedDate = format(reminderDate, "PPP 'at' p", { locale: enUS });
      const timezoneInfo = `(${timezoneAbbr})`;

      toast({
        title: "Reminder saved",
        description: `We'll email you on ${formattedDate} ${timezoneInfo}.`,
      });

      setOpen(false);
      setDate(undefined);
    } catch (error: unknown) {
      toast({
        title: "Error setting reminder",
        description: error instanceof Error ? error.message : "An error occurred",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadCalendar = () => {
    if (!date) {
      toast({
        title: "Please select a date",
        variant: "destructive",
      });
      return;
    }

    const [hours, minutes] = time.split(":").map(Number);
    const reminderDate = new Date(date);
    reminderDate.setHours(hours, minutes, 0, 0);

    const event = createOpportunityReminder(
      opportunityName,
      reminderDate,
      opportunityLocation,
      opportunityDescription,
      opportunityWebsite
    );

    downloadIcsFile(event);
    trackFeature("reminder", "ics_downloaded", { source: "listing" });

    toast({
      title: "Calendar file downloaded",
      description: "Open the .ics file to add the event to your calendar",
    });
  };

  const timeOptions = Array.from({ length: 24 }, (_, i) => {
    const hour = i.toString().padStart(2, "0");
    return [`${hour}:00`, `${hour}:30`];
  }).flat();

  return (
    <>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Bell className="h-4 w-4 mr-2" />
          Add a calendar reminder
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Add a calendar reminder</DialogTitle>
          <DialogDescription>
            Pick a day and time to follow up on "{opportunityName}".
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="flex justify-center">
            <Calendar
              mode="single"
              selected={date}
              onSelect={setDate}
              disabled={(date) => date < new Date()}
              className="rounded-md border"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium">Time</label>
              <span className="text-xs text-muted-foreground">
                Your timezone: {timezoneAbbr}
              </span>
            </div>
            <Select value={time} onValueChange={setTime}>
              <SelectTrigger>
                <SelectValue placeholder="Select time" />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {timeOptions.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Your calendar alerts you at this time ({timezoneAbbr}).
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Button onClick={handleDownloadCalendar} disabled={!date} className="w-full">
            <CalendarPlus className="h-4 w-4 mr-2" />
            Add to calendar
          </Button>
          {emailConfigured && (
            <Button onClick={handleSetReminder} disabled={!date || saving} variant="outline" className="w-full">
              <Bell className="h-4 w-4 mr-2" />
              {saving ? "Saving..." : "Also email me"}
            </Button>
          )}
          {emailConfigured && signedIn && <EmailReachHint />}
        </div>
      </DialogContent>
    </Dialog>
    {gate}
    </>
  );
}

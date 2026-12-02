import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";
import { SummaryList } from "@/components/layout/SummaryList";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { AlertCircle, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { logger } from "@/lib/logger";
import { useAutoSave } from "@/hooks/useAutoSave";
import { useAuth } from "@/hooks/useAuth";
import { MAX_LENGTHS, validateEmail } from "@/lib/inputValidation";
import { SUPPORT_EMAIL } from "@/lib/site";
import { contactMailto } from "@/lib/contactMailto";
// CSRF protection is handled by Supabase's built-in JWT token validation

const CONTACT_FAQS: { q: string; a: string }[] = [
  {
    q: "How do I add a new clinical opportunity?",
    a: "If you know of a clinical opportunity that is not listed, send us the details with the form on this page. We verify the information and add it so other students can find it.",
  },
  {
    q: "Can I update information about an existing opportunity?",
    a: "Yes. If something on a listing is wrong or out of date, let us know. We rely on students to keep listings accurate.",
  },
  {
    q: "How can I contribute to ClinicalHours?",
    a: "Write reviews, answer other students' questions, share opportunities you know about, or suggest features. For partnerships, reach out with the form.",
  },
  {
    q: "Is ClinicalHours free to use?",
    a: "Yes. Searching, saving opportunities, tracking applications, logging hours and AMCAS export are free for students. An optional Premium plan adds AI writing tools.",
  },
  {
    q: "I'm having trouble with my account. What should I do?",
    a: "Send us the email address on your account and a short description of the problem, and we will help you sort it out as quickly as we can.",
  },
];

const HELP_TOPICS = [
  "A place near you that isn't listed yet",
  "A listing with the wrong phone number, age limit or link",
  "Trouble signing in or with your account",
  "Something you wish the site did",
  "Partnerships with schools or pre-health clubs",
];

const Contact = () => {
  const { toast } = useToast();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const isStudentFeedback = searchParams.get("intent") === "student-feedback";
  const location = useLocation();
  const navState = (location.state ?? null) as { topic?: string; opportunityId?: string; opportunityName?: string } | null;
  const correctionFor = navState?.topic === "correction" ? navState : null;
  const [loading, setLoading] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    subject: "",
    message: "",
  });
  const [messagePlaceholder, setMessagePlaceholder] = useState("Tell us more...");
  const [emailError, setEmailError] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);

  // Auto-save contact form data
  const { loadSavedData, clearSavedData } = useAutoSave(formData, "contact-form-draft", true);

  // Load saved draft on mount; apply student-feedback pre-fill when linked from dashboard
  useEffect(() => {
    const savedDraft = loadSavedData();
    const base = savedDraft ?? { name: "", email: "", subject: "", message: "" };

    if (isStudentFeedback) {
      const fullName = user?.user_metadata?.full_name || user?.user_metadata?.name || "";
      setFormData({
        name: base.name || fullName,
        email: base.email || user?.email || "",
        subject: "Student platform feedback",
        message: base.message,
      });
      setMessagePlaceholder("What should we fix, add, or make easier?");
    } else if (correctionFor) {
      const fullName = user?.user_metadata?.full_name || user?.user_metadata?.name || "";
      const listing = correctionFor.opportunityName ?? "a listing";
      setFormData({
        name: base.name || fullName,
        email: base.email || user?.email || "",
        subject: `Correction: ${listing}`.slice(0, MAX_LENGTHS.CONTACT_SUBJECT),
        message: correctionFor.opportunityId ? `Listing ID: ${correctionFor.opportunityId}\n\n` : "",
      });
      setMessagePlaceholder("What's wrong or out of date? A phone number, a closed program, a new age minimum. A link to the source helps us check it.");
    } else if (savedDraft) {
      setFormData(savedDraft);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per entry point, not on every state object
  }, [isStudentFeedback, user, correctionFor?.opportunityId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Prevent double submission
    if (isSubmittingRef.current || loading) {
      return;
    }

    // Validate email before submitting
    const emailValidation = validateEmail(formData.email);
    if (!emailValidation.valid) {
      setEmailError(emailValidation.error || "Invalid email address");
      toast({
        title: "Invalid email",
        description: emailValidation.error || "Please enter a valid email address.",
        variant: "destructive",
      });
      return;
    }
    
    isSubmittingRef.current = true;
    setLoading(true);
    setSendFailed(false);

    try {
      const { data, error } = await supabase.functions.invoke("send-contact-email", {
        body: formData,
      });

      if (error) throw error;

      toast({
        title: "Message sent",
        description: "Thanks for writing. We'll reply within a couple of days.",
      });
      // Clear form and auto-saved draft
      setFormData({ name: "", email: "", subject: "", message: "" });
      clearSavedData();
    } catch (error: unknown) {
      logger.error("Error sending message", error);
      // Keep what they typed; offer a way to send it from their own email app.
      setSendFailed(true);
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    // Sanitize and limit input lengths using shared max length constants
    let sanitizedValue = value;
    if (name === "name") sanitizedValue = value.slice(0, MAX_LENGTHS.CONTACT_NAME);
    if (name === "email") {
      sanitizedValue = value.slice(0, MAX_LENGTHS.CONTACT_EMAIL);
      // Clear email error as user edits
      if (emailError) {
        setEmailError(null);
      }
    }
    if (name === "subject") sanitizedValue = value.slice(0, MAX_LENGTHS.CONTACT_SUBJECT);
    if (name === "message") sanitizedValue = value.slice(0, MAX_LENGTHS.CONTACT_MESSAGE);
    setFormData({ ...formData, [name]: sanitizedValue });
  };

  const handleEmailBlur = () => {
    const result = validateEmail(formData.email);
    if (!result.valid) {
      setEmailError(result.error || "Invalid email address");
    } else {
      setEmailError(null);
    }
  };

  const counter = (n: number, max: number) => (
    <span className={n > max * 0.9 ? "text-warning" : undefined}>
      {n}/{max}
    </span>
  );

  return (
    <PageShell>
      <SEO
        title="Contact"
        description="Contact the ClinicalHours team for support, listing corrections, partnerships or questions about clinical volunteering opportunities. We reply within 24 to 48 hours."
        path="/contact"
        jsonLd={[
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: CONTACT_FAQS.map((f) => ({
              "@type": "Question",
              name: f.q,
              acceptedAnswer: { "@type": "Answer", text: f.a },
            })),
          },
        ]}
      />

      <PageHeader
        title={isStudentFeedback ? "Tell us what to improve" : "Get in touch"}
        description="A listing that's wrong, a place we're missing, or a problem with your account. We read every message and usually reply within 24 to 48 hours."
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-12 lg:grid-cols-12">
        {/* Form */}
        <section aria-labelledby="contact-form-title" className="lg:col-span-7">
          <h2 id="contact-form-title" className="text-h3 font-semibold text-foreground">
            Send a message
          </h2>
          <p className="mt-1 text-meta text-muted-foreground">All fields are required.</p>
          <form onSubmit={handleSubmit} className="mt-6 space-y-6">
            <div className="grid gap-6 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  name="name"
                  autoComplete="name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="Your name"
                  required
                  maxLength={MAX_LENGTHS.CONTACT_NAME}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="you@example.com"
                  required
                  maxLength={MAX_LENGTHS.CONTACT_EMAIL}
                  onBlur={handleEmailBlur}
                  aria-invalid={emailError ? true : undefined}
                  aria-describedby={emailError ? "email-error" : undefined}
                />
                {emailError && (
                  <p id="email-error" className="flex items-center gap-1.5 text-meta text-destructive">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {emailError}
                  </p>
                )}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="subject">Subject</Label>
              <Input
                id="subject"
                name="subject"
                value={formData.subject}
                onChange={handleChange}
                placeholder="What is this about?"
                required
                maxLength={MAX_LENGTHS.CONTACT_SUBJECT}
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <Label htmlFor="message">Message</Label>
                <span className="text-meta tabular-nums text-muted-foreground" aria-live="polite">
                  {counter(formData.message.length, MAX_LENGTHS.CONTACT_MESSAGE)}
                </span>
              </div>
              <Textarea
                id="message"
                name="message"
                value={formData.message}
                onChange={handleChange}
                placeholder={messagePlaceholder}
                rows={7}
                required
                maxLength={MAX_LENGTHS.CONTACT_MESSAGE}
              />
            </div>
            {sendFailed && (
              <p role="alert" className="text-ui text-destructive">
                We couldn't send this.{" "}
                <a href={contactMailto(formData)} className="link font-medium">
                  Open in your email app
                </a>
              </p>
            )}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <Button type="submit" className="gap-2 sm:w-auto" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Sending
                  </>
                ) : (
                  "Send message"
                )}
              </Button>
              <p className="text-meta text-muted-foreground">
                Sending this means you agree to our{" "}
                <Link to="/privacy" className="link">
                  privacy policy
                </Link>{" "}
                and{" "}
                <Link to="/terms" className="link">
                  terms
                </Link>
                .
              </p>
            </div>
          </form>
        </section>

        {/* Details */}
        <aside className="space-y-10 lg:col-span-4 lg:col-start-9">
          <section aria-labelledby="contact-details-title">
            <h2 id="contact-details-title" className="mb-3 text-h4 font-semibold text-foreground">
              Other ways to reach us
            </h2>
            <SummaryList
              items={[
                {
                  label: "Email",
                  value: (
                    <a href={`mailto:${SUPPORT_EMAIL}`} className="link break-all">
                      {SUPPORT_EMAIL}
                    </a>
                  ),
                },
                {
                  label: "LinkedIn",
                  value: (
                    <a
                      href="https://linkedin.com/company/clinicalhours"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="link"
                    >
                      ClinicalHours
                    </a>
                  ),
                },
                {
                  label: "Reply time",
                  value: "24 to 48 hours on weekdays. Put URGENT in the subject if it can't wait.",
                },
                { label: "Based in", value: "Dallas, Texas" },
              ]}
            />
          </section>

          <section aria-labelledby="contact-topics-title">
            <h2 id="contact-topics-title" className="mb-3 text-h4 font-semibold text-foreground">
              Things people write to us about
            </h2>
            <ul className="list-disc space-y-1 pl-5 text-ui text-muted-foreground">
              {HELP_TOPICS.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <Section spacing="md" divider className="mt-16" aria-labelledby="contact-faq">
        <div className="max-w-[48rem]">
          <SectionHeading id="contact-faq" title="Common questions" />
          <Accordion type="single" collapsible className="w-full border-t border-border">
            {CONTACT_FAQS.map((f, i) => (
              <AccordionItem key={f.q} value={`faq-${i}`} className="border-border">
                <AccordionTrigger className="gap-4 py-4 text-left text-body font-semibold text-foreground hover:no-underline">
                  {f.q}
                </AccordionTrigger>
                <AccordionContent className="max-w-prose pb-5 text-body text-muted-foreground">{f.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </Section>
    </PageShell>
  );
};

export default Contact;

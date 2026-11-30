import { useState, useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";
import { Reveal } from "@/components/layout/Reveal";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Mail, MapPin, Loader2, Linkedin, Clock, Send, Check } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { logger } from "@/lib/logger";
import { sanitizeErrorMessage } from "@/lib/errorUtils";
import { useAutoSave } from "@/hooks/useAutoSave";
import { useAuth } from "@/hooks/useAuth";
import { MAX_LENGTHS, validateEmail } from "@/lib/inputValidation";
import { SUPPORT_EMAIL } from "@/lib/site";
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
  "Finding clinical opportunities",
  "Account or profile issues",
  "Reporting incorrect listing information",
  "Partnerships and collaborations",
  "Feature requests and feedback",
  "General questions about the platform",
];

const Contact = () => {
  const { toast } = useToast();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const isStudentFeedback = searchParams.get("intent") === "student-feedback";
  const [loading, setLoading] = useState(false);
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
    } else if (savedDraft) {
      setFormData(savedDraft);
    }
  }, [isStudentFeedback, user]);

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

    try {
      const { data, error } = await supabase.functions.invoke("send-contact-email", {
        body: formData,
      });

      if (error) throw error;

      toast({
        title: "Message Sent!",
        description: "Thank you for reaching out. We'll get back to you soon.",
      });
      // Clear form and auto-saved draft
      setFormData({ name: "", email: "", subject: "", message: "" });
      clearSavedData();
    } catch (error: unknown) {
      logger.error("Error sending message", error);
      toast({
        title: "Error",
        description: sanitizeErrorMessage(error) || "Failed to send message. Please try again later.",
        variant: "destructive",
      });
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

      <div className="mx-auto max-w-5xl">
        <PageHeader
          eyebrow="Contact"
          title={isStudentFeedback ? "Tell us what to improve" : "Get in touch"}
          description="Questions about opportunities, a listing that needs fixing, or a problem with your account? We read every message and usually reply within 24 to 48 hours."
        />

        <div className="grid gap-6 lg:grid-cols-[1fr_1.5fr] lg:gap-8">
          {/* Contact details */}
          <Reveal immediate className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-elev-sm">
              <ul className="space-y-5">
                <li className="flex gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-brand-soft">
                    <Mail className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">Email</p>
                    <a href={`mailto:${SUPPORT_EMAIL}`} className="break-all text-sm text-brand-soft hover:underline">
                      {SUPPORT_EMAIL}
                    </a>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-brand-soft">
                    <Linkedin className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-medium text-foreground">LinkedIn</p>
                    <a
                      href="https://linkedin.com/company/clinicalhours"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-brand-soft hover:underline"
                    >
                      Follow ClinicalHours
                    </a>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-brand-soft">
                    <Clock className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-medium text-foreground">Response time</p>
                    <p className="text-sm text-muted-foreground">
                      24 to 48 hours on business days. Put &quot;URGENT&quot; in the subject if it can&apos;t wait.
                    </p>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-brand-soft">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-medium text-foreground">Location</p>
                    <p className="text-sm text-muted-foreground">Dallas, Texas, United States</p>
                  </div>
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5 shadow-elev-sm">
              <h2 className="font-display text-base font-semibold text-foreground">We can help with</h2>
              <ul className="mt-3 space-y-2">
                {HELP_TOPICS.map((t) => (
                  <li key={t} className="flex items-start gap-2 text-sm text-muted-foreground">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-soft" aria-hidden="true" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>

          {/* Form */}
          <Reveal immediate delay={0.05}>
            <Card>
              <CardHeader>
                <CardTitle>Send a message</CardTitle>
                <CardDescription>All fields are required.</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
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
                        <p id="email-error" className="text-xs text-destructive">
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
                      <span className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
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
                  <Button type="submit" size="lg" className="w-full gap-2" disabled={loading}>
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Sending…
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" aria-hidden="true" />
                        Send message
                      </>
                    )}
                  </Button>
                  <p className="text-center text-xs text-muted-foreground">
                    By sending this form you agree to our{" "}
                    <Link to="/privacy" className="text-brand-soft hover:underline">
                      Privacy Policy
                    </Link>{" "}
                    and{" "}
                    <Link to="/terms" className="text-brand-soft hover:underline">
                      Terms of Service
                    </Link>
                    .
                  </p>
                </form>
              </CardContent>
            </Card>
          </Reveal>
        </div>

        <Section spacing="md" aria-labelledby="contact-faq">
          <SectionHeading id="contact-faq" eyebrow="FAQ" title="Common questions" />
          <Accordion type="single" collapsible className="w-full">
            {CONTACT_FAQS.map((f, i) => (
              <AccordionItem key={f.q} value={`faq-${i}`} className="border-border">
                <AccordionTrigger className="gap-4 py-5 text-left font-display text-base font-medium text-foreground hover:no-underline">
                  {f.q}
                </AccordionTrigger>
                <AccordionContent className="pb-5 text-sm leading-relaxed text-muted-foreground">
                  {f.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Section>
      </div>
    </PageShell>
  );
};

export default Contact;

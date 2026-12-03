import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { ChevronUp, ChevronDown, Send, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";
import { useProfileComplete } from "@/hooks/useProfileComplete";
import { ProfileGate } from "@/components/ProfileGate";
import { gateMissing } from "@/components/profile/profileLogic";
import { SignInPrompt } from "@/components/opportunities/SignInPrompt";
import { VerificationGate } from "@/components/VerificationGate";
import { UserProfileBadge } from "@/components/UserProfileBadge";
import { logger } from "@/lib/logger";
import { checkRateLimit } from "@/lib/rateLimit";
import { sanitizeErrorMessage } from "@/lib/errorUtils";
import { useAuth } from "@/hooks/useAuth";
import { useEmailVerified } from "@/hooks/useEmailVerified";
import {
  Collapsible,
  CollapsibleContent,
} from "@/components/ui/collapsible";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface Question {
  id: string;
  title: string;
  body: string | null;
  author_name: string | null;
  author_university: string | null;
  author_major: string | null;
  author_graduation_year: number | null;
  author_clinical_hours: number | null;
  vote_count: number;
  answer_count: number;
  created_at: string;
  user_id: string;
}

interface Answer {
  id: string;
  body: string;
  author_name: string | null;
  author_university: string | null;
  author_major: string | null;
  author_graduation_year: number | null;
  author_clinical_hours: number | null;
  vote_count: number;
  is_accepted: boolean;
  created_at: string;
  user_id: string;
}

interface QASectionProps {
  opportunityId: string;
  opportunityName: string;
}

const INITIAL_QUESTIONS = 5;
const LOAD_MORE_COUNT = 5;
const INITIAL_ANSWERS = 3;

export function QASection({ opportunityId, opportunityName }: QASectionProps) {
  const { user, loading: authLoading, isReady, isGuest } = useAuth();
  const { needsVerification } = useEmailVerified();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [questionsFailed, setQuestionsFailed] = useState(false);
  const latestQuestionsRequest = useRef(0);
  const [showAskForm, setShowAskForm] = useState(false);
  const [newQuestion, setNewQuestion] = useState({ title: "", body: "" });
  const [expandedQuestion, setExpandedQuestion] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, Answer[]>>({});
  const [answerCounts, setAnswerCounts] = useState<Record<string, number>>({});
  const [newAnswer, setNewAnswer] = useState<Record<string, string>>({});
  const [userVotes, setUserVotes] = useState<Record<string, number>>({});
  const [userId, setUserId] = useState<string | null>(null);
  const [displayCount, setDisplayCount] = useState(INITIAL_QUESTIONS);
  const [totalQuestionCount, setTotalQuestionCount] = useState(0);
  const [answerDisplayCount, setAnswerDisplayCount] = useState<Record<string, number>>({});
  const [showProfileGate, setShowProfileGate] = useState(false);
  const [showGuestGate, setShowGuestGate] = useState(false);
  const [showVerificationGate, setShowVerificationGate] = useState(false);
  const [verificationGateAction, setVerificationGateAction] = useState("participate");
  const [guestGateAction, setGuestGateAction] = useState("participate");
  const [gateAction, setGateAction] = useState("participate");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<{ type: 'question' | 'answer'; id: string } | null>(null);
  const { toast } = useToast();
  const { isComplete, isLoading: profileLoading, missingFields } = useProfileComplete();

  // Keep local userId in sync with auth state to avoid race conditions
  useEffect(() => {
    setUserId(user?.id ?? null);
  }, [user]);

  useEffect(() => {
    let isMounted = true;
    
    const fetchData = async () => {
      if (!isMounted) return;

      await fetchQuestions();
      if (!isMounted) return;

      // Only fetch user votes once auth is ready and we have a user
      if (isReady && user?.id) {
        await fetchUserVotes(user.id);
      }
    };
    
    // Wait for auth to be initialized before running
    if (isReady) {
      fetchData();
    }
    
    return () => {
      isMounted = false;
    };
  }, [opportunityId, isReady, user?.id]);

  // Reset display count when opportunity changes
  useEffect(() => {
    setDisplayCount(INITIAL_QUESTIONS);
  }, [opportunityId]);

  const fetchUserVotes = async (authUserId: string) => {
    const { data: votes } = await supabase
      .from("discussion_votes")
      .select("votable_id, value")
      .eq("user_id", authUserId);

    if (votes) {
      const voteMap: Record<string, number> = {};
      votes.forEach(v => { voteMap[v.votable_id] = v.value; });
      setUserVotes(voteMap);
    }
  };

  const fetchQuestions = async () => {
    // Only the newest request may write state: a slow answer for the previous place must not show on this one.
    const requestId = ++latestQuestionsRequest.current;
    const isCurrent = () => requestId === latestQuestionsRequest.current;
    setLoading(true);

    // Get total count
    const { count, error: countError } = await supabase
      .from("questions_with_votes")
      .select("*", { count: "exact", head: true })
      .eq("opportunity_id", opportunityId);

    const { data, error } = countError
      ? { data: null, error: countError }
      : await supabase
          .from("questions_with_votes")
          .select("*")
          .eq("opportunity_id", opportunityId)
          .order("vote_count", { ascending: false })
          .limit(displayCount);

    if (!isCurrent()) return;
    if (error) {
      logger.error("Error fetching questions", error);
      setQuestionsFailed(true);
    } else {
      setTotalQuestionCount(count || 0);
      setQuestions(data || []);
      setQuestionsFailed(false);
    }
    setLoading(false);
  };

  // Refetch when displayCount changes (load more).
  // Intentionally excludes `loading` from deps — including it would create an
  // infinite loop because fetchQuestions toggles loading true→false on every call.
  useEffect(() => {
    let isMounted = true;

    if (!loading) {
      const fetch = async () => {
        await fetchQuestions();
        if (!isMounted) return;
      };
      fetch();
    }

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayCount, opportunityId]);

  const fetchAnswers = async (questionId: string) => {
    const limit = answerDisplayCount[questionId] || INITIAL_ANSWERS;
    
    // Get total count for this question
    const { count } = await supabase
      .from("answers_with_votes")
      .select("*", { count: "exact", head: true })
      .eq("question_id", questionId);

    setAnswerCounts(prev => ({ ...prev, [questionId]: count || 0 }));

    const { data, error } = await supabase
      .from("answers_with_votes")
      .select("*")
      .eq("question_id", questionId)
      .order("vote_count", { ascending: false })
      .limit(limit);

    if (error) {
      logger.error("Error fetching answers", error);
    } else {
      setAnswers(prev => ({ ...prev, [questionId]: data || [] }));
    }
  };

  const handleLoadMoreQuestions = () => {
    setDisplayCount(prev => prev + LOAD_MORE_COUNT);
  };

  const handleLoadMoreAnswers = (questionId: string) => {
    setAnswerDisplayCount(prev => ({
      ...prev,
      [questionId]: (prev[questionId] || INITIAL_ANSWERS) + LOAD_MORE_COUNT
    }));
  };

  // Refetch answers when display count changes
  useEffect(() => {
    let isMounted = true;
    
    const fetch = async () => {
      for (const questionId of Object.keys(answerDisplayCount)) {
        if (!isMounted) return;
        if (expandedQuestion === questionId) {
          await fetchAnswers(questionId);
        }
      }
    };
    
    fetch();
    
    return () => {
      isMounted = false;
    };
  }, [answerDisplayCount, expandedQuestion]);

  const handleShowAskForm = () => {
    // If auth is still initializing, ignore the click rather than showing an error
    if (authLoading || !isReady) {
      return;
    }

    if (isGuest || (isReady && !user)) {
      setGuestGateAction("ask a question");
      setShowGuestGate(true);
      return;
    }
    if (needsVerification) {
      setVerificationGateAction("ask a question");
      setShowVerificationGate(true);
      return;
    }

    if (!userId) {
      toast({ title: "Please sign in to ask a question", variant: "destructive" });
      return;
    }
    // No profile check here - let user fill out the form first
    setShowAskForm(true);
  };

  const handleAskQuestion = async () => {
    if (!newQuestion.title.trim()) {
      toast({ title: "Question title is required", variant: "destructive" });
      return;
    }

    // Validate input lengths (matching database constraints)
    const MAX_TITLE_LENGTH = 200;
    const MAX_BODY_LENGTH = 5000;
    
    if (newQuestion.title.trim().length > MAX_TITLE_LENGTH) {
      toast({ 
        title: "Title too long", 
        description: `Title must be ${MAX_TITLE_LENGTH} characters or less.`,
        variant: "destructive" 
      });
      return;
    }
    
    if (newQuestion.body.trim().length > MAX_BODY_LENGTH) {
      toast({ 
        title: "Body too long", 
        description: `Body must be ${MAX_BODY_LENGTH} characters or less.`,
        variant: "destructive" 
      });
      return;
    }

    // Use auth state instead of calling supabase.auth.getUser() to avoid flashes
    if (!user) {
      if (authLoading || !isReady) {
        // Auth still stabilizing – don't show a misleading error
        toast({ title: "Finishing sign-in, please try again in a moment", variant: "destructive" });
      } else {
        toast({ title: "Please sign in to ask a question", variant: "destructive" });
      }
      return;
    }

    // Check profile completion at submission time - fetch fresh data
    try {
      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("full_name, university, major, graduation_year, pre_med_track")
        .eq("id", user.id)
        .single();

      if (profileError) {
        toast({ title: "Error verifying profile", variant: "destructive" });
        return;
      }

      // Check required fields
      // Same field list as the Settings meter (high school students are not asked for a major).
      const missing = profileData ? gateMissing(profileData).map((f) => f.label) : [];

      if (missing.length > 0) {
        setGateAction("ask a question");
        setShowProfileGate(true);
        return;
      }
    } catch (error) {
      logger.error("Error checking profile", error);
      toast({ title: "Error verifying profile", variant: "destructive" });
      return;
    }

    // Profile is complete - proceed with submission

    // Check 5-minute spam prevention - prevent posting questions too quickly
    const lastQuestionKey = `last_question_time:${user.id}`;
    const lastQuestionTime = localStorage.getItem(lastQuestionKey);
    if (lastQuestionTime) {
      const timeSinceLastQuestion = Date.now() - parseInt(lastQuestionTime, 10);
      const fiveMinutes = 5 * 60 * 1000;
      if (timeSinceLastQuestion < fiveMinutes) {
        const minutesRemaining = Math.ceil((fiveMinutes - timeSinceLastQuestion) / 60000);
        toast({ 
          title: "Please wait before asking another question", 
          description: `You can ask another question in ${minutesRemaining} minute(s).`,
          variant: "destructive" 
        });
        return;
      }
    }

    // Client-side rate limiting (10 questions per hour per user)
    const rateLimitKey = `question:${user.id}`;
    const rateLimit = checkRateLimit(rateLimitKey, 10, 60 * 60 * 1000);
    
    if (!rateLimit.allowed) {
      const minutesUntilReset = Math.ceil((rateLimit.resetAt - Date.now()) / 60000);
      toast({ 
        title: "Rate limit exceeded", 
        description: `Please wait ${minutesUntilReset} minute(s) before asking another question.`,
        variant: "destructive" 
      });
      return;
    }

    const { error } = await supabase.from("opportunity_questions").insert({
      opportunity_id: opportunityId,
      user_id: user.id,
      title: newQuestion.title.trim(),
      body: newQuestion.body.trim() || null,
    });

    if (error) {
      logger.error("Question submission error", error);
      toast({ title: "Error posting question", description: sanitizeErrorMessage(error), variant: "destructive" });
    } else {
      // Store timestamp for 5-minute spam prevention
      localStorage.setItem(`last_question_time:${user.id}`, Date.now().toString());
      
      toast({ title: "Question posted" });
      setNewQuestion({ title: "", body: "" });
      setShowAskForm(false);
      fetchQuestions();
    }
  };

  const handleAnswer = async (questionId: string) => {
    if (isGuest || (isReady && !user)) {
      setGuestGateAction("answer a question");
      setShowGuestGate(true);
      return;
    }
    if (needsVerification) {
      setVerificationGateAction("answer a question");
      setShowVerificationGate(true);
      return;
    }

    const answerText = newAnswer[questionId]?.trim();
    if (!answerText) {
      toast({ title: "Answer cannot be empty", variant: "destructive" });
      return;
    }

    // Validate input length (matching database constraint)
    const MAX_BODY_LENGTH = 5000;
    if (answerText.length > MAX_BODY_LENGTH) {
      toast({ 
        title: "Answer too long", 
        description: `Answer must be ${MAX_BODY_LENGTH} characters or less.`,
        variant: "destructive" 
      });
      return;
    }

    // Use auth state instead of calling supabase.auth.getUser() to avoid flashes
    if (!user) {
      if (authLoading || !isReady) {
        toast({ title: "Finishing sign-in, please try again in a moment", variant: "destructive" });
      } else {
        toast({ title: "Please sign in to answer", variant: "destructive" });
      }
      return;
    }

    // Check profile completion at submission time - fetch fresh data
    try {
      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("full_name, university, major, graduation_year, pre_med_track")
        .eq("id", user.id)
        .single();

      if (profileError) {
        toast({ title: "Error verifying profile", variant: "destructive" });
        return;
      }

      // Check required fields
      // Same field list as the Settings meter (high school students are not asked for a major).
      const missing = profileData ? gateMissing(profileData).map((f) => f.label) : [];

      if (missing.length > 0) {
        setGateAction("post an answer");
        setShowProfileGate(true);
        return;
      }
    } catch (error) {
      logger.error("Error checking profile", error);
      toast({ title: "Error verifying profile", variant: "destructive" });
      return;
    }

    // Profile is complete - proceed with submission

    // Client-side rate limiting (20 answers per hour per user)
    const rateLimitKey = `answer:${user.id}`;
    const rateLimit = checkRateLimit(rateLimitKey, 20, 60 * 60 * 1000);
    
    if (!rateLimit.allowed) {
      const minutesUntilReset = Math.ceil((rateLimit.resetAt - Date.now()) / 60000);
      toast({ 
        title: "Rate limit exceeded", 
        description: `Please wait ${minutesUntilReset} minute(s) before posting another answer.`,
        variant: "destructive" 
      });
      return;
    }

    const { error } = await supabase.from("question_answers").insert({
      question_id: questionId,
      user_id: user.id,
      body: answerText,
    });

    if (error) {
      logger.error("Answer submission error", error);
      toast({ title: "Error posting answer", description: sanitizeErrorMessage(error), variant: "destructive" });
    } else {
      toast({ title: "Answer posted" });
      setNewAnswer(prev => ({ ...prev, [questionId]: "" }));
      fetchAnswers(questionId);
      fetchQuestions(); // Update answer count
    }
  };

  const handleVote = async (votableId: string, votableType: "question" | "answer", value: 1 | -1) => {
    if (isGuest || (isReady && !user)) {
      setGuestGateAction("vote on Q&A");
      setShowGuestGate(true);
      return;
    }
    if (needsVerification) {
      setVerificationGateAction("vote on Q&A");
      setShowVerificationGate(true);
      return;
    }

    // Use auth state instead of calling supabase.auth.getUser() to avoid flashes
    if (!user) {
      if (authLoading || !isReady) {
        toast({ title: "Finishing sign-in, please try again in a moment", variant: "destructive" });
      } else {
        toast({ title: "Please sign in to vote", variant: "destructive" });
      }
      return;
    }

    // Client-side rate limiting (50 votes per hour per user)
    const rateLimitKey = `vote:${user.id}`;
    const rateLimit = checkRateLimit(rateLimitKey, 50, 60 * 60 * 1000);
    
    if (!rateLimit.allowed) {
      const minutesUntilReset = Math.ceil((rateLimit.resetAt - Date.now()) / 60000);
      toast({ 
        title: "Rate limit exceeded", 
        description: `Please wait ${minutesUntilReset} minute(s) before voting again.`,
        variant: "destructive" 
      });
      return;
    }

    const currentVote = userVotes[votableId];

    if (currentVote === value) {
      // Remove vote
      await supabase
        .from("discussion_votes")
        .delete()
        .eq("user_id", user.id)
        .eq("votable_id", votableId);
      setUserVotes(prev => ({ ...prev, [votableId]: 0 }));
    } else {
      // Upsert vote
      await supabase
        .from("discussion_votes")
        .upsert({
          user_id: user.id,
          votable_id: votableId,
          votable_type: votableType,
          value,
        }, { onConflict: "user_id,votable_id,votable_type" });
      setUserVotes(prev => ({ ...prev, [votableId]: value }));
    }

    // Refresh data
    if (votableType === "question") {
      fetchQuestions();
    } else {
      const question = questions.find(q => answers[q.id]?.some(a => a.id === votableId));
      if (question) fetchAnswers(question.id);
    }
  };

  const toggleQuestion = (questionId: string) => {
    if (expandedQuestion === questionId) {
      setExpandedQuestion(null);
    } else {
      setExpandedQuestion(questionId);
      if (!answers[questionId]) {
        setAnswerDisplayCount(prev => ({ ...prev, [questionId]: INITIAL_ANSWERS }));
        fetchAnswers(questionId);
      }
    }
  };

  const canDeleteItem = (item: Question | Answer): boolean => {
    if (!userId || item.user_id !== userId) return false;
    const createdAt = new Date(item.created_at);
    const now = new Date();
    const minutesSinceCreation = (now.getTime() - createdAt.getTime()) / (1000 * 60);
    return minutesSinceCreation <= 5;
  };

  const handleDeleteItem = async () => {
    if (!itemToDelete || !userId) return;

    try {
      if (itemToDelete.type === 'question') {
        const question = questions.find(q => q.id === itemToDelete.id);
        if (!question || !canDeleteItem(question)) {
          toast({
            title: "Cannot delete question",
            description: "You can only delete your own questions within 5 minutes of posting.",
            variant: "destructive",
          });
          setDeleteDialogOpen(false);
          setItemToDelete(null);
          return;
        }

        const { error } = await supabase
          .from("opportunity_questions")
          .delete()
          .eq("id", itemToDelete.id)
          .eq("user_id", userId);

        if (error) throw error;

        toast({ title: "Question deleted" });
        fetchQuestions();
      } else {
        const answer = Object.values(answers).flat().find(a => a.id === itemToDelete.id);
        if (!answer || !canDeleteItem(answer)) {
          toast({
            title: "Cannot delete answer",
            description: "You can only delete your own answers within 5 minutes of posting.",
            variant: "destructive",
          });
          setDeleteDialogOpen(false);
          setItemToDelete(null);
          return;
        }

        const { error } = await supabase
          .from("question_answers")
          .delete()
          .eq("id", itemToDelete.id)
          .eq("user_id", userId);

        if (error) throw error;

        toast({ title: "Answer deleted" });
        // Refresh answers for the question
        const question = questions.find(q => answers[q.id]?.some(a => a.id === itemToDelete.id));
        if (question) {
          fetchAnswers(question.id);
          fetchQuestions(); // Update answer count
        }
      }
    } catch (error) {
      logger.error("Error deleting item", error);
      toast({
        title: "Error deleting",
        description: "Unable to delete. Please try again.",
        variant: "destructive",
      });
    } finally {
      setDeleteDialogOpen(false);
      setItemToDelete(null);
    }
  };

  const hasMoreQuestions = questions.length < totalQuestionCount;

  return (
    <div className="space-y-4">
      <ProfileGate
        open={showProfileGate}
        onOpenChange={setShowProfileGate}
        missingFields={missingFields}
        action={gateAction}
      />

      <SignInPrompt
        open={showGuestGate}
        onOpenChange={setShowGuestGate}
        action={guestGateAction}
      />
      <VerificationGate
        open={showVerificationGate}
        onOpenChange={setShowVerificationGate}
        action={verificationGateAction}
      />

      <div className="flex items-center justify-between">
        <h3 className="font-sans text-ui font-semibold text-foreground">
          <span className="tabular-nums">{totalQuestionCount}</span> {totalQuestionCount === 1 ? "question" : "questions"}
        </h3>
        {!showAskForm && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleShowAskForm}
          >
            Ask a question
          </Button>
        )}
      </div>

      {showAskForm && (
        <div className="space-y-3 rounded-lg bg-surface-sunken p-4">
          <div className="space-y-1">
            <Input
              placeholder="What do you want to know about volunteering here?"
              value={newQuestion.title}
              onChange={(e) => setNewQuestion(prev => ({ ...prev, title: e.target.value }))}
              maxLength={200}
            />
            <p className="text-xs text-muted-foreground text-right">
              {newQuestion.title.length}/200 characters
            </p>
          </div>
          <div className="space-y-1">
            <Textarea
              placeholder="Add more details (optional)"
              value={newQuestion.body}
              onChange={(e) => setNewQuestion(prev => ({ ...prev, body: e.target.value }))}
              className="min-h-[60px]"
              maxLength={5000}
            />
            <p className="text-xs text-muted-foreground text-right">
              {newQuestion.body.length}/5000 characters
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={handleAskQuestion}>
              Post question
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setShowAskForm(false);
                setNewQuestion({ title: "", body: "" });
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-ui text-muted-foreground" role="status">Loading questions…</p>
      ) : questionsFailed && questions.length === 0 ? (
        <p className="py-4 text-ui text-muted-foreground" role="alert">
          Couldn't load questions.{" "}
          <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => void fetchQuestions()}>
            Try again
          </button>
        </p>
      ) : questions.length === 0 ? (
        <p className="py-4 text-ui text-muted-foreground">
          No questions yet. Ask about hours, minimum age or orientation, and students who've been here can answer.
        </p>
      ) : (
        <div>
          <ul className="divide-y divide-border border-y border-border">
          {questions.map((question) => {
            const questionAnswers = answers[question.id] || [];
            const totalAnswers = answerCounts[question.id] || question.answer_count;
            const hasMoreAnswers = questionAnswers.length < totalAnswers;

            return (
              <li key={question.id}>
                <div
                  className="flex cursor-pointer gap-3 py-3 transition-[background-color] duration-150 hover:bg-accent"
                  onClick={() => toggleQuestion(question.id)}
                >
                  {/* Vote buttons */}
                  <div className="flex flex-col items-center gap-0.5 min-w-[40px]">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleVote(question.id, "question", 1);
                      }}
                      className={`rounded-sm p-1 hover:bg-surface ${
                        userVotes[question.id] === 1 ? "text-primary" : "text-muted-foreground"
                      }`}
                      aria-label="Upvote question"
                      title="Upvote question"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <span className="text-ui font-medium tabular-nums">{question.vote_count}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleVote(question.id, "question", -1);
                      }}
                      className={`rounded-sm p-1 hover:bg-surface ${
                        userVotes[question.id] === -1 ? "text-destructive" : "text-muted-foreground"
                      }`}
                      aria-label="Downvote question"
                      title="Downvote question"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Question content */}
                  <div className="flex-1 min-w-0">
                    <h4 className="text-body font-semibold text-foreground">{question.title}</h4>
                    {question.body && (
                      <p className="mt-1 line-clamp-2 text-ui text-muted-foreground">
                        {question.body}
                      </p>
                    )}
                    <div className="flex items-center justify-between">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-muted-foreground">
                        <UserProfileBadge
                          fullName={question.author_name}
                          university={question.author_university}
                          major={question.author_major}
                          graduationYear={question.author_graduation_year}
                          className="scale-90 origin-left"
                        />
                        <span aria-hidden>·</span>
                        <span>{formatDistanceToNow(new Date(question.created_at), { addSuffix: true })}</span>
                        <span aria-hidden>·</span>
                        <span className="tabular-nums">
                          {totalAnswers} {totalAnswers === 1 ? "answer" : "answers"}
                        </span>
                      </div>
                      {userId && question.user_id === userId && (() => {
                        const createdAt = new Date(question.created_at);
                        const now = new Date();
                        const minutesSinceCreation = (now.getTime() - createdAt.getTime()) / (1000 * 60);
                        const canDelete = minutesSinceCreation <= 5;
                        return canDelete ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-destructive"
                            onClick={(e) => {
                              e.stopPropagation();
                              setItemToDelete({ type: 'question', id: question.id });
                              setDeleteDialogOpen(true);
                            }}
                            title="Delete question (within 5 minutes)"
                            aria-label="Delete question"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        ) : null;
                      })()}
                    </div>
                  </div>
                </div>

                {/* Expanded answers */}
                <Collapsible open={expandedQuestion === question.id}>
                  <CollapsibleContent>
                    <div className="mb-3 ml-[52px] space-y-3 border-l-2 border-border pl-4">
                      {questionAnswers.length === 0 ? (
                        <p className="text-ui text-muted-foreground">No answers yet.</p>
                      ) : (
                        <>
                          {questionAnswers.map((answer) => (
                            <div key={answer.id} className="flex gap-3 py-1">
                              <div className="flex flex-col items-center gap-0.5 min-w-[32px]">
                                <button
                                  onClick={() => handleVote(answer.id, "answer", 1)}
                                  className={`rounded-sm p-0.5 hover:bg-accent ${
                                    userVotes[answer.id] === 1 ? "text-primary" : "text-muted-foreground"
                                  }`}
                                >
                                  <ChevronUp className="h-3 w-3" />
                                </button>
                                <span className="text-meta font-medium tabular-nums">{answer.vote_count}</span>
                                <button
                                  onClick={() => handleVote(answer.id, "answer", -1)}
                                  className={`rounded-sm p-0.5 hover:bg-accent ${
                                    userVotes[answer.id] === -1 ? "text-destructive" : "text-muted-foreground"
                                  }`}
                                >
                                  <ChevronDown className="h-3 w-3" />
                                </button>
                              </div>
                              <div className="flex-1">
                                <p className="max-w-prose text-body text-foreground">{answer.body}</p>
                                <div className="flex items-center justify-between mt-2">
                                  <div className="flex flex-wrap items-center gap-2 text-meta text-muted-foreground">
                                    <UserProfileBadge
                                      fullName={answer.author_name}
                                      university={answer.author_university}
                                      major={answer.author_major}
                                      graduationYear={answer.author_graduation_year}
                                      className="scale-90 origin-left"
                                    />
                                    <span aria-hidden>·</span>
                                    <span>{formatDistanceToNow(new Date(answer.created_at), { addSuffix: true })}</span>
                                  </div>
                                  {userId && answer.user_id === userId && (() => {
                                    const createdAt = new Date(answer.created_at);
                                    const now = new Date();
                                    const minutesSinceCreation = (now.getTime() - createdAt.getTime()) / (1000 * 60);
                                    const canDelete = minutesSinceCreation <= 5;
                                    return canDelete ? (
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-6 w-6 text-muted-foreground hover:text-destructive"
                                        onClick={() => {
                                          setItemToDelete({ type: 'answer', id: answer.id });
                                          setDeleteDialogOpen(true);
                                        }}
                                        title="Delete answer (within 5 minutes)"
                                        aria-label="Delete answer"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </Button>
                                    ) : null;
                                  })()}
                                </div>
                              </div>
                            </div>
                          ))}
                          
                          {hasMoreAnswers && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="w-full"
                            onClick={() => handleLoadMoreAnswers(question.id)}
                            aria-label={`Show more answers for ${question.title}`}
                          >
                            <ChevronDown strokeWidth={1.75} />
                            Show {totalAnswers - questionAnswers.length} more
                          </Button>
                          )}
                        </>
                      )}

                      {/* Answer form */}
                      <div className="space-y-1 pt-2">
                        <div className="flex gap-2">
                          <div className="flex-1 space-y-1">
                            <Textarea
                              placeholder="Write an answer"
                              value={newAnswer[question.id] || ""}
                              onChange={(e) => setNewAnswer(prev => ({ ...prev, [question.id]: e.target.value }))}
                              className="min-h-[40px]"
                              maxLength={5000}
                            />
                            <p className="text-xs text-muted-foreground text-right">
                              {(newAnswer[question.id] || "").length}/5000 characters
                            </p>
                          </div>
                          <Button
                            size="icon"
                            onClick={() => handleAnswer(question.id)}
                            disabled={!newAnswer[question.id]?.trim()}
                            className="self-start"
                            aria-label="Submit answer"
                          >
                            <Send className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              </li>
            );
          })}
          </ul>

          {hasMoreQuestions && (
            <div className="pt-4">
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={handleLoadMoreQuestions}
              disabled={loading}
              aria-label="Load more questions"
            >
              <ChevronDown strokeWidth={1.75} />
              {loading ? "Loading…" : `Show ${totalQuestionCount - questions.length} more questions`}
            </Button>
            </div>
          )}
        </div>
      )}

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this {itemToDelete?.type === 'question' ? 'question' : 'answer'}?</AlertDialogTitle>
            <AlertDialogDescription>
              You can't get it back after you delete it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteItem}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

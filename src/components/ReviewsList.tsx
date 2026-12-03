import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Star, ChevronDown, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { UserProfileBadge } from "@/components/UserProfileBadge";
import { logger } from "@/lib/logger";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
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

interface Review {
  id: string;
  rating: number;
  overall_experience: number | null;
  acceptance_difficulty: number | null;
  staff_friendliness: number | null;
  learning_opportunities: number | null;
  comment: string | null;
  created_at: string;
  user_id: string;
  profiles: {
    full_name: string;
    university: string | null;
    major: string | null;
    graduation_year: number | null;
    clinical_hours: number | null;
  } | null;
}

interface ReviewsListProps {
  opportunityId: string;
  refreshTrigger?: number;
}

const INITIAL_REVIEWS = 5;
const LOAD_MORE_COUNT = 5;

const ReviewsList = ({ opportunityId, refreshTrigger }: ReviewsListProps) => {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [displayCount, setDisplayCount] = useState(INITIAL_REVIEWS);
  const [totalCount, setTotalCount] = useState(0);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [reviewToDelete, setReviewToDelete] = useState<string | null>(null);
  const { toast } = useToast();
  const { user } = useAuth();

  const [loadFailed, setLoadFailed] = useState(false);
  const latestRequest = useRef(0);

  const fetchReviews = useCallback(async () => {
    // Only the newest request may write state: a slow answer for the previous place must not show on this one.
    const requestId = ++latestRequest.current;
    const isCurrent = () => requestId === latestRequest.current;
    setLoading(true);
    try {
      // First get total count
      const { count, error: countError } = await supabase
        .from("reviews")
        .select("*", { count: "exact", head: true })
        .eq("opportunity_id", opportunityId);
      if (countError) throw countError;

      // Then fetch the actual reviews with extended profile data
      const { data, error } = await supabase
        .from("reviews")
        .select("*, profiles(full_name, university, major, graduation_year, clinical_hours)")
        .eq("opportunity_id", opportunityId)
        .order("created_at", { ascending: false })
        .limit(displayCount);

      if (error) throw error;
      if (!isCurrent()) return;
      setTotalCount(count || 0);
      setReviews((data as Review[]) || []);
      setLoadFailed(false);
    } catch (error) {
      if (!isCurrent()) return;
      logger.error("Error fetching reviews", error);
      setLoadFailed(true);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [opportunityId, displayCount]);

  useEffect(() => {
    fetchReviews();
  }, [fetchReviews]);

  // Reset display count when opportunity changes or refresh triggered
  useEffect(() => {
    setDisplayCount(INITIAL_REVIEWS);
  }, [opportunityId, refreshTrigger]);

  const handleLoadMore = () => {
    setDisplayCount((prev) => prev + LOAD_MORE_COUNT);
  };

  const canDeleteReview = (review: Review): boolean => {
    if (!user || review.user_id !== user.id) return false;
    const createdAt = new Date(review.created_at);
    const now = new Date();
    const minutesSinceCreation = (now.getTime() - createdAt.getTime()) / (1000 * 60);
    return minutesSinceCreation <= 5;
  };

  const handleDeleteReview = async () => {
    if (!reviewToDelete) return;

    const review = reviews.find(r => r.id === reviewToDelete);
    if (!review) return;

    // Double-check user can delete (within 5 minutes and owns it)
    if (!canDeleteReview(review)) {
      toast({
        title: "Cannot delete review",
        description: "You can only delete your own reviews within 5 minutes of posting.",
        variant: "destructive",
      });
      setDeleteDialogOpen(false);
      setReviewToDelete(null);
      return;
    }

    try {
      const { error } = await supabase
        .from("reviews")
        .delete()
        .eq("id", reviewToDelete)
        .eq("user_id", user?.id);

      if (error) throw error;

      toast({
        title: "Review deleted",
        description: "Your review has been removed.",
      });

      // Refresh reviews
      setReviews(reviews.filter(r => r.id !== reviewToDelete));
      setTotalCount(prev => prev - 1);
    } catch (error) {
      logger.error("Error deleting review", error);
      toast({
        title: "Error deleting review",
        description: "Unable to delete review. Please try again.",
        variant: "destructive",
      });
    } finally {
      setDeleteDialogOpen(false);
      setReviewToDelete(null);
    }
  };

  const StarDisplay = ({ rating }: { rating: number }) => (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`h-4 w-4 ${
            star <= rating ? "fill-brand-coral text-brand-coral" : "text-border-strong"
          }`}
        />
      ))}
    </div>
  );

  if (loading && reviews.length === 0) {
    return (
      <div className="py-4 text-ui text-muted-foreground" role="status">
        Loading reviews…
      </div>
    );
  }

  if (loadFailed && reviews.length === 0) {
    return (
      <div className="py-4 text-ui text-muted-foreground" role="alert">
        Couldn't load reviews.{" "}
        <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => void fetchReviews()}>
          Try again
        </button>
      </div>
    );
  }

  if (reviews.length === 0) {
    return (
      <div className="py-4 text-ui text-muted-foreground">
        No reviews yet. If you've volunteered or shadowed here, yours would help the next student.
      </div>
    );
  }

  const hasMore = reviews.length < totalCount;

  return (
    <div className="space-y-4">
      <h3 className="font-sans text-ui font-semibold text-foreground">
        {totalCount > 0 ? (
          <>
            <span className="tabular-nums">{totalCount}</span> review{totalCount !== 1 ? "s" : ""}
          </>
        ) : (
          "No reviews yet"
        )}
      </h3>
      <ul className="divide-y divide-border border-y border-border">
      {reviews.map((review) => {
        const canDelete = canDeleteReview(review);
        return (
          <li key={review.id} className="py-4">
            <div>
              <div className="flex items-start justify-between mb-3">
                <div className="flex-1">
                  <UserProfileBadge
                    fullName={review.profiles?.full_name || null}
                    university={review.profiles?.university}
                    major={review.profiles?.major}
                    graduationYear={review.profiles?.graduation_year}
                    clinicalHours={review.profiles?.clinical_hours}
                  />
                  <p className="mt-1 ml-9 text-meta text-muted-foreground tabular-nums">
                    {format(new Date(review.created_at), "MMM d, yyyy")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StarDisplay rating={review.rating} />
                  {canDelete && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      onClick={() => {
                        setReviewToDelete(review.id);
                        setDeleteDialogOpen(true);
                      }}
                      title="Delete review (within 5 minutes)"
                      aria-label="Delete review"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>

            {review.comment && (
              <p className="mb-3 max-w-prose text-body text-foreground">{review.comment}</p>
            )}

            {/* Show individual ratings if provided */}
            <div className="flex flex-wrap gap-4 text-meta">
              {review.overall_experience && (
                <div className="flex items-center gap-1">
                  <span className="text-muted-foreground">Experience:</span>
                  <StarDisplay rating={review.overall_experience} />
                </div>
              )}
              {review.staff_friendliness && (
                <div className="flex items-center gap-1">
                  <span className="text-muted-foreground">Staff:</span>
                  <StarDisplay rating={review.staff_friendliness} />
                </div>
              )}
              {review.learning_opportunities && (
                <div className="flex items-center gap-1">
                  <span className="text-muted-foreground">Learning:</span>
                  <StarDisplay rating={review.learning_opportunities} />
                </div>
              )}
            </div>
          </div>
        </li>
        );
      })}
      </ul>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this review?</AlertDialogTitle>
            <AlertDialogDescription>
              You can't get it back after you delete it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteReview}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete review
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      
      {hasMore && (
        <Button
          variant="outline"
          size="sm"
          onClick={handleLoadMore}
          disabled={loading}
        >
          <ChevronDown strokeWidth={1.75} />
          {loading ? "Loading…" : `Show ${totalCount - reviews.length} more`}
        </Button>
      )}
    </div>
  );
};

export default ReviewsList;

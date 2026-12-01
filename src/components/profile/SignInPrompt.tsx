import { Link } from "react-router-dom";

/** One-line prompt shown instead of DB-backed features for guests. */
export function SignInPrompt({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-ui text-muted-foreground">
      {children}{" "}
      <Link to="/auth" className="link font-medium">
        Sign in
      </Link>
    </p>
  );
}

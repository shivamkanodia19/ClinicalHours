import { useQuery } from "@tanstack/react-query";
import { fetchEmailHistory } from "./email";
import { fetchStudentWorkspace } from "./workspace";

const opts = { staleTime: 60_000, refetchOnWindowFocus: false, retry: 1 } as const;

export function useStudentWorkspace(id: string | undefined) {
  return useQuery({
    queryKey: ["analytics-v2", "student-workspace", id ?? ""],
    queryFn: () => fetchStudentWorkspace(id as string),
    enabled: Boolean(id),
    ...opts,
  });
}

export function useEmailHistory() {
  return useQuery({ queryKey: ["analytics-v2", "email-history"], queryFn: fetchEmailHistory, ...opts, staleTime: 15_000 });
}

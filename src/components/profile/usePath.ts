import { normalizePath, type Path } from "@/lib/path";
import { useStudentProfile } from "./useStudentProfile";

/** The signed-in student's career path, or null for guests and students who have not picked one. */
export function usePath(): Path | null {
  const { profile } = useStudentProfile();
  return normalizePath(profile?.pre_med_track);
}

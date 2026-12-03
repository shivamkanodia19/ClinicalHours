import { legacyPath, normalizePath, type Path } from "@/lib/path";
import { useStudentProfile } from "./useStudentProfile";

/** The signed-in student's career path, or null for guests and students who have not picked one. */
export function usePath(): Path | null {
  const { profile } = useStudentProfile();
  // Old free-text values ("Pre-PA Track") still mean a path: never fall back to AMCAS wording for them.
  return normalizePath(profile?.pre_med_track) ?? legacyPath(profile?.pre_med_track);
}

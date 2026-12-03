/** A lazy route's file could not be fetched (usually a deploy replaced it while the tab was open). */
export function isChunkLoadError(error: Error | null): boolean {
  if (!error) return false;
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk \S+ failed/i.test(
    `${error.name} ${error.message}`,
  );
}

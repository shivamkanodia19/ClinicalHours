// Serves /.well-known/openai-apps-challenge for OpenAI domain verification: text/plain, token only.
// The token is set by the owner in the OPENAI_APPS_CHALLENGE_TOKEN env var after the OpenAI dashboard issues it.
export const GET = (): Response => {
  const token = (process.env.OPENAI_APPS_CHALLENGE_TOKEN ?? "").trim();
  if (!token || !/^[\w.~-]{8,512}$/.test(token)) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  return new Response(token, { status: 200, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" } });
};

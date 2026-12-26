// Tokens are stored as "Bearer <jwt>". Splitting on a space meant a missing
// character turned into a silent 403, so the scheme is matched explicitly.
const BEARER = /^Bearer[ ]+(.+)$/i;

export const parseBearer = (value: unknown): string | null => {
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  const match = trimmed.match(BEARER);
  if (match) return match[1].trim() || null;

  return trimmed.split(".").length === 3 ? trimmed : null;
};

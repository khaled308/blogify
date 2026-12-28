import ApiError from "./ApiError";

// Page sizes are capped at the edge: an unbounded `take` is what made the feed
// and the comment thread answer with the whole table.
export const parseLimit = (
  raw: unknown,
  fallback: number,
  max: number
): number => {
  if (raw === undefined || raw === "") return fallback;

  const value = Number(raw);

  if (!Number.isInteger(value) || value <= 0) {
    throw new ApiError("limit must be a positive integer", 400);
  }

  return Math.min(value, max);
};

// Keyset pagination: the cursor is the id of the last row the caller already
// has, so the next page is "everything older than this row" and never an
// offset into a table that is being written to.
export const parseCursor = (raw: unknown): number | null => {
  if (raw === undefined || raw === "") return null;

  const value = Number(raw);

  if (!Number.isInteger(value) || value <= 0) {
    throw new ApiError("cursor must be a positive integer", 400);
  }

  return value;
};

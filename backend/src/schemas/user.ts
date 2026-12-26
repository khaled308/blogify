import { z } from "zod";

// Uniqueness is enforced by the database's unique constraints, not here. The
// previous version used async `.refine` callbacks, which zod's synchronous parse
// cannot await, so the check never worked as written and the database error
// surfaced as a 500 instead of a conflict.
export const registerSchema = z.object({
  username: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  gender: z.enum(["MALE", "FEMALE"]),
});

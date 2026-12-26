import { beforeAll, afterAll } from "vitest";
import prisma from "../src/db";

// A real Postgres, the same engine as production. The schema comes from
// `prisma migrate deploy`, run by the test script before this file loads.
beforeAll(async () => {
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.$disconnect();
});

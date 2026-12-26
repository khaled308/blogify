import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/app";
import prisma from "../src/db";

const USER = { username: "khaled", email: "khaled@example.com", password: "secret123", gender: "male" };

beforeEach(async () => {
  await prisma.comment.deleteMany();
  await prisma.post.deleteMany();
  await prisma.user.deleteMany();
});

describe("auth", () => {
  it("registers a user, sets a cookie and never returns the password", async () => {
    const res = await request(app).post("/api/register").send(USER);

    expect(res.status).toBe(200);
    expect(res.body.email).toBe(USER.email);
    expect(res.body.password).toBeUndefined();

    const cookie = res.headers["set-cookie"][0];
    expect(cookie).toContain("token=");
    // The cookie used to carry "Barer", which no standard parser accepts.
    expect(decodeURIComponent(cookie)).toContain("Bearer ");
  });

  it("refuses a second account with the same email as a conflict, not a server error", async () => {
    await request(app).post("/api/register").send(USER);

    const again = await request(app)
      .post("/api/register")
      .send({ ...USER, username: "someone-else" });

    expect(again.status).toBe(409);
  });

  it("rejects a registration with a bad email before it reaches the database", async () => {
    const res = await request(app).post("/api/register").send({ ...USER, email: "nope" });

    expect(res.status).toBe(400);
  });

  it("logs in with the right password and refuses the wrong one", async () => {
    await request(app).post("/api/register").send(USER);

    const good = await request(app)
      .post("/api/login")
      .send({ email: USER.email, password: USER.password });
    expect(good.status).toBe(200);
    expect(good.headers["set-cookie"][0]).toContain("token=");

    const bad = await request(app)
      .post("/api/login")
      .send({ email: USER.email, password: "wrong" });
    expect(bad.status).toBeGreaterThanOrEqual(400);
  });
});

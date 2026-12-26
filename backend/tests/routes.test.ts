import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/app";
import prisma from "../src/db";

const USER = { username: "writer", email: "writer@example.com", password: "secret123", gender: "MALE" };

async function registerAndCookie() {
  const res = await request(app).post("/api/register").send(USER);
  if (res.status !== 200) {
    throw new Error("register failed with " + res.status + ": " + JSON.stringify(res.body));
  }
  const cookie = res.headers["set-cookie"];
  return Array.isArray(cookie) ? cookie[0] : cookie;
}

beforeEach(async () => {
  await prisma.comment.deleteMany();
  await prisma.post.deleteMany();
  await prisma.user.deleteMany();
});

describe("posts and comments", () => {
  it("lists posts publicly", async () => {
    const res = await request(app).get("/api/post");
    expect(res.status).toBe(200);
  });

  it("refuses to create a post without a session", async () => {
    const res = await request(app).post("/api/post").field("title", "x");
    expect(res.status).toBe(403);
  });

  it("refuses a comment without a session", async () => {
    const res = await request(app).post("/api/post/1/comments").send({ content: "hi" });
    expect(res.status).toBe(403);
  });

  it("reaches the comments API, which used to be unmounted", async () => {
    const cookie = await registerAndCookie();
    const res = await request(app)
      .post("/api/comment")
      .set("Cookie", cookie)
      .send({ content: "hi", postId: 999 });

    // 403 would mean the route never matched; anything else means it did.
    expect(res.status).not.toBe(403);
    expect(res.status).not.toBe(404);
  });

  it("refuses a profile without a session and serves one with it", async () => {
    const cookie = await registerAndCookie();
    const user = await prisma.user.findUnique({ where: { email: USER.email } });

    const anonymous = await request(app).get(`/api/profile/${user!.id}`);
    expect(anonymous.status).toBe(403);

    const authed = await request(app).get(`/api/profile/${user!.id}`).set("Cookie", cookie);
    expect(authed.status).toBe(200);
  });
});

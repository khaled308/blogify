import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/app";
import prisma from "../src/db";

const USER = { username: "commenter", email: "commenter@example.com", password: "secret123", gender: "MALE" };
const OTHER = { username: "other", email: "other@example.com", password: "secret123", gender: "MALE" };

async function register(user: typeof USER) {
  const res = await request(app).post("/api/register").send(user);
  if (res.status !== 200) throw new Error("register failed " + res.status + " " + JSON.stringify(res.body));
  const cookie = res.headers["set-cookie"];
  return { cookie: Array.isArray(cookie) ? cookie[0] : cookie, id: res.body.id as number };
}

async function makePost(authorId: number) {
  return prisma.post.create({ data: { title: "A post to comment on", authorId } });
}

beforeEach(async () => {
  await prisma.comment.deleteMany();
  await prisma.post.deleteMany();
  await prisma.user.deleteMany();
});

describe("comments", () => {
  it("creates a comment on a real post and answers 201", async () => {
    const { cookie, id } = await register(USER);
    const post = await makePost(id);

    const res = await request(app)
      .post(`/api/post/${post.id}/comments`)
      .set("Cookie", cookie)
      .send({ content: "This is a real comment" });

    expect(res.status).toBe(201);
    expect(res.body.content).toBe("This is a real comment");
    expect(res.body.postId).toBe(post.id);
    // The author comes from the session, never from the request body.
    expect(res.body.authorId).toBe(id);
  });

  it("answers 404 for a post that does not exist", async () => {
    const { cookie } = await register(USER);

    const res = await request(app)
      .post("/api/post/999999/comments")
      .set("Cookie", cookie)
      .send({ content: "A comment on nothing" });

    expect(res.status).toBe(404);
  });

  it("answers 400 for a comment that is too short", async () => {
    const { cookie, id } = await register(USER);
    const post = await makePost(id);

    const res = await request(app)
      .post(`/api/post/${post.id}/comments`)
      .set("Cookie", cookie)
      .send({ content: "no" });

    expect(res.status).toBe(400);
  });

  it("answers 401 without a session", async () => {
    const { id } = await register(USER);
    const post = await makePost(id);

    const res = await request(app)
      .post(`/api/post/${post.id}/comments`)
      .send({ content: "A comment with no session" });

    expect(res.status).toBe(401);
  });

  it("answers 403 when someone deletes a comment that is not theirs", async () => {
    const author = await register(USER);
    const stranger = await register(OTHER);
    const post = await makePost(author.id);

    const created = await request(app)
      .post(`/api/post/${post.id}/comments`)
      .set("Cookie", author.cookie)
      .send({ content: "Mine to delete" });

    const res = await request(app)
      .delete(`/api/post/${post.id}/comments/${created.body.id}`)
      .set("Cookie", stranger.cookie);

    expect(res.status).toBe(403);
  });
});

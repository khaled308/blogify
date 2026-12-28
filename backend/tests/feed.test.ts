import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/app";
import prisma from "../src/db";
import { memoryStore, setStore } from "../src/cache";

const USER = {
  username: "reader",
  email: "reader@example.com",
  password: "secret123",
  gender: "MALE",
};

const register = async (overrides: Partial<typeof USER> = {}) => {
  const res = await request(app)
    .post("/api/register")
    .send({ ...USER, ...overrides });
  if (res.status !== 200) {
    throw new Error(`register failed ${res.status} ${JSON.stringify(res.body)}`);
  }
  const cookie = res.headers["set-cookie"];
  return {
    id: res.body.id as number,
    cookie: Array.isArray(cookie) ? cookie[0] : cookie,
  };
};

// Sequential on purpose: the feed orders by id, so the order the rows are
// created in has to be the order the test expects.
const makePosts = async (authorId: number, count: number) => {
  const posts = [];
  for (let i = 0; i < count; i++) {
    posts.push(
      await prisma.post.create({
        data: { title: `Post ${i + 1}`, content: "body", authorId },
      })
    );
  }
  return posts;
};

beforeEach(async () => {
  // Every test gets an empty cache, so a page cached by an earlier test cannot
  // answer for this one.
  setStore(memoryStore());
  await prisma.comment.deleteMany();
  await prisma.like.deleteMany();
  await prisma.disLike.deleteMany();
  await prisma.post.deleteMany();
  await prisma.user.deleteMany();
});

describe("the feed", () => {
  it("answers one page, newest first, with a cursor for the next one", async () => {
    const { id } = await register();
    const posts = await makePosts(id, 3);

    const first = await request(app).get("/api/post?limit=2");
    expect(first.status).toBe(200);
    expect(first.body.posts).toHaveLength(2);
    // Newest first: the last row created leads the page.
    expect(first.body.posts[0].id).toBe(posts[2].id);
    expect(first.body.nextCursor).toBe(posts[1].id);

    const second = await request(app).get(
      `/api/post?limit=2&cursor=${first.body.nextCursor}`
    );
    expect(second.body.posts).toHaveLength(1);
    expect(second.body.posts[0].id).toBe(posts[0].id);
    expect(second.body.nextCursor).toBeNull();
  });

  it("answers 20 posts when the caller does not ask for a size", async () => {
    const { id } = await register();
    await makePosts(id, 25);

    const res = await request(app).get("/api/post");

    expect(res.body.posts).toHaveLength(20);
    expect(res.body.nextCursor).not.toBeNull();
  });

  it("answers counts instead of a row per like and dislike", async () => {
    const { id } = await register();
    const other = await register({
      username: "other-reader",
      email: "other-reader@example.com",
    });
    const [post] = await makePosts(id, 1);
    await prisma.like.createMany({
      data: [
        { postId: post.id, userId: id },
        { postId: post.id, userId: other.id },
      ],
    });
    await prisma.disLike.create({ data: { postId: post.id, userId: id } });

    const res = await request(app).get("/api/post");

    expect(res.body.posts[0].likeCount).toBe(2);
    expect(res.body.posts[0].dislikeCount).toBe(1);
    expect(res.body.posts[0].commentCount).toBe(0);
    expect(res.body.posts[0].likes).toBeUndefined();
  });

  it("keeps a post the author turned off out of the feed", async () => {
    const { id } = await register();
    const [visible, hidden] = await makePosts(id, 2);
    await prisma.post.update({
      where: { id: hidden.id },
      data: { visibility: false },
    });

    const res = await request(app).get("/api/post");

    expect(res.body.posts.map((post: { id: number }) => post.id)).toEqual([
      visible.id,
    ]);
  });

  it("rejects a page size and a cursor that are not positive numbers", async () => {
    const zero = await request(app).get("/api/post?limit=0");
    expect(zero.status).toBe(400);

    const cursor = await request(app).get("/api/post?cursor=abc");
    expect(cursor.status).toBe(400);
  });
});

describe("a post page", () => {
  it("carries the newest comments and a cursor for the older ones", async () => {
    const { id } = await register();
    const [post] = await makePosts(id, 1);

    await prisma.comment.createMany({
      data: Array.from({ length: 60 }, (_, i) => ({
        content: `Comment ${i + 1}`,
        postId: post.id,
        authorId: id,
      })),
    });

    const res = await request(app).get(`/api/post/${post.id}`);

    expect(res.status).toBe(200);
    expect(res.body.comments).toHaveLength(50);
    expect(res.body.commentCount).toBe(60);
    // The page is the newest 50, oldest first, so the last one shown is the
    // 11th comment overall and the cursor sits on it.
    expect(res.body.comments[0].content).toBe("Comment 11");
    expect(res.body.comments[49].content).toBe("Comment 60");
    expect(res.body.commentsNextCursor).toBe(res.body.comments[0].id);

    const older = await request(app).get(
      `/api/post/${post.id}/comments?cursor=${res.body.commentsNextCursor}`
    );
    expect(older.status).toBe(200);
    expect(older.body.comments).toHaveLength(10);
    expect(older.body.comments[0].content).toBe("Comment 1");
    expect(older.body.nextCursor).toBeNull();
  });

  it("answers 404 for a post that does not exist", async () => {
    const res = await request(app).get("/api/post/999999");
    expect(res.status).toBe(404);
  });
});

describe("the cache", () => {
  it("serves a repeated read from the cache", async () => {
    const { id } = await register();
    await makePosts(id, 1);

    const first = await request(app).get("/api/post");
    const second = await request(app).get("/api/post");

    expect(first.headers["x-cache"]).toBe("MISS");
    expect(second.headers["x-cache"]).toBe("HIT");
    expect(second.body).toEqual(first.body);
  });

  it("stops serving a cached page once a comment changes it", async () => {
    const { id, cookie } = await register();
    const [post] = await makePosts(id, 1);

    const warm = await request(app).get("/api/post");
    expect(warm.body.posts[0].commentCount).toBe(0);

    const created = await request(app)
      .post(`/api/post/${post.id}/comments`)
      .set("Cookie", cookie)
      .send({ content: "A comment that changes the count" });
    expect(created.status).toBe(201);

    const after = await request(app).get("/api/post");
    expect(after.headers["x-cache"]).toBe("MISS");
    expect(after.body.posts[0].commentCount).toBe(1);

    const detail = await request(app).get(`/api/post/${post.id}`);
    expect(detail.body.comments).toHaveLength(1);
    expect(detail.body.commentCount).toBe(1);
  });

  it("stops serving a cached post once it is liked", async () => {
    const { id, cookie } = await register();
    const [post] = await makePosts(id, 1);

    const warm = await request(app).get(`/api/post/${post.id}`);
    expect(warm.body.likeCount).toBe(0);

    await request(app).put(`/api/post/${post.id}/like`).set("Cookie", cookie);

    const after = await request(app).get(`/api/post/${post.id}`);
    expect(after.headers["x-cache"]).toBe("MISS");
    expect(after.body.likeCount).toBe(1);
  });
});

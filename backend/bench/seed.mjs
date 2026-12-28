// Seeds a throwaway database with a realistic amount of content so the read
// paths can be measured against more than an empty table.
//
//   DATABASE_URL="mysql://root@127.0.0.1:3306/blogify_bench" node bench/seed.mjs
//
// Counts come from the environment so the shape of the data set is reproducible:
// SEED_USERS, SEED_POSTS, SEED_LIKES, SEED_COMMENTS.
import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "node:fs";

const prisma = new PrismaClient();

const USERS = Number(process.env.SEED_USERS || 2000);
const POSTS = Number(process.env.SEED_POSTS || 10000);
const LIKES = Number(process.env.SEED_LIKES || 100000);
const DISLIKES = Number(process.env.SEED_DISLIKES || 20000);
const COMMENTS = Number(process.env.SEED_COMMENTS || 50000);
const FOLLOWS = Number(process.env.SEED_FOLLOWS || 20000);
const HOT_COMMENTS = Number(process.env.SEED_HOT_COMMENTS || 2000);

// A fixed seed keeps every run of the benchmark comparable.
let seed = 0x2f6e2b1;
const random = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return ((seed >>> 0) % 1000000) / 1000000;
};
const pick = (n) => 1 + Math.floor(random() * n);

const chunk = (rows, size = 2000) => {
  const out = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
};

const PASSWORD_HASH = "$2a$10$CwTycUXWue0Thq9StjUM0uJ8DvW9XK9u9Q0e0J5m1b2c3d4e5f6g7";
const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();

const main = async () => {
  const started = Date.now();

  await prisma.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS = 0");
  for (const table of [
    "ProfileView",
    "Block",
    "Follows",
    "Like",
    "DisLike",
    "Comment",
    "_PostTags",
    "Tag",
    "Post",
    "User",
  ]) {
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE \`${table}\``);
  }
  await prisma.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS = 1");

  for (const rows of chunk(
    Array.from({ length: USERS }, (_, i) => ({
      username: `user${i + 1}`,
      email: `user${i + 1}@example.com`,
      password: PASSWORD_HASH,
      gender: "MALE",
      isVerified: true,
      createdAt: new Date(now - 400 * DAY),
      updatedAt: new Date(now - 400 * DAY),
    }))
  )) {
    await prisma.user.createMany({ data: rows });
  }

  for (const rows of chunk(
    Array.from({ length: POSTS }, (_, i) => ({
      title: `Post ${i + 1} about something worth reading`,
      content: `Body of post ${i + 1}. `.repeat(8).slice(0, 180),
      authorId: pick(USERS),
      visibility: true,
      createdAt: new Date(now - (POSTS - i) * 3_600_000),
      updatedAt: new Date(now - (POSTS - i) * 3_600_000),
    }))
  )) {
    await prisma.post.createMany({ data: rows });
  }

  const tagNames = Array.from({ length: 20 }, (_, i) => `tag${i + 1}`);
  await prisma.tag.createMany({ data: tagNames.map((name) => ({ name })) });
  const tags = await prisma.tag.findMany({ select: { id: true } });

  const postTagPairs = [];
  for (let postId = 1; postId <= POSTS; postId++) {
    for (const tag of tags.slice(0, 1 + Math.floor(random() * 3))) {
      postTagPairs.push([postId, tag.id]);
    }
  }
  for (const rows of chunk(postTagPairs, 5000)) {
    await prisma.$executeRawUnsafe(
      `INSERT IGNORE INTO \`_PostTags\` (A, B) VALUES ${rows
        .map(([a, b]) => `(${a}, ${b})`)
        .join(",")}`
    );
  }

  const seen = new Set();
  const likePairs = [];
  while (likePairs.length < LIKES) {
    const userId = pick(USERS);
    const postId = pick(POSTS);
    const key = `${userId}:${postId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    likePairs.push({ userId, postId });
  }
  for (const rows of chunk(likePairs)) {
    await prisma.like.createMany({ data: rows });
  }

  const dislikePairs = likePairs.slice(0, DISLIKES);
  for (const rows of chunk(dislikePairs)) {
    await prisma.disLike.createMany({ data: rows });
  }

  const commentRows = Array.from({ length: COMMENTS }, (_, i) => ({
    content: `Comment ${i + 1} on this post`,
    authorId: pick(USERS),
    postId: pick(POSTS),
    createdAt: new Date(now - Math.floor(random() * 365) * DAY),
    updatedAt: new Date(now),
  }));
  for (const rows of chunk(commentRows)) {
    await prisma.comment.createMany({ data: rows });
  }

  // One post carries a long comment thread, which is what a popular post looks
  // like and what the detail endpoint has to answer for.
  const hot = await prisma.post.create({
    data: {
      title: "The post everybody reads",
      content: "A post with a long comment thread.",
      authorId: 1,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    },
  });
  const hotComments = Array.from({ length: HOT_COMMENTS }, (_, i) => ({
    content: `Hot comment ${i + 1}`,
    authorId: pick(USERS),
    postId: hot.id,
    createdAt: new Date(now - (HOT_COMMENTS - i) * 60_000),
    updatedAt: new Date(now),
  }));
  for (const rows of chunk(hotComments)) {
    await prisma.comment.createMany({ data: rows });
  }

  const followSeen = new Set();
  const followPairs = [];
  while (followPairs.length < FOLLOWS) {
    const followerId = pick(USERS);
    const followingId = pick(USERS);
    if (followerId === followingId) continue;
    const key = `${followerId}:${followingId}`;
    if (followSeen.has(key)) continue;
    followSeen.add(key);
    followPairs.push({ followerId, followingId });
  }
  for (const rows of chunk(followPairs)) {
    await prisma.follows.createMany({ data: rows });
  }

  const counts = {
    users: await prisma.user.count(),
    posts: await prisma.post.count(),
    likes: await prisma.like.count(),
    dislikes: await prisma.disLike.count(),
    comments: await prisma.comment.count(),
    hotPostId: hot.id,
  };

  const info = { ...counts, seconds: (Date.now() - started) / 1000 };
  writeFileSync("/tmp/blogify-seed.json", JSON.stringify(info, null, 2));
  console.log(JSON.stringify(info, null, 2));
};

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

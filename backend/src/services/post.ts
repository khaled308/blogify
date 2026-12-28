import { NextFunction, Request, Response } from "express";
import prisma from "../db";
import { z } from "zod";
import ApiError from "../utils/ApiError";
import AuthRequestI from "../interfaces/AuthRequestI";
import { uploadToCloudinary } from "../utils/cloudinary";
import { cacheRead, invalidate } from "../cache";
import { parseCursor, parseLimit } from "../utils/pagination";

const FEED_LIMIT_DEFAULT = 20;
const FEED_LIMIT_MAX = 100;
const FEED_TTL_SECONDS = 30;

const COMMENT_PAGE_DEFAULT = 50;
const COMMENT_PAGE_MAX = 100;
const POST_TTL_SECONDS = 60;

// Two cache scopes: the feed, and one per post. A write to a post bumps both,
// because the feed carries its like and comment counts.
const FEED_SCOPE = "feed";
const postScope = (postId: number) => `post:${postId}`;

const authorSelect = { select: { id: true, username: true } } as const;

export const createPost = async (
  req: AuthRequestI,
  res: Response,
  next: NextFunction
) => {
  try {
    const { title, content, tags } = req.body;
    let image: string | undefined;

    if (req.file) {
      const result = await uploadToCloudinary(req.file.buffer, "posts");
      image = result.secure_url;
    }

    const post = await prisma.post.create({
      data: {
        title,
        content,
        image,
        authorId: req.user.id,
        tags: {
          connectOrCreate: tags.map((tagName: string) => ({
            create: { name: tagName },
            where: { name: tagName },
          })),
        },
      },
      include: {
        author: {
          select: { id: true, username: true },
        },
        tags: true,
      },
    });

    await invalidate(FEED_SCOPE);

    res.send(post);
  } catch (err) {
    next(err);
  }
};

// The feed used to answer with every post, every like and every dislike with the
// name of the user behind it: nine megabytes for ten thousand posts. It now
// answers one page, newest first, with counts instead of the rows behind them.
// Prisma compiles a relation `_count` into a LEFT JOIN against a grouped
// subquery over the whole table (`SELECT postId, COUNT(*) FROM Like GROUP BY
// postId`), which reads every like on every request. Counting the ids of the
// page instead keeps the work proportional to the page.
const countsFor = async (postIds: number[]) => {
  if (postIds.length === 0) {
    return {
      likes: new Map<number, number>(),
      dislikes: new Map<number, number>(),
      comments: new Map<number, number>(),
    };
  }

  const [likes, dislikes, comments] = await Promise.all([
    prisma.like.groupBy({
      by: ["postId"],
      where: { postId: { in: postIds } },
      _count: { _all: true },
    }),
    prisma.disLike.groupBy({
      by: ["postId"],
      where: { postId: { in: postIds } },
      _count: { _all: true },
    }),
    prisma.comment.groupBy({
      by: ["postId"],
      where: { postId: { in: postIds } },
      _count: { _all: true },
    }),
  ]);

  const toMap = (rows: { postId: number; _count: { _all: number } }[]) =>
    new Map(rows.map((row) => [row.postId, row._count._all]));

  return {
    likes: toMap(likes),
    dislikes: toMap(dislikes),
    comments: toMap(comments),
  };
};

const loadFeed = async (limit: number, cursor: number | null) => {
  const posts = await prisma.post.findMany({
    where: {
      visibility: true,
      ...(cursor ? { id: { lt: cursor } } : {}),
    },
    orderBy: { id: "desc" },
    take: limit + 1,
    include: {
      author: authorSelect,
      tags: true,
    },
  });

  const hasMore = posts.length > limit;
  const page = hasMore ? posts.slice(0, limit) : posts;
  const counts = await countsFor(page.map((post) => post.id));

  return {
    posts: page.map((post) => ({
      ...post,
      likeCount: counts.likes.get(post.id) ?? 0,
      dislikeCount: counts.dislikes.get(post.id) ?? 0,
      commentCount: counts.comments.get(post.id) ?? 0,
    })),
    nextCursor: hasMore ? page[page.length - 1].id : null,
  };
};

export const getPosts = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const limit = parseLimit(req.query.limit, FEED_LIMIT_DEFAULT, FEED_LIMIT_MAX);
    const cursor = parseCursor(req.query.cursor);

    const { value, hit } = await cacheRead(
      FEED_SCOPE,
      `${limit}:${cursor ?? "start"}`,
      FEED_TTL_SECONDS,
      () => loadFeed(limit, cursor)
    );

    res.set("X-Cache", hit ? "HIT" : "MISS");
    res.send(value);
  } catch (err) {
    next(err);
  }
};

// A post page answers the newest comments, not the whole thread: a popular post
// with two thousand comments used to send all of them on every open.
const loadPost = async (postId: number) => {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    include: {
      author: authorSelect,
      tags: true,
      comments: {
        select: {
          id: true,
          content: true,
          createdAt: true,
          author: { select: { id: true, username: true } },
        },
        orderBy: { id: "desc" },
        take: COMMENT_PAGE_DEFAULT + 1,
      },
    },
  });

  if (!post) throw new ApiError("not found", 404);

  const [likeCount, dislikeCount, commentCount] = await Promise.all([
    prisma.like.count({ where: { postId } }),
    prisma.disLike.count({ where: { postId } }),
    prisma.comment.count({ where: { postId } }),
  ]);

  const { comments, ...rest } = post;
  const hasMoreComments = comments.length > COMMENT_PAGE_DEFAULT;
  const page = hasMoreComments
    ? comments.slice(0, COMMENT_PAGE_DEFAULT)
    : comments;

  return {
    ...rest,
    // Newest first in the query, oldest first in the response, the way the
    // thread reads.
    comments: [...page].reverse(),
    commentsNextCursor: hasMoreComments ? page[page.length - 1].id : null,
    commentCount,
    likeCount,
    dislikeCount,
  };
};

export const getPost = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { postId } = req.params;
    z.number().parse(+postId);

    const { value, hit } = await cacheRead(
      postScope(+postId),
      "detail",
      POST_TTL_SECONDS,
      () => loadPost(+postId)
    );

    res.set("X-Cache", hit ? "HIT" : "MISS");
    res.send(value);
  } catch (err) {
    next(err);
  }
};

export const deletePost = async (
  req: AuthRequestI,
  res: Response,
  next: NextFunction
) => {
  try {
    const { postId } = req.params;
    z.number().parse(+postId);

    const post = await prisma.post.findUnique({
      where: { id: +postId },
    });

    if (!post) throw new ApiError("not found", 404);

    if (req.user.id != post.authorId && req.user.role != "ADMIN")
      throw new ApiError("not allowed", 403);

    await prisma.post.delete({ where: { id: post.id } });

    await Promise.all([invalidate(FEED_SCOPE), invalidate(postScope(post.id))]);

    res.send({ message: "post deleted successfully" });
  } catch (err) {
    next(err);
  }
};

export const likePost = async (
  req: AuthRequestI,
  res: Response,
  next: NextFunction
) => {
  try {
    const { postId } = req.params;

    const post = await prisma.post.findUnique({
      where: { id: +postId },
    });

    if (!post) return res.status(404).send({ message: "Post Not Found" });

    const existingLike = await prisma.like.findUnique({
      where: {
        userId_postId: {
          postId: +postId,
          userId: req.user.id,
        },
      },
    });

    if (existingLike) {
      await prisma.like.delete({
        where: {
          userId_postId: {
            postId: +postId,
            userId: req.user.id,
          },
        },
      });
      await Promise.all([invalidate(FEED_SCOPE), invalidate(postScope(+postId))]);
      return res.status(200).send({ message: "Post unliked successfully" });
    }

    await prisma.like.create({
      data: {
        postId: +postId,
        userId: req.user.id,
      },
    });
    await Promise.all([invalidate(FEED_SCOPE), invalidate(postScope(+postId))]);
    return res.status(200).send({ message: "Post liked successfully" });
  } catch (err) {
    next(err);
  }
};

export const disLikePost = async (
  req: AuthRequestI,
  res: Response,
  next: NextFunction
) => {
  try {
    const { postId } = req.params;

    const post = await prisma.post.findUnique({
      where: { id: +postId },
    });

    if (!post) return res.status(404).send({ message: "Post Not Found" });

    const existingDislike = await prisma.disLike.findUnique({
      where: {
        userId_postId: {
          postId: +postId,
          userId: req.user.id,
        },
      },
    });

    if (existingDislike) {
      await prisma.disLike.delete({
        where: {
          userId_postId: {
            postId: +postId,
            userId: req.user.id,
          },
        },
      });
      await Promise.all([invalidate(FEED_SCOPE), invalidate(postScope(+postId))]);
      return res
        .status(200)
        .send({ message: "Post  dislike removed successfully" });
    }

    await prisma.disLike.create({
      data: {
        postId: +postId,
        userId: req.user.id,
      },
    });
    await Promise.all([invalidate(FEED_SCOPE), invalidate(postScope(+postId))]);
    return res.status(200).send({ message: "Post disliked successfully" });
  } catch (err) {
    next(err);
  }
};

export const togglePostView = async (
  req: AuthRequestI,
  res: Response,
  next: NextFunction
) => {
  try {
    const { postId } = req.params;
    z.number().parse(+postId);

    const post = await prisma.post.findUnique({
      where: { id: +postId },
    });

    if (!post) return res.status(404).send({ message: "Post not found" });

    if (post.authorId != req.user.id && req.user.role != "ADMIN")
      return res.status(403).send({ message: "You are not allowed" });

    await prisma.post.update({
      where: {
        id: +postId,
      },
      data: { visibility: !post.visibility },
    });

    await Promise.all([invalidate(FEED_SCOPE), invalidate(postScope(+postId))]);

    return res.status(200).send({ message: "Post update successfully" });
  } catch (err) {
    next(err);
  }
};

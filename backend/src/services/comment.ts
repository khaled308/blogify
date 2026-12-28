import { NextFunction, Request, Response } from "express";
import { z } from "zod";
import prisma from "../db";
import ApiError from "../utils/ApiError";
import AuthRequestI from "../interfaces/AuthRequestI";
import { invalidate } from "../cache";
import { parseCursor, parseLimit } from "../utils/pagination";

const commentSchema = z.object({
  content: z.string().min(5).max(130),
  postId: z.number().int().positive(),
});

const COMMENT_LIMIT_DEFAULT = 50;
const COMMENT_LIMIT_MAX = 100;

const invalidatePost = async (postId: number) =>
  Promise.all([invalidate("feed"), invalidate(`post:${postId}`)]);

// Errors used to be swallowed into a blanket 403, which made a validation
// failure, a missing post and a real permission problem indistinguishable. Each
// one now answers as itself and the error handler owns the status.
export const createComment = async (
  req: AuthRequestI,
  res: Response,
  next: NextFunction
) => {
  try {
    const postId = Number(req.params.postId ?? req.body.postId);
    const parsed = commentSchema.safeParse({ content: req.body.content, postId });

    if (!parsed.success) {
      throw new ApiError("content must be between 5 and 130 characters", 400);
    }

    const post = await prisma.post.findUnique({ where: { id: parsed.data.postId } });
    if (!post) throw new ApiError("Post not found", 404);

    // The author is the authenticated user, never a value from the body.
    const comment = await prisma.comment.create({
      data: {
        content: parsed.data.content,
        postId: parsed.data.postId,
        authorId: req.user.id,
      },
    });

    await invalidatePost(parsed.data.postId);

    res.status(201).send(comment);
  } catch (err) {
    next(err);
  }
};

// Older comments, one page at a time, so a long thread can be read without the
// post page carrying all of it.
export const listComments = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const postId = Number(req.params.postId);

    if (!Number.isInteger(postId) || postId <= 0) {
      throw new ApiError("postId must be a positive number", 400);
    }

    const limit = parseLimit(
      req.query.limit,
      COMMENT_LIMIT_DEFAULT,
      COMMENT_LIMIT_MAX
    );
    const cursor = parseCursor(req.query.cursor);

    const comments = await prisma.comment.findMany({
      where: { postId, ...(cursor ? { id: { lt: cursor } } : {}) },
      orderBy: { id: "desc" },
      take: limit + 1,
      select: {
        id: true,
        content: true,
        createdAt: true,
        parentId: true,
        author: { select: { id: true, username: true } },
      },
    });

    const hasMore = comments.length > limit;
    const page = (hasMore ? comments.slice(0, limit) : comments).reverse();

    res.send({
      comments: page,
      nextCursor: hasMore ? page[0].id : null,
    });
  } catch (err) {
    next(err);
  }
};

export const deleteComment = async (
  req: AuthRequestI,
  res: Response,
  next: NextFunction
) => {
  try {
    const commentId = Number(req.params.commentId);
    if (!Number.isInteger(commentId) || commentId <= 0) {
      throw new ApiError("commentId must be a positive number", 400);
    }

    const comment = await prisma.comment.findUnique({
      where: { id: commentId },
      include: {
        author: { select: { id: true, role: true } },
        post: { select: { author: { select: { id: true } } } },
      },
    });

    if (!comment) throw new ApiError("Not Found", 404);

    const isAuthor = comment.authorId === req.user.id;
    const isPostAuthor = comment.post.author.id === req.user.id;
    const isAdmin = req.user.role === "ADMIN";

    if (!isAuthor && !isPostAuthor && !isAdmin) {
      throw new ApiError("Not allowed", 403);
    }

    await prisma.comment.delete({ where: { id: comment.id } });

    await invalidatePost(comment.postId);

    res.send({ message: "deleted successfully" });
  } catch (err) {
    next(err);
  }
};

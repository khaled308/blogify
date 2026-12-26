import { NextFunction, Request, Response } from "express";
import { z } from "zod";
import prisma from "../db";
import ApiError from "../utils/ApiError";
import AuthRequestI from "../interfaces/AuthRequestI";

const commentSchema = z.object({
  content: z.string().min(5).max(130),
  postId: z.number().int().positive(),
});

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

    res.status(201).send(comment);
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

    res.send({ message: "deleted successfully" });
  } catch (err) {
    next(err);
  }
};

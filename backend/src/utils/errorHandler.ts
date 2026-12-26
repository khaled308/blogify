import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import ApiError from "./ApiError";
import { NODE_ENV } from "../config/constants";

const errorHandler = (
  err: ApiError | ZodError,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  // A validation failure is the client's mistake, not a server error: it used to
  // fall through as a 500 because a ZodError carries no status.
  if (err instanceof ZodError) {
    return res.status(400).send({
      message: "invalid request",
      errors: err.errors,
    });
  }

  const { status = 500, message = "something wrong" } = err as ApiError;
  res
    .status(status)
    .send({
      message: message,
      ...(NODE_ENV == "development" && { stack: (err as ApiError).stack }),
    });
};

export default errorHandler;

import { NextFunction, Request, Response } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";
import { JWT_SECRET } from "../config/constants";
import { parseBearer } from "../utils/token";

export const isAuthenticated = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const token = parseBearer(req.cookies?.token);

    if (!token) return res.status(403).send({ message: "you are not allowed" });
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    req.user = { id: decoded.userId, role: decoded.role };
    next();
  } catch (err) {
    return res.status(403).send({ message: "you are not allowed" });
  }
};

import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import { authRoutes, postRoutes, profileRoutes, commentRoutes } from "./routes";
import errorHandler from "./utils/errorHandler";
import notFoundHandler from "./utils/notFoundHandler";

// Built here and exported so tests can drive it without opening a port.
const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
// A wildcard origin cannot be combined with credentials: the browser drops the
// cookie, which silently broke every authenticated request from another origin.
app.use(
  cors({
    origin: true,
    credentials: true,
  })
);

app.use("/api/", authRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/post", postRoutes);
// Comment routes existed but were never mounted, so the whole comments API was
// unreachable.
app.use("/api/comment", commentRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;

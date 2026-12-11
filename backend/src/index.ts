import dotenv from "dotenv";
dotenv.config();

import cors from "cors";
import express from "express";
import { ensureTotpTables } from "./db/migrations";
import adminRoutes from "./routes/admin";
import contactRouter from "./routes/contact";
import postRouter from "./routes/post";
import postsRouter from "./routes/posts";
import relationPostsRouter from "./routes/relationPosts";

const app = express();

// 環境変数からフロントのオリジンを取得
const FRONTEND_URL = process.env.FRONTEND_URL;

app.use(
  cors({
    origin: FRONTEND_URL,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    credentials: true,
  })
);
app.use(express.json());
app.set("trust proxy", true);
app.use("/images", express.static("/app/posts"));
app.use("/data", express.static("/app/data"));

app.use("/api/posts", postsRouter);
app.use("/api/post", postRouter);
app.use("/api/relation-posts", relationPostsRouter);
app.use("/api/admin", adminRoutes);
app.use("/api/contact", contactRouter);

// OPTIONS リクエストに対応（Express 5 / path-to-regexp v8 構文）
app.options("/{*splat}", cors());

ensureTotpTables().catch((err) => {
  console.error("TOTP テーブルの初期化に失敗しました:", err);
});

app.listen(3001, "0.0.0.0", () => {
  console.log("API listening on port 3001");
});

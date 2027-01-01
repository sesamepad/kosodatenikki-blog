import dotenv from "dotenv";
dotenv.config();

import cors from "cors";
import express from "express";
import { ensureDatabaseSchema } from "./db/migrations";
import adminRoutes from "./routes/admin";
import checkArticleRouter from "./routes/checkArticle";
import contactRouter from "./routes/contact";
import feedRouter from "./routes/feed";
import ogpRouter from "./routes/ogp";
import postRouter from "./routes/post";
import postsRouter from "./routes/posts";
import previewRouter from "./routes/preview";
import relationPostsRouter from "./routes/relationPosts";
import sitemapRouter from "./routes/sitemap";
import ssrPagesRouter from "./routes/ssrPages";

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
app.use(express.json({ limit: "1mb" }));
app.set("trust proxy", true);
app.use(
  "/images",
  express.static("/app/posts", { maxAge: "7d", etag: true })
);
app.use("/data", express.static("/app/data", { maxAge: "5m", etag: true }));

app.use("/api/posts", postsRouter);
app.use("/api/post", postRouter);
app.use("/api/relation-posts", relationPostsRouter);
app.use("/api/admin", adminRoutes);
app.use("/api/check-article", checkArticleRouter);
app.use("/api/contact", contactRouter);
app.use("/api/ogp", ogpRouter);
app.use("/api/preview", previewRouter);
app.use("/feed.xml", feedRouter);
app.use("/sitemap.xml", sitemapRouter);
app.use("/", ssrPagesRouter);

// OPTIONS リクエストに対応（Express 5 / path-to-regexp v8 構文）
app.options("/{*splat}", cors());

ensureDatabaseSchema().catch((err) => {
  console.error("DB スキーマ／インデックスの初期化に失敗しました:", err);
});

app.listen(3001, "0.0.0.0", () => {
  console.log("API listening on port 3001");
});

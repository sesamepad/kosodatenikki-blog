import express from "express";
import { fetchOne } from "../../db";
import { verifyToken } from "../../middleware/authMiddleware";
import { CountRow } from "../../types/db";

const router = express.Router();

router.get("/", verifyToken, async (_req, res) => {
  try {
    const drafts = await fetchOne<CountRow>(
      "SELECT COUNT(*) AS COUNTA FROM POSTS WHERE STATUS = 'draft'"
    );
    const posts = await fetchOne<CountRow>(
      "SELECT COUNT(*) AS COUNTA FROM POSTS WHERE STATUS != 'draft'"
    );
    const categories = await fetchOne<CountRow>(
      "SELECT COUNT(*) AS COUNTA FROM CATEGORIES"
    );
    const tags = await fetchOne<CountRow>(
      "SELECT COUNT(*) AS COUNTA FROM TAGS"
    );

    res.json({
      drafts: drafts?.COUNTA ?? 0,
      posts: posts?.COUNTA ?? 0,
      categories: categories?.COUNTA ?? 0,
      tags: tags?.COUNTA ?? 0,
    });
  } catch (error) {
    console.error("件数取得エラー:", error);
    res.status(500).json({ message: "件数取得に失敗しました" });
  }
});

export default router;

import express from "express";
import { getScoredRelatedPosts } from "../utils/relatedPosts";

const router = express.Router();

router.get("/", async (req: express.Request, res: express.Response) => {
  const rawId = typeof req.query.id === "string" ? req.query.id.trim() : "";
  const postId = Number(rawId);

  try {
    const relationPosts = await getScoredRelatedPosts(postId, 4);
    res.set("Cache-Control", "public, max-age=60");
    return res.json(relationPosts);
  } catch (error) {
    console.error("DB SELECT error:", error);
    return res
      .status(500)
      .json({ error: "関連記事のデータ取得に失敗しました" });
  }
});

export default router;

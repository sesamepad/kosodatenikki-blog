import express from "express";
import { fetchOne } from "../db";
import { getOrGenerateOgpImage } from "../utils/ogpImage";

const router = express.Router();

type OgpPostRow = {
  ID: number;
  TITLE: string;
  CATEGORY_NAME: string | null;
  UPDATE_DATE: string | null;
};

/**
 * 公開記事（STATUS = 'released'）専用の動的 OGP 画像エンドポイント（1200x630 PNG）。
 * 下書き・非公開・存在しない記事 ID に対しては 404 を返し、非公開タイトルが外部漏洩しないようにする。
 */
router.get("/:idParam", async (req, res) => {
  const rawParam = String(req.params.idParam ?? "").trim();
  const normalizedId = rawParam.replace(/\.png$/i, "");
  const postId = Number(normalizedId);

  if (!/^\d+$/.test(normalizedId) || !Number.isInteger(postId) || postId <= 0) {
    res.set("Cache-Control", "no-store");
    return res.status(404).type("text/plain").send("Not Found");
  }

  try {
    const post = await fetchOne<OgpPostRow>(
      `
      SELECT
        p.ID,
        p.TITLE,
        c.NAME AS CATEGORY_NAME,
        COALESCE(p.UPDATE_DATE, p.CREATE_DATE) AS UPDATE_DATE
      FROM
        POSTS p
      LEFT JOIN CATEGORIES c
        ON p.CATEGORY_ID = c.ID
      WHERE
        p.ID = ? AND p.STATUS = 'released'
      `,
      [postId]
    );

    if (!post) {
      res.set("Cache-Control", "no-store");
      return res.status(404).type("text/plain").send("Not Found");
    }

    const { buffer } = await getOrGenerateOgpImage({
      postId: post.ID,
      title: post.TITLE,
      categoryName: post.CATEGORY_NAME,
      updateDate: post.UPDATE_DATE,
    });

    res.set("Content-Type", "image/png");
    res.set("Cache-Control", "public, max-age=86400");
    return res.status(200).send(buffer);
  } catch (error) {
    console.error("OGP 画像生成エラー:", error);
    res.set("Cache-Control", "no-store");
    return res.status(500).type("text/plain").send("Failed to generate OGP image");
  }
});

export default router;

import { fetchAll } from "../db";
import { TaxonomyCountRow } from "../types/db";
import { writeDataJson } from "./jsonExport";

// tags.jsonファイルを作る処理
export async function createTags() {
  const sql = `
    SELECT
      b.ID AS id,
      b.NAME AS name,
      COUNT(*) AS count
    FROM
      POST_TAGS a
    JOIN TAGS b
      ON a.TAG_ID = b.ID
    JOIN POSTS c
      ON a.POST_ID = c.ID
    WHERE
      c.STATUS = 'released'
    GROUP BY
      b.ID, b.NAME
    ORDER BY
      b.NAME
  `;
  const rows = await fetchAll<TaxonomyCountRow>(sql);
  await writeDataJson("tags.json", rows, "tags.json");
}

import { fetchAll } from "../db";
import { TaxonomyCountRow } from "../types/db";
import { writeDataJson } from "./jsonExport";

// categories.jsonファイルを作る処理
export async function createCategories() {
  const sql = `
    SELECT
      a.CATEGORY_ID AS id,
      b.NAME AS name,
      COUNT(*) AS count
    FROM
      POSTS a
    JOIN CATEGORIES b
      ON a.CATEGORY_ID = b.ID
    WHERE
      a.STATUS = 'released'
    GROUP BY
      a.CATEGORY_ID, b.NAME
    ORDER BY
      a.CATEGORY_ID
  `;
  const rows = await fetchAll<TaxonomyCountRow>(sql);
  await writeDataJson("categories.json", rows, "categories.json");
}

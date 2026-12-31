import { fetchOne } from "../db";

export type AdjacentPostLink = {
  id: number;
  title: string;
  category: string;
  createDate: string;
};

export type AdjacentPostsResult = {
  prev: AdjacentPostLink | null;
  next: AdjacentPostLink | null;
};

type CurrentPostOrderRow = {
  ID: number;
  CREATE_DATE: string;
};

type AdjacentPostRow = {
  id: number;
  title: string;
  category: string | null;
  createDate: string;
};

/**
 * 指定された公開記事の前後の公開記事を取得する。
 * 並び順は公開作成日時（CREATE_DATE）基準、同値時は ID をタイブレークとする。
 * - prev（前の記事）: 現在記事より古い直近の公開記事
 * - next（次の記事）: 現在記事より新しい直近の公開記事
 * 下書き・非公開（STATUS != 'released'）は常に除外する。
 */
export async function getAdjacentPosts(
  postId: number
): Promise<AdjacentPostsResult> {
  if (!Number.isInteger(postId) || postId <= 0) {
    return { prev: null, next: null };
  }

  const current = await fetchOne<CurrentPostOrderRow>(
    `
    SELECT ID, CREATE_DATE
    FROM POSTS
    WHERE ID = ? AND STATUS = 'released'
    `,
    [postId]
  );

  if (!current) {
    return { prev: null, next: null };
  }

  const [prevRow, nextRow] = await Promise.all([
    fetchOne<AdjacentPostRow>(
      `
      SELECT
        p.ID AS id,
        p.TITLE AS title,
        c.NAME AS category,
        STRFTIME('%Y/%m/%d', p.CREATE_DATE) AS createDate
      FROM
        POSTS p
      LEFT JOIN CATEGORIES c
        ON p.CATEGORY_ID = c.ID
      WHERE
        p.STATUS = 'released'
        AND (
          p.CREATE_DATE < ?
          OR (p.CREATE_DATE = ? AND p.ID < ?)
        )
      ORDER BY
        p.CREATE_DATE DESC, p.ID DESC
      LIMIT 1
      `,
      [current.CREATE_DATE, current.CREATE_DATE, current.ID]
    ),
    fetchOne<AdjacentPostRow>(
      `
      SELECT
        p.ID AS id,
        p.TITLE AS title,
        c.NAME AS category,
        STRFTIME('%Y/%m/%d', p.CREATE_DATE) AS createDate
      FROM
        POSTS p
      LEFT JOIN CATEGORIES c
        ON p.CATEGORY_ID = c.ID
      WHERE
        p.STATUS = 'released'
        AND (
          p.CREATE_DATE > ?
          OR (p.CREATE_DATE = ? AND p.ID > ?)
        )
      ORDER BY
        p.CREATE_DATE ASC, p.ID ASC
      LIMIT 1
      `,
      [current.CREATE_DATE, current.CREATE_DATE, current.ID]
    ),
  ]);

  return {
    prev: prevRow
      ? {
          id: prevRow.id,
          title: prevRow.title,
          category: prevRow.category ?? "",
          createDate: prevRow.createDate,
        }
      : null,
    next: nextRow
      ? {
          id: nextRow.id,
          title: nextRow.title,
          category: nextRow.category ?? "",
          createDate: nextRow.createDate,
        }
      : null,
  };
}

import Pagination from "@/components/common/Pagination";
import { adminApi } from "@/lib/apiClient";
import "@/styles/admin/ManagePosts.css";
import type { AdminPostSummary } from "@/types/admin";
import { formatJstDisplay } from "@/utils/jstDateTime";
import { useEffect, useState } from "react";

type AdminPostsResponse = {
  posts: AdminPostSummary[];
  totalPages: number;
};

export default function AdminPostList() {
  const [posts, setPosts] = useState<AdminPostSummary[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState<number>(1);

  // 初回読み込み, ページ切替で記事一覧を取得する
  useEffect(() => {
    const getPosts = async () => {
      try {
        const response = await adminApi.get<AdminPostsResponse>(
          "/api/admin/posts",
          {
            params: {
              page: currentPage,
              limit: 20,
            },
          }
        );
        setPosts(response.data.posts);
        setTotalPages(response.data.totalPages);
      } catch (error) {
        console.error("投稿一覧取得失敗", error);
      }
    };
    getPosts();
  }, [currentPage]);

  // 公開⇔非公開の切り替え
  const handleTogglePublish = async (id: number, current: boolean) => {
    try {
      await adminApi.put(`/api/admin/posts/${id}`, { isPublished: !current });
      setPosts((prev) =>
        prev.map((post) =>
          post.ID === id
            ? {
                ...post,
                STATUS: !current,
                RAW_STATUS: !current ? "released" : "draft",
                SCHEDULED_AT: null,
              }
            : post
        )
      );
    } catch (error) {
      console.error("公開状態の切り替え失敗", error);
    }
  };

  return (
    <div>
      <h1>投稿管理</h1>
      <table>
        <thead>
          <tr>
            <th>ID</th>
            <th>カテゴリ</th>
            <th>タイトル</th>
            <th>投稿日</th>
            <th>最終更新日</th>
            <th>公開/非公開</th>
          </tr>
        </thead>
        <tbody>
          {Array.isArray(posts) &&
            posts.map((post) => {
              const isPublished = Boolean(post.STATUS);
              const isScheduled = post.RAW_STATUS === "scheduled";
              return (
                <tr key={post.ID}>
                  <td>{post.ID}</td>
                  <td>{post.CATEGORY}</td>
                  <td>{post.TITLE}</td>
                  <td>{post.CREATE_DATE}</td>
                  <td>{post.UPDATE_DATE}</td>
                  <td>
                    <label className="toggle-switch">
                      <input
                        type="checkbox"
                        checked={isPublished}
                        onChange={() =>
                          handleTogglePublish(post.ID, isPublished)
                        }
                      />
                      <span className="toggle-slider" />
                    </label>
                    <span style={{ marginLeft: "0.5rem" }}>
                      {isPublished
                        ? "公開"
                        : isScheduled
                          ? `予約中（${formatJstDisplay(post.SCHEDULED_AT)}）`
                          : "非公開"}
                    </span>
                  </td>
                </tr>
              );
            })}
        </tbody>
      </table>

      {/* ページ切替 */}
      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
      />
    </div>
  );
}

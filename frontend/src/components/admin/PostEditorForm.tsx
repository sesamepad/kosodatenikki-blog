import { PostImageGallery } from "@/components/admin/Images";
import { PostCoverImage } from "@/components/admin/Thumbnail";
import MarkdownRenderer from "@/components/common/MarkdownRenderer";
import { adminApi } from "@/lib/apiClient";
import "@/styles/admin/EditPost.css";
import "@/styles/common/MarkdownBody.css";
import type { TaxonomyItem } from "@/types/admin";
import type React from "react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Select from "react-select";

export type PostFormInitialValues = {
  title: string;
  categoryId: number | null;
  tags: number[];
  markdown: string;
};

type PostEditorFormProps = {
  heading: string;
  postId: string | number | null;
  initialValues?: PostFormInitialValues;
  requirePostIdForMedia?: boolean;
};

export default function PostEditorForm({
  heading,
  postId,
  initialValues,
  requirePostIdForMedia = false,
}: PostEditorFormProps) {
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [categoryID, setCategoryID] = useState<number | null>(null);
  const [tags, setTags] = useState<number[]>([]);
  const [markdown, setMarkdown] = useState("");

  const [categories, setCategories] = useState<TaxonomyItem[]>([]);
  const [allTags, setAllTags] = useState<TaxonomyItem[]>([]);

  useEffect(() => {
    if (!initialValues) return;
    setTitle(initialValues.title);
    setCategoryID(initialValues.categoryId);
    setTags(initialValues.tags);
    setMarkdown(initialValues.markdown);
  }, [initialValues]);

  useEffect(() => {
    const fetchMeta = async () => {
      try {
        const [catRes, tagRes] = await Promise.all([
          adminApi.get<TaxonomyItem[]>("/api/admin/categories"),
          adminApi.get<TaxonomyItem[]>("/api/admin/tags"),
        ]);
        setCategories(catRes.data);
        setAllTags(tagRes.data);
      } catch (error) {
        console.error("カテゴリ・タグ取得エラー", error);
      }
    };
    fetchMeta();
  }, []);

  const tagOptions = (allTags || []).map((tag) => ({
    value: tag.ID,
    label: tag.NAME,
  }));

  const handlePost = async (
    event: React.MouseEvent<HTMLButtonElement>,
    processType: "publish" | "draft"
  ) => {
    event.preventDefault();
    const processLabel = processType === "publish" ? "投稿" : "下書き保存";
    if (!window.confirm(`${processLabel}を行いますか？`)) {
      alert("処理を中断しました");
      return;
    }

    try {
      const response = await adminApi.post<{ success?: boolean }>(
        "/api/admin/post",
        {
          process_type: processType,
          id: postId,
          title,
          main_text: String(markdown),
          category: categoryID,
          tags,
        }
      );
      if (response.status === 200 && response.data?.success) {
        alert(`${processLabel}が完了しました`);
        navigate("/admin/edit-drafts");
      } else {
        alert(`${processLabel}が失敗しました`);
      }
    } catch (error) {
      console.error("記事投稿エラー", error);
      alert("サーバエラーが発生しました");
    }
  };

  const handleDeletePost = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (!postId) return;

    if (!window.confirm("記事の削除を行いますか？")) {
      alert("処理を中断しました");
      return;
    }

    try {
      const response = await adminApi.delete<{ success?: boolean }>(
        `/api/admin/post/${String(postId)}`
      );
      if (response.status === 200 && response.data?.success) {
        alert("削除が完了しました");
        navigate("/admin/edit-drafts");
      } else {
        alert("削除が失敗しました");
      }
    } catch (error) {
      console.error("記事削除エラー", error);
      alert("サーバエラーが発生しました");
    }
  };

  const normalizedPostId =
    postId !== null && postId !== undefined ? String(postId) : undefined;
  const canRenderMedia = !requirePostIdForMedia || normalizedPostId !== undefined;

  return (
    <div className="editpost-container">
      <h1>{heading}</h1>

      <form className="editpost-form">
        {/* タイトル */}
        <div className="form-group half-width">
          <label htmlFor="title">タイトル</label>
          <input
            id="title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="タイトルを入力"
          />
        </div>

        {/* カテゴリ */}
        <div className="form-group half-width">
          <label htmlFor="category">カテゴリ</label>
          <select
            id="category"
            value={categoryID ?? ""}
            onChange={(e) => setCategoryID(Number(e.target.value))}
          >
            <option value="">選択してください</option>
            {Array.isArray(categories) &&
              categories.map((cat) => (
                <option key={cat.ID} value={cat.ID}>
                  {cat.NAME}
                </option>
              ))}
          </select>
        </div>

        {/* タグ */}
        <div className="form-group half-width">
          <label htmlFor="tags">タグ</label>
          <Select
            id="tags"
            isMulti
            options={tagOptions}
            value={tagOptions.filter((option) => tags?.includes(option.value))}
            onChange={(selectedOptions) => {
              const selectedIds =
                selectedOptions?.map((option) => option.value) || [];
              setTags(selectedIds);
            }}
            className="tag-select"
            classNamePrefix="react-select"
          />
        </div>

        {/* 本文とプレビューの2カラム */}
        <div className="markdown-area">
          <div className="markdown-input">
            <label htmlFor="markdown">本文 (Markdown)</label>
            <textarea
              id="markdown"
              rows={20}
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              placeholder="Markdown本文を入力してください"
            />
          </div>
          <div className="markdown-preview">
            <label>本文 (プレビュー)</label>
            <div className="preview-content markdown-body">
              {canRenderMedia && (
                <MarkdownRenderer
                  content={markdown}
                  postId={normalizedPostId}
                  emptyFallback="ここにプレビューが表示されます"
                />
              )}
            </div>
          </div>
        </div>

        {canRenderMedia && (
          <div className="form-group">
            <label htmlFor="thumbnail">サムネイル</label>
            <PostCoverImage postId={normalizedPostId} />
          </div>
        )}

        {canRenderMedia && (
          <div className="form-group">
            <label htmlFor="imgs">挿入画像</label>
            <PostImageGallery postId={normalizedPostId} />
          </div>
        )}

        {/* 投稿ボタン、一時保存ボタン、削除ボタン */}
        <div className="post-button-group">
          <button
            className="button-group-post"
            onClick={(e) => handlePost(e, "publish")}
          >
            投稿
          </button>
          <button
            className="button-group-save"
            onClick={(e) => handlePost(e, "draft")}
          >
            一時保存
          </button>
          <button className="button-group-delete" onClick={handleDeletePost}>
            削除
          </button>
        </div>
      </form>
    </div>
  );
}

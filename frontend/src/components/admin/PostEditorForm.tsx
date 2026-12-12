import ArticleCheckPanel from "@/components/admin/ArticleCheckPanel";
import { PostImageGallery } from "@/components/admin/Images";
import MarkdownToolbar, {
  type EditorViewMode,
  type MarkdownAction,
} from "@/components/admin/MarkdownToolbar";
import { PostCoverImage } from "@/components/admin/Thumbnail";
import MarkdownRenderer from "@/components/common/MarkdownRenderer";
import { adminApi } from "@/lib/apiClient";
import "@/styles/admin/EditPost.css";
import "@/styles/common/MarkdownBody.css";
import type { TaxonomyItem } from "@/types/admin";
import type { ArticleCheckResult } from "@/types/articleCheck";
import axios from "axios";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Select from "react-select";

const MAX_EXCERPT_LENGTH = 120;
const CHARS_PER_MINUTE = 500;

export type PostFormInitialValues = {
  title: string;
  categoryId: number | null;
  excerpt?: string;
  tags: number[];
  markdown: string;
};

type PostEditorFormProps = {
  heading: string;
  postId: string | number | null;
  initialValues?: PostFormInitialValues;
  requirePostIdForMedia?: boolean;
};

function stripMarkdownToPlainText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[>\-*+]\s+/gm, "")
    .replace(/^\d+\.\s+/gm, "")
    .replace(/[*_~]+/g, "")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sliceUnicode(text: string, maxChars: number): string {
  return [...text].slice(0, maxChars).join("");
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString("ja-JP", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function PostEditorForm({
  heading,
  postId,
  initialValues,
  requirePostIdForMedia = false,
}: PostEditorFormProps) {
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [categoryID, setCategoryID] = useState<number | null>(null);
  const [excerpt, setExcerpt] = useState("");
  const [tags, setTags] = useState<number[]>([]);
  const [markdown, setMarkdown] = useState("");

  const [categories, setCategories] = useState<TaxonomyItem[]>([]);
  const [allTags, setAllTags] = useState<TaxonomyItem[]>([]);

  // エディター UX 状態
  const [viewMode, setViewMode] = useState<EditorViewMode>("split");
  const [saving, setSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Gemini AI 記事チェック状態
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<ArticleCheckResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!initialValues) return;
    setTitle(initialValues.title);
    setCategoryID(initialValues.categoryId);
    setExcerpt(initialValues.excerpt ?? "");
    setTags(initialValues.tags);
    setMarkdown(initialValues.markdown);
    setHasUnsavedChanges(false);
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

  // 未保存の変更がある場合のブラウザ離脱防止
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const tagOptions = useMemo(
    () =>
      (allTags || []).map((tag) => ({
        value: tag.ID,
        label: tag.NAME,
      })),
    [allTags]
  );

  // 文字数・読了時間・自動フォールバック抜粋の計算
  const plainText = useMemo(
    () => stripMarkdownToPlainText(markdown),
    [markdown]
  );
  const plainCharCount = useMemo(() => [...plainText].length, [plainText]);
  const rawCharCount = useMemo(() => [...markdown].length, [markdown]);
  const lineCount = useMemo(
    () => (markdown ? markdown.split(/\r?\n/).length : 0),
    [markdown]
  );
  const readingMinutes = Math.max(
    1,
    Math.ceil(plainCharCount / CHARS_PER_MINUTE)
  );
  const titleCharCount = useMemo(() => [...title].length, [title]);
  const excerptCharCount = useMemo(() => [...excerpt].length, [excerpt]);

  const autoFallbackExcerpt = useMemo(
    () => sliceUnicode(plainText, MAX_EXCERPT_LENGTH),
    [plainText]
  );
  const previewCardExcerpt = excerpt.trim() || autoFallbackExcerpt;

  const markDirty = () => {
    setHasUnsavedChanges(true);
  };

  const showNotice = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
  };

  const savePost = useCallback(
    async (processType: "publish" | "draft") => {
      if (saving) return;

      if (postId === null || postId === undefined) {
        showNotice("error", "記事IDの取得完了までお待ちください。");
        return;
      }

      if (!title.trim()) {
        showNotice("error", "タイトルを入力してください。");
        return;
      }

      if (!categoryID) {
        showNotice("error", "カテゴリを選択してください。");
        return;
      }

      if (excerptCharCount > MAX_EXCERPT_LENGTH) {
        showNotice(
          "error",
          `抜粋文は${MAX_EXCERPT_LENGTH}文字以内で入力してください。`
        );
        return;
      }

      if (processType === "publish") {
        if (!window.confirm("記事を公開しますか？")) {
          return;
        }
      }

      setSaving(true);
      setNotice(null);

      try {
        const response = await adminApi.post<{ success?: boolean }>(
          "/api/admin/post",
          {
            process_type: processType,
            id: postId,
            title,
            main_text: String(markdown),
            excerpt,
            category: categoryID,
            tags,
          }
        );

        if (response.status === 200 && response.data?.success) {
          const savedTime = formatTime(new Date());
          setHasUnsavedChanges(false);
          setLastSavedAt(savedTime);

          if (processType === "publish") {
            alert("投稿が完了しました");
            navigate("/admin/edit-drafts");
          } else {
            // 一時保存時は画面遷移せず、そのまま執筆を継続できる
            showNotice("success", `一時保存しました（${savedTime}）`);
          }
        } else {
          showNotice(
            "error",
            processType === "publish"
              ? "公開処理に失敗しました。"
              : "一時保存に失敗しました。"
          );
        }
      } catch (error) {
        console.error("記事投稿エラー", error);
        if (axios.isAxiosError(error) && error.response?.data?.error) {
          showNotice("error", String(error.response.data.error));
        } else {
          showNotice("error", "サーバエラーが発生しました。");
        }
      } finally {
        setSaving(false);
      }
    },
    [
      saving,
      postId,
      title,
      categoryID,
      excerptCharCount,
      markdown,
      excerpt,
      tags,
      navigate,
    ]
  );

  // Ctrl+S / Cmd+S による一時保存ショートカット
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        savePost("draft");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [savePost]);

  const handleDeletePost = async () => {
    if (!postId || saving) return;

    if (!window.confirm("記事の削除を行いますか？この操作は取り消せません。")) {
      return;
    }

    setSaving(true);
    try {
      const response = await adminApi.delete<{ success?: boolean }>(
        `/api/admin/post/${String(postId)}`
      );
      if (response.status === 200 && response.data?.success) {
        setHasUnsavedChanges(false);
        alert("削除が完了しました");
        navigate("/admin/edit-drafts");
      } else {
        showNotice("error", "削除に失敗しました。");
      }
    } catch (error) {
      console.error("記事削除エラー", error);
      showNotice("error", "サーバエラーが発生しました。");
    } finally {
      setSaving(false);
    }
  };

  // カーソル位置・選択範囲への Markdown 挿入ヘルパー
  const insertAtCursor = useCallback(
    (
      prefix: string,
      suffix = "",
      placeholder = "",
      selectInserted = true
    ) => {
      const el = textareaRef.current;
      if (!el) {
        setMarkdown((prev) => `${prev}${prefix}${placeholder}${suffix}`);
        setHasUnsavedChanges(true);
        return;
      }

      const start = el.selectionStart;
      const end = el.selectionEnd;
      const selected = markdown.slice(start, end);
      const inner = selected || placeholder;
      const nextValue =
        markdown.slice(0, start) + prefix + inner + suffix + markdown.slice(end);

      setMarkdown(nextValue);
      setHasUnsavedChanges(true);

      window.requestAnimationFrame(() => {
        el.focus();
        if (selectInserted) {
          const selStart = start + prefix.length;
          const selEnd = selStart + inner.length;
          el.setSelectionRange(selStart, selEnd);
        } else {
          const cursorPos = start + prefix.length + inner.length + suffix.length;
          el.setSelectionRange(cursorPos, cursorPos);
        }
      });
    },
    [markdown]
  );

  const handleToolbarAction = (action: MarkdownAction) => {
    switch (action) {
      case "h2":
        insertAtCursor("## ", "", "見出し");
        break;
      case "h3":
        insertAtCursor("### ", "", "小見出し");
        break;
      case "bold":
        insertAtCursor("**", "**", "太字テキスト");
        break;
      case "strike":
        insertAtCursor("~~", "~~", "取り消しテキスト");
        break;
      case "quote":
        insertAtCursor("> ", "", "引用文");
        break;
      case "ul":
        insertAtCursor("- ", "", "リスト項目");
        break;
      case "ol":
        insertAtCursor("1. ", "", "リスト項目");
        break;
      case "link":
        insertAtCursor("[", "](https://)", "リンクテキスト");
        break;
      case "code":
        insertAtCursor("```\n", "\n```", "コードをここに記述");
        break;
    }
  };

  const handleInsertImage = (fileName: string) => {
    if (viewMode === "preview") {
      setViewMode("split");
    }
    insertAtCursor(`\n![](${fileName})\n`, "", "", false);
    showNotice("success", `画像「${fileName}」を本文へ挿入しました。`);
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      insertAtCursor("  ", "", "", false);
    }
  };

  const handleEditorScroll = () => {
    if (viewMode !== "split") return;
    const editorEl = textareaRef.current;
    const previewEl = previewRef.current;
    if (!editorEl || !previewEl) return;

    const maxEditorScroll = editorEl.scrollHeight - editorEl.clientHeight;
    if (maxEditorScroll <= 0) return;

    const ratio = editorEl.scrollTop / maxEditorScroll;
    const maxPreviewScroll = previewEl.scrollHeight - previewEl.clientHeight;
    previewEl.scrollTop = ratio * maxPreviewScroll;
  };

  const handleGenerateExcerpt = () => {
    if (!autoFallbackExcerpt) {
      showNotice("error", "本文を入力してから自動生成してください。");
      return;
    }
    setExcerpt(autoFallbackExcerpt);
    markDirty();
  };

  const handleRunAiCheck = async () => {
    if (aiLoading) return;

    if (!title.trim() && !markdown.trim()) {
      showNotice(
        "error",
        "AIチェックを実行するにはタイトルまたは本文を入力してください。"
      );
      return;
    }

    const selectedCategoryName = categories.find(
      (cat) => cat.ID === categoryID
    )?.NAME;

    setAiPanelOpen(true);
    setAiLoading(true);
    setAiError(null);
    setNotice(null);

    try {
      const response = await adminApi.post<ArticleCheckResult>(
        "/api/check-article",
        {
          title,
          content: markdown,
          categoryName: selectedCategoryName,
        }
      );
      setAiResult(response.data);
    } catch (error) {
      console.error("AI記事チェックエラー", error);
      if (axios.isAxiosError(error) && error.response?.data?.message) {
        setAiError(String(error.response.data.message));
      } else {
        setAiError(
          "AIチェックの実行に失敗しました。時間をおいて再度お試しください。"
        );
      }
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyAiExcerpt = (suggestedText: string) => {
    setExcerpt(sliceUnicode(suggestedText, MAX_EXCERPT_LENGTH));
    markDirty();
    showNotice("success", "AI が提案した抜粋文を抜粋欄へ反映しました。");
  };

  const normalizedPostId =
    postId !== null && postId !== undefined ? String(postId) : undefined;
  const canRenderMedia = !requirePostIdForMedia || normalizedPostId !== undefined;

  return (
    <div className="editpost-container">
      {/* 上部スティッキーアクションバー */}
      <header className="editor-sticky-bar">
        <div className="editor-sticky-left">
          <h1>{heading}</h1>
          <span
            className={`editor-save-badge ${
              saving
                ? "badge-saving"
                : hasUnsavedChanges
                  ? "badge-unsaved"
                  : lastSavedAt
                    ? "badge-saved"
                    : "badge-idle"
            }`}
          >
            {saving
              ? "保存中..."
              : hasUnsavedChanges
                ? "● 未保存の変更あり"
                : lastSavedAt
                  ? `✓ 一時保存済み (${lastSavedAt})`
                  : "編集準備完了"}
          </span>
        </div>

        <div className="editor-sticky-actions">
          <button
            type="button"
            className="editor-action-btn btn-ai-check"
            onClick={handleRunAiCheck}
            disabled={aiLoading || saving}
            title="Gemini API で SEO・AdSense・抜粋文をチェック"
          >
            {aiLoading ? "AI診断中..." : "✨ AIチェック"}
          </button>
          <button
            type="button"
            className="editor-action-btn btn-save"
            onClick={() => savePost("draft")}
            disabled={saving}
            title="一時保存 (Ctrl+S)"
          >
            一時保存
          </button>
          <button
            type="button"
            className="editor-action-btn btn-publish"
            onClick={() => savePost("publish")}
            disabled={saving}
          >
            公開する
          </button>
          <button
            type="button"
            className="editor-action-btn btn-delete"
            onClick={handleDeletePost}
            disabled={saving || !normalizedPostId}
          >
            削除
          </button>
        </div>
      </header>

      {notice && (
        <div
          className={`editor-notice ${
            notice.type === "success" ? "notice-success" : "notice-error"
          }`}
          role="status"
        >
          <span>{notice.text}</span>
          <button
            type="button"
            className="editor-notice-close"
            onClick={() => setNotice(null)}
            aria-label="通知を閉じる"
          >
            ×
          </button>
        </div>
      )}

      {aiPanelOpen && (
        <ArticleCheckPanel
          loading={aiLoading}
          result={aiResult}
          error={aiError}
          appliedExcerpt={excerpt}
          onApplyExcerpt={handleApplyAiExcerpt}
          onRecheck={handleRunAiCheck}
          onClose={() => setAiPanelOpen(false)}
        />
      )}

      <form
        className="editpost-form"
        onSubmit={(e) => {
          e.preventDefault();
        }}
      >
        {/* 基本情報パネル */}
        <section className="editor-meta-card">
          <div className="editor-meta-grid">
            {/* タイトル */}
            <div className="form-group editor-meta-full">
              <div className="form-label-row">
                <label htmlFor="title">タイトル</label>
                <span className="field-counter">
                  {titleCharCount} 文字（SEO目安: 32文字前後）
                </span>
              </div>
              <input
                id="title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  markDirty();
                }}
                placeholder="記事のタイトルを入力"
              />
            </div>

            {/* カテゴリ */}
            <div className="form-group">
              <label htmlFor="category">カテゴリ</label>
              <select
                id="category"
                value={categoryID ?? ""}
                onChange={(e) => {
                  setCategoryID(e.target.value ? Number(e.target.value) : null);
                  markDirty();
                }}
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
            <div className="form-group">
              <label htmlFor="tags">タグ</label>
              <Select
                inputId="tags"
                isMulti
                options={tagOptions}
                value={tagOptions.filter((option) =>
                  tags?.includes(option.value)
                )}
                onChange={(selectedOptions) => {
                  const selectedIds =
                    selectedOptions?.map((option) => option.value) || [];
                  setTags(selectedIds);
                  markDirty();
                }}
                className="tag-select"
                classNamePrefix="react-select"
                placeholder="タグを選択..."
              />
            </div>

            {/* カード表示用抜粋文 */}
            <div className="form-group editor-meta-full">
              <div className="form-label-row">
                <label htmlFor="excerpt">カード表示用抜粋（任意）</label>
                <div className="excerpt-tools">
                  <button
                    type="button"
                    className="excerpt-helper-btn"
                    onClick={handleGenerateExcerpt}
                  >
                    本文先頭から生成
                  </button>
                  {excerpt.length > 0 && (
                    <button
                      type="button"
                      className="excerpt-helper-btn btn-clear"
                      onClick={() => {
                        setExcerpt("");
                        markDirty();
                      }}
                    >
                      クリア（自動に戻す）
                    </button>
                  )}
                  <span
                    className={`field-counter ${
                      excerptCharCount > MAX_EXCERPT_LENGTH ? "over-limit" : ""
                    }`}
                  >
                    {excerptCharCount} / {MAX_EXCERPT_LENGTH} 文字
                  </span>
                </div>
              </div>

              <textarea
                id="excerpt"
                rows={3}
                maxLength={MAX_EXCERPT_LENGTH}
                value={excerpt}
                onChange={(e) => {
                  setExcerpt(e.target.value);
                  markDirty();
                }}
                placeholder="空欄の場合は本文の先頭から自動で表示されます（最大120文字）"
              />

              {/* カード表示ライブプレビュー */}
              <div className="excerpt-card-preview">
                <div className="excerpt-preview-header">
                  <span className="excerpt-preview-label">
                    カード表示プレビュー
                  </span>
                  <span className="excerpt-preview-mode">
                    {excerpt.trim()
                      ? "カスタム抜粋を使用中"
                      : "自動フォールバック（本文先頭）"}
                  </span>
                </div>
                <p className="excerpt-preview-text">
                  {previewCardExcerpt ||
                    "本文または抜粋を入力すると、記事カードでの表示イメージがここに表示されます。"}
                </p>
                <span className="excerpt-preview-more">続きを読む →</span>
              </div>
            </div>
          </div>
        </section>

        {/* Markdown エディター＆プレビュー */}
        <section className="editor-workspace">
          <MarkdownToolbar
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            onAction={handleToolbarAction}
          />

          <div className={`markdown-area mode-${viewMode}`}>
            {viewMode !== "preview" && (
              <div className="markdown-input">
                <label htmlFor="markdown" className="sr-only">
                  本文 (Markdown)
                </label>
                <textarea
                  ref={textareaRef}
                  id="markdown"
                  value={markdown}
                  onChange={(e) => {
                    setMarkdown(e.target.value);
                    markDirty();
                  }}
                  onKeyDown={handleTextareaKeyDown}
                  onScroll={handleEditorScroll}
                  placeholder="Markdown本文を入力してください（Tabでインデント、Ctrl+Sで一時保存）"
                />
              </div>
            )}

            {viewMode !== "edit" && (
              <div className="markdown-preview">
                <div
                  ref={previewRef}
                  className="preview-content markdown-body"
                >
                  {canRenderMedia && (
                    <MarkdownRenderer
                      content={markdown}
                      postId={normalizedPostId}
                      emptyFallback="ここにプレビューが表示されます"
                    />
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="editor-stats-bar">
            <span>本文: 約 {plainCharCount.toLocaleString()} 文字</span>
            <span>Markdown含む: {rawCharCount.toLocaleString()} 文字</span>
            <span>{lineCount.toLocaleString()} 行</span>
            <span>読了目安: 約 {readingMinutes} 分</span>
          </div>
        </section>

        {/* メディア管理セクション */}
        <section className="editor-media-card">
          {canRenderMedia && (
            <div className="form-group">
              <label htmlFor="thumbnail">サムネイル</label>
              <PostCoverImage postId={normalizedPostId} />
            </div>
          )}

          {canRenderMedia && (
            <div className="form-group">
              <label htmlFor="imgs">
                挿入画像（アップロード後「本文へ挿入」でカーソル位置に追加できます）
              </label>
              <PostImageGallery
                postId={normalizedPostId}
                onInsertImage={handleInsertImage}
              />
            </div>
          )}
        </section>
      </form>
    </div>
  );
}

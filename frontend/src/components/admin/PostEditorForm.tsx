import ArticleCheckPanel from "@/components/admin/ArticleCheckPanel";
import { PostImageGallery } from "@/components/admin/Images";
import MarkdownToolbar, {
  type EditorViewMode,
  type MarkdownAction,
} from "@/components/admin/MarkdownToolbar";
import PreviewSharePanel from "@/components/admin/PreviewSharePanel";
import { PostCoverImage } from "@/components/admin/Thumbnail";
import MarkdownRenderer from "@/components/common/MarkdownRenderer";
import { adminApi } from "@/lib/apiClient";
import "@/styles/admin/EditPost.css";
import "@/styles/common/MarkdownBody.css";
import type { TaxonomyItem } from "@/types/admin";
import type { ArticleCheckResult } from "@/types/articleCheck";
import {
  clearEditorAutosave,
  formatAutosaveDateTime,
  formatAutosaveTime,
  getAutosaveStorageKey,
  hasMeaningfulEditorContent,
  isSameEditorContent,
  loadEditorAutosave,
  NEW_POST_AUTOSAVE_KEY,
  saveEditorAutosave,
  type EditorAutosavePayload,
  type EditorContentSnapshot,
} from "@/utils/editorAutosave";
import {
  dateToJstInputValue,
  formatJstDisplay,
  getDefaultScheduleInputJst,
  jstIsoToInputValue,
} from "@/utils/jstDateTime";
import axios from "axios";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Select from "react-select";

const MAX_EXCERPT_LENGTH = 120;
const CHARS_PER_MINUTE = 500;
const LOCAL_AUTOSAVE_DEBOUNCE_MS = 2000;
const SERVER_AUTOSAVE_INTERVAL_MS = 30000;

export type PostFormInitialValues = {
  title: string;
  categoryId: number | null;
  excerpt?: string;
  tags: number[];
  markdown: string;
};

type PostEditorFormProps = {
  heading: string;
  mode?: "create" | "edit";
  postStatus?: string;
  scheduledAt?: string | null;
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
  mode = "edit",
  postStatus,
  scheduledAt,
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

  // 予約投稿状態（JST 統一）
  const [currentStatus, setCurrentStatus] = useState<string>(
    postStatus ?? "draft"
  );
  const [savedScheduledAt, setSavedScheduledAt] = useState<string | null>(
    scheduledAt ?? null
  );
  const [scheduledAtInput, setScheduledAtInput] = useState<string>(() =>
    scheduledAt ? jstIsoToInputValue(scheduledAt) : getDefaultScheduleInputJst()
  );
  const [cancelingSchedule, setCancelingSchedule] = useState(false);

  const [categories, setCategories] = useState<TaxonomyItem[]>([]);
  const [allTags, setAllTags] = useState<TaxonomyItem[]>([]);

  // エディター UX・自動一時保存状態
  const [viewMode, setViewMode] = useState<EditorViewMode>("split");
  const [saving, setSaving] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [hasSavedToServer, setHasSavedToServer] = useState(mode === "edit");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [lastSaveSource, setLastSaveSource] = useState<"manual" | "auto" | null>(
    null
  );
  const [localSavedAt, setLocalSavedAt] = useState<string | null>(null);
  const [serverAutosaveError, setServerAutosaveError] = useState(false);
  const [pendingRestore, setPendingRestore] =
    useState<EditorAutosavePayload | null>(null);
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
  const editRevisionRef = useRef(0);
  const savingRef = useRef(false);
  const autoSavingRef = useRef(false);

  const autosaveKey = getAutosaveStorageKey(mode, postId, hasSavedToServer);
  // 公開済み記事・予約投稿記事はサーバー自動上書きしない（予約状態の誤解除を防止）
  const isServerAutosaveEnabled =
    (mode === "create" && currentStatus === "draft") ||
    currentStatus === "draft";

  useEffect(() => {
    if (postStatus) {
      setCurrentStatus(postStatus);
    }
  }, [postStatus]);

  useEffect(() => {
    setSavedScheduledAt(scheduledAt ?? null);
    if (scheduledAt) {
      setScheduledAtInput(jstIsoToInputValue(scheduledAt));
    }
  }, [scheduledAt]);

  // 新規作成画面の初回マウント時に未保存バックアップを確認
  useEffect(() => {
    if (mode !== "create") return;
    const saved = loadEditorAutosave(NEW_POST_AUTOSAVE_KEY);
    if (saved && hasMeaningfulEditorContent(saved)) {
      setPendingRestore(saved);
    }
  }, [mode]);

  useEffect(() => {
    if (!initialValues) return;
    const initialSnapshot: EditorContentSnapshot = {
      title: initialValues.title,
      categoryId: initialValues.categoryId,
      excerpt: initialValues.excerpt ?? "",
      tags: initialValues.tags,
      markdown: initialValues.markdown,
    };
    setTitle(initialSnapshot.title);
    setCategoryID(initialSnapshot.categoryId);
    setExcerpt(initialSnapshot.excerpt);
    setTags(initialSnapshot.tags);
    setMarkdown(initialSnapshot.markdown);
    setHasUnsavedChanges(false);
    setLocalSavedAt(null);
    setServerAutosaveError(false);

    // 既存記事編集時: サーバー内容より異なるローカル退避データがあれば復元バナーを表示
    const editKey = getAutosaveStorageKey("edit", postId, true);
    const saved = loadEditorAutosave(editKey);
    if (saved) {
      if (
        !hasMeaningfulEditorContent(saved) ||
        isSameEditorContent(saved, initialSnapshot)
      ) {
        clearEditorAutosave(editKey);
        setPendingRestore(null);
      } else {
        setPendingRestore(saved);
      }
    }
  }, [initialValues, postId]);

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

  const latestStateRef = useRef({
    snapshot: {
      title,
      categoryId: categoryID,
      excerpt,
      tags,
      markdown,
    } as EditorContentSnapshot,
    hasUnsavedChanges,
    hasSavedToServer,
    autosaveKey,
    pendingRestore,
    postId,
    mode,
    isServerAutosaveEnabled,
    excerptCharCount,
  });

  latestStateRef.current = {
    snapshot: {
      title,
      categoryId: categoryID,
      excerpt,
      tags,
      markdown,
    },
    hasUnsavedChanges,
    hasSavedToServer,
    autosaveKey,
    pendingRestore,
    postId,
    mode,
    isServerAutosaveEnabled,
    excerptCharCount,
  };

  const markDirty = useCallback(() => {
    editRevisionRef.current += 1;
    setHasUnsavedChanges(true);
    setServerAutosaveError(false);
  }, []);

  // ローカル自動退避（入力停止から2秒後に localStorage へ保存）
  useEffect(() => {
    if (!hasUnsavedChanges || pendingRestore) return;
    const snapshot: EditorContentSnapshot = {
      title,
      categoryId: categoryID,
      excerpt,
      tags,
      markdown,
    };
    if (!hasMeaningfulEditorContent(snapshot)) return;

    const timer = window.setTimeout(() => {
      const saved = saveEditorAutosave(autosaveKey, snapshot);
      if (saved) {
        setLocalSavedAt(formatAutosaveTime(saved.savedAt));
      }
    }, LOCAL_AUTOSAVE_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [
    hasUnsavedChanges,
    pendingRestore,
    autosaveKey,
    title,
    categoryID,
    excerpt,
    tags,
    markdown,
  ]);

  // タブ非表示・画面離脱直前にローカル退避を即時フラッシュ（クラッシュ・再起動対策）
  useEffect(() => {
    const flushLocalBackup = () => {
      const state = latestStateRef.current;
      if (!state.hasUnsavedChanges || state.pendingRestore) return;
      if (!hasMeaningfulEditorContent(state.snapshot)) return;
      saveEditorAutosave(state.autosaveKey, state.snapshot);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushLocalBackup();
      }
    };

    window.addEventListener("pagehide", flushLocalBackup);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", flushLocalBackup);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  // サーバー定期自動下書き保存（新規作成・下書き記事のみ、変更がある時に30秒ごと）
  useEffect(() => {
    const interval = window.setInterval(async () => {
      const state = latestStateRef.current;
      if (!state.isServerAutosaveEnabled) return;
      if (!state.hasUnsavedChanges || state.pendingRestore) return;
      if (savingRef.current || autoSavingRef.current) return;
      if (state.postId === null || state.postId === undefined) return;
      if (!state.snapshot.title.trim() || !state.snapshot.categoryId) return;
      if (state.excerptCharCount > MAX_EXCERPT_LENGTH) return;

      const targetRevision = editRevisionRef.current;
      const targetPostId = state.postId;
      const targetMode = state.mode;
      const snapshotToSave = { ...state.snapshot };

      autoSavingRef.current = true;
      setAutoSaving(true);

      try {
        const response = await adminApi.post<{ success?: boolean }>(
          "/api/admin/post",
          {
            process_type: "draft",
            id: targetPostId,
            title: snapshotToSave.title,
            main_text: String(snapshotToSave.markdown),
            excerpt: snapshotToSave.excerpt,
            category: snapshotToSave.categoryId,
            tags: snapshotToSave.tags,
          }
        );

        if (response.status === 200 && response.data?.success) {
          const savedTime = formatTime(new Date());
          setLastSavedAt(savedTime);
          setLastSaveSource("auto");
          setServerAutosaveError(false);

          const postKey = getAutosaveStorageKey(targetMode, targetPostId, true);
          if (targetMode === "create") {
            clearEditorAutosave(NEW_POST_AUTOSAVE_KEY);
            setHasSavedToServer(true);
          }

          if (editRevisionRef.current === targetRevision) {
            setHasUnsavedChanges(false);
            clearEditorAutosave(postKey);
            setLocalSavedAt(null);
          } else {
            // 通信中に入力が進んだ場合は最新内容を新キーに退避して未保存状態を維持
            const saved = saveEditorAutosave(
              postKey,
              latestStateRef.current.snapshot
            );
            if (saved) {
              setLocalSavedAt(formatAutosaveTime(saved.savedAt));
            }
          }
        } else {
          setServerAutosaveError(true);
        }
      } catch (error) {
        console.error("自動下書き保存エラー", error);
        setServerAutosaveError(true);
      } finally {
        autoSavingRef.current = false;
        setAutoSaving(false);
      }
    }, SERVER_AUTOSAVE_INTERVAL_MS);

    return () => window.clearInterval(interval);
  }, []);

  const showNotice = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
  };

  const handleRestoreBackup = () => {
    if (!pendingRestore) return;
    setTitle(pendingRestore.title);
    setCategoryID(pendingRestore.categoryId);
    setExcerpt(pendingRestore.excerpt);
    setTags(pendingRestore.tags);
    setMarkdown(pendingRestore.markdown);
    setPendingRestore(null);
    editRevisionRef.current += 1;
    setHasUnsavedChanges(true);
    setLocalSavedAt(formatAutosaveTime(pendingRestore.savedAt));
    showNotice("success", "自動保存されていた編集内容を復元しました。");
  };

  const handleDiscardBackup = () => {
    clearEditorAutosave(autosaveKey);
    if (mode === "create") {
      clearEditorAutosave(NEW_POST_AUTOSAVE_KEY);
    }
    setPendingRestore(null);
    setLocalSavedAt(null);
  };

  const savePost = useCallback(
    async (processType: "publish" | "draft" | "schedule") => {
      if (savingRef.current || autoSavingRef.current) return;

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

      if (processType === "schedule") {
        if (!scheduledAtInput.trim()) {
          showNotice("error", "公開予定日時（JST）を入力してください。");
          return;
        }
        const nowJstInput = dateToJstInputValue(new Date());
        if (scheduledAtInput <= nowJstInput) {
          showNotice(
            "error",
            "公開予定日時は現在時刻（JST）より未来の日時を指定してください。"
          );
          return;
        }
      }

      if (
        processType === "draft" &&
        currentStatus === "scheduled" &&
        !window.confirm(
          "一時保存（下書き保存）すると予約投稿が解除され、通常の下書きに戻ります。続けますか？（予約を維持したまま更新する場合は「予約内容を更新」を使用してください）"
        )
      ) {
        return;
      }

      if (processType === "publish") {
        if (!window.confirm("記事を公開しますか？")) {
          return;
        }
      }

      const targetRevision = editRevisionRef.current;
      savingRef.current = true;
      setSaving(true);
      setNotice(null);

      try {
        const response = await adminApi.post<{
          success?: boolean;
          status?: string;
          scheduled_at?: string | null;
        }>("/api/admin/post", {
          process_type: processType,
          id: postId,
          title,
          main_text: String(markdown),
          excerpt,
          category: categoryID,
          tags,
          ...(processType === "schedule"
            ? { scheduled_at: scheduledAtInput }
            : {}),
        });

        if (response.status === 200 && response.data?.success) {
          const savedTime = formatTime(new Date());
          setLastSavedAt(savedTime);
          setLastSaveSource("manual");
          setServerAutosaveError(false);

          const nextStatus =
            response.data.status ??
            (processType === "publish"
              ? "released"
              : processType === "schedule"
                ? "scheduled"
                : "draft");
          const nextScheduledAt = response.data.scheduled_at ?? null;
          setCurrentStatus(nextStatus);
          setSavedScheduledAt(nextScheduledAt);
          if (nextScheduledAt) {
            setScheduledAtInput(jstIsoToInputValue(nextScheduledAt));
          }

          const postKey = getAutosaveStorageKey(mode, postId, true);
          if (mode === "create") {
            clearEditorAutosave(NEW_POST_AUTOSAVE_KEY);
            setHasSavedToServer(true);
          }

          if (
            processType === "publish" ||
            editRevisionRef.current === targetRevision
          ) {
            setHasUnsavedChanges(false);
            clearEditorAutosave(postKey);
            setLocalSavedAt(null);
            setPendingRestore(null);
          }

          if (processType === "publish") {
            alert("投稿が完了しました");
            navigate("/admin/edit-drafts");
          } else if (processType === "schedule") {
            showNotice(
              "success",
              `予約投稿を設定しました（公開予定: ${formatJstDisplay(nextScheduledAt)}）`
            );
          } else {
            // 一時保存時は画面遷移せず、そのまま執筆を継続できる
            showNotice("success", `一時保存しました（${savedTime}）`);
          }
        } else {
          showNotice(
            "error",
            processType === "publish"
              ? "公開処理に失敗しました。"
              : processType === "schedule"
                ? "予約投稿の設定に失敗しました。"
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
        savingRef.current = false;
        setSaving(false);
      }
    },
    [
      mode,
      postId,
      title,
      categoryID,
      excerptCharCount,
      markdown,
      excerpt,
      tags,
      scheduledAtInput,
      currentStatus,
      navigate,
    ]
  );

  const handleCancelSchedule = async () => {
    if (!postId || cancelingSchedule || savingRef.current) return;
    if (
      !window.confirm(
        "予約投稿を取り消して通常の下書きに戻しますか？"
      )
    ) {
      return;
    }

    setCancelingSchedule(true);
    setNotice(null);
    try {
      const res = await adminApi.post<{
        success?: boolean;
        status?: string;
        scheduled_at?: string | null;
      }>(`/api/admin/post/${String(postId)}/cancel-schedule`);

      if (res.status === 200 && res.data?.success) {
        setCurrentStatus("draft");
        setSavedScheduledAt(null);
        showNotice("success", "予約投稿を取り消し、通常の下書きに戻しました。");
      }
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.data?.error) {
        showNotice("error", String(error.response.data.error));
      } else {
        showNotice("error", "予約の取消に失敗しました。");
      }
    } finally {
      setCancelingSchedule(false);
    }
  };

  // Ctrl+S / Cmd+S による一時保存ショートカット（予約中記事は予約内容を維持して保存）
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        savePost(currentStatus === "scheduled" ? "schedule" : "draft");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [savePost, currentStatus]);

  const handleDeletePost = async () => {
    if (!postId || savingRef.current || autoSavingRef.current) return;

    if (!window.confirm("記事の削除を行いますか？この操作は取り消せません。")) {
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const response = await adminApi.delete<{ success?: boolean }>(
        `/api/admin/post/${String(postId)}`
      );
      if (response.status === 200 && response.data?.success) {
        setHasUnsavedChanges(false);
        clearEditorAutosave(autosaveKey);
        if (mode === "create") {
          clearEditorAutosave(NEW_POST_AUTOSAVE_KEY);
        }
        alert("削除が完了しました");
        navigate("/admin/edit-drafts");
      } else {
        showNotice("error", "削除に失敗しました。");
      }
    } catch (error) {
      console.error("記事削除エラー", error);
      showNotice("error", "サーバエラーが発生しました。");
    } finally {
      savingRef.current = false;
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
        markDirty();
        return;
      }

      const start = el.selectionStart;
      const end = el.selectionEnd;
      const selected = markdown.slice(start, end);
      const inner = selected || placeholder;
      const nextValue =
        markdown.slice(0, start) + prefix + inner + suffix + markdown.slice(end);

      setMarkdown(nextValue);
      markDirty();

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
    [markdown, markDirty]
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

  const statusBadge = (() => {
    if (saving) {
      return { className: "badge-saving", text: "保存中..." };
    }
    if (autoSaving) {
      return { className: "badge-saving", text: "自動保存中..." };
    }
    if (hasUnsavedChanges) {
      if (serverAutosaveError && localSavedAt) {
        return {
          className: "badge-unsaved",
          text: `⚠ 端末に退避済み (${localSavedAt})・サーバー同期待機中`,
        };
      }
      if (localSavedAt) {
        return {
          className: "badge-local",
          text:
            !isServerAutosaveEnabled
              ? `💾 端末に一時退避済み (${localSavedAt})・${currentStatus === "scheduled" ? "予約記事" : "公開記事"}は手動反映`
              : `💾 端末に一時退避済み (${localSavedAt})`,
        };
      }
      return { className: "badge-unsaved", text: "● 未保存の変更あり" };
    }
    if (lastSavedAt) {
      return {
        className: "badge-saved",
        text:
          lastSaveSource === "auto"
            ? `✓ 自動保存済み (${lastSavedAt})`
            : `✓ 一時保存済み (${lastSavedAt})`,
      };
    }
    return { className: "badge-idle", text: "編集準備完了" };
  })();

  return (
    <div className="editpost-container">
      {/* 上部スティッキーアクションバー */}
      <header className="editor-sticky-bar">
        <div className="editor-sticky-left">
          <h1>{heading}</h1>
          {currentStatus === "scheduled" && savedScheduledAt && (
            <span className="editor-save-badge badge-scheduled">
              🗓 予約中: {formatJstDisplay(savedScheduledAt)}
            </span>
          )}
          <span className={`editor-save-badge ${statusBadge.className}`}>
            {statusBadge.text}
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
            disabled={saving || autoSaving}
            title="一時保存 (Ctrl+S)"
          >
            一時保存
          </button>
          <button
            type="button"
            className="editor-action-btn btn-publish"
            onClick={() => savePost("publish")}
            disabled={saving || autoSaving}
          >
            公開する
          </button>
          <button
            type="button"
            className="editor-action-btn btn-delete"
            onClick={handleDeletePost}
            disabled={saving || autoSaving || !normalizedPostId}
          >
            削除
          </button>
        </div>
      </header>

      {pendingRestore && (
        <div className="editor-restore-banner" role="alert">
          <div className="editor-restore-info">
            <strong>
              💾 前回の自動一時保存データが見つかりました（
              {formatAutosaveDateTime(pendingRestore.savedAt)} 退避）
            </strong>
            <span className="editor-restore-meta">
              タイトル: {pendingRestore.title.trim() || "（未入力）"} ／ 本文:{" "}
              {[...pendingRestore.markdown].length.toLocaleString()} 文字
              （復元または破棄するまでこのバックアップを保持します）
            </span>
          </div>
          <div className="editor-restore-actions">
            <button
              type="button"
              className="editor-restore-btn btn-restore-apply"
              onClick={handleRestoreBackup}
            >
              内容を復元する
            </button>
            <button
              type="button"
              className="editor-restore-btn btn-restore-discard"
              onClick={handleDiscardBackup}
            >
              破棄する
            </button>
          </div>
        </div>
      )}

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

        {/* 予約投稿設定パネル（下書き・予約中のみ） */}
        {currentStatus !== "released" && (
          <section className="editor-workflow-card">
            <div className="editor-workflow-header">
              <h2>🗓 予約投稿設定（JST / 日本時間）</h2>
              {currentStatus === "scheduled" && savedScheduledAt ? (
                <span className="workflow-status-pill pill-scheduled">
                  予約中: {formatJstDisplay(savedScheduledAt)}
                </span>
              ) : (
                <span className="editor-workflow-note">
                  指定した JST 日時を過ぎると自動で公開されます
                </span>
              )}
            </div>

            <div className="schedule-control-row">
              <label htmlFor="scheduled-at-input" className="schedule-label">
                公開予定日時（JST）:
              </label>
              <input
                id="scheduled-at-input"
                type="datetime-local"
                value={scheduledAtInput}
                onChange={(e) => setScheduledAtInput(e.target.value)}
                className="schedule-datetime-input"
              />
              <button
                type="button"
                className="editor-workflow-btn btn-workflow-primary"
                onClick={() => savePost("schedule")}
                disabled={saving || autoSaving || cancelingSchedule}
              >
                {currentStatus === "scheduled"
                  ? "予約日時・内容を更新"
                  : "この日時で予約投稿"}
              </button>
              {currentStatus === "scheduled" && (
                <button
                  type="button"
                  className="editor-workflow-btn btn-workflow-danger"
                  onClick={handleCancelSchedule}
                  disabled={saving || autoSaving || cancelingSchedule}
                >
                  {cancelingSchedule
                    ? "取消中..."
                    : "予約を取り消して下書きに戻す"}
                </button>
              )}
            </div>
            <p className="editor-workflow-hint">
              ※過去の日時は指定できません。予約中の記事は公開一覧・検索・sitemap 等には一切表示されません。
            </p>
          </section>
        )}

        {/* 下書きプレビュー共有リンクパネル */}
        <PreviewSharePanel
          postId={normalizedPostId}
          postStatus={currentStatus}
          hasSavedToServer={hasSavedToServer}
        />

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

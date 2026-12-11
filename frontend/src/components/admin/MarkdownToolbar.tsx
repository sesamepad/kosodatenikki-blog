export type EditorViewMode = "split" | "edit" | "preview";

export type MarkdownAction =
  | "h2"
  | "h3"
  | "bold"
  | "strike"
  | "quote"
  | "ul"
  | "ol"
  | "link"
  | "code";

type MarkdownToolbarProps = {
  viewMode: EditorViewMode;
  onChangeViewMode: (mode: EditorViewMode) => void;
  onAction: (action: MarkdownAction) => void;
};

const FORMAT_BUTTONS: Array<{
  action: MarkdownAction;
  label: string;
  title: string;
}> = [
  { action: "h2", label: "H2", title: "見出し2 (## )" },
  { action: "h3", label: "H3", title: "見出し3 (### )" },
  { action: "bold", label: "B", title: "太字 (**テキスト**)" },
  { action: "strike", label: "S", title: "取り消し線 (~~テキスト~~)" },
  { action: "quote", label: "引用", title: "引用 (> )" },
  { action: "ul", label: "・リスト", title: "箇条書き (- )" },
  { action: "ol", label: "1.リスト", title: "番号付きリスト (1. )" },
  { action: "link", label: "リンク", title: "リンク ([表示名](URL))" },
  { action: "code", label: "コード", title: "コードブロック" },
];

export default function MarkdownToolbar({
  viewMode,
  onChangeViewMode,
  onAction,
}: MarkdownToolbarProps) {
  return (
    <div className="editor-toolbar">
      <div className="editor-toolbar-group" role="toolbar" aria-label="Markdown書式">
        {FORMAT_BUTTONS.map(({ action, label, title }) => (
          <button
            key={action}
            type="button"
            className="editor-toolbar-btn"
            title={title}
            onClick={() => onAction(action)}
            disabled={viewMode === "preview"}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="editor-view-tabs" role="tablist" aria-label="表示モード">
        {(
          [
            { mode: "split", label: "分割" },
            { mode: "edit", label: "編集" },
            { mode: "preview", label: "プレビュー" },
          ] as const
        ).map(({ mode, label }) => (
          <button
            key={mode}
            type="button"
            role="tab"
            aria-selected={viewMode === mode}
            className={`editor-view-tab ${viewMode === mode ? "active" : ""}`}
            onClick={() => onChangeViewMode(mode)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

import PostEditorForm, {
  type PostFormInitialValues,
} from "@/components/admin/PostEditorForm";
import { adminApi } from "@/lib/apiClient";
import type { EditPostResponse } from "@/types/admin";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";

export default function EditPost() {
  const { id } = useParams<{ id: string | undefined }>();
  const [initialValues, setInitialValues] = useState<
    PostFormInitialValues | undefined
  >(undefined);
  const [postStatus, setPostStatus] = useState<string | undefined>(undefined);
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;

    // 投稿情報取得（下書き編集や既存記事の編集用）
    const fetchPost = async () => {
      try {
        const res = await adminApi.get<EditPostResponse>(
          `/api/admin/post/${String(id)}/edit`
        );
        const post = res.data;
        setPostStatus(post.status ?? "draft");
        setScheduledAt(post.scheduled_at ?? null);
        setInitialValues({
          title: post.title,
          categoryId: post.category_id,
          excerpt: post.excerpt ?? "",
          tags: post.tag_ids,
          markdown: post.markdown,
        });
      } catch (error) {
        console.error("投稿読み込みエラー", error);
      }
    };
    fetchPost();
  }, [id]);

  return (
    <PostEditorForm
      heading="記事編集"
      mode="edit"
      postStatus={postStatus}
      scheduledAt={scheduledAt}
      postId={id ?? null}
      initialValues={initialValues}
    />
  );
}

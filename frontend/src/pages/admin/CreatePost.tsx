import PostEditorForm from "@/components/admin/PostEditorForm";
import { adminApi } from "@/lib/apiClient";
import { useEffect, useState } from "react";

export default function CreatePost() {
  const [id, setId] = useState<number | null>(null);

  useEffect(() => {
    // 初回のみIDを確定させるためにAPIを投げる
    const getId = async () => {
      try {
        const response = await adminApi.get<{ id: number }>(
          "/api/admin/create-post"
        );
        setId(response.data.id);
      } catch (error) {
        console.error("ID取得エラー", error);
      }
    };
    getId();
  }, []);

  return (
    <PostEditorForm
      heading="新規作成"
      mode="create"
      postId={id}
      requirePostIdForMedia={true}
    />
  );
}

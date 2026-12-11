import { adminApi, API_BASE_URL } from "@/lib/apiClient";
import "@/styles/admin/Images.css";
import type { ChangeEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

type Props = {
  postId: string | undefined;
  onInsertImage?: (fileName: string) => void;
};

type ImageItem = {
  name: string;
  url: string;
};

export const PostImageGallery = ({ postId, onInsertImage }: Props) => {
  const [images, setImages] = useState<ImageItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 画像一覧取得処理
  const fetchImages = useCallback(async () => {
    if (!localStorage.getItem("admin_token")) return;
    try {
      const res = await adminApi.get<ImageItem[]>("/api/admin/images", {
        params: { postId },
      });
      const imageList = Array.isArray(res.data) ? res.data : [];
      setImages(imageList);
    } catch (error) {
      console.error("画像一覧取得エラー", error);
      setImages([]);
    }
  }, [postId]);

  // 画像一覧取得
  useEffect(() => {
    fetchImages();
  }, [fetchImages]);

  // 画像追加
  const handleAddImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("image", file);
    formData.append("postId", String(postId));

    if (!localStorage.getItem("admin_token")) return;

    try {
      await adminApi.post("/api/admin/images", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      });

      // 一覧を再取得
      await fetchImages();
    } catch (error) {
      console.error("画像アップロードエラー", error);
    }

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // 画像削除
  const handleRemoveImage = async (name: string) => {
    if (!localStorage.getItem("admin_token")) return;

    try {
      await adminApi.delete("/api/admin/images", {
        params: { postId, name },
      });

      // 一覧を再取得
      await fetchImages();
    } catch (error) {
      console.error("画像削除エラー", error);
    }
  };

  return (
    <div className="images-group">
      {Array.isArray(images) &&
        images.map((img, idx) => (
          <div key={idx} className="images">
            <img
              src={`${API_BASE_URL}/${img.url}?${Date.now()}`}
              alt={img.name}
              className="image-thumbnail"
            />
            <p className="image-name">{img.name}</p>
            {onInsertImage && (
              <button
                type="button"
                className="image-insert-button"
                onClick={(e) => {
                  e.preventDefault();
                  onInsertImage(img.name);
                }}
              >
                本文へ挿入
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                handleRemoveImage(img.name);
              }}
              className="image-delete-button"
              title="削除"
            >
              ×
            </button>
          </div>
        ))}

      {/* +1 画像追加パネル */}
      <div
        onClick={() => fileInputRef.current?.click()}
        className="image-add-button"
      >
        ＋
        <input
          type="file"
          accept="image/*"
          ref={fileInputRef}
          onChange={handleAddImage}
          style={{ display: "none" }}
        />
      </div>
    </div>
  );
};

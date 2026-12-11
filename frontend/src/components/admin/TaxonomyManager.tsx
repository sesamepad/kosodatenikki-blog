import { adminApi } from "@/lib/apiClient";
import "@/styles/admin/ManageCategories.css";
import type { TaxonomyItem } from "@/types/admin";
import { useCallback, useEffect, useState } from "react";

type TaxonomyManagerProps = {
  heading: string;
  endpoint: "/api/admin/categories" | "/api/admin/tags";
  entityLabel: string;
};

export default function TaxonomyManager({
  heading,
  endpoint,
  entityLabel,
}: TaxonomyManagerProps) {
  const [items, setItems] = useState<TaxonomyItem[]>([]);
  const [newName, setNewName] = useState("");
  const [newNameEn, setNewNameEn] = useState("");

  const fetchItems = useCallback(async () => {
    try {
      const res = await adminApi.get<TaxonomyItem[]>(endpoint);
      setItems(res.data);
    } catch (err) {
      console.error(`${entityLabel}の取得に失敗しました`, err);
    }
  }, [endpoint, entityLabel]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const handleInputChange = (
    id: number,
    field: "NAME" | "NAME_EN",
    value: string
  ) => {
    setItems((prev) =>
      prev.map((item) => (item.ID === id ? { ...item, [field]: value } : item))
    );
  };

  const handleSave = async (id: number) => {
    const target = items.find((item) => item.ID === id);
    if (!target) return;

    try {
      await adminApi.put(`${endpoint}/${id}`, {
        name: target.NAME,
        name_en: target.NAME_EN,
      });
      alert("保存しました");
    } catch (error) {
      console.error(`${entityLabel}保存失敗`, error);
      alert("保存に失敗しました");
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm("削除してもよろしいですか？")) return;

    try {
      await adminApi.delete(`${endpoint}/${id}`);
      setItems((prev) => prev.filter((item) => item.ID !== id));
      alert("削除しました");
    } catch (error) {
      console.error(`${entityLabel}削除失敗`, error);
      alert("削除に失敗しました");
    }
  };

  const handleAdd = async () => {
    if (!newName.trim() || !newNameEn.trim()) {
      alert("日本語名と英語名は両方とも必須です");
      return;
    }

    try {
      await adminApi.post(endpoint, {
        name: newName,
        name_en: newNameEn,
      });
      alert(`${entityLabel}を追加しました`);
      setNewName("");
      setNewNameEn("");
      await fetchItems();
    } catch (error) {
      console.error(`${entityLabel}追加失敗`, error);
      alert(`${entityLabel}追加に失敗しました`);
    }
  };

  return (
    <div className="category-container">
      <h1>{heading}</h1>

      <table className="category-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>日本語名</th>
            <th>英語名</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>新規</td>
            <td>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="日本語名"
              />
            </td>
            <td>
              <input
                type="text"
                value={newNameEn}
                onChange={(e) => setNewNameEn(e.target.value)}
                placeholder="英語名"
              />
            </td>
            <td className="actions">
              <button className="add-button" onClick={handleAdd}>
                追加
              </button>
            </td>
          </tr>

          {Array.isArray(items) &&
            items.map((item) => (
              <tr key={item.ID}>
                <td>{item.ID}</td>
                <td>
                  <input
                    type="text"
                    value={item.NAME}
                    onChange={(e) =>
                      handleInputChange(item.ID, "NAME", e.target.value)
                    }
                  />
                </td>
                <td>
                  <input
                    type="text"
                    value={item.NAME_EN}
                    onChange={(e) =>
                      handleInputChange(item.ID, "NAME_EN", e.target.value)
                    }
                  />
                </td>
                <td className="actions">
                  <button
                    className="save-button"
                    onClick={() => handleSave(item.ID)}
                  >
                    保存
                  </button>
                  <button
                    className="delete-button"
                    onClick={() => handleDelete(item.ID)}
                  >
                    削除
                  </button>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

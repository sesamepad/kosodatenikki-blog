import { getCategoriesData, type CategoryCount } from "@/lib/staticData";
import "@/styles/mobile/MobileCategoriesSection.css";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

export default function MobileCategoriesSection() {
  const [categories, setCategories] = useState<CategoryCount[]>([]);

  useEffect(() => {
    let cancelled = false;
    getCategoriesData()
      .then((data) => {
        if (!cancelled) setCategories(data);
      })
      .catch((error) => {
        console.error("カテゴリリストの取得に失敗", error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mobile-categories-section">
      <h3 className="mobile-categories-title">カテゴリ一覧</h3>
      <ul className="mobile-categories-list">
        {Array.isArray(categories) &&
          categories.map(({ id, name, count }) => (
            <li key={id} className="mobile-category-item">
              <Link to={`/category/${name}`}>
                <span className="mobile-category-name">{name}</span>
                <span className="mobile-category-count">{count}</span>
              </Link>
            </li>
          ))}
      </ul>
    </div>
  );
}

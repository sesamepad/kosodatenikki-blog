import { getTagsData, type TagCount } from "@/lib/staticData";
import "@/styles/mobile/MobileTagsSection.css";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

export default function MobileTagsSection() {
  const [tags, setTags] = useState<TagCount[]>([]);

  useEffect(() => {
    let cancelled = false;
    getTagsData()
      .then((data) => {
        if (!cancelled) setTags(data);
      })
      .catch((error) => {
        console.error("カテゴリリストの取得に失敗", error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mobile-tags-section">
      <h3 className="mobile-tags-title">タグ一覧</h3>
      <ul className="mobile-tags-list">
        {Array.isArray(tags) &&
          tags.map(({ id, name, count }) => (
            <li key={id} className="mobile-tags-item">
              <Link to={`/tags/${name}`}>
                <span className="mobile-tags-name">
                  # {name}({count})
                </span>
              </Link>
            </li>
          ))}
      </ul>
    </div>
  );
}

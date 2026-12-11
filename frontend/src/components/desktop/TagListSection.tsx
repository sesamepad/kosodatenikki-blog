import { getTagsData, type TagCount } from "@/lib/staticData";
import "@/styles/desktop/SidebarUnified.css";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

export default function TagListSection() {
  const [tags, setTags] = useState<TagCount[]>([]);

  useEffect(() => {
    let cancelled = false;
    getTagsData()
      .then((data) => {
        if (!cancelled) setTags(data);
      })
      .catch((error) => {
        console.error("タグリストの取得に失敗", error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="sidebar-section">
      <h3>タグ一覧</h3>
      <ul className="tag-list">
        {Array.isArray(tags) &&
          tags.map(({ id, name, count }) => (
            <li key={id}>
              <Link
                to={`/tags/${encodeURIComponent(name)}`}
                className="tag-link"
              >
                # {name} ({count})
              </Link>
            </li>
          ))}
      </ul>
    </section>
  );
}

import { useIsMobile } from "@/hooks/useIsMobile";
import { API_BASE_URL, publicApi } from "@/lib/apiClient";
import "@/styles/common/RelationPosts.css";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

type RelationPost = {
  id: string;
  title: string;
  main_text: string;
  category_name: string;
};

export default function RelationPosts({ id }: { id: string }) {
  const [relationPosts, setRelationPosts] = useState<RelationPost[]>([]);
  const isMobile = useIsMobile();
  const className = isMobile ? "mobile-relation" : "desktop-relation";

  useEffect(() => {
    const fetchRelationPosts = async () => {
      try {
        const response = await publicApi.get<RelationPost[]>(
          `/api/relation-posts?id=${id}`
        );
        setRelationPosts(response.data);
      } catch (error) {
        console.error("関連記事の取得に失敗しました:", error);
      }
    };

    if (id) fetchRelationPosts();
  }, [id]);

  return (
    <div className="relation-group">
      <h3>関連記事</h3>
      <div className={`relation-wrapper ${className}`}>
        {Array.isArray(relationPosts) &&
          relationPosts.map(({ id, title, main_text, category_name }) => (
            <article key={id} className="relation-article">
              <Link to={`/post/${category_name}/${id}`}>
                <img
                  src={`${API_BASE_URL}/images/${id}/cover.jpg`}
                  alt={title}
                  loading="lazy"
                  decoding="async"
                />
                <h4>{title}</h4>
                <p>{main_text}</p>
              </Link>
            </article>
          ))}
      </div>
    </div>
  );
}

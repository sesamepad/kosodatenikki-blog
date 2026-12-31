import "@/styles/common/Breadcrumbs.css";
import { Link } from "react-router-dom";

export type BreadcrumbEntry = {
  label: string;
  to?: string;
};

type BreadcrumbsProps = {
  items: BreadcrumbEntry[];
};

export default function Breadcrumbs({ items }: BreadcrumbsProps) {
  if (items.length === 0) return null;

  return (
    <nav className="breadcrumbs" aria-label="パンくずリスト">
      <ol className="breadcrumbs-list">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li
              key={`${item.label}-${index}`}
              className={`breadcrumbs-item${isLast ? " breadcrumbs-item-current" : ""}`}
            >
              {index > 0 && (
                <span className="breadcrumbs-separator" aria-hidden="true">
                  &gt;
                </span>
              )}
              {!isLast && item.to ? (
                <Link to={item.to} className="breadcrumbs-link">
                  {item.label}
                </Link>
              ) : (
                <span
                  className="breadcrumbs-current"
                  aria-current={isLast ? "page" : undefined}
                  title={item.label}
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

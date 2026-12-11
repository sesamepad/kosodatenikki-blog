import TaxonomyManager from "@/components/admin/TaxonomyManager";

export default function ManageCategories() {
  return (
    <TaxonomyManager
      heading="📁 カテゴリ管理"
      endpoint="/api/admin/categories"
      entityLabel="カテゴリ"
    />
  );
}

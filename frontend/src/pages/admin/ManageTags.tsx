import TaxonomyManager from "@/components/admin/TaxonomyManager";

export default function ManageTags() {
  return (
    <TaxonomyManager
      heading="🏷️ タグ管理"
      endpoint="/api/admin/tags"
      entityLabel="タグ"
    />
  );
}

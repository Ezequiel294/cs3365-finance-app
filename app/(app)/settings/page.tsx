import { listCatalog } from "@/app/actions/catalog";
import { PageHeader } from "@/app/ui/PageHeader";
import { CatalogEditor } from "./CatalogEditor";

/** Settings (class diagram 2d): Categories and Tags in 002; Preferences arrive with 03. */
export default async function SettingsPage() {
  const catalog = await listCatalog();
  return (
    <>
      <PageHeader title="Settings" />
      <CatalogEditor catalog={catalog} />
    </>
  );
}

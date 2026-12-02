import { listCatalog } from "@/app/actions/catalog";
import { getSettings } from "@/app/actions/settings";
import { PageHeader } from "@/app/ui/PageHeader";
import { CatalogEditor } from "./CatalogEditor";
import { PreferencesForm } from "./PreferencesForm";

/** Settings (class diagram 2d): Preferences (03), then Categories and Tags (02). */
export default async function SettingsPage() {
  const [catalog, settings] = await Promise.all([listCatalog(), getSettings()]);
  return (
    <>
      <PageHeader title="Settings" />
      <div className="flex flex-col gap-6">
        <PreferencesForm settings={settings} />
        <CatalogEditor catalog={catalog} />
      </div>
    </>
  );
}

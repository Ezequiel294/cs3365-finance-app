import { listCatalog } from "@/app/actions/catalog";
import { getSettings } from "@/app/actions/settings";
import { costaRicaToday, rateLine, showsCombinedSetting } from "@/app/lib/combined-estimate";
import { latestRate } from "@/app/lib/fx-loader";
import { PageHeader } from "@/app/ui/PageHeader";
import { CatalogEditor } from "./CatalogEditor";
import { PreferencesForm } from "./PreferencesForm";

/** Settings (class diagram 2d): Preferences (03, 05), then Categories and Tags (02). */
export default async function SettingsPage() {
  const [catalog, settings] = await Promise.all([listCatalog(), getSettings()]);
  // 005 FR-006, FR-013: "Combined figures in" and the rate line only for a user with both
  // currencies, and the rate is read only then, with its 2-second limit (research R3).
  const combined = showsCombinedSetting(settings);
  const rate = combined ? rateLine(await latestRate(), costaRicaToday()) : undefined;
  return (
    <>
      <PageHeader title="Settings" />
      <div className="flex flex-col gap-6">
        <PreferencesForm settings={settings} showCombined={combined} rateLine={rate} />
        <CatalogEditor catalog={catalog} />
      </div>
    </>
  );
}

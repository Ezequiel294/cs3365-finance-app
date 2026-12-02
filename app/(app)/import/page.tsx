import { listAccounts } from "@/app/actions/accounts";
import { getImport } from "@/app/actions/imports";
import { PageHeader } from "@/app/ui/PageHeader";
import { Section } from "@/app/ui/Section";
import { ImportWizard } from "./ImportWizard";
import { ResultView } from "./ResultView";

export default async function ImportPage({ searchParams }: PageProps<"/import">) {
  const { id } = await searchParams;
  const accounts = await listAccounts();
  const past = typeof id === "string" ? await getImport(id) : null;
  return (
    <>
      <PageHeader title="Import a statement" subtitle="BAC Credomatic and Banco Nacional statements in CSV" />
      <Section>{past ? <ResultView job={past} /> : <ImportWizard accounts={accounts} />}</Section>
    </>
  );
}

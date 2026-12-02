import { listConnections } from "@/app/actions/connections";
import { PageHeader } from "@/app/ui/PageHeader";
import { ConnectionsClient } from "./ConnectionsClient";

export default async function ConnectionsPage({ searchParams }: PageProps<"/connections">) {
  const { reconnect } = await searchParams;
  const connections = await listConnections();
  return (
    <>
      <PageHeader title="Connections" subtitle="The only access the app has is the key your Gmail script uses. It never sees your Gmail or bank password." />
      <ConnectionsClient connections={connections} reconnect={reconnect === "1"} />
    </>
  );
}

import { loadNameplates } from "@/server/nameplates";
import { NameplatesDialog } from "@/components/nameplates-dialog";

/** Knopf „Schilder“: Briefkasten- und Klingelschilder eines Objekts oder nur eines Mietvertrags. */
export async function Nameplates({ tenantId, propertyId, leaseId }: { tenantId: string; propertyId: string; leaseId?: string }) {
  const data = await loadNameplates(tenantId, propertyId);
  const leases = data?.leases.filter((l) => !leaseId || l.id === leaseId);
  if (!data || !leases?.length) return null;
  return <NameplatesDialog propertyId={propertyId} plates={data.plates} leases={leases} />;
}

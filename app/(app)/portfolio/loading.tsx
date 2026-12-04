import { Skeleton } from "@/app/ui/Skeleton";

/** A placeholder in the Portfolio page's shape: the tiles, then the holdings (FR-022a). */
export default function Loading() {
  return <Skeleton tiles={4} rows={6} />;
}

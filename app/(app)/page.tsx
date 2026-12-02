import { redirect } from "next/navigation";

/** `/` leads to Transactions (US2). */
export default function HomePage() {
  redirect("/transactions");
}

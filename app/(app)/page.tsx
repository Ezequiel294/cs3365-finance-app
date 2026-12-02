import { redirect } from "next/navigation";

/** `/` leads to Accounts in US1 (US2 moves it to /transactions). */
export default function HomePage() {
  redirect("/accounts");
}

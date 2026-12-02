import { redirect } from "next/navigation";

/** `/` leads to the dashboard (004 FR-001, class diagram 2b). */
export default function HomePage() {
  redirect("/dashboard");
}

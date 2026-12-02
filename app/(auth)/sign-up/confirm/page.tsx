import { AuthCard } from "../../AuthCard";
import { ConfirmForm } from "../../AuthForms";

export default async function ConfirmPage({ searchParams }: PageProps<"/sign-up/confirm">) {
  const { email } = await searchParams;
  const address = typeof email === "string" ? email : "";
  return (
    <AuthCard title="Check your email" subtitle={address ? `We sent a code to ${address}.` : "We sent you a code by email."}>
      <ConfirmForm email={address} />
    </AuthCard>
  );
}

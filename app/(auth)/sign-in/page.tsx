import { AuthCard } from "../AuthCard";
import { SignInForm } from "../AuthForms";

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { confirmed } = await searchParams;
  return (
    <AuthCard title="Sign in">
      <SignInForm notice={confirmed ? "Your account is confirmed. Sign in to continue." : undefined} />
    </AuthCard>
  );
}

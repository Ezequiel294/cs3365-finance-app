import { AuthCard } from "../AuthCard";
import { SignUpForm } from "../AuthForms";

export default function SignUpPage() {
  return (
    <AuthCard title="Create an account">
      <SignUpForm />
    </AuthCard>
  );
}

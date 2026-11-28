import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { LoginForm } from "@/components/auth/LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string; reason?: string }>;
}) {
  const params = await searchParams;
  const session = await getServerSession();

  if (session && params.reason !== "session_invalid") {
    redirect("/dashboard");
  }

  return <LoginForm redirectTo={params.redirect} reason={params.reason} />;
}

import React from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { DashboardShell } from "@/components/layout/DashboardShell";

export default async function DashboardGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();

  if (!session) {
    redirect("/login?reason=session_invalid");
  }

  return (
    <AuthProvider initialUser={session}>
      <DashboardShell>{children}</DashboardShell>
    </AuthProvider>
  );
}

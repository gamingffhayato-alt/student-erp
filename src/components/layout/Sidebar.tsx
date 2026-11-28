"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  Bell,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Receipt,
  Settings2,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useAuth } from "@/components/providers/AuthProvider";
import type { UserRole } from "@/types/auth";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: readonly UserRole[];
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

export function Sidebar({
  mobileOpen,
  onCloseMobile,
}: {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const pathname = usePathname();
  const { user } = useAuth();

  if (!user) return null;

  const studentSelfHref = user.studentProfile
    ? `/students/${user.studentProfile.id}`
    : "/profile";

  const navGroups: NavGroup[] = [
    {
      title: "Overview",
      items: [
        {
          label: "Dashboard",
          href: "/dashboard",
          icon: LayoutDashboard,
          roles: ["ADMIN", "FACULTY", "STUDENT", "ACCOUNTANT"],
        },
        {
          label: "Notice Board",
          href: "/notices",
          icon: Bell,
          roles: ["ADMIN", "FACULTY", "STUDENT", "ACCOUNTANT"],
        },
      ],
    },
    {
      title: "Academics & SIS",
      items: [
        ...(user.role === "STUDENT"
          ? [
              {
                label: "My Academic File",
                href: studentSelfHref,
                icon: GraduationCap,
                roles: ["STUDENT"] as const,
              },
            ]
          : [
              {
                label: "Students",
                href: "/students",
                icon: GraduationCap,
                roles: ["ADMIN", "FACULTY", "ACCOUNTANT"] as const,
              },
            ]),
        {
          label: "Faculty",
          href: "/faculty",
          icon: UserCheck,
          roles: ["ADMIN"],
        },
        {
          label: "Academic Setup",
          href: "/academics",
          icon: Settings2,
          roles: ["ADMIN"],
        },
        {
          label: "Timetable",
          href: "/academics/timetable",
          icon: CalendarClock,
          roles: ["ADMIN", "FACULTY", "STUDENT"],
        },
        {
          label: "Assignments",
          href: "/academics/assignments",
          icon: BookOpen,
          roles: ["ADMIN", "FACULTY", "STUDENT"],
        },
      ],
    },
    {
      title: "Operations & Exams",
      items: [
        {
          label: "Attendance",
          href: "/attendance",
          icon: ClipboardCheck,
          roles: ["ADMIN", "FACULTY", "STUDENT"],
        },
        {
          label: "Exams & Marks",
          href: "/exams",
          icon: FileSpreadsheet,
          roles: ["ADMIN", "FACULTY", "STUDENT"],
        },
        {
          label: "Report Cards",
          href: "/exams/report-cards",
          icon: Award,
          roles: ["ADMIN", "FACULTY", "STUDENT"],
        },
      ],
    },
    {
      title: "Finance & Admin",
      items: [
        {
          label: user.role === "STUDENT" ? "My Fees & Dues" : "Finance Overview",
          href: "/finance",
          icon: CreditCard,
          roles: ["ADMIN", "ACCOUNTANT", "STUDENT"],
        },
        {
          label: "Fee Structures",
          href: "/finance/structures",
          icon: FileText,
          roles: ["ADMIN", "ACCOUNTANT"],
        },
        {
          label: "Invoices & Receipts",
          href: "/finance/invoices",
          icon: Receipt,
          roles: ["ADMIN", "ACCOUNTANT", "STUDENT"],
        },
        {
          label: "Users & Audit",
          href: "/users",
          icon: Users,
          roles: ["ADMIN"],
        },
      ],
    },
  ];

  const isRouteActive = (href: string) => {
    if (pathname === href) return true;
    if (href === "/dashboard" || href === "/academics" || href === "/finance" || href === "/exams") {
      return pathname === href;
    }
    return pathname.startsWith(`${href}/`);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-200">
      <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
        <Link href="/dashboard" className="flex items-center gap-2.5" onClick={onCloseMobile}>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-white">EduCore ERP</p>
            <p className="text-[11px] font-medium text-slate-400">Campus Suite</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5" aria-label="Sidebar Navigation">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((item) => item.roles.includes(user.role));
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.title}>
              <p className="px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                {group.title}
              </p>
              <ul className="mt-2 space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = isRouteActive(item.href);

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onCloseMobile}
                        className={cn(
                          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                          active
                            ? "bg-indigo-600 text-white shadow-xs"
                            : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 p-4">
        <Link
          href="/profile"
          onClick={onCloseMobile}
          className="flex items-center gap-3 rounded-xl bg-slate-800/70 p-2.5 transition-colors hover:bg-slate-800"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-xs font-bold text-indigo-300">
            {user.firstName.charAt(0)}
            {user.lastName.charAt(0)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">{user.fullName}</p>
            <p className="truncate text-[11px] text-slate-400">{user.email}</p>
          </div>
        </Link>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="no-print hidden w-64 shrink-0 border-r border-slate-800 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen ? (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-68 max-w-[80vw] shrink-0 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      ) : null}
    </>
  );
}

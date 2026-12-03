"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavItem = {
  href: string;
  label: string;
  icon: React.ReactNode;
};

function StarIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2.2 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="3" />
      <circle cx="4.5" cy="5.5" r="1.2" />
      <circle cx="19.5" cy="5.5" r="1.2" />
      <circle cx="4.5" cy="18.5" r="1.2" />
      <circle cx="19.5" cy="18.5" r="1.2" />
      <line x1="5.7" y1="6.2" x2="9.2" y2="10" />
      <line x1="18.3" y1="6.2" x2="14.8" y2="10" />
      <line x1="5.7" y1="17.8" x2="9.2" y2="14" />
      <line x1="18.3" y1="17.8" x2="14.8" y2="14" />
    </svg>
  );
}

function TutorIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2.2 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 18h.01" />
      <path d="M8 2h8l1 4h4v8l-4 4v4H7v-4L3 14V6h4z" />
      <path d="M9 10h6" />
      <path d="M9 13h4" />
    </svg>
  );
}

function ReportIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2.2 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="9" y1="13" x2="15" y2="13" />
      <line x1="9" y1="17" x2="13" y2="17" />
    </svg>
  );
}

export function BottomNav({ courseId }: { courseId: string }) {
  const pathname = usePathname();

  const items: NavItem[] = [
    {
      href: `/course/${courseId}`,
      label: "知识地图",
      icon: <StarIcon active={pathname === `/course/${courseId}`} />,
    },
    {
      href: `/course/${courseId}/tutor`,
      label: "学习教练",
      icon: (
        <TutorIcon active={pathname?.startsWith(`/course/${courseId}/tutor`) ?? false} />
      ),
    },
    {
      href: `/course/${courseId}/report`,
      label: "复习报告",
      icon: (
        <ReportIcon active={pathname?.startsWith(`/course/${courseId}/report`) ?? false} />
      ),
    },
  ];

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-30 border-t border-line bg-surface/95 backdrop-blur-sm"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      aria-label="主导航"
    >
      <ul className="mx-auto flex max-w-[430px]">
        {items.map((item) => {
          const isActive = pathname === item.href;
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 text-xs ${
                  isActive ? "text-accent" : "text-ink-secondary"
                }`}
                aria-current={isActive ? "page" : undefined}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

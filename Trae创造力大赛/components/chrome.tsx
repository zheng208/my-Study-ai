import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";

export function StatusBar() {
  return (
    <div aria-hidden="true" className="statusbar">
      <span>9:41</span>
      <span className="statusbar__icons">
        <Icon name="signal" size={16} />
        <Icon name="wifi" size={16} />
        <Icon className="battery" name="battery" size={24} />
      </span>
    </div>
  );
}

export function BrandBar({
  actionHref = "/create",
  actionLabel = "创建新课程",
}: {
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <header className="appbar">
      <Link className="wordmark" href="/">
        课脉
      </Link>
      <span className="tag-demo">合成演示数据</span>
      <Link aria-label={actionLabel} className="icon-btn" href={actionHref}>
        <Icon name="upload" />
      </Link>
    </header>
  );
}

export function TopBar({
  title,
  backHref,
  right,
}: {
  title: string;
  backHref: string;
  right?: ReactNode;
}) {
  return (
    <header className="topbar">
      <Link aria-label="返回" className="icon-btn" href={backHref}>
        <Icon name="back" />
      </Link>
      <h1 className="topbar__title">{title}</h1>
      {right ?? <span aria-hidden="true" />}
    </header>
  );
}

export function CourseBar({
  courseId,
  title,
  backHref,
  active = "tutor",
}: {
  courseId: string;
  title: string;
  backHref: string;
  active?: "tutor" | "report";
}) {
  return (
    <header className={`appbar appbar--s04 ${active === "report" ? "appbar--s05" : ""}`}>
      <div className="appbar__lead">
        <Link aria-label="返回知识地图" className="icon-btn" href={backHref}>
          <Icon name="back" />
        </Link>
        <span className="appbar__course">{title}</span>
        {courseId === "demo" ? (
          <span className="tag-demo">合成演示数据</span>
        ) : null}
      </div>
      <Link
        aria-label={active === "tutor" ? "查看复习报告" : "返回知识地图"}
        className="icon-btn"
        href={
          active === "tutor" ? `/course/${courseId}/report` : `/course/${courseId}`
        }
      >
        <Icon name={active === "tutor" ? "report" : "map"} />
      </Link>
    </header>
  );
}

export function BottomNav({
  courseId,
  active,
}: {
  courseId: string;
  active: "map" | "tutor" | "report";
}) {
  const items = [
    { id: "map" as const, label: "知识地图", icon: "map" as const, href: `/course/${courseId}` },
    { id: "tutor" as const, label: "学习教练", icon: "tutor" as const, href: `/course/${courseId}/tutor` },
    { id: "report" as const, label: "复习报告", icon: "report" as const, href: `/course/${courseId}/report` },
  ];

  return (
    <nav aria-label="主导航" className="bottom-nav">
      {items.map((item) => (
        <Link
          aria-current={active === item.id ? "page" : undefined}
          className={`nav-item${active === item.id ? " is-active" : ""}`}
          href={item.href}
          key={item.id}
        >
          <Icon name={item.icon} />
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

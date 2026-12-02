import type { ReactNode } from "react";

export type IconName =
  | "back"
  | "close"
  | "more"
  | "ppt"
  | "note"
  | "map"
  | "tutor"
  | "report"
  | "info"
  | "check"
  | "alert"
  | "upload"
  | "arrow"
  | "signal"
  | "wifi"
  | "battery"
  | "mastered"
  | "fuzzy"
  | "confused"
  | "lock";

const paths: Record<IconName, ReactNode> = {
  back: <path d="M15 5 8 12l7 7" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  ppt: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 8h4a3 3 0 0 1 0 6H8V8Zm0 6v3" />
    </>
  ),
  note: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M14 3v5h5M9 12h6M9 16h4" />
    </>
  ),
  map: (
    <>
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
      <circle cx="5" cy="6" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="19" cy="7" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="17" cy="18" r="1.5" fill="currentColor" stroke="none" />
      <path d="m6 7 4.5 4M14 11l4-3M13.5 13.5l2.5 3" />
    </>
  ),
  tutor: (
    <>
      <path d="M4 5h16v11H9l-5 4V5Z" />
      <path d="M8 9h8M8 12h5" />
    </>
  ),
  report: (
    <>
      <path d="M5 3h14v18H5z" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
  alert: (
    <>
      <path d="M12 3 2.5 20h19L12 3Z" />
      <path d="M12 9v5M12 17h.01" />
    </>
  ),
  upload: (
    <>
      <path d="M12 16V4M7 9l5-5 5 5" />
      <path d="M5 20h14" />
    </>
  ),
  arrow: <path d="M5 12h14M14 6l6 6-6 6" />,
  signal: (
    <>
      <rect x="3" y="15" width="3" height="5" rx="1" fill="currentColor" stroke="none" />
      <rect x="8" y="11" width="3" height="9" rx="1" fill="currentColor" stroke="none" />
      <rect x="13" y="7" width="3" height="13" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  wifi: <path d="M3 9a14 14 0 0 1 18 0M6 13a9 9 0 0 1 12 0M9.5 17a4 4 0 0 1 5 0" />,
  battery: (
    <>
      <rect x="3" y="8" width="16" height="9" rx="1.5" />
      <path d="M21 11v3" />
      <rect x="5" y="10" width="10" height="5" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  mastered: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m7.5 12 3 3 6-6" />
    </>
  ),
  fuzzy: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9a3 3 0 1 1 4.5 2.6c-.9.5-1.5 1.1-1.5 2.4M12 17h.01" />
    </>
  ),
  confused: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 8l8 8M16 8l-8 8" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
};

export function Icon({
  name,
  className,
  size = 24,
}: {
  name: IconName;
  className?: string;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.5}
      viewBox="0 0 24 24"
      width={size}
    >
      {paths[name]}
    </svg>
  );
}

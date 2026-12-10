import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { BrandMark } from "./BrandMark";
import { HelpDialog } from "./HelpDialog";

type TopAction =
  | { kind: "help" }
  | { kind: "link"; label: string; to: string };

type AppLayoutProps = {
  children: ReactNode;
  action?: TopAction;
};

const navItems = [
  { label: "新建练习", to: "/", key: "home" },
  { label: "模拟答辩", to: "/practice", key: "practice" },
  { label: "答辩报告", to: "/report", key: "report" },
  { label: "数据与反馈", to: "/settings", key: "data" },
  { label: "数据与隐私", to: "/privacy", key: "privacy" },
];

function navKey(pathname: string): string {
  if (pathname === "/") return "home";
  if (pathname.startsWith("/practice")) return "practice";
  if (pathname.startsWith("/report") || pathname.startsWith("/compare")) return "report";
  if (pathname.startsWith("/settings")) return "data";
  if (pathname.startsWith("/privacy")) return "privacy";
  return "";
}

/**
 * 真实会话使用 /practice/:sessionId、/report/:sessionId、/compare/:sessionId。
 * 全局导航必须留在当前会话内，不能把用户带回固定示例页。
 */
function sessionNavItems(pathname: string, search: string) {
  const match = /^\/(practice|report|compare)\/([^/]+)/.exec(pathname);
  const sessionId = match?.[2];
  if (!sessionId) return navItems;
  const round = /[?&]round=2(?:&|$)/.test(search) ? "2" : "1";
  return navItems.map((item) => {
    if (item.key === "practice") return { ...item, to: `/practice/${sessionId}` };
    if (item.key === "report") return { ...item, to: `/report/${sessionId}?round=${round}` };
    return item;
  });
}

export function AppLayout({ children, action = { kind: "help" } }: AppLayoutProps) {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLElement>(null);
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const currentKey = navKey(location.pathname);
  const activeNavItems = sessionNavItems(location.pathname, location.search);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    const first = menuRef.current?.querySelector<HTMLElement>("a, button");
    first?.focus();
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const openHelp = () => {
    lastFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setMenuOpen(false);
    setHelpOpen(true);
  };

  const closeHelp = () => {
    setHelpOpen(false);
    lastFocusRef.current?.focus();
    lastFocusRef.current = null;
  };

  return (
    <>
      <header className="topbar">
        <Link className="brand" to="/" aria-label="答辩雷达 DEFENSE LOOP 首页">
          <BrandMark />
          <span className="brand-name">答辩雷达</span>
          <span className="brand-en">DEFENSE LOOP</span>
        </Link>
        <nav className="topnav" aria-label="主要导航">
          {activeNavItems.map((item) => {
            const active = item.key === currentKey;
            return (
              <Link
                key={item.key}
                to={item.to}
                className={active ? "active" : undefined}
                aria-current={active ? "page" : undefined}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="top-actions">
          <span className="saved-mark">
            <i />无需登录
          </span>
          {action.kind === "help" ? (
            <button className="help-button" type="button" aria-label="帮助" onClick={openHelp}>
              帮助
            </button>
          ) : (
            <Link className="help-button help-link" to={action.to}>
              {action.label}
            </Link>
          )}
          <button
            ref={menuButtonRef}
            className="mobile-menu-link topbar-menu-toggle"
            type="button"
            aria-expanded={menuOpen}
            aria-controls="mobile-site-menu"
            aria-label={menuOpen ? "关闭主菜单" : "打开主菜单"}
            onClick={() => setMenuOpen((value) => !value)}
          >
            菜单
          </button>
        </div>
      </header>

      <nav
        ref={menuRef}
        id="mobile-site-menu"
        className="mobile-site-menu"
        aria-label="移动端主要导航"
        hidden={!menuOpen}
      >
        {activeNavItems.map((item) => (
          <Link
            key={item.key}
            to={item.to}
            aria-current={item.key === currentKey ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
        <button className="mobile-help-trigger" type="button" onClick={openHelp}>
          使用帮助
        </button>
      </nav>

      {children}
      <HelpDialog open={helpOpen} onClose={closeHelp} />
    </>
  );
}

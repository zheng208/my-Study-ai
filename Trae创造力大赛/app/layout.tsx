import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./design-system.css";
import "./screens.css";

export const metadata: Metadata = {
  title: "课脉 Lite",
  description: "上传课件和笔记，生成带来源的知识地图，并通过追问发现理解缺口。",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}

"use client";

import { useState } from "react";

export function DemoButton() {
  const [loading, setLoading] = useState(false);

  const handleStartDemo = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/courses/demo", {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error("请求失败");
      const body = (await res.json()) as { courseId: string };
      window.location.href = `/course/${body.courseId}`;
    } catch {
      alert("演示数据加载失败，请检查网络或重试。");
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleStartDemo}
      disabled={loading}
      className="flex h-12 items-center justify-center rounded border border-line bg-surface text-base font-medium text-ink w-full disabled:opacity-50"
    >
      {loading ? "加载中…" : "试用示例（动态规划）"}
    </button>
  );
}

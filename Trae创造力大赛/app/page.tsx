import Link from "next/link";
import { DemoButton } from "@/components/demo-button";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col gap-6 px-4 py-10">
      <p className="font-mono text-xs text-ink-secondary">课脉 Lite</p>
      <h1 className="text-[30px] leading-[38px] font-semibold">
        不再重读整份课件。
      </h1>
      <p className="text-base leading-[26px] text-ink-secondary">
        先看清老师写了什么，再看见自己哪里没掌握。
      </p>
      <Link
        className="flex h-12 items-center justify-center rounded bg-accent text-base font-medium text-white"
        href="/create"
      >
        上传我的课件
      </Link>
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-line" />
        <span className="font-mono text-xs text-ink-secondary">合成演示数据</span>
        <div className="h-px flex-1 bg-line" />
      </div>
      <DemoButton />
    </main>
  );
}

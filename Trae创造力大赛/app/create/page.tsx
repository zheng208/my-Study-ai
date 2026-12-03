import Link from "next/link";
import { CreateCourseForm } from "@/components/create-course-form";

export default function CreatePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col gap-5 px-4 py-10">
      <Link className="text-sm text-ink-secondary" href="/">
        ‹ 返回
      </Link>
      <div className="flex flex-col gap-2">
        <h1 className="text-[30px] leading-[38px] font-semibold">创建课程</h1>
        <p className="text-base leading-[26px] text-ink-secondary">
          上传一份文字型 PPTX/PDF，粘贴笔记，生成带来源的知识地图。
        </p>
      </div>
      <CreateCourseForm />
    </main>
  );
}

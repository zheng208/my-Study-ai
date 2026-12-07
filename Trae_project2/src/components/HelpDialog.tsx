import { useEffect, useRef } from "react";

type HelpDialogProps = {
  open: boolean;
  onClose: () => void;
};

export function HelpDialog({ open, onClose }: HelpDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="help-dialog"
      aria-labelledby="help-dialog-title"
      onClose={onClose}
    >
      <div>
        <p className="eyebrow">使用说明</p>
        <h2 id="help-dialog-title">从材料开始，按证据完成彩排</h2>
        <p>
          填写项目材料和评分标准后，原型展示固定示例题、追问和报告。问题生成及
          AI 评估尚未接入，请将反馈和分数视为演示内容。
        </p>
        <button className="button button-primary" type="button" onClick={onClose}>
          知道了
        </button>
      </div>
    </dialog>
  );
}

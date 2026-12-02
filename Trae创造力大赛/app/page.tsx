"use client";

import Link from "next/link";
import { useState } from "react";
import { StatusBar } from "@/components/chrome";
import {
  EvidenceDrawer,
  SourceTag,
  type EvidenceItem,
} from "@/components/evidence-drawer";
import { Icon } from "@/components/icons";

const evidence = {
  ppt12: {
    sourceId: "ppt12",
    type: "slide",
    location: "PPT 12",
    quote:
      "无后效性是指某阶段状态一旦确定，就不受这个状态以后决策的影响。",
    note: "课件原文 · 第 12 页",
  },
  note4: {
    sourceId: "note4",
    type: "note",
    location: "笔记 4",
    quote:
      "写状态转移时，我只关注当前状态怎么来，不关心未来怎么走。状态需要包含所有会影响后续决策的信息。",
    note: "笔记原文 · 第 4 段",
  },
} satisfies Record<string, EvidenceItem>;

export default function HomePage() {
  const [activeEvidence, setActiveEvidence] = useState<EvidenceItem | null>(
    null,
  );

  return (
    <div className="screen">
      <StatusBar />
      <header className="appbar">
        <Link className="wordmark" href="/">
          课脉
        </Link>
        <span className="tag-demo">合成演示数据</span>
        <Link aria-label="创建新课程" className="icon-btn" href="/create">
          <Icon name="upload" />
        </Link>
      </header>

      <main className="page home-page">
        <h1 className="hero-title">
          不再重读
          <br />
          整份课件。
        </h1>
        <p className="hero-sub">
          先看清老师写了什么，
          <span>再看见自己哪里没掌握。</span>
        </p>
        <p className="hero-desc">
          上传一份文字型 PPTX/PDF 和笔记。课脉会保留每一处原始来源，再用追问找出你真正没有掌握的地方。
        </p>

        <div className="actions">
          <Link className="btn btn--primary btn--block" href="/course/demo">
            体验动态规划示例课
            <Icon className="btn__arrow" name="arrow" size={18} />
          </Link>
          <Link className="btn btn--secondary btn--block" href="/create">
            上传我的课件
          </Link>
        </div>

        <section aria-label="示例概念" className="profile">
          <div className="profile__head">
            <p className="eyebrow">示例概念</p>
            <span className="profile__meta">数据结构与算法 · 第 12 讲</span>
          </div>
          <article className="panel profile__card">
            <div className="concept-row">
              <h2 className="concept-name">无后效性</h2>
              <span className="mastery mastery--confused">
                <Icon name="confused" size={16} />
                易混淆
              </span>
            </div>
            <div className="answer">
              <p>
                无后效性指
                <mark className="hl">当前状态一旦确定，后续决策不再依赖之前的状态</mark>
                <button
                  aria-label="查看 PPT 12"
                  className="cite"
                  onClick={() => setActiveEvidence(evidence.ppt12)}
                  type="button"
                >
                  1
                </button>
                。
              </p>
              <p>
                这也是状态定义必须包含所有后续决策所需信息的原因
                <button
                  aria-label="查看笔记 4"
                  className="cite"
                  onClick={() => setActiveEvidence(evidence.note4)}
                  type="button"
                >
                  2
                </button>
                。
              </p>
            </div>
            <div className="card-foot">
              <div className="sources">
                <SourceTag
                  expanded={activeEvidence?.sourceId === evidence.ppt12.sourceId}
                  item={evidence.ppt12}
                  onClick={() => setActiveEvidence(evidence.ppt12)}
                />
                <SourceTag
                  expanded={activeEvidence?.sourceId === evidence.note4.sourceId}
                  item={evidence.note4}
                  onClick={() => setActiveEvidence(evidence.note4)}
                />
              </div>
              <button
                className="foot-link"
                onClick={() => setActiveEvidence(evidence.ppt12)}
                type="button"
              >
                打开证据
                <Icon name="arrow" size={14} />
              </button>
            </div>
          </article>
        </section>
      </main>

      <EvidenceDrawer
        items={activeEvidence ? [activeEvidence] : []}
        onClose={() => setActiveEvidence(null)}
        open={activeEvidence !== null}
      />
    </div>
  );
}

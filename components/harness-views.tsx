"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { AnimalAvatar } from "./animal-avatar";
import {
  PRESET_TASKS,
  agentById,
  relayChainLabel,
  relayFullLabel,
  type AgentId,
  type ArtifactItem,
  type ChatItem,
} from "./harness-data";

function renderMentions(text: string): ReactNode {
  return text.split(/(@工程师|@文案|@Ryen|@ryen)/g).map((part, i) =>
    part.startsWith("@") ? <span key={i} className="rh-mention">{part}</span> : <span key={i}>{part}</span>,
  );
}

function RelayChip({ from, to, reason }: { from?: AgentId; to: AgentId; reason: string }) {
  const guard = reason === "loop-guard";
  return (
    <div className={`rh-relay-chain${guard ? " is-guard" : ""}`} title={relayFullLabel(reason, to)}>
      <span className="rh-relay-pill">
        {from && <><AnimalAvatar kind={agentById(from).animal} hue={agentById(from).hue} size={20} /><span className="rh-relay-arrow" aria-hidden="true">›</span></>}
        <AnimalAvatar kind={agentById(to).animal} hue={agentById(to).hue} size={20} />
        <span className="rh-relay-label">{relayChainLabel(reason)}</span>
      </span>
      {guard && <span className="rh-guard-note">互相推诿已拦下</span>}
    </div>
  );
}

function FeedbackButtons({ onFeedback }: { onFeedback: (positive: boolean) => void }) {
  const [state, setState] = useState<"up" | "down" | null>(null);
  return (
    <div className="rh-bubble-acts" aria-label="回答反馈">
      <button
        type="button"
        aria-pressed={state === "up"}
        onClick={() => { const next = state === "up" ? null : "up"; setState(next); if (next) onFeedback(true); }}
      >赞</button>
      <button
        type="button"
        aria-pressed={state === "down"}
        onClick={() => { const next = state === "down" ? null : "down"; setState(next); if (next) onFeedback(false); }}
      >踩</button>
      {state && <span>{state === "up" ? "已回流记忆" : "已记下，下次调整"}</span>}
    </div>
  );
}

type ChatViewProps = {
  ref?: React.Ref<HTMLDivElement>;
  items: ChatItem[];
  running: boolean;
  speakingAgent: AgentId | null;
  draft: string;
  onDraft: (value: string) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  onGuard: () => void;
  onFeedback: (agent: AgentId, positive: boolean) => void;
  onPreview: (artifact: ArtifactItem) => void;
};

function ArtifactCard({ artifact, onPreview }: { artifact: ArtifactItem; onPreview: (a: ArtifactItem) => void }) {
  return (
    <div className="rh-artifact">
      <span className="rh-file-ico" aria-hidden="true">MD</span>
      <div><strong>{artifact.name}</strong><small>{artifact.size} · {artifact.kind}</small></div>
      <button type="button" className="rh-preview-btn" onClick={() => onPreview(artifact)}>预览</button>
    </div>
  );
}

export function ChatView({ ref, ...props }: ChatViewProps) {
  const reducedMotion = useReducedMotion();

  return (
    <div className="rh-page">
      <div className="rh-page-head">
        <div className="rh-head-id">
          <AnimalAvatar kind="cat" hue="#38BDF8" size={32} />
          <div><strong>产品三人组</strong><p>群聊 · 3 位成员</p></div>
        </div>
        <div className="rh-head-actions">
          <button type="button" className="rh-btn rh-btn-ghost" onClick={props.onGuard} disabled={props.running}>循环护栏演示</button>
        </div>
      </div>

      <div className="rh-chat-scroll" ref={ref} aria-live="polite">
        {props.items.map((item) => (
          <motion.div
            key={item.id}
            initial={reducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
          >
            {item.kind === "user" && <div className="rh-row-self"><div className="rh-bubble-self">{item.text}</div></div>}

            {item.kind === "relay" && <RelayChip from={item.from} to={item.to} reason={item.reason} />}

            {item.kind === "agent" && (
              <div className="rh-msg">
                <AnimalAvatar kind={agentById(item.agent).animal} hue={agentById(item.agent).hue} size={38} active={props.speakingAgent === item.agent} />
                <div className="rh-msg-body">
                  <span className="rh-sender">{agentById(item.agent).name}</span>
                  <div className="rh-bubble-peer">
                    <p>{renderMentions(item.text)}</p>
                    {item.tools && item.tools.length > 0 && (
                      <div className="rh-tools">
                        {item.tools.map((tool) => <span key={tool}><i aria-hidden="true">✓</i>{tool}</span>)}
                      </div>
                    )}
                    {item.artifact && <ArtifactCard artifact={item.artifact} onPreview={props.onPreview} />}
                  </div>
                  <FeedbackButtons onFeedback={(positive) => props.onFeedback(item.agent, positive)} />
                </div>
              </div>
            )}
          </motion.div>
        ))}
        {props.running && (
          <div className="rh-typing-row">
            <span className="rh-typing-dots" aria-hidden="true"><i /><i /><i /></span>
            <span>正在接力与整理…</span>
          </div>
        )}
      </div>

      <div className="rh-composer">
        <div className="rh-preset-row" aria-label="试试预设任务">
          {PRESET_TASKS.map((p) => <button key={p.label} type="button" onClick={() => props.onSend(p.prompt)}>{p.label}</button>)}
        </div>
        <form className="rh-input-bar" onSubmit={(e) => { e.preventDefault(); props.onSend(props.draft); }}>
          <span className="rh-at-badge" aria-hidden="true">@</span>
          <input
            value={props.draft}
            onChange={(e) => props.onDraft(e.target.value)}
            placeholder="输入消息，@ 可提及成员…"
            aria-label="群聊消息输入"
          />
          {props.running
            ? <button type="button" className="rh-btn rh-btn-stop" onClick={props.onStop}>停止</button>
            : <button type="submit" className="rh-btn rh-btn-ink" disabled={!props.draft.trim()}>发送</button>}
        </form>
      </div>
    </div>
  );
}

const VIBE_NODES = ["读需求", "定方案", "动手做", "验收", "交付"] as const;
const VIBE_Q1 = ["一个能打开的小程序", "一份文档", "一张表"];
const VIBE_Q2 = ["就我自己", "我们几个人", "客户自己来"];

export function VibeView() {
  const reducedMotion = useReducedMotion();
  const [task, setTask] = useState<0 | 1>(0);
  const [stages, setStages] = useState<Record<number, number>>({ 0: 0, 1: 5 });
  const [answers, setAnswers] = useState<Record<number, string[]>>({ 0: [], 1: ["一份文档", "我们几个人"] });
  const [custom, setCustom] = useState("");
  const [snap, setSnap] = useState<1 | 2>(2);
  const [todos, setTodos] = useState<boolean[]>([true, true, false, false]);
  const [folderShown, setFolderShown] = useState(false);

  const stage = stages[task];
  const taskAnswers = answers[task];

  useEffect(() => {
    if (stage !== 2) return;
    const timer = window.setTimeout(() => setStages((s) => ({ ...s, [task]: 5 })), 1200);
    return () => window.clearTimeout(timer);
  }, [stage, task]);

  const choose = (value: string) => {
    setAnswers((prev) => ({ ...prev, [task]: [...prev[task], value] }));
    setStages((prev) => ({ ...prev, [task]: prev[task] === 0 ? 1 : (reducedMotion ? 5 : 2) }));
    setSnap(2);
  };

  const isLedger = task === 0;
  const files = snap === 1
    ? [["README.md", "1.1 KB"], ["PLAN.md", "0.8 KB"], ["index.html", "4.2 KB"]]
    : isLedger
      ? [["README.md", "1.4 KB"], ["PLAN.md", "1.0 KB"], ["TODO.md", "0.6 KB"], ["index.html", "8.6 KB"]]
      : [["README.md", "1.2 KB"], ["PLAN.md", "0.9 KB"], ["outline.md", "1.8 KB"], ["brief.md", "6.4 KB"]];

  return (
    <div className="rh-page rh-vibe">
      <div className="rh-page-head rh-vibe-head">
        <div className="rh-vibe-title"><strong>RyVibe</strong><span className="rh-beta-pill">Beta</span><small>小队问你一件事，选完就接着往下走</small></div>
        <button type="button" className="rh-btn rh-btn-ghost" onClick={() => { setStages((s) => ({ ...s, [task]: 0 })); setAnswers((a) => ({ ...a, [task]: [] })); setSnap(2); }}>新任务</button>
      </div>

      <ol className="rh-stepper" aria-label="RyVibe 流程进度">
        {VIBE_NODES.map((label, i) => {
          const done = i < stage || stage >= 5;
          const current = i === stage && stage < 5;
          return (
            <li key={label} className={`${done ? "is-done" : ""}${current ? " is-current" : ""}`}>
              <span className="rh-step-dot" aria-hidden="true">{done ? "✓" : ""}</span>
              <span>{label}</span>
            </li>
          );
        })}
      </ol>

      <div className="rh-vibe-layout">
        <aside className="rh-vibe-history">
          <div className="rh-vibe-history-top"><span>任务历史</span></div>
          <button type="button" className={task === 0 ? "is-active" : ""} onClick={() => setTask(0)}>
            <strong>给独立开发者做一个记账工具，能分类、能看趋势</strong>
            <span className="rh-soft-pill">{stages[0] >= 5 ? "已交付" : "等你选"}</span>
          </button>
          <button type="button" className={task === 1 ? "is-active" : ""} onClick={() => setTask(1)}>
            <strong>把本周用户反馈整理成一份复盘文档</strong>
            <span className="rh-soft-pill">{stages[1] >= 5 ? "已交付" : "进行中"}</span>
          </button>
        </aside>

        <div className="rh-vibe-stream">
          <div className="rh-listeners">
            <span><AnimalAvatar kind="cat" hue="#38BDF8" size={24} />Ryen 在听</span>
            <span><AnimalAvatar kind={isLedger ? "dog" : "fox"} hue={isLedger ? "#60A5FA" : "#C084FC"} size={24} />{isLedger ? "工程师" : "文案"} 在听</span>
          </div>

          <div className="rh-row-self"><div className="rh-bubble-self">{isLedger ? "给独立开发者做一个记账工具，能分类、能看趋势" : "把本周用户反馈整理成一份复盘文档"}</div></div>
          <div className="rh-msg">
            <AnimalAvatar kind="cat" hue="#38BDF8" size={34} />
            <div className="rh-msg-body"><span className="rh-sender">Ryen</span><div className="rh-bubble-peer"><p>你最后想要个什么东西？</p></div></div>
          </div>
          {taskAnswers[0] && <div className="rh-row-self"><div className="rh-bubble-self">{taskAnswers[0]}</div></div>}

          {stage === 0 && (
            <div className="rh-option-block">
              <p>选一个就行，也可以自己写</p>
              <div className="rh-options">
                {VIBE_Q1.map((opt) => (
                  <button key={opt} type="button" onClick={() => choose(opt)}><i aria-hidden="true" />{opt}</button>
                ))}
              </div>
            </div>
          )}

          {stage >= 1 && stage < 2 && (
            <div className="rh-msg">
              <AnimalAvatar kind={isLedger ? "dog" : "fox"} hue={isLedger ? "#60A5FA" : "#C084FC"} size={34} />
              <div className="rh-msg-body"><span className="rh-sender">{isLedger ? "工程师" : "文案"}</span><div className="rh-bubble-peer"><p>这东西谁会用？</p></div></div>
            </div>
          )}
          {taskAnswers[1] && <div className="rh-row-self"><div className="rh-bubble-self">{taskAnswers[1]}</div></div>}

          {stage === 1 && (
            <div className="rh-option-block">
              <div className="rh-options">
                {VIBE_Q2.map((opt) => (
                  <button key={opt} type="button" onClick={() => choose(opt)}><i aria-hidden="true" />{opt}</button>
                ))}
              </div>
            </div>
          )}

          {stage === 2 && (
            <div className="rh-building-row"><span className="rh-typing-dots" aria-hidden="true"><i /><i /><i /></span>动手做与验收中：生成文件、跑交付检查…</div>
          )}

          {stage < 5 ? (
            <form className="rh-vibe-custom" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) { choose(custom.trim()); setCustom(""); } }}>
              <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="都不对？我自己说" aria-label="自定义回答" />
            </form>
          ) : (
            <div className="rh-deliver-card">
              <div className="rh-deliver-head">
                <div><strong>{isLedger ? (snap === 2 ? "记账工具" : "记账工具（初版快照）") : "用户反馈复盘"}</strong><span className="rh-beta-pill">{isLedger ? "软件" : "文档"}</span></div>
                <button type="button" className="rh-btn rh-btn-ghost" onClick={() => setFolderShown((v) => !v)}>打开文件夹</button>
              </div>
              <p className="rh-accept-line">通过 5 项交付验收</p>
              <div className="rh-snap-bar" aria-label="快照版本">
                <span>文件快照</span>
                <button type="button" aria-pressed={snap === 1} onClick={() => setSnap(1)}>v1 初版</button>
                <button type="button" aria-pressed={snap === 2} onClick={() => setSnap(2)}>v2 当前</button>
              </div>
              <ul className="rh-file-list">
                {files.map(([name, size]) => (
                  <li key={name}>
                    <span><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 2h6l3 3v9h-9V2Z" /><path d="M9.5 2v3h3M5.5 8h5M5.5 10.5h5" /></svg><code>{name}</code></span>
                    <small>{size}</small>
                  </li>
                ))}
              </ul>
              {folderShown && <p className="rh-folder-note">本机目录：~/RyHarness/deliveries/{isLedger ? `ledger-v${snap}` : "weekly-review"}（网页演示路径）</p>}
              <div className="rh-next-todos">
                <strong>接下来要做的事</strong>
                {(isLedger ? ["搭数据表与记账接口", "做收支流水页", "做分类与预算页", "做趋势图"] : ["归档本周反馈原文", "提炼高频问题", "对齐优先级", "同步给小组"]).map((label, i) => (
                  <label key={label}>
                    <input type="checkbox" checked={todos[i]} onChange={() => setTodos((t) => t.map((v, idx) => idx === i ? !v : v))} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      <p className="rh-demo-caption">交互演示 · 选项与交付物基于真实 RyVibe 流程模拟</p>
    </div>
  );
}

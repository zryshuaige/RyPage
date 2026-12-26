"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion } from "motion/react";
import { AnimalAvatar } from "./animal-avatar";
import {
  AGENTS,
  BASE_TOOLS,
  PLUGIN_DEFS,
  affinityTier,
  agentById,
  buildInitialChat,
  buildScenario,
  relayFullLabel,
  type AgentId,
  type ArtifactItem,
  type ChatItem,
  type Persona,
  type PluginId,
} from "./harness-data";
import { ChatView, VibeView } from "./harness-views";
import { ContactsView, PluginsView } from "./harness-panels";
import { EvidenceDisclosure } from "./evidence-disclosure";
import { StudyHeading } from "./study-heading";

type PageId = "chat" | "vibe" | "contacts" | "me";

const RAIL_ITEMS: readonly { id: PageId; label: string; icon: React.ReactNode }[] = [
  { id: "chat", label: "聊天", icon: <path d="M4 5.5h12a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 16 15.5H8l-3.5 3v-3H4a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 4 5.5Z" transform="translate(1 0)" /> },
  { id: "vibe", label: "RyVibe", icon: <path d="M9 2.5 10.7 7l4.5 1.7-4.5 1.7L9 15.2 7.3 10.4 2.8 8.7 7.3 7Z M15.5 11.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7Z" /> },
  { id: "contacts", label: "通讯录", icon: <><circle cx="6.5" cy="6.5" r="2.5" /><path d="M2 16c.5-2.8 2.2-4.2 4.5-4.2s4 1.4 4.5 4.2" /><circle cx="13.5" cy="7" r="2" /><path d="M12.5 12.3c2.4-.3 3.9 1 4.5 3.7" /></> },
  { id: "me", label: "我的", icon: <><circle cx="10" cy="6" r="2.8" /><path d="M4 17c.7-3.5 2.8-5.2 6-5.2s5.3 1.7 6 5.2" /></> },
];

const evidence = [
  { title: "Personality compiles into prompt", text: "外向、严谨、幽默、主动按 25/50/75 切成四档，连同生日、形象、口头禅与亲密度称呼逐字拼进系统提示。上面「通讯录」页实时展示的就是模型收到的那一段。" },
  { title: "Visible handoffs, guarded loops", text: "@ 点名直达指定成员，不点名则由总管读句调度；每次交接写成 relay 记录，互相推诿会被 loop-guard 拦下。会话、文件与记忆全部落在本机 SQLite。" },
  { title: "Real delivery & real plugin unload", text: "RyVibe 用用户的话把需求问清，交付验收通过才标完成并保留可回滚快照；Cordis 插件宿主在运行时挂载或卸下插件，工具与路由随之真实增减。" },
];

const TODO_LABELS = ["核对 3 条社区观点出处", "确认简报终稿格式", "归档本周共享文件"];
const MEMORY_SEED = ["偏好中文简报，结论先行", "重要数据保留原始来源链接"];

export function HarnessSection() {
  const [page, setPage] = useState<PageId>("chat");
  const [rhTheme, setRhTheme] = useState<"dark" | "light">("dark");
  const [asideOpen, setAsideOpen] = useState(true);
  const [selectedAgent, setSelectedAgent] = useState<AgentId>("ryen");
  const [personas, setPersonas] = useState<Record<AgentId, Persona>>(() =>
    Object.fromEntries(AGENTS.map((a) => [a.id, { ...a.persona }])) as Record<AgentId, Persona>,
  );
  const [plugins, setPlugins] = useState<Record<PluginId, boolean>>({ todo: true, ask: true, vibe: true, web: true, browser: true });
  const [chatItems, setChatItems] = useState<ChatItem[]>(buildInitialChat);
  const [draft, setDraft] = useState("");
  const [running, setRunning] = useState(false);
  const [speakingAgent, setSpeakingAgent] = useState<AgentId | null>(null);
  const [previewArtifact, setPreviewArtifact] = useState<ArtifactItem | null>(null);
  const [memoryNotes, setMemoryNotes] = useState<string[]>(MEMORY_SEED);
  const [todos, setTodos] = useState<boolean[]>([true, false, false]);
  const [relaysOpen, setRelaysOpen] = useState(false);

  const windowRef = useRef<HTMLDivElement>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const followChatRef = useRef(false);
  const inView = useInView(windowRef, { amount: 0.25 });
  const reducedMotion = useReducedMotion();
  const timerRef = useRef<number | null>(null);
  const fullRef = useRef<ChatItem[] | null>(null);
  const seqRef = useRef(1);

  const stopRun = useCallback(() => {
    if (timerRef.current !== null) { window.clearInterval(timerRef.current); timerRef.current = null; }
    fullRef.current = null;
    setRunning(false);
    setSpeakingAgent(null);
  }, []);

  useEffect(() => stopRun, [stopRun]);

  useEffect(() => {
    if (!inView && fullRef.current) {
      setChatItems(fullRef.current);
      stopRun();
    }
  }, [inView, stopRun]);

  useEffect(() => {
    if (followChatRef.current && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatItems]);

  const startScenario = useCallback((input: string) => {
    stopRun();
    followChatRef.current = true;
    seqRef.current += 1;
    const full = buildScenario(input, seqRef.current);
    setPage("chat");
    setPreviewArtifact(null);
    if (reducedMotion || !inView) {
      setChatItems(full);
      return;
    }
    setChatItems([full[0]]);
    fullRef.current = full;
    setRunning(true);
    let cursor = 1;
    timerRef.current = window.setInterval(() => {
      const item = full[cursor];
      setChatItems((prev) => [...prev, item]);
      setSpeakingAgent(item.kind === "agent" ? item.agent : null);
      cursor += 1;
      if (cursor >= full.length) stopRun();
    }, 680);
  }, [inView, reducedMotion, stopRun]);

  const sendFromChat = (text: string) => {
    if (!text.trim()) return;
    setDraft("");
    startScenario(text);
  };

  const triggerGuard = () => {
    stopRun();
    seqRef.current += 1;
    const base = `guard-${seqRef.current}`;
    setChatItems((prev) => [
      ...prev,
      { id: `${base}-r`, kind: "relay", from: "writing", to: "coding", reason: "loop-guard" },
      { id: `${base}-a`, kind: "agent", agent: "ryen", text: "两位先停一下——刚才出现了循环转交苗头，护栏已经拦下这次派工，结果直接交回给你。" },
    ]);
  };

  const handleFeedback = (agentId: AgentId, positive: boolean) => {
    setPersonas((prev) => ({ ...prev, [agentId]: { ...prev[agentId], affinity: Math.min(100, Math.max(0, prev[agentId].affinity + (positive ? 5 : -5))) } }));
    setSelectedAgent(agentId);
    const agent = agentById(agentId);
    const note = positive
      ? `你认可了${agent.name}的回答：这类协作方式已记入经验手册`
      : `你点踩了${agent.name}的回答：下次减少类似表达并重新召回记忆`;
    setMemoryNotes((prev) => [note, ...prev.filter((n) => n !== note)].slice(0, 3));
  };

  const togglePlugin = (id: PluginId) => {
    setPlugins((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      if (!next.vibe && page === "vibe") setPage("chat");
      return next;
    });
  };

  const handleMention = (agentId: AgentId) => {
    setDraft(`@${agentById(agentId).name} `);
    setSelectedAgent(agentId);
    setPage("chat");
  };

  const handleSelectAgent = (agentId: AgentId) => {
    setSelectedAgent(agentId);
  };

  const relays = chatItems.filter((m) => m.kind === "relay");
  const artifacts = chatItems.flatMap((m) => (m.kind === "agent" && m.artifact ? [m.artifact] : []));
  const activeProfile = agentById(speakingAgent ?? selectedAgent);
  const activeAffinity = personas[activeProfile.id].affinity;
  const mountedCount = BASE_TOOLS.length + PLUGIN_DEFS.filter((d) => plugins[d.id]).reduce((sum, d) => sum + d.tools.length, 0);

  return (
    <section id="ryharness" className="product-study harness-study" aria-labelledby="ryharness-title">
      <StudyHeading
        id="ryharness-title"
        eyebrow="Local-first AI teammates"
        name="RyHarness"
        title="一群有人格、有记忆、会互相搭话的同事。"
        description="住在自己电脑里的 AI 小队：四根滑杆决定说话方式，群聊里看得见接力，一句话的需求最后落成可回滚的文件。"
        status="开发者预览 0.5.1"
        category="Personal AI workforce on your own machine"
        flow={["说出需求", "人格接力与记忆", "验收与文件快照"]}
        href="https://github.com/zryshuaige/RyHarness"
      />

      <div className="rh-window" data-rh-theme={rhTheme} ref={windowRef}>
        <div className="rh-titlebar">
          <div className="rh-title-brand"><AnimalAvatar kind="cat" hue="#F59E0B" size={24} /><strong>RyHarness</strong><span className="rh-beta-pill">0.5.1</span></div>
          <div className="rh-search-pill" aria-hidden="true"><svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg><span>搜索会话与消息</span><kbd>Ctrl K</kbd></div>
          <div className="rh-title-actions">
            <button type="button" className="rh-btn rh-btn-ghost" aria-pressed={asideOpen} onClick={() => setAsideOpen((v) => !v)}>侧栏</button>
            <button type="button" className="rh-btn rh-btn-ghost" onClick={() => setRhTheme((t) => t === "dark" ? "light" : "dark")} aria-label="切换 RyHarness 窗口主题">
              <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {rhTheme === "dark" ? <><circle cx="10" cy="10" r="3.8" /><path d="M10 1.8v2M10 16.2v2M1.8 10h2M16.2 10h2M4.2 4.2l1.4 1.4M14.4 14.4l1.4 1.4M15.8 4.2l-1.4 1.4M5.6 14.4l-1.4 1.4" /></> : <path d="M15.5 12.5A6.5 6.5 0 0 1 7.5 4.5a6.5 6.5 0 1 0 8 8Z" />}
              </svg>
              {rhTheme === "dark" ? "浅色" : "深色"}
            </button>
          </div>
        </div>

        <div className={`rh-body${asideOpen ? " has-aside" : ""}`}>
          <nav className="rh-rail" aria-label="RyHarness 页面导航">
            {RAIL_ITEMS.filter((item) => item.id !== "vibe" || plugins.vibe).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`rh-rail-btn${page === item.id ? " is-active" : ""}`}
                aria-current={page === item.id ? "page" : undefined}
                onClick={() => setPage(item.id)}
              >
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{item.icon}</svg>
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="rh-main">
            {page === "chat" && (
              <ChatView
                ref={chatScrollRef}
                items={chatItems}
                running={running}
                speakingAgent={speakingAgent}
                draft={draft}
                onDraft={setDraft}
                onSend={sendFromChat}
                onStop={stopRun}
                onGuard={triggerGuard}
                onFeedback={handleFeedback}
                onPreview={setPreviewArtifact}
              />
            )}
            {page === "vibe" && plugins.vibe && <VibeView />}
            {page === "contacts" && (
              <ContactsView
                personas={personas}
                selectedAgent={selectedAgent}
                onSelect={handleSelectAgent}
                onChangePersona={(id, next) => setPersonas((prev) => ({ ...prev, [id]: next }))}
                onMention={(agent) => handleMention(agent.id)}
              />
            )}
            {page === "me" && <PluginsView plugins={plugins} onToggle={togglePlugin} />}
          </div>

          {asideOpen && (
            <aside className="rh-aside" aria-label="会话检查器">
              {previewArtifact ? (
                <div className="rh-preview-pane">
                  <div className="rh-aside-head"><strong>文件预览</strong><button type="button" className="rh-close-btn" aria-label="关闭预览" onClick={() => setPreviewArtifact(null)}>×</button></div>
                  <div className="rh-preview-file-head"><strong>{previewArtifact.name}</strong><span>{previewArtifact.size}</span></div>
                  <pre className="rh-preview-body">{previewArtifact.preview}</pre>
                </div>
              ) : (
                <>
                  <div className="rh-aside-head"><strong>会话工作区</strong><span className="rh-local-dot"><i aria-hidden="true" />本机</span></div>

                  <section className="rh-aside-block">
                    <h4>调度轨迹</h4>
                    <p className="rh-relay-summary">{relays.length} 次派工 · 最后由 {relays.length ? agentById(relays[relays.length - 1].to).name : "—"} 交付</p>
                    <button type="button" className="rh-text-toggle" aria-expanded={relaysOpen} onClick={() => setRelaysOpen((v) => !v)}>{relaysOpen ? "收起明细" : "展开明细"}</button>
                    {relaysOpen && (
                      <ul className="rh-relay-list">
                        {relays.map((r) => <li key={r.id}><span className={r.reason === "loop-guard" ? "is-guard-dot" : ""} />{relayFullLabel(r.reason, r.to)}</li>)}
                      </ul>
                    )}
                  </section>

                  <section className="rh-aside-block">
                    <h4>待办</h4>
                    {plugins.todo ? (
                      <div className="rh-aside-todos">
                        {TODO_LABELS.map((label, i) => (
                          <label key={label}>
                            <input type="checkbox" checked={todos[i]} onChange={() => setTodos((t) => t.map((v, idx) => idx === i ? !v : v))} />
                            <span>{label}</span>
                          </label>
                        ))}
                      </div>
                    ) : (
                      <div className="rh-unloaded-note"><p>待办插件已关闭，清单与工具一起下线。</p><button type="button" onClick={() => setPage("me")}>去插件页开启</button></div>
                    )}
                  </section>

                  <section className="rh-aside-block">
                    <div className="rh-aside-subhead"><h4>产物</h4><span>{artifacts.length}</span></div>
                    {artifacts.length > 0 ? (
                      <div className="rh-aside-artifacts">
                        {artifacts.slice(-3).map((a) => (
                          <button key={a.name} type="button" onClick={() => setPreviewArtifact(a)}>
                            <span><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }}><path d="M3.5 2h6l3 3v9h-9V2Z" /></svg>{a.name}</span><small>预览</small>
                          </button>
                        ))}
                      </div>
                    ) : <p className="rh-muted-line">产物落盘后出现在这里</p>}
                  </section>

                  <section className="rh-aside-block">
                    <div className="rh-aside-subhead"><h4>记忆与关系</h4><span>{activeProfile.name}</span></div>
                    <div className="rh-affinity-line"><span>亲密度 {activeAffinity}/100</span><b>{affinityTier(activeAffinity).label}</b></div>
                    <div className="rh-affinity-track"><i style={{ width: `${activeAffinity}%` }} /></div>
                    <ul className="rh-memory-list">{memoryNotes.map((note) => <li key={note}>{note}</li>)}</ul>
                  </section>
                  <p className="rh-aside-foot">当前挂载工具 {mountedCount} 个</p>
                </>
              )}
            </aside>
          )}
        </div>
      </div>

      <EvidenceDisclosure items={evidence} />
    </section>
  );
}

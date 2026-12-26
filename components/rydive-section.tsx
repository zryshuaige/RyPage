"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion } from "motion/react";
import { EvidenceDisclosure } from "./evidence-disclosure";
import { StudyHeading } from "./study-heading";
import { DiveDesktopScene, type DiveWindowId } from "./rydive-scene";
import { RydiveReplay } from "./rydive-replay";

type DiveTaskId = "note" | "files" | "settings";
type EffectName = "openNotepad" | "openFiles" | "openReport" | "openSettings" | "save" | "focusOn";
type BasePhase = "PLAN" | "GROUND" | "ACT" | "DONE";
type Phase = BasePhase | "LISTEN" | "PAUSE" | "END";

type RawStep = {
  dur: number;
  phase: BasePhase;
  actionText: string;
  tool?: Record<string, unknown>;
  target?: { x: number; y: number };
  typeText?: string;
  effect?: EffectName;
  click?: boolean;
};
type Step = RawStep & { start: number };

const DEFAULT_NOTE_TEXT = "本周发布会三个重点\n1. 纯本地流式感知，画面不出设备\n2. 单轨规划，每一步都快一点\n3. 语音随时插话打断";

function rawSteps(task: DiveTaskId, noteText: string): RawStep[] {
  if (task === "files") {
    return [
      { dur: 1.2, phase: "PLAN", actionText: "观察桌面最新保留帧，定位「项目资料」文件夹" },
      { dur: 1.0, phase: "ACT", actionText: "双击桌面「项目资料」图标", target: { x: 5.2, y: 59 }, effect: "openFiles", click: true, tool: { action: "double_click", coordinate: [52, 590] } },
      { dur: 1.2, phase: "PLAN", actionText: "文件夹窗口已打开，规划下一步打开哪份文件" },
      { dur: 1.0, phase: "ACT", actionText: "双击 benchmark-report.md 第一行", target: { x: 26, y: 50 }, effect: "openReport", click: true, tool: { action: "double_click", coordinate: [260, 500] } },
      { dur: 0.8, phase: "DONE", actionText: "报告窗口已可见，任务直接结束（不再多点一次）", tool: { action: "terminate", status: "success" } },
    ];
  }
  if (task === "settings") {
    return [
      { dur: 1.2, phase: "PLAN", actionText: "观察桌面，找到「设置」入口" },
      { dur: 1.0, phase: "ACT", actionText: "单击桌面「设置」图标", target: { x: 5.2, y: 73 }, effect: "openSettings", click: true, tool: { action: "left_click", coordinate: [52, 730] } },
      { dur: 1.2, phase: "PLAN", actionText: "设置主界面已加载，查找专注助手开关" },
      { dur: 1.0, phase: "ACT", actionText: "点击「减少干扰通知」右侧开关", target: { x: 77, y: 52 }, effect: "focusOn", click: true, tool: { action: "left_click", coordinate: [770, 520] } },
      { dur: 0.8, phase: "DONE", actionText: "开关已切换为开启，输出成功状态", tool: { action: "terminate", status: "success" } },
    ];
  }
  return [
    { dur: 1.2, phase: "PLAN", actionText: "读取最新保留帧：桌面上有记事本图标，规划双击" },
    { dur: 1.0, phase: "ACT", actionText: "双击桌面「记事本」图标", target: { x: 5.2, y: 45 }, effect: "openNotepad", click: true, tool: { action: "double_click", coordinate: [52, 450] } },
    { dur: 1.1, phase: "PLAN", actionText: "记事本已出现，决定点击正文输入区" },
    { dur: 0.9, phase: "ACT", actionText: "单击记事本正文空白处聚焦", target: { x: 48, y: 62 }, click: true, tool: { action: "left_click", coordinate: [480, 620] } },
    { dur: 0.6, phase: "PLAN", actionText: "输入区已聚焦，生成要写入的中文文本" },
    { dur: 3.2, phase: "ACT", actionText: "在正文逐字输入备忘内容", target: { x: 48, y: 62 }, typeText: noteText, tool: { action: "type", text: noteText } },
    { dur: 0.8, phase: "ACT", actionText: "按下 Ctrl+S 保存到本机磁盘", target: { x: 48, y: 62 }, effect: "save", tool: { action: "key", keys: ["ctrl", "s"] } },
    { dur: 0.8, phase: "DONE", actionText: "文件已落盘，直接终止任务", tool: { action: "terminate", status: "success" } },
  ];
}

function buildScript(task: DiveTaskId, zoomIn: boolean, noteText: string): Step[] {
  const base = rawSteps(task, noteText);
  const list: RawStep[] = zoomIn
    ? base.flatMap((s) => s.click && s.target
      ? [{ dur: 0.85, phase: "GROUND" as const, actionText: "Zoom In：2MP 局部裁切 → Ground 精定位", target: s.target, tool: { action: "mouse_move", coordinate: [Math.round(s.target.x * 10), Math.round(s.target.y * 10)] } }, s]
      : [s])
    : base;
  let cursor = 0;
  return list.map((s) => { const step = { ...s, start: cursor }; cursor += s.dur; return step; });
}

function activeIndexAt(steps: Step[], t: number): number {
  for (let i = steps.length - 1; i >= 0; i -= 1) if (t >= steps[i].start - 1e-4) return i;
  return -1;
}

const glideOf = (s: Step) => Math.min(0.5, s.dur * 0.6);
const easeOut = (p: number) => 1 - (1 - p) ** 3;

function pointerAt(steps: Step[], idx: number, t: number): { x: number; y: number } {
  const fallback = { x: 46, y: 82 };
  if (idx < 0) return fallback;
  let cur: Step | undefined;
  for (let i = idx; i >= 0; i -= 1) if (steps[i].target) { cur = steps[i]; break; }
  if (!cur?.target) return fallback;
  const target = cur.target;
  let prev = fallback;
  for (let i = steps.indexOf(cur) - 1; i >= 0; i -= 1) {
    const p = steps[i].target;
    if (p) { prev = p; break; }
  }
  const local = t - cur.start;
  const g = cur.phase === "GROUND" ? cur.dur : glideOf(cur);
  const p = easeOut(Math.min(1, local / g));
  return { x: prev.x + (target.x - prev.x) * p, y: prev.y + (target.y - prev.y) * p };
}

const effectTime = (s: Step) => s.start + glideOf(s) * 0.85;

function isDirtyAt(steps: Step[], t: number): boolean {
  return steps.some((s) => s.phase === "ACT" && (s.click || s.typeText || s.effect) && t >= s.start + glideOf(s) * 0.6 && t <= s.start + s.dur + 0.25);
}

const dimensions = [
  {
    id: "model",
    name: "Model",
    label: "模型与本地推理",
    pill: "2B · Q4_K_M",
    points: [
      { lead: "GUI-Owl-1.5-2B 主力模型", text: "通过 llama.cpp 常驻本地推理，默认 Q4_K_M 量化（可切 BF16），8GB 显存即可运行，不调用任何云端 API。" },
      { lead: "一个模型承担两种视觉角色", text: "默认作为 Planner 直出粗坐标（6 动作协议，0–1000 坐标系）；开启 Zoom In 时兼作 Ground，在 2MP 局部裁切里做精定位。" },
      { lead: "纯 CPU 本地语音感知", text: "Silero VAD 快线程切句，SenseVoice-Small int8 负责转写；语音模型跑在 CPU 上，不抢占视觉模型的 GPU 推理。" },
    ],
  },
  {
    id: "harness",
    name: "Harness",
    label: "单轨运行时与全双工交互",
    pill: "0 Verifier",
    points: [
      { lead: "单轨 Loop，每步只规划一次", text: "取最新帧 → 一次 Planner → 可选精定位 → 执行；无 Verifier 复核、无解析纠错重调、无 Python 规则兜底点击。" },
      { lead: "全双工并发，随时插话打断", text: "画面采集与去重持续泵送，size-1 最新槽只交最新未读帧；语音旁路说话期间软暂停执行器，打字或 Esc 可随时打断当前请求并留在同一会话。" },
      { lead: "事件溯源与防入镜悬浮层", text: "动作先写 events.jsonl 再经纯 reducer 投影，SSE 同一份账本驱动主窗、胶囊与三流复盘；Content Protection 让胶囊与准星不进模型截图。" },
    ],
  },
] as const;

const evidence = [
  { title: "Single-track loop", text: "每一步最多调用一次 Planner 决定动作并直接执行，不做 Verifier 复核、不做解析纠错二次调用、不用 Python 规则替模型兜底点击。把省下来的延迟留给下一次真实画面。" },
  { title: "Dirty rectangles & size-1 latest slot", text: "DXGI 脏矩形配合 320px 探针变化率滤掉静止帧，只保留真正变化的画面；处理结果写入 size-1 最新槽并配单调游标，Planner 永远不会重复消费同一帧，也不会排队看旧画面。" },
  { title: "Local voice & event-sourced replay", text: "语音在本机 CPU 完成 Silero VAD 切句与 SenseVoice-Small int8 转写，说话期间软暂停执行器；所有状态先写 events.jsonl 再经纯 reducer 投影，主窗口、胶囊与三流复盘共享同一本账。" },
];

const PRESETS: readonly { id: DiveTaskId; label: string; desc: string }[] = [
  { id: "note", label: "记事本写备忘并保存", desc: "双击图标 → 聚焦 → type → Ctrl+S" },
  { id: "files", label: "打开 benchmark 报告", desc: "打开文件夹 → 双击报告 → 可见即完成" },
  { id: "settings", label: "开启专注助手", desc: "打开设置 → 点击右侧开关" },
];

export function RydiveSection() {
  const [mode, setMode] = useState<"live" | "replay">("live");
  const [task, setTask] = useState<DiveTaskId>("note");
  const [zoomIn, setZoomIn] = useState(false);
  const [script, setScript] = useState<Step[]>(() => buildScript("note", false, DEFAULT_NOTE_TEXT));
  const [taskTime, setTaskTime] = useState(0);
  const [runActive, setRunActive] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [voicePhase, setVoicePhase] = useState<"off" | "speaking" | "transcribing">("off");
  const [goalLabel, setGoalLabel] = useState("把本周发布会重点写进记事本并保存");
  const [draft, setDraft] = useState("");
  const [manualWin, setManualWin] = useState<DiveWindowId | null>(null);
  const [lanes, setLanes] = useState<{ seq: number; kept: boolean; planned: boolean }[]>([]);

  const boxRef = useRef<HTMLDivElement>(null);
  const inView = useInView(boxRef, { amount: 0.25 });
  const reducedMotion = useReducedMotion();
  const seqRef = useRef(0);
  const lastPlanStepRef = useRef(-1);
  const voiceTimersRef = useRef<number[]>([]);
  const autoPlayedRef = useRef(false);

  const duration = Math.round((script[script.length - 1].start + script[script.length - 1].dur) * 10) / 10;
  const idx = activeIndexAt(script, taskTime);
  const currentStep = idx >= 0 ? script[idx] : null;
  const pointer = pointerAt(script, idx, taskTime);

  const clearVoiceTimers = () => {
    voiceTimersRef.current.forEach((id) => window.clearTimeout(id));
    voiceTimersRef.current = [];
  };

  const beginTask = useCallback((nextTask: DiveTaskId, overrideNote: string | null, nextZoom?: boolean) => {
    voiceTimersRef.current.forEach((id) => window.clearTimeout(id));
    voiceTimersRef.current = [];
    setVoicePhase("off");
    const noteText = overrideNote ?? DEFAULT_NOTE_TEXT;
    const nextScript = buildScript(nextTask, nextZoom ?? zoomIn, noteText);
    const total = Math.round((nextScript[nextScript.length - 1].start + nextScript[nextScript.length - 1].dur) * 10) / 10;
    lastPlanStepRef.current = -1;
    setTask(nextTask);
    setScript(nextScript);
    setManualWin(null);
    setSessionEnded(false);
    setInterrupted(false);
    setGoalLabel(overrideNote ? overrideNote.replace("\n", " ").slice(0, 22) : PRESETS.find((p) => p.id === nextTask)?.label ?? "本地桌面任务");
    if (reducedMotion) {
      setTaskTime(total);
      setRunActive(false);
    } else {
      setTaskTime(0);
      setRunActive(true);
    }
  }, [reducedMotion, zoomIn]);

  useEffect(() => () => voiceTimersRef.current.forEach((id) => window.clearTimeout(id)), []);

  useEffect(() => {
    if (!inView || autoPlayedRef.current) return;
    autoPlayedRef.current = true;
    beginTask("note", null);
  }, [inView, beginTask]);

  const liveRef = useRef({ taskTime, script, runActive, voicePhase });
  useEffect(() => { liveRef.current = { taskTime, script, runActive, voicePhase }; });

  useEffect(() => {
    if (!inView || mode !== "live") return;
    const id = window.setInterval(() => {
      const live = liveRef.current;
      const t = live.taskTime;
      const activeIdx = activeIndexAt(live.script, t);
      const kept = live.voicePhase === "off" && isDirtyAt(live.script, t);
      let planned = false;
      if (live.runActive && live.voicePhase === "off" && activeIdx >= 0 && lastPlanStepRef.current !== activeIdx) {
        lastPlanStepRef.current = activeIdx;
        planned = true;
      }
      seqRef.current += 1;
      const cell = { seq: seqRef.current, kept, planned };
      setLanes((prev) => [...prev.slice(-27), cell]);
      if (live.runActive && live.voicePhase === "off") {
        const total = Math.round((live.script[live.script.length - 1].start + live.script[live.script.length - 1].dur) * 10) / 10;
        setTaskTime((prev) => Math.min(total, Math.round((prev + 0.2) * 10) / 10));
        if (live.taskTime + 0.2 >= total - 1e-4) { setTaskTime(total); setRunActive(false); }
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [inView, mode]);

  const stopRun = () => {
    if (!runActive) return;
    setRunActive(false);
    setInterrupted(true);
  };

  const endSession = () => {
    setRunActive(false);
    setInterrupted(false);
    setSessionEnded(true);
    clearVoiceTimers();
    setVoicePhase("off");
  };

  const startVoice = () => {
    clearVoiceTimers();
    if (voicePhase !== "off") { setVoicePhase("off"); return; }
    setSessionEnded(false);
    setInterrupted(false);
    setVoicePhase("speaking");
    const t1 = window.setTimeout(() => setVoicePhase("transcribing"), 1500);
    const t2 = window.setTimeout(() => {
      setVoicePhase("off");
      beginTask("note", "今晚八点产品评审，带上发布检查清单");
    }, 2400);
    voiceTimersRef.current = [t1, t2];
  };

  const submitCustom = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setDraft("");
    if (/文件|报告|benchmark|资料/i.test(clean)) beginTask("files", null);
    else if (/设置|专注|通知|开关/i.test(clean)) beginTask("settings", null);
    else if (/周报|简报|三个重点/.test(clean)) beginTask("note", null);
    else beginTask("note", clean.slice(0, 80));
  };

  const hasEffect = (effect: EffectName) => script.some((s) => s.effect === effect && taskTime >= effectTime(s));
  const typeStep = script.find((s) => s.typeText);
  let typedText = "";
  if (typeStep && typeStep.typeText) {
    const full = typeStep.typeText;
    const p = Math.max(0, Math.min(1, (taskTime - typeStep.start) / typeStep.dur));
    typedText = full.slice(0, Math.floor(p * full.length));
  }

  const notepadOpen = manualWin ? manualWin === "notepad" : hasEffect("openNotepad");
  const filesOpen = manualWin ? manualWin === "files" : hasEffect("openFiles");
  const settingsOpen = manualWin ? manualWin === "settings" : hasEffect("openSettings");

  const phase: Phase = sessionEnded ? "END" : voicePhase !== "off" ? "PAUSE" : runActive && currentStep ? currentStep.phase : interrupted ? "LISTEN" : taskTime >= duration - 1e-3 && taskTime > 0 ? "DONE" : "LISTEN";
  const working = phase === "PLAN" || phase === "GROUND" || phase === "ACT";
  const reticleVisible = phase === "ACT" || phase === "GROUND";
  const showZoomLoupe = phase === "GROUND" && currentStep?.target;

  let activityText = "";
  let activityKind: "normal" | "done" | "pause" = "normal";
  if (voicePhase === "speaking") { activityText = "正在听你说话 · 本地 VAD 切句，Executor 已软暂停"; activityKind = "pause"; }
  else if (voicePhase === "transcribing") { activityText = "SenseVoice-Small int8 转写中（纯 CPU，不联网）"; activityKind = "pause"; }
  else if (runActive && currentStep) activityText = currentStep.actionText;
  else if (interrupted) { activityText = "已打断当前请求 · 按键已逆序释放 · 回到监听"; activityKind = "pause"; }
  else if (phase === "DONE") { activityText = "已完成：动作落地并通过模型自检，全程本地推理"; activityKind = "done"; }

  const lastToolStep = (() => {
    for (let i = idx; i >= 0; i -= 1) if (script[i].tool) return script[i];
    return null;
  })();

  const keptNow = lanes.filter((c) => c.kept).length;
  const cells = Array.from({ length: 28 }, (_, i) => lanes[i - (28 - lanes.length)] ?? null);

  return (
    <section id="rydive" className="product-study rydive-study" aria-labelledby="rydive-title">
      <StudyHeading
        id="rydive-title"
        eyebrow="Local full-duplex inference agent"
        name="RyDive"
        title="本地全双工推理 Agent。"
        description="感知、思考、执行与倾听在同一条本机链路上并发流动：画面采集不中断，模型逐帧规划不停顿，语音随时插话软暂停，一句话或 Esc 就能打断当前动作。"
        status="私有研发中"
      />

      <div className="rd-dimensions" aria-label="Model 与 Harness 双维度概述">
        {dimensions.map((dim) => (
          <section key={dim.id} className={`rd-dim rd-dim-${dim.id}`}>
            <header className="rd-dim-head">
              <div><strong>{dim.name}</strong><span>{dim.label}</span></div>
              <span className="rd-dim-pill">{dim.pill}</span>
            </header>
            <ul className="rd-dim-list">
              {dim.points.map((pt) => (
                <li key={pt.lead}><strong>{pt.lead}</strong><p>{pt.text}</p></li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className="rd-lab" ref={boxRef}>
        <div className="rd-mode-bar">
          <div className="rd-seg" role="group" aria-label="演示模式">
            <button type="button" aria-pressed={mode === "live"} onClick={() => setMode("live")}>实时舞台</button>
            <button type="button" aria-pressed={mode === "replay"} onClick={() => { stopRun(); setMode("replay"); }}>三流时间线复盘</button>
          </div>
          <span className="rd-local-pill"><i aria-hidden="true" />llama.cpp · GUI-Owl-1.5-2B · Q4_K_M</span>
        </div>

        {mode === "replay" ? (
          <RydiveReplay />
        ) : (
          <>
            <div className="rd-stage-grid">
              <div className="rd-screen-wrap">
                <div className="rd-screen">
                  <DiveDesktopScene
                    notepadOpen={notepadOpen}
                    notepadText={typedText}
                    saved={hasEffect("save")}
                    filesOpen={filesOpen}
                    reportOpen={manualWin ? false : hasEffect("openReport")}
                    settingsOpen={settingsOpen}
                    focusOn={hasEffect("focusOn")}
                    onIconClick={(id) => { if (!runActive && voicePhase === "off" && !sessionEnded) setManualWin((m) => m === id ? null : id); }}
                  />

                  {!sessionEnded && (
                    <div className="rd-hud" aria-hidden="true">
                      <div className="rd-corners"><i /><i /><i /><i /></div>
                      <div className={`rd-reticle${reticleVisible ? " is-visible" : ""}`} style={{ left: `${pointer.x}%`, top: `${pointer.y}%` }}>
                        <i />
                      </div>
                      {phase === "ACT" && currentStep?.click && taskTime - currentStep.start > glideOf(currentStep) * 0.7 && (
                        <span key={`click-${idx}`} className="rd-click-ripple" style={{ left: `${pointer.x}%`, top: `${pointer.y}%` }} />
                      )}
                      {phase === "ACT" && currentStep?.effect === "save" && (
                        <span className="rd-keycap" style={{ left: `${pointer.x}%`, top: `${pointer.y}%` }}>Ctrl + S</span>
                      )}
                      {showZoomLoupe && currentStep?.target && (
                        <div className="rd-zoom-loupe" style={{ left: `${currentStep.target.x}%`, top: `${currentStep.target.y}%` }}>
                          <span>2MP 裁切精定位</span>
                          <i className="rd-loupe-h" /><i className="rd-loupe-v" />
                        </div>
                      )}
                    </div>
                  )}

                  <div className={`rd-livebar${sessionEnded ? " is-ended" : ""}`}>
                    {activityText && !sessionEnded && (
                      <div className={`rd-activity is-${activityKind}`}>
                        <div className="rd-act-head">
                          <span className="rd-act-dot" />
                          <strong>RYDIVE LIVE</strong>
                          <span className="rd-act-phase">{phase}{voicePhase === "speaking" ? " · 说话中" : voicePhase === "transcribing" ? " · 转写中" : ""}</span>
                          <button type="button" className={`rd-mic-mini${voicePhase !== "off" ? " is-on" : ""}`} aria-label="结束语音输入" onClick={() => { clearVoiceTimers(); setVoicePhase("off"); }}>
                            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><rect x="5.5" y="2" width="5" height="8" rx="2.5" /><path d="M3 7.5a5 5 0 0 0 10 0M8 12.5V14" /></svg>
                          </button>
                          <button type="button" className="rd-close-mini" aria-label="结束会话并解锁桌面" onClick={endSession}>×</button>
                        </div>
                        <p>{activityText}</p>
                      </div>
                    )}

                    {sessionEnded ? (
                      <div className="rd-prompt rd-prompt-ended">
                        <span className="rd-ended-text">会话已结束 · 桌面已解锁</span>
                        <button type="button" className="rd-restart-btn" onClick={() => beginTask(task, null)}>重新开始</button>
                      </div>
                    ) : (
                      <form className={`rd-prompt${working ? " is-working" : ""}`} onSubmit={(e) => { e.preventDefault(); submitCustom(draft); }}>
                        <span className={`rd-phase-chip phase-${phase.toLowerCase()}`}>
                          <span className="rd-wave" aria-hidden="true"><i /><i /><i /><i /></span>
                          {phase}
                        </span>
                        <span className="rd-goal" title={goalLabel}><b>目标</b><span>{goalLabel}</span></span>
                        <input
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          placeholder={voicePhase === "transcribing" ? "今晚八点产品评审，带上发布检查清单" : "说点什么，或直接打字下指令…"}
                          aria-label="RyDive 实时指令输入"
                        />
                        <button type="button" className={`rd-mic-btn${voicePhase !== "off" ? " is-speaking" : ""}`} aria-label="模拟本地语音输入" aria-pressed={voicePhase !== "off"} onClick={startVoice}>
                          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><rect x="5.5" y="2" width="5" height="8" rx="2.5" /><path d="M3 7.5a5 5 0 0 0 10 0M8 12.5V14" /></svg>
                        </button>
                        <button type="button" className="rd-stop-btn" onClick={runActive ? stopRun : endSession}>{runActive ? "停止" : "结束"}</button>
                      </form>
                    )}
                  </div>
                </div>
                <p className="rd-caption">可点击左侧桌面图标手动开窗；胶囊与准星受 Content Protection 保护，不会进入模型截图。桌面内容仅作交互模拟。</p>
              </div>

              <aside className="rd-inspector" aria-label="Planner 决策面板">
                <div className="rd-insp-head">
                  <div><strong>单轨 Planner</strong><span>每步最多 1 次调用</span></div>
                  <span className={`rd-status-dot${working ? " is-busy" : ""}`}>{phase}</span>
                </div>

                <div className="rd-action-box">
                  <span>Action</span>
                  <p>{runActive && currentStep ? currentStep.actionText : sessionEnded ? "会话已结束" : phase === "DONE" ? "Task already completed" : "等待指令或本地语音"}</p>
                </div>

                <div className="rd-json-box">
                  <div><span>{phase === "PLAN" ? "Planner 观察中 · 最近一次输出" : "computer_use 调用"}</span><code>0–1000</code></div>
                  <pre>{lastToolStep?.tool ? `<tool_call>\n${JSON.stringify(lastToolStep.tool, null, 2)}\n</tool_call>` : "读取 size-1 槽中的最新保留帧…"}</pre>
                </div>

                <div className="rd-zoom-row">
                  <div><strong>Zoom In 精定位</strong><small>开启后先裁切局部再定位</small></div>
                  <button type="button" role="switch" aria-checked={zoomIn} aria-label="Zoom In 精定位开关" className={`rd-toggle${zoomIn ? " is-on" : ""}`} onClick={() => {
                    const next = !zoomIn;
                    setZoomIn(next);
                    beginTask(task, null, next);
                  }}><i /></button>
                </div>

                <div className="rd-task-list" aria-label="选择演示任务">
                  {PRESETS.map((p) => (
                    <button key={p.id} type="button" className={task === p.id && !sessionEnded ? "is-active" : ""} onClick={() => beginTask(p.id, null)}>
                      <strong>{p.label}</strong><small>{p.desc}</small>
                    </button>
                  ))}
                </div>
              </aside>
            </div>

            <div className="rd-pipeline" aria-label="三条视频线实时状态">
              <div className="rd-pipe-head">
                <strong>三条视频线 + 单轨 Loop</strong>
                <span>最近 {lanes.length} 帧：保留 <b>{keptNow}</b> · 丢弃 <b>{lanes.length - keptNow}</b></span>
              </div>

              <div className="rd-lane">
                <div className="rd-lane-label"><strong>Line 1 · 原始采集</strong><small>DxgiStream 固定 5 fps 泵</small></div>
                <div className="rd-lane-cells">
                  {cells.map((c, i) => <i key={i} className={`rd-cell is-cap${c ? " has-frame" : ""}${c?.kept ? " is-dirty" : ""}`} title={c ? `seq #${c.seq}` : "等待帧"} />)}
                </div>
              </div>

              <div className="rd-lane">
                <div className="rd-lane-label"><strong>Line 2 · 变化去重</strong><small>脏矩形门 + 320px 探针</small></div>
                <div className="rd-lane-cells">
                  {cells.map((c, i) => <i key={i} className={`rd-cell ${c ? (c.kept ? "is-kept" : "is-drop") : ""}`} title={c ? `seq #${c.seq} · ${c.kept ? "保留" : "丢弃"}` : ""} />)}
                </div>
              </div>

              <div className="rd-lane">
                <div className="rd-lane-label"><strong>Line 3 · 单轨规划</strong><small>size-1 最新槽 · 单调游标</small></div>
                <div className="rd-lane-cells">
                  {cells.map((c, i) => <i key={i} className={`rd-cell${c?.planned ? " is-plan" : c?.kept ? " is-slot" : ""}`} title={c?.planned ? "触发一次 Planner 调用" : c?.kept ? "槽内保留帧，未重复触发" : ""} />)}
                </div>
              </div>

              <p className="rd-pipe-legend">实心蓝 = 变化帧写入最新槽 · 暗格 = 静止帧丢弃 · 亮环 = 触发一次 Planner（0 次 Verifier 复核）</p>
            </div>
          </>
        )}
      </div>

      <EvidenceDisclosure items={evidence} />
    </section>
  );
}

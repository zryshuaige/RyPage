"use client";

import { useState } from "react";
import { AnimalAvatar } from "./animal-avatar";
import {
  AGENTS,
  BASE_TOOLS,
  PLUGIN_DEFS,
  TRAIT_META,
  affinityTier,
  agentById,
  composePersonaPrompt,
  suggestTemperature,
  traitBand,
  type AgentId,
  type AgentProfile,
  type Persona,
  type PluginId,
} from "./harness-data";

type ContactsViewProps = {
  personas: Record<AgentId, Persona>;
  selectedAgent: AgentId;
  onSelect: (id: AgentId) => void;
  onChangePersona: (id: AgentId, next: Persona) => void;
  onMention: (agent: AgentProfile) => void;
};

export function ContactsView({ personas, selectedAgent, onSelect, onChangePersona, onMention }: ContactsViewProps) {
  const [copied, setCopied] = useState(false);
  const current = agentById(selectedAgent);
  const p = personas[selectedAgent];
  const tier = affinityTier(p.affinity);
  const prompt = composePersonaPrompt(current, p);

  return (
    <div className="rh-page rh-contacts">
      <div className="rh-page-head">
        <div className="rh-contacts-title"><strong>通讯录</strong><span>{AGENTS.length}</span><small>首启就位的小队成员</small></div>
        <span className="rh-local-badge">资料只存在本机</span>
      </div>

      <div className="rh-contact-grid">
        {AGENTS.map((agent) => {
          const ap = personas[agent.id];
          const ext = traitBand("extroversion", ap.extroversion);
          const rig = traitBand("rigor", ap.rigor);
          const at = affinityTier(ap.affinity);
          const active = selectedAgent === agent.id;
          return (
            <article key={agent.id} className={`rh-contact-card${active ? " is-selected" : ""}`}>
              <div className="rh-cc-top">
                <AnimalAvatar kind={agent.animal} hue={agent.hue} size={48} />
                <div>
                  <div className="rh-cc-name"><strong>{agent.name}</strong><span className="rh-badge-soft">{agent.badge}</span></div>
                  <p>DeepSeek-V4-Flash · SiliconFlow</p>
                </div>
              </div>
              <div className="rh-mini-traits">
                <div><span>外向</span><i><b style={{ width: `${ap.extroversion}%` }} /></i><em>{ext.label}</em></div>
                <div><span>严谨</span><i><b style={{ width: `${ap.rigor}%` }} /></i><em>{rig.label}</em></div>
              </div>
              <p className="rh-cc-quote">「{agent.catchphrase}」</p>
              <p className="rh-cc-affinity">亲密度 {ap.affinity}/100 · {at.label}</p>
              <div className="rh-cc-actions">
                <button type="button" className="rh-btn rh-btn-ghost" onClick={() => onMention(agent)}>发消息</button>
                <button type="button" className={`rh-btn rh-btn-ghost${active ? " is-active" : ""}`} aria-pressed={active} onClick={() => onSelect(agent.id)}>调人格</button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="rh-persona-lab">
        <div className="rh-pl-sliders">
          <div className="rh-pl-head"><strong>{current.name} · 人格实验室</strong><span className="rh-beta-pill">建议温度 {suggestTemperature(p).toFixed(1)}</span></div>
          {TRAIT_META.map((meta) => {
            const value = p[meta.key];
            const band = traitBand(meta.key, value);
            return (
              <label key={meta.key} className="rh-slider-row">
                <span className="rh-slider-top"><b>{meta.label}</b><small>{meta.hint}</small><em className="rh-band-pill">{band.label}</em></span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={value}
                  aria-label={`${current.name}${meta.label}`}
                  style={{ "--trait-value": `${value}%` } as React.CSSProperties}
                  onChange={(e) => onChangePersona(selectedAgent, { ...p, [meta.key]: Number(e.target.value) })}
                />
                <small className="rh-band-desc">{band.describe}</small>
              </label>
            );
          })}
          <label className="rh-slider-row rh-affinity-slider">
            <span className="rh-slider-top"><b>亲密度</b><small>{tier.address}</small><em className="rh-band-pill">{tier.label} · {p.affinity}</em></span>
            <input
              type="range"
              min={0}
              max={100}
              value={p.affinity}
              aria-label={`${current.name}亲密度`}
              style={{ "--trait-value": `${p.affinity}%` } as React.CSSProperties}
              onChange={(e) => onChangePersona(selectedAgent, { ...p, affinity: Number(e.target.value) })}
            />
            <small className="rh-band-desc">{tier.describe}</small>
          </label>
        </div>

        <div className="rh-prompt-card">
          <div className="rh-prompt-head">
            <span>模型实际收到的系统提示</span>
            <button type="button" onClick={() => {
              if (navigator.clipboard?.writeText) navigator.clipboard.writeText(prompt).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => {});
            }}>{copied ? "已复制 ✓" : "复制"}</button>
          </div>
          <pre>{prompt}</pre>
        </div>
      </div>
    </div>
  );
}

function PluginGlyph({ id }: { id: PluginId | "base" | "llm" }) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {id === "todo" && <><rect x="3" y="3" width="14" height="14" rx="3" /><path d="m6.5 10 2.3 2.3 4.7-4.6" /></>}
      {id === "ask" && <path d="M4 5.5h12a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H8l-3.5 3v-3H4A1.5 1.5 0 0 1 2.5 13V7A1.5 1.5 0 0 1 4 5.5Z" />}
      {id === "vibe" && <path d="M10 2.5 12 8l5.5 2-5.5 2-2 5.5L8 12l-5.5-2L8 8Z" />}
      {id === "web" && <><circle cx="10" cy="10" r="7" /><path d="M3 10h14M10 3c2.2 2.2 3 4.5 3 7s-.8 4.8-3 7c-2.2-2.2-3-4.5-3-7s.8-4.8 3-7Z" /></>}
      {id === "browser" && <><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M3 7.5h14M6 5.8h.01" /></>}
      {id === "base" && <path d="m7 5-4 5 4 5M13 5l4 5-4 5M11.5 3.5l-3 13" />}
      {id === "llm" && <><circle cx="10" cy="10" r="3" /><path d="M10 2v2.5M10 15.5V18M2 10h2.5M15.5 10H18M4.3 4.3l1.8 1.8M13.9 13.9l1.8 1.8M15.7 4.3l-1.8 1.8M6.1 13.9l-1.8 1.8" /></>}
    </svg>
  );
}

export function PluginsView({ plugins, onToggle }: { plugins: Record<PluginId, boolean>; onToggle: (id: PluginId) => void }) {
  const enabled = PLUGIN_DEFS.filter((d) => plugins[d.id]);
  const activeTools = [...BASE_TOOLS, ...enabled.flatMap((d) => d.tools)];

  return (
    <div className="rh-page rh-plugins">
      <div className="rh-page-head">
        <div className="rh-contacts-title"><strong>插件与能力</strong><span>{PLUGIN_DEFS.length}</span><small>关闭一个插件，它的工具与路由会真正卸下</small></div>
        <span className="rh-local-badge">Cordis 运行时挂载</span>
      </div>

      <div className="rh-plugin-list">
        <div className="rh-plugin-row is-locked">
          <span className="rh-plugin-ico" aria-hidden="true"><PluginGlyph id="base" /></span>
          <div className="rh-plugin-copy">
            <strong>内置工具</strong>
            <p>读写工作区文件、按名字找文件、按文字改文件、把结果落成文件卡片。</p>
          </div>
          <div className="rh-plugin-side"><span className="rh-run-dot">运行中</span><span className="rh-badge-soft">内置</span></div>
        </div>
        <div className="rh-plugin-row is-locked">
          <span className="rh-plugin-ico" aria-hidden="true"><PluginGlyph id="llm" /></span>
          <div className="rh-plugin-copy">
            <strong>OpenAI 兼容模型</strong>
            <p>把设置里配好的模型供应商接到对话内核，所有回复都经过它。密钥存在系统钥匙串。</p>
          </div>
          <div className="rh-plugin-side"><span className="rh-run-dot">运行中</span><span className="rh-badge-soft">内置</span></div>
        </div>

        <div className="rh-section-line"><span>功能插件</span><b>{enabled.length} / {PLUGIN_DEFS.length} 开启</b></div>

        {PLUGIN_DEFS.map((def) => {
          const on = plugins[def.id];
          return (
            <div key={def.id} className={`rh-plugin-row${on ? "" : " is-off"}`}>
              <span className="rh-plugin-ico" aria-hidden="true"><PluginGlyph id={def.id} /></span>
              <div className="rh-plugin-copy">
                <strong>{def.title}</strong>
                <p>{def.desc}</p>
                <div className="rh-plugin-tools">
                  {on ? def.tools.map((t) => <code key={t}>{t}</code>) : <small>工具已卸载{def.id === "vibe" ? "，RyVibe 入口已下线" : def.id === "todo" ? "，侧栏待办清单已下线" : ""}</small>}
                </div>
              </div>
              <div className="rh-plugin-side">
                <span className="rh-run-dot">{on ? "运行中" : "已停止"}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={`${def.title}开关`}
                  className={`rh-switch${on ? " is-on" : ""}`}
                  onClick={() => onToggle(def.id)}
                >
                  <i aria-hidden="true" />
                  <b>{on ? "已开启" : "已关闭"}</b>
                </button>
              </div>
            </div>
          );
        })}

        <div className="rh-mounted-bar">
          <div><strong>当前实际挂载工具 {activeTools.length} 个</strong><span>随开关实时装卸，不只是隐藏按钮</span></div>
          <div className="rh-mounted-chips">{activeTools.map((t) => <code key={t}>{t}</code>)}</div>
        </div>
      </div>
    </div>
  );
}

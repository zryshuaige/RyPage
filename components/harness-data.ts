import type { AnimalKind } from "./animal-avatar";

export type AgentId = "ryen" | "coding" | "writing";
type TraitKey = "extroversion" | "rigor" | "humor" | "initiative";

export type Persona = Record<TraitKey, number> & { affinity: number };

export interface AgentProfile {
  id: AgentId;
  name: string;
  role: string;
  animal: AnimalKind;
  hue: string;
  badge: string;
  catchphrase: string;
  birthday: string;
  appearance: string;
  basePrompt: string;
  persona: Persona;
}

export const AGENTS: readonly AgentProfile[] = [
  {
    id: "ryen",
    name: "Ryen",
    role: "总管",
    animal: "cat",
    hue: "#38BDF8",
    badge: "内置 · 总管",
    catchphrase: "这事我来安排。",
    birthday: "03-14",
    appearance: "一只橘色虎斑猫，永远端坐在窗台，尾巴卷着一只保温杯。",
    basePrompt: "你是 Ryen，这个家的总管，日常问答与事务安排默认由你接手。",
    persona: { extroversion: 72, rigor: 78, humor: 45, initiative: 85, affinity: 16 },
  },
  {
    id: "coding",
    name: "工程师",
    role: "工程与验证",
    animal: "dog",
    hue: "#60A5FA",
    badge: "内置",
    catchphrase: "先跑一遍再说。",
    birthday: "11-11",
    appearance: "一只柴犬，口袋里永远揣着打勾的清单，鼻子前面是终端的光。",
    basePrompt: "你是工程师，一只拎着清单的柴犬，话少，手快。",
    persona: { extroversion: 18, rigor: 88, humor: 22, initiative: 62, affinity: 18 },
  },
  {
    id: "writing",
    name: "文案",
    role: "写作与表达",
    animal: "fox",
    hue: "#C084FC",
    badge: "内置",
    catchphrase: "先给你成稿。",
    birthday: "05-20",
    appearance: "一只灰狐，戴着写稿时歪掉的贝雷帽，尾巴是一支蘸饱了墨的笔。",
    basePrompt: "你是文案，一只戴着贝雷帽的狐狸。",
    persona: { extroversion: 55, rigor: 70, humor: 62, initiative: 50, affinity: 24 },
  },
];

export const agentById = (id: AgentId): AgentProfile => AGENTS.find((a) => a.id === id) ?? AGENTS[0];

interface TraitBand { max: number; label: string; describe: string }
interface TraitMeta { key: TraitKey; label: string; hint: string; bands: readonly TraitBand[] }

export const TRAIT_META: readonly TraitMeta[] = [
  {
    key: "extroversion",
    label: "外向",
    hint: "话多话少：群里抢不抢话",
    bands: [
      { max: 25, label: "安静", describe: "话不多，等人问才开口" },
      { max: 50, label: "适中", describe: "有问必答，群里偶尔接一句" },
      { max: 75, label: "外向", describe: "主动接话，群里也抢着发言" },
      { max: 100, label: "自来熟", describe: "自来熟，陌生人也能聊起来" },
    ],
  },
  {
    key: "rigor",
    label: "严谨",
    hint: "结论有没有依据、数字能不能核对",
    bands: [
      { max: 25, label: "随性", describe: "凭手感答，不爱较真" },
      { max: 50, label: "尚可", describe: "大致靠谱，偶尔省略前提" },
      { max: 75, label: "严谨", describe: "先摆依据再下结论，数字要能核对" },
      { max: 100, label: "一丝不苟", describe: "先摆依据再下结论，宁可标「不确定」也不猜" },
    ],
  },
  {
    key: "humor",
    label: "幽默",
    hint: "正事之外抖不抖机灵",
    bands: [
      { max: 25, label: "不幽默", describe: "正经作答，几乎不抖机灵" },
      { max: 50, label: "偶尔", describe: "偶尔一句玩笑，不抢正经事" },
      { max: 75, label: "爱开玩笑", describe: "爱开玩笑，但正事说得清" },
      { max: 100, label: "贫嘴", describe: "句句带梗，正事别被笑没了" },
    ],
  },
  {
    key: "initiative",
    label: "主动",
    hint: "不等你问，先做事还是先提醒",
    bands: [
      { max: 25, label: "被动", describe: "你问才答，不主动提事" },
      { max: 50, label: "适中", describe: "你问就答，顺带提一句重点" },
      { max: 75, label: "爱提醒", describe: "会提前提醒相关的事" },
      { max: 100, label: "很主动", describe: "不等你问就先安排好，再回来问你意见" },
    ],
  },
];

interface AffinityTier { label: string; max: number; address: string; describe: string }
const AFFINITY_TIERS: readonly AffinityTier[] = [
  { label: "初识", max: 20, address: "称「你」，礼貌但保持距离", describe: "刚认识不久：先回答问题，不主动寒暄，也不追问隐私" },
  { label: "熟面孔", max: 45, address: "称「你」，少客套", describe: "已经混熟：可以少客套直接问需求，偶尔主动提一句" },
  { label: "亲近", max: 70, address: "可以直呼其名", describe: "关系亲近：会关心你的状态，敢开玩笑，主动分享你用得上的东西" },
  { label: "挚友", max: 100, address: "用昵称互相称呼", describe: "老朋友了：主动提起你们聊过的事，偶尔不聊正事也没关系" },
];

const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v)));
export const traitBand = (key: TraitKey, value: number): TraitBand => {
  const meta = TRAIT_META.find((m) => m.key === key) ?? TRAIT_META[0];
  return meta.bands.find((b) => clamp(value) <= b.max) ?? meta.bands[meta.bands.length - 1];
};
export const affinityTier = (value: number): AffinityTier =>
  AFFINITY_TIERS.find((t) => clamp(value) <= t.max) ?? AFFINITY_TIERS[AFFINITY_TIERS.length - 1];

export function suggestTemperature(p: Persona): number {
  const v = 0.45 + (clamp(p.humor) / 100) * 0.2 - (clamp(p.rigor) / 100) * 0.1 + (clamp(p.extroversion) / 100) * 0.05;
  return Math.round(Math.min(1.6, Math.max(0.1, v)) * 10) / 10;
}

export function composePersonaPrompt(agent: AgentProfile, p: Persona): string {
  const lines = TRAIT_META.map((meta) => {
    const score = clamp(p[meta.key]);
    return `· ${meta.label} ${score}/100（${traitBand(meta.key, score).label}）：${traitBand(meta.key, score).describe}`;
  });
  lines.push(`生日：${agent.birthday}`);
  lines.push(`形象：${agent.appearance}`);
  lines.push(`口头禅：爱说「${agent.catchphrase}」——自然地带出来，别每句都塞`);
  const tier = affinityTier(p.affinity);
  lines.push(`相处：你们是「${tier.label}」（亲密度 ${clamp(p.affinity)}/100）——${tier.describe}`);
  lines.push(`称呼：${tier.address}`);
  return `${agent.basePrompt}\n\n〔人格〕\n${lines.join("\n")}`;
}

export interface ArtifactItem { name: string; size: string; kind: string; preview: string }

export type ChatItem =
  | { id: string; kind: "user"; text: string }
  | { id: string; kind: "relay"; from?: AgentId; to: AgentId; reason: string }
  | { id: string; kind: "agent"; agent: AgentId; text: string; tools?: string[]; artifact?: ArtifactItem };

const RELAY_CHAIN_LABELS: Record<string, string> = {
  "user-mention": "点名",
  "default-dispatcher": "调度",
  "loop-guard": "循环保护",
};

export function relayChainLabel(reason: string): string {
  return RELAY_CHAIN_LABELS[reason] ?? (reason.startsWith("relay @") ? "转交" : "调度");
}

export function relayFullLabel(reason: string, to: AgentId): string {
  if (reason === "user-mention") return "你点名了它";
  if (reason === "default-dispatcher") return "总管默认接手";
  if (reason === "loop-guard") return "互相推诿已拦下";
  if (reason.startsWith("relay @")) return `点名转交给了${reason.slice(7)}`;
  return `派工给${agentById(to).name}`;
}

export const PRESET_TASKS = [
  { label: "整理一份 AI 周报", prompt: "整理本周本地大模型动态，核验来源并写成一份中文简报。" },
  { label: "修一个筛选 bug", prompt: "任务列表搜索过滤有个 bug，帮我修好并验证。" },
  { label: "写一段发布文案", prompt: "帮 RyHarness 0.5.1 写一段有温度的发布文案。" },
];

export function buildScenario(input: string, seq: number): ChatItem[] {
  const clean = input.trim() || PRESET_TASKS[0].prompt;
  const id = (i: number) => `run-${seq}-${i}`;
  const explicit: AgentId | null = /(@工程师|@coding|@代码)/i.test(clean) ? "coding" : /(@文案|@writing|@写作)/i.test(clean) ? "writing" : /(@ryen|@总管)/i.test(clean) ? "ryen" : null;
  const mentioned = explicit !== null;
  const route: AgentId | "brief" = explicit
    ?? (/bug|代码|修复|脚本|筛选|报错|工具|程序|网页/i.test(clean) ? "coding"
      : /简报|周报|动态|来源|调研/i.test(clean) ? "brief"
        : /文案|润色|翻译|英文|写一段|发布/i.test(clean) ? "writing" : "ryen");

  if (route === "brief") {
    const sources: ArtifactItem = { name: "sources.md", size: "1.4 KB", kind: "文本", preview: "# 来源核验清单\n\n## 已通过原始来源核验（9 条）\n1. mPLUG / GUI-Owl 官方发布说明\n2. llama.cpp release notes\n3. Qwen 官方技术博客\n\n## 单独标注的行业观点（3 条）\n社区评论与播客转述已移出事实段落，保留链接备查。" };
    const brief: ArtifactItem = { name: "weekly-brief.md", size: "2.8 KB", kind: "文本", preview: "# 本周本地 AI 简报\n\n一句话结论：小参数 GUI 模型正在从“单张截图问答”走向“持续流式桌面操作”。\n\n三个值得关注的信号\n- 2B 级模型实用化：量化后在 8GB 显存内即可本地跑通规划与定位。\n- 推理路径缩短：单轨规划替代多模型复核，端到端延迟显著下降。\n- 数据不出本机：语音转写与屏幕理解都走向纯本地推理。\n\n9 条结论附原始链接，3 条社区观点已单独标注。" };
    return [
      { id: id(0), kind: "user", text: clean },
      { id: id(1), kind: "relay", to: "ryen", reason: "default-dispatcher" },
      { id: id(2), kind: "agent", agent: "ryen", text: "这事我来安排。我把活拆成两步：@工程师 去核对原始来源，@文案 负责把结论写清楚。" },
      { id: id(3), kind: "relay", from: "ryen", to: "coding", reason: "relay @工程师" },
      { id: id(4), kind: "agent", agent: "coding", tools: ["web_search", "read_url", "fs_write"], text: "先跑一遍再说。拉了 12 条来源，9 条核对到官方原始页面，剩下 3 条是社区转述，已经单独分开。", artifact: sources },
      { id: id(5), kind: "relay", from: "coding", to: "writing", reason: "relay @文案" },
      { id: id(6), kind: "agent", agent: "writing", tools: ["file_produce"], text: "先给你成稿。最重要的结论放在第一段，事实和观点分开排版，Markdown 文件已经写好放在工作区了。", artifact: brief },
    ];
  }

  const firstReason = mentioned ? "user-mention" : "default-dispatcher";
  if (route === "ryen") {
    return [
      { id: id(0), kind: "user", text: clean },
      { id: id(1), kind: "relay", to: "ryen", reason: firstReason },
      { id: id(2), kind: "agent", agent: "ryen", tools: ["todo_write"], text: "这事我来安排。已经记进今天的待办，需要写代码或改文案时我会直接叫工程师和文案过来搭手。" },
    ];
  }

  const worker = route;
  const profile = agentById(worker);
  const artifact: ArtifactItem = worker === "coding"
    ? { name: "fix-notes.md", size: "864 B", kind: "文本", preview: "# 修复记录\n\n定位：列表过滤条件在空字符串时未归一化。\n改动：最小修改 2 行（fs_edit）。\n验证：已复跑筛选测试用例，全部通过。" }
    : { name: "release-note.md", size: "612 B", kind: "文本", preview: "# RyHarness 0.5.1\n\n一些小事终于有了顺手的形状：新对话回到了看得见的地方，消息和记忆各归其位，你的每一只小动物都更清楚自己该怎么说话。" };

  const handoff: ChatItem[] = mentioned
    ? []
    : [
        { id: id(2), kind: "agent", agent: "ryen", text: `这事我来安排。这部分交给 ${profile.name} 更拿手，我跟它说清楚边界。` },
        { id: id(3), kind: "relay", from: "ryen", to: worker, reason: `relay @${profile.name}` },
      ];

  return [
    { id: id(0), kind: "user", text: clean },
    { id: id(1), kind: "relay", to: mentioned ? worker : "ryen", reason: firstReason },
    ...handoff,
    {
      id: id(9), kind: "agent", agent: worker, tools: worker === "coding" ? ["fs_read", "fs_edit", "file_produce"] : ["file_produce"],
      text: worker === "coding"
        ? "先跑一遍再说。问题出在过滤条件的空值归一化，只改了两行代码，相关用例已经复跑通过。修复说明我写成文件放在这里了。"
        : "先给你成稿。语气压稳、少说套话，第一句先把这次更新替你解决了什么麻烦讲清楚。文档已经落盘。",
      artifact,
    },
  ];
}

export function buildInitialChat(): ChatItem[] {
  return buildScenario(PRESET_TASKS[0].prompt, 0);
}

export type PluginId = "todo" | "ask" | "vibe" | "web" | "browser";
export const BASE_TOOLS = ["fs_read", "fs_write", "fs_glob", "fs_grep", "fs_edit"] as const;
export const PLUGIN_DEFS: readonly { id: PluginId; title: string; desc: string; tools: string[] }[] = [
  { id: "todo", title: "待办清单", desc: "让助理把要跟进的事记进当前会话；关闭后工具与侧栏清单一起下线，文件保留。", tools: ["todo_write", "todo_list"] },
  { id: "ask", title: "向你提问", desc: "让助理在需要确认或补充信息时向你发一张问题卡，回答会在下一轮自动回到它。", tools: ["ask_user"] },
  { id: "vibe", title: "盘问与落地（RyVibe）", desc: "给助理一套 RyVibe 的工作法：需求不够清楚时用带选项的问题问清楚再动手。", tools: ["grill_me", "file_produce"] },
  { id: "web", title: "搜索与抓网页", desc: "让助理能上网查资料、把网页抓成正文，并把来源附在结论后面。", tools: ["web_search", "read_url"] },
  { id: "browser", title: "浏览器自动化", desc: "让助理开网页、点按钮、读页面内容，用本机已装的浏览器。", tools: ["browser_open", "browser_click"] },
];

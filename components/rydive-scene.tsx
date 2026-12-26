export type DiveWindowId = "notepad" | "files" | "settings";
type IconName = DiveWindowId | "file" | "chart" | "win";

function WinIcon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {name === "win" && <path d="M3 5.2 10.8 4v7.3H3V5.2ZM12.2 3.8 21 2.6V11.3H12.2V3.8ZM3 12.7h7.8V20L3 18.8v-6.1Zm9.2 0H21v8.7l-8.8-1.2v-7.5Z" fill="#1f6feb" />}
      {name === "notepad" && <><rect x="5" y="3" width="14" height="18" rx="2" fill="#e0f2fe" stroke="#0284c7" strokeWidth="1.4" /><path d="M8.5 8h7M8.5 12h7M8.5 16h4.5" stroke="#0284c7" strokeWidth="1.5" strokeLinecap="round" /></>}
      {name === "files" && <><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H10l2 2h7.5A1.5 1.5 0 0 1 21 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-11Z" fill="#fbbf24" stroke="#d97706" strokeWidth="1.2" /><path d="M3 10h18" stroke="#d97706" strokeWidth="1.2" /></>}
      {name === "settings" && <><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" stroke="#f8fafc" strokeWidth="3.4" strokeLinecap="round" /><circle cx="12" cy="12" r="5.4" fill="#f1f5f9" stroke="#475569" strokeWidth="1.5" /><circle cx="12" cy="12" r="2.3" fill="#475569" /></>}
      {name === "file" && <><path d="M6 3h8l4 4v14H6V3Z" fill="#fff" stroke="#64748b" strokeWidth="1.4" /><path d="M14 3v4h4M9 12h6M9 16h6" stroke="#64748b" strokeWidth="1.4" /></>}
      {name === "chart" && <><rect x="3.5" y="4" width="17" height="16" rx="2" fill="#fff" stroke="#64748b" strokeWidth="1.4" /><path d="M7 15l3-3 2.5 2 4-4.5" stroke="#2563eb" strokeWidth="1.6" strokeLinecap="round" /></>}
    </svg>
  );
}

type SceneProps = {
  notepadOpen?: boolean;
  notepadText?: string;
  saved?: boolean;
  filesOpen?: boolean;
  reportOpen?: boolean;
  settingsOpen?: boolean;
  focusOn?: boolean;
  compact?: boolean;
  onIconClick?: (id: DiveWindowId) => void;
};

const ICONS: readonly { id: DiveWindowId; label: string }[] = [
  { id: "notepad", label: "记事本" },
  { id: "files", label: "项目" },
  { id: "settings", label: "设置" },
];

export function DiveDesktopScene(props: SceneProps) {
  return (
    <div className={`rd-desktop${props.compact ? " is-compact" : ""}`}>
      <svg className="rd-wallpaper-art" viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <radialGradient id="rd-bloom-a" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#7dd3fc" stopOpacity=".85" />
            <stop offset="55%" stopColor="#3b82f6" stopOpacity=".38" />
            <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="rd-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0f2a5c" />
            <stop offset="55%" stopColor="#1d4f91" />
            <stop offset="100%" stopColor="#4ea8de" />
          </linearGradient>
        </defs>
        <rect width="800" height="450" fill="url(#rd-bg)" />
        <circle cx="470" cy="230" r="240" fill="url(#rd-bloom-a)" />
        <g fill="none" stroke="rgba(220 242 255 .34)" strokeWidth="18">
          <path d="M310 250c40-95 150-130 235-75 65 42 85 130 35 190" />
          <path d="M350 285c25-65 105-95 165-55 48 32 58 95 22 138" strokeWidth="14" />
          <path d="M275 210c65-110 220-120 295-25" strokeWidth="10" opacity=".6" />
        </g>
      </svg>

      {ICONS.map((icon) => {
        const inner = (
          <>
            <span className="rd-desk-glyph"><WinIcon name={icon.id} size={30} /></span>
            <small>{icon.label}</small>
          </>
        );
        return props.onIconClick ? (
          <button key={icon.id} type="button" className="rd-desk-icon" data-icon={icon.id} onClick={() => props.onIconClick?.(icon.id)}>{inner}</button>
        ) : (
          <div key={icon.id} className="rd-desk-icon" data-icon={icon.id}>{inner}</div>
        );
      })}

      {props.filesOpen && (
        <div className="rd-app-win rd-win-files">
          <div className="rd-win-bar"><span>项目资料</span><div><i /><i /><i /></div></div>
          <div className="rd-win-nav"><span>←</span><p>此电脑 / 项目资料</p></div>
          <div className="rd-file-rows">
            <div className={props.reportOpen ? "is-picked" : ""}><span><WinIcon name="file" size={15} />benchmark-report.md</span><small>2 KB</small></div>
            <div><span><WinIcon name="chart" size={15} />ScreenSpot-v2.json</span><small>184 KB</small></div>
            <div><span><WinIcon name="file" size={15} />weekly-plan.md</span><small>1 KB</small></div>
          </div>
        </div>
      )}

      {props.settingsOpen && (
        <div className="rd-app-win rd-win-settings">
          <div className="rd-win-bar"><span>系统设置</span><div><i /><i /><i /></div></div>
          <div className="rd-settings-body">
            <div className="rd-settings-side"><b>系统</b><span>蓝牙和设备</span><span>网络</span><b className="is-here">专注助手</b></div>
            <div className="rd-settings-main">
              <strong>专注助手</strong>
              <div className="rd-setting-row">
                <div><b>减少干扰通知</b><small>开启后只保留闹钟与优先联系人提醒</small></div>
                <span className={`rd-win-toggle${props.focusOn ? " is-on" : ""}`}><i /></span>
              </div>
              <div className="rd-setting-sub">状态：{props.focusOn ? "已开启 · 专注中" : "已关闭"}</div>
            </div>
          </div>
        </div>
      )}

      {props.notepadOpen && (
        <div className="rd-app-win rd-win-notepad">
          <div className="rd-win-bar"><span>{props.saved ? "发布备忘.txt" : "记事本"}</span><div><i /><i /><i /></div></div>
          <div className="rd-notepad-menu"><span>文件</span><span>编辑</span><span>格式</span><span>查看</span></div>
          <div className="rd-notepad-text">{props.notepadText || <span className="rd-placeholder">在这里输入…</span>}{!props.saved && <i className="rd-caret" aria-hidden="true" />}</div>
          {props.saved && <span className="rd-saved-badge">✓ 已保存到本机</span>}
        </div>
      )}

      {props.reportOpen && (
        <div className="rd-app-win rd-win-report">
          <div className="rd-win-bar"><span>benchmark-report.md</span><div><i /><i /><i /></div></div>
          <div className="rd-report-body">
            <strong>GUI-Owl-1.5-2B · 基准摘要</strong>
            <div><span>ScreenSpot-v2 (2 MP)</span><b>89.47%</b></div>
            <div><span>ScreenSpot-Pro (4 MP)</span><b>53.38%</b></div>
            <p>数值来自仓库公开汇总；本次演示桌面为网页模拟。</p>
          </div>
        </div>
      )}

      <div className="rd-taskbar">
        <div className="rd-task-icons">
          <WinIcon name="win" size={18} />
          <WinIcon name="files" size={18} />
          <WinIcon name="notepad" size={18} />
          <WinIcon name="settings" size={18} />
        </div>
        <small>21:35</small>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { WorldCanvas } from "./world-canvas";
import { useAudioEnergy, type AudioEnergy } from "./use-audio-energy";

export type Theme = "reverie" | "yonder";
export type Space = "earth" | "moon" | "galaxy";
type Track = { title: string; composer: string; src: string };

const publicBasePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const links = [
  {
    href: "/",
    label: "Home",
    space: "earth",
    icon: (
      <>
        <path d="M3 10.2c2.2-3 4.5-3 6.7 0s4.5 3 7.3 0" />
        <path d="M3 14.2c2.2-2.1 4.5-2.1 6.7 0s4.5 2.1 7.3 0" />
      </>
    ),
    art: (
      <svg viewBox="0 0 104 48" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
        <circle cx="12" cy="6" r="18" fill="rgb(255 244 214 / 16%)" />
        <g fill="none" stroke="rgb(255 255 255 / 40%)" strokeWidth="1.2" strokeLinecap="round">
          <path d="M-6 40c12-4 22-4 34 0s22 4 34 0 22-4 34 0 22 4 34 0" />
          <path d="M-6 45c12-3 22-3 34 0s22 3 34 0s22 3 34 0" opacity="0.55" />
        </g>
      </svg>
    ),
  },
  {
    href: "/navigator/",
    label: "Index",
    space: "moon",
    icon: <path d="M14.6 12.5A5.8 5.8 0 0 1 7.5 5.4a5.8 5.8 0 1 0 7.1 7.1Z" />,
    art: (
      <svg viewBox="0 0 104 48" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
        <circle cx="92" cy="4" r="22" fill="rgb(255 250 226 / 18%)" />
        <circle cx="12" cy="9" r="1" fill="rgb(255 255 255 / 45%)" />
        <circle cx="94" cy="38" r="1.1" fill="rgb(255 255 255 / 42%)" />
        <path d="M-4 44c22-4 40-4 58 0s30 3 56-2" fill="none" stroke="rgb(255 255 255 / 20%)" strokeWidth="1" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    href: "/works/",
    label: "Works",
    space: "galaxy",
    icon: (
      <>
        <path d="M9.5 3.5l1.4 4.1 4.1 1.4-4.1 1.4-1.4 4.1-1.4-4.1-4.1-1.4 4.1-1.4 1.4-4.1Z" />
        <path d="M15 12.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2Z" />
      </>
    ),
    art: (
      <svg viewBox="0 0 104 48" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
        <circle cx="10" cy="46" r="24" fill="rgb(190 210 255 / 16%)" />
        <circle cx="13" cy="37" r="1" fill="rgb(255 255 255 / 40%)" />
        <circle cx="91" cy="11" r="1.1" fill="rgb(255 255 255 / 42%)" />
        <circle cx="95" cy="37" r="0.9" fill="rgb(255 255 255 / 34%)" />
      </svg>
    ),
  },
] as const;

const tracks: Record<Theme, Track> = {
  reverie: { title: "Rêverie", composer: "Claude Debussy", src: `${publicBasePath}/audio/reverie.ogg` },
  yonder: { title: "Moonlight Sonata", composer: "Ludwig van Beethoven", src: `${publicBasePath}/audio/moonlight.ogg` },
};

type ThemeContextValue = {
  theme: Theme;
  toggleTheme: () => void;
  isPlaying: boolean;
  togglePlay: () => void;
  progress: number;
  duration: number;
  seek: (value: number) => void;
  audioError: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);
export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within SiteShell");
  return context;
};

function formatTime(value: number) {
  if (!Number.isFinite(value)) return "0:00";
  return `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, "0")}`;
}

function SiteHeader() {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const activeIndex = Math.max(0, links.findIndex((link) => link.href === pathname));
  return (
    <header className="site-chrome-header">
      <Link href="/" className="site-wordmark">Ryen.AI</Link>
      <nav aria-label="主导航">
        <span className="space-nav-indicator" style={{ transform: `translateX(${activeIndex * 100}%)` }} aria-hidden="true">
          {links.map((link) => (
            <span key={link.href} className={`space-nav-art space-nav-art--${link.space} ${link === links[activeIndex] ? "is-active" : ""}`}>
              {link.art}
            </span>
          ))}
        </span>
        {links.map((link) => (
          <Link key={link.href} href={link.href} className={pathname === link.href ? "is-active" : ""} aria-current={pathname === link.href ? "page" : undefined}>
            <span className="nav-link-inner">
              <svg className="nav-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                {link.icon}
              </svg>
              <span>{link.label}</span>
            </span>
          </Link>
        ))}
      </nav>
      <div className="site-header-actions">
        <a href="https://github.com/zryshuaige" target="_blank" rel="noreferrer" className="github-link">GitHub ↗</a>
        <button type="button" className="theme-toggle" onClick={toggleTheme} aria-label={`切换到${theme === "reverie" ? "Yonder" : "Reverie"}主题并播放对应音乐`}>
          <svg className="theme-celestial" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
            <defs><clipPath id="celestial-disc-clip"><circle cx="16" cy="16" r="6.5" /></clipPath></defs>
            <circle className="celestial-halo" cx="16" cy="16" r="10" />
            <circle className="celestial-orbit" cx="16" cy="16" r="12.25" />
            <g className="celestial-rays">
              <path d="M16 2v3M16 27v3M2 16h3M27 16h3M6.1 6.1l2.1 2.1M23.8 23.8l2.1 2.1M6.1 25.9l2.1-2.1M23.8 8.2l2.1-2.1" />
            </g>
            <g clipPath="url(#celestial-disc-clip)">
              <circle className="celestial-disc" cx="16" cy="16" r="6.5" />
              <circle className="celestial-eclipse" cx="16" cy="16" r="6.5" />
              <g className="celestial-craters"><circle cx="11.2" cy="13.8" r="0.8" /><circle cx="11.8" cy="18.2" r="0.55" /></g>
            </g>
          </svg>
          <span className={`theme-name ${theme === "reverie" ? "is-active" : ""}`}>Reverie</span>
          <span className={`theme-name ${theme === "yonder" ? "is-active" : ""}`}>Yonder</span>
        </button>
      </div>
    </header>
  );
}

function MusicPlayer({ energy }: { energy: RefObject<AudioEnergy> }) {
  const { theme, isPlaying, togglePlay, progress, duration, seek, audioError } = useTheme();
  const track = tracks[theme];
  const barRefs = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      barRefs.current.forEach((bar) => { if (bar) bar.style.transform = "scaleY(0.4)"; });
      return;
    }
    const levels = [0.2, 0.2, 0.2, 0.2];
    let raf = 0;
    const tick = () => {
      const { low, mid, high, active } = energy.current;
      const targets = active && isPlaying
        ? [0.25 + low * 1.3, 0.2 + (low * 0.5 + mid * 0.8) * 1.3, 0.2 + mid * 1.5, 0.2 + high * 1.8]
        : [0.2, 0.2, 0.2, 0.2];
      for (let i = 0; i < 4; i += 1) {
        levels[i] += (Math.min(1, Math.max(0.16, targets[i])) - levels[i]) * 0.18;
        const bar = barRefs.current[i];
        if (bar) bar.style.transform = `scaleY(${levels[i].toFixed(3)})`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [energy, isPlaying]);

  const pct = duration ? Math.min(100, Math.max(0, (progress / duration) * 100)) : 0;

  return (
    <div className={`music-player ${isPlaying ? "is-playing" : ""}`}>
      <button type="button" className="play-button" onClick={togglePlay} aria-label={isPlaying ? "暂停音乐" : "播放音乐"}>
        {isPlaying
          ? <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.8" y="6" width="3.4" height="12" rx="1.1" /><rect x="13.8" y="6" width="3.4" height="12" rx="1.1" /></svg>
          : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.2 5.7v12.6c0 .85.92 1.36 1.64.9l9.4-6.3c.64-.43.64-1.37 0-1.8l-9.4-6.3c-.72-.46-1.64.05-1.64.9Z" /></svg>}
      </button>
      <div className="track-copy"><strong>{track.title}</strong><p>{track.composer}</p></div>
      <div className="player-timeline">
        <input type="range" min={0} max={duration || 1} step={0.1} value={Math.min(progress, duration || 1)} onChange={(event) => seek(Number(event.target.value))} aria-label="音乐播放进度" disabled={!duration} style={{ "--track-progress": `${pct}%` } as CSSProperties} />
        <div><span>{formatTime(progress)}</span><span>{formatTime(duration)}</span></div>
      </div>
      <div className="equalizer" aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} ref={(node) => { barRefs.current[i] = node; }} />)}</div>
      {audioError && <p className="audio-error" role="status">音乐暂时无法播放</p>}
    </div>
  );
}

export function SiteShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const space = links.find((link) => link.href === pathname)?.space ?? "earth";
  const [theme, setTheme] = useState<Theme>("reverie");
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [audioError, setAudioError] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const themeReady = useRef(false);
  const { energyRef, activateAudio } = useAudioEnergy(audioRef, isPlaying);
  const track = tracks[theme];

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const cached = localStorage.getItem("rypage-theme");
      themeReady.current = true;
      if (cached === "reverie" || cached === "yonder") setTheme(cached);
      else if (window.matchMedia("(prefers-color-scheme: dark)").matches) setTheme("yonder");
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let idleId: number | null = null;
    let fallbackId: number | null = null;
    const preload = () => {
      const inactiveTrack = theme === "reverie" ? tracks.yonder : tracks.reverie;
      void fetch(inactiveTrack.src, { signal: controller.signal, cache: "force-cache", priority: "low" }).then((response) => {
        if (!response.ok) throw new Error("Audio preload failed");
        return response.arrayBuffer();
      }).catch(() => {});
    };
    if (typeof window.requestIdleCallback === "function") idleId = window.requestIdleCallback(preload, { timeout: 4000 });
    else fallbackId = window.setTimeout(preload, 2000);
    return () => {
      if (idleId !== null) window.cancelIdleCallback(idleId);
      if (fallbackId !== null) window.clearTimeout(fallbackId);
      controller.abort();
    };
  }, [theme]);

  useEffect(() => {
    if (!themeReady.current) return;
    localStorage.setItem("rypage-theme", theme);
    document.documentElement.style.colorScheme = theme === "yonder" ? "dark" : "light";
    audioRef.current?.load();
  }, [theme]);

  const toggleTheme = () => {
    activateAudio();
    setProgress(0);
    setDuration(0);
    setAudioError(false);
    setTheme((current) => current === "reverie" ? "yonder" : "reverie");
    setIsPlaying(true);
  };
  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      activateAudio();
      setAudioError(false);
      audio.play().then(() => setIsPlaying(true)).catch(() => { setAudioError(true); setIsPlaying(false); });
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };
  const seek = (value: number) => {
    if (audioRef.current) audioRef.current.currentTime = value;
    setProgress(value);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, isPlaying, togglePlay, progress, duration, seek, audioError }}>
      <div className="site-shell" data-theme={theme} data-space={space}>
        <WorldCanvas space={space} theme={theme} energy={energyRef} />
        <SiteHeader />
        <div className="site-page-content">{children}</div>
        <MusicPlayer energy={energyRef} />
        <audio
          ref={audioRef}
          src={track.src}
          preload="metadata"
          onCanPlay={() => {
            if (isPlaying) audioRef.current?.play().catch(() => { setAudioError(true); setIsPlaying(false); });
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onTimeUpdate={(event) => setProgress(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
          onEnded={() => setIsPlaying(false)}
          onError={() => { if (isPlaying) setAudioError(true); setIsPlaying(false); }}
        />
      </div>
    </ThemeContext.Provider>
  );
}

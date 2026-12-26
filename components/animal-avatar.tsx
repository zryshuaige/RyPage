export type AnimalKind = "cat" | "dog" | "fox";

export function AnimalAvatar({ kind, hue, size = 40, active = false }: { kind: AnimalKind; hue: string; size?: number; active?: boolean }) {
  return (
    <span
      className={`animal-avatar${active ? " is-speaking" : ""}`}
      style={{ "--agent-hue": hue, width: size, height: size } as React.CSSProperties}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64">
        {kind === "cat" && (
          <>
            <path d="M12 26 7 4l20 12M52 26 57 4 37 16" fill="#E8892E" stroke="#C96A18" strokeWidth="1.4" strokeLinejoin="round" />
            <path d="M14 22 11 10l11 7M50 22 53 10 42 17" fill="#F4B2A6" />
            <ellipse cx="32" cy="35" rx="23" ry="21" fill="#F5A142" />
            <path d="M27 15v8M32 13v9M37 15v8M13 31l7 2M12 37l7 1M51 31l-7 2M52 37l-7 1" stroke="#D97822" strokeWidth="3" strokeLinecap="round" />
            <ellipse cx="23" cy="44" rx="9" ry="7" fill="#FFF1DC" />
            <ellipse cx="41" cy="44" rx="9" ry="7" fill="#FFF1DC" />
            <ellipse cx="22" cy="32" rx="3.4" ry="4.2" fill="#2E2118" />
            <ellipse cx="42" cy="32" rx="3.4" ry="4.2" fill="#2E2118" />
            <circle cx="23.2" cy="30.6" r="1.2" fill="#fff" />
            <circle cx="43.2" cy="30.6" r="1.2" fill="#fff" />
            <ellipse cx="17" cy="38" rx="3.5" ry="2" fill="#F48C7F" opacity=".5" />
            <ellipse cx="47" cy="38" rx="3.5" ry="2" fill="#F48C7F" opacity=".5" />
            <path d="M29 39h6l-3 3.4Z" fill="#E8786B" />
            <path d="M26 44c2 2.5 4 2.5 6 0 2 2.5 4 2.5 6 0" fill="none" stroke="#5A3520" strokeWidth="1.8" strokeLinecap="round" />
          </>
        )}
        {kind === "dog" && (
          <>
            <path d="M12 27 12 4l18 12M52 27 52 4 34 16" fill="#CE8B3E" stroke="#B5732B" strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M15 23 15 10l11 8M49 23 49 10 38 18" fill="#7C5230" />
            <ellipse cx="32" cy="35" rx="23" ry="21" fill="#DDA054" />
            <path d="M14 37c3-5 10-5 15 1l3 4 3-4c5-6 12-6 15-1 1 10-7 17-18 17S13 47 14 37Z" fill="#FFF3DE" />
            <ellipse cx="32" cy="38" rx="5" ry="8" fill="#FFF3DE" />
            <ellipse cx="22" cy="30" rx="3.2" ry="3.8" fill="#2B2019" />
            <ellipse cx="42" cy="30" rx="3.2" ry="3.8" fill="#2B2019" />
            <circle cx="23.1" cy="28.8" r="1.1" fill="#fff" />
            <circle cx="43.1" cy="28.8" r="1.1" fill="#fff" />
            <ellipse cx="32" cy="41" rx="4.2" ry="3" fill="#2B2019" />
            <path d="M27 47c2 2.5 8 2.5 10 0" fill="none" stroke="#4B3222" strokeWidth="2" strokeLinecap="round" />
          </>
        )}
        {kind === "fox" && (
          <>
            <path d="M13 28 11 5l17 11M51 28 53 5 36 16" fill="#8B98AB" stroke="#6E7A8C" strokeWidth="1.2" strokeLinejoin="round" />
            <path d="M15 23 14 10l10 7M49 23 50 10 40 17" fill="#4E5665" />
            <ellipse cx="32" cy="36" rx="22" ry="20" fill="#A7B3C4" />
            <path d="M10 37c8 0 16 5 22 12 6-7 14-12 22-12-2 11-11 19-22 19S12 48 10 37Z" fill="#F7F9FC" />
            <ellipse cx="23" cy="33" rx="3.1" ry="3.7" fill="#232833" />
            <ellipse cx="41" cy="33" rx="3.1" ry="3.7" fill="#232833" />
            <circle cx="24" cy="31.8" r="1.1" fill="#fff" />
            <circle cx="42" cy="31.8" r="1.1" fill="#fff" />
            <path d="M28.5 44h7L32 48Z" fill="#2B303B" />
            <g transform="rotate(-12 34 16)">
              <ellipse cx="34" cy="16" rx="21" ry="8" fill="#464E60" />
              <ellipse cx="31" cy="13" rx="16" ry="5.5" fill="#596378" />
              <rect x="30" y="5" width="4" height="4" rx="1.5" fill="#464E60" />
            </g>
          </>
        )}
      </svg>
    </span>
  );
}

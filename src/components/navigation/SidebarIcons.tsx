import React from 'react';

interface IconProps {
  className?: string;
  active?: boolean;
}

/**
 * Compact Threads spiral mark proportioned to IMAGE 1 (22x24 silhouette).
 */
export const SidebarBrandIcon: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    width="23"
    height="24"
    viewBox="0 0 24 26"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M17.2 12.1C17.1 12.05 17 12 16.9 11.96C16.7 8.48 14.82 6.5 11.75 6.48H11.68C9.85 6.48 8.33 7.26 7.42 8.64L9.28 9.91C10.05 8.74 11.24 8.5 11.7 8.5C11.73 8.5 11.75 8.5 11.77 8.5C12.82 8.51 13.62 8.82 14.12 9.42C14.48 9.86 14.72 10.46 14.84 11.21C13.94 11.06 12.96 11.02 11.92 11.08C8.96 11.25 7.05 12.97 7.18 15.38C7.25 16.61 7.86 17.67 8.9 18.37C9.78 18.96 10.92 19.25 12.1 19.18C13.66 19.09 14.88 18.5 15.73 17.43C16.37 16.62 16.77 15.57 16.95 14.27C17.69 14.72 18.23 15.32 18.53 16.05C19.04 17.27 19.07 19.27 17.46 20.88C16.05 22.29 14.34 22.9 11.78 22.92C8.93 22.9 6.76 21.98 5.34 20.19C4.01 18.51 3.32 16.09 3.29 13C3.32 9.91 4.01 7.49 5.34 5.81C6.76 4.02 8.93 3.1 11.78 3.08C14.65 3.1 16.85 4.03 18.32 5.84C19.05 6.74 19.6 7.86 19.96 9.15L22.14 8.57C21.7 6.97 21.01 5.58 20.06 4.41C18.14 2.04 15.36 0.82 11.79 0.8H11.77C8.21 0.82 5.47 2.04 3.6 4.4C1.94 6.49 1.07 9.38 1.04 12.99V13.01C1.07 16.62 1.94 19.51 3.6 21.6C5.47 23.96 8.21 25.18 11.77 25.2H11.79C14.95 25.18 17.21 24.34 19.06 22.5C21.48 20.08 21.41 17.07 20.61 15.19C20.04 13.84 18.93 12.75 17.2 12.1ZM12.01 16.95C10.7 17.02 9.34 16.43 9.27 15.27C9.22 14.41 9.89 13.45 11.88 13.34C12.14 13.32 12.4 13.31 12.66 13.31C13.45 13.31 14.19 13.39 14.87 13.54C14.62 16.68 13.15 16.88 12.01 16.95Z"
      fill="currentColor"
    />
  </svg>
);

/**
 * 1. Главная — Solid rounded house silhouette when active, clean outline when inactive.
 */
export const SidebarHomeIcon: React.FC<IconProps> = ({ className = '', active = false }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {active ? (
      <path
        d="M8.68 2.46C9.45 1.85 10.55 1.85 11.32 2.46L16.72 6.72C17.53 7.36 18 8.33 18 9.36V15.3C18 16.79 16.79 18 15.3 18H4.7C3.21 18 2 16.79 2 15.3V9.36C2 8.33 2.47 7.36 3.28 6.72L8.68 2.46Z"
        fill="currentColor"
      />
    ) : (
      <path
        d="M8.76 2.86C9.49 2.28 10.51 2.28 11.24 2.86L16.34 6.89C17.07 7.47 17.5 8.35 17.5 9.28V15.1C17.5 16.43 16.43 17.5 15.1 17.5H4.9C3.57 17.5 2.5 16.43 2.5 15.1V9.28C2.5 8.35 2.93 7.47 3.66 6.89L8.76 2.86Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
    )}
  </svg>
);

/**
 * 2. Новая публикация — Thin crisp plus cross.
 */
export const SidebarPlusIcon: React.FC<IconProps> = ({ className = '' }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M10 3.2V16.8M3.2 10H16.8"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * 3. Поиск — Clean magnifying glass.
 */
export const SidebarSearchIcon: React.FC<IconProps> = ({ className = '', active = false }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle
      cx="9"
      cy="9"
      r="6"
      stroke="currentColor"
      strokeWidth={active ? '2.2' : '1.75'}
    />
    <path
      d="M13.45 13.45L17.2 17.2"
      stroke="currentColor"
      strokeWidth={active ? '2.2' : '1.75'}
      strokeLinecap="round"
    />
  </svg>
);

/**
 * 4. Сообщения — Horizontal right-pointing folded paper airplane matching IMAGE 1.
 */
export const SidebarMessagesIcon: React.FC<IconProps> = ({ className = '', active = false }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M2.8 4.15C2.55 3.6 3.12 3.04 3.67 3.28L16.95 9.25C17.55 9.52 17.55 10.38 16.95 10.65L3.67 16.62C3.12 16.86 2.55 16.3 2.8 15.75L5.2 10L2.8 4.15Z"
      fill={active ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    {!active && (
      <path
        d="M5.2 10H16.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    )}
  </svg>
);

/**
 * 5. Действия — Heart outline (solid when active).
 */
export const SidebarHeartIcon: React.FC<IconProps> = ({ className = '', active = false }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M10 16.9C10 16.9 2.7 12.45 2.7 7.15C2.7 4.78 4.55 3 6.75 3C8.14 3 9.35 3.74 10 4.86C10.65 3.74 11.86 3 13.25 3C15.45 3 17.3 4.78 17.3 7.15C17.3 12.45 10 16.9 10 16.9Z"
      fill={active ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * 6. Профиль — Head circle + smooth open bottom shoulders arc matching IMAGE 1.
 */
export const SidebarProfileIcon: React.FC<IconProps> = ({ className = '', active = false }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle
      cx="10"
      cy="6.4"
      r="3.1"
      fill={active ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.7"
    />
    <path
      d="M3.8 16.9C4.45 13.85 6.9 12.2 10 12.2C13.1 12.2 15.55 13.85 16.2 16.9"
      stroke="currentColor"
      strokeWidth={active ? '2.1' : '1.7'}
      strokeLinecap="round"
    />
  </svg>
);

/**
 * 7. Статистика — Rounded square frame with 3 vertical bars inside (exact match to IMAGE 1).
 */
export const SidebarInsightsIcon: React.FC<IconProps> = ({ className = '', active = false }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect
      x="2.2"
      y="2.2"
      width="15.6"
      height="15.6"
      rx="4.4"
      fill={active ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.65"
    />
    <path
      d="M6.7 13.8V11.3M10 13.8V6.4M13.3 13.8V9.2"
      stroke={active ? 'var(--surface-active)' : 'currentColor'}
      strokeWidth="1.7"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * 8. Сохраненное — Rounded-top bookmark ribbon with clean bottom notch.
 */
export const SidebarBookmarkIcon: React.FC<IconProps> = ({ className = '', active = false }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M4.8 4.2C4.8 3.26 5.56 2.5 6.5 2.5H13.5C14.44 2.5 15.2 3.26 15.2 4.2V16.65C15.2 17.2 14.58 17.53 14.13 17.21L10.42 14.54C10.17 14.36 9.83 14.36 9.58 14.54L5.87 17.21C5.42 17.53 4.8 17.2 4.8 16.65V4.2Z"
      fill={active ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Right-side icon for «Исчезающие публикации» — dashed speech/ghost circle with tiny eyes and smile.
 */
export const EphemeralFeedIcon: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 22 22"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M3.9 4.5C4.4 4.1 5.6 4.4 6.5 4.9C7.8 4.15 9.35 3.7 11 3.7C15.25 3.7 18.7 7.15 18.7 11.4C18.7 15.65 15.25 19.1 11 19.1C6.75 19.1 3.3 15.65 3.3 11.4C3.3 9.85 3.75 8.4 4.55 7.2C4.1 6.1 3.5 4.9 3.9 4.5Z"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray="3.3 2.5"
    />
    <circle cx="9.6" cy="11.1" r="1.05" fill="currentColor" />
    <circle cx="13.8" cy="11.1" r="1.05" fill="currentColor" />
    <path
      d="M9.6 13.7C10.2 14.45 11.1 14.85 12.05 14.85C12.85 14.85 13.5 14.55 13.95 14.05"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Right-side 3-circle thematic micro-cluster matching IMAGE 1 for AI Threads & Tech Threads.
 * Pure geometric/tonal decorative feed markers (no mock user data).
 */
export const FeedClusterBadge: React.FC<{ variant: 'ai' | 'tech'; className?: string }> = ({
  variant,
  className = '',
}) => {
  if (variant === 'ai') {
    return (
      <svg
        width="24"
        height="22"
        viewBox="0 0 24 22"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        {/* Top-right main circle — light neutral avatar glyph */}
        <circle cx="17.2" cy="6.4" r="5.3" fill="#d9dce0" />
        <circle cx="17.2" cy="5.2" r="1.75" fill="#7c828a" />
        <path
          d="M13.9 10.2C14.55 8.65 15.75 7.9 17.2 7.9C18.65 7.9 19.85 8.65 20.5 10.2C19.6 11.1 18.45 11.7 17.2 11.7C15.95 11.7 14.8 11.1 13.9 10.2Z"
          fill="#7c828a"
        />

        {/* Mid-left circle — warm muted olive/sand tone */}
        <circle cx="6.2" cy="11.4" r="4.1" fill="#6f6a58" />
        <circle cx="6.2" cy="10.4" r="1.35" fill="#a8a088" />
        <path
          d="M3.6 14.3C4.15 13.15 5.1 12.6 6.2 12.6C7.3 12.6 8.25 13.15 8.8 14.3C8.1 15.05 7.2 15.5 6.2 15.5C5.2 15.5 4.3 15.05 3.6 14.3Z"
          fill="#948c75"
        />

        {/* Bottom-center circle — muted teal/slate tone */}
        <circle cx="12.6" cy="17.3" r="3.4" fill="#4f605e" />
        <circle cx="12.6" cy="16.5" r="1.05" fill="#89a09c" />
        <path
          d="M10.5 19.7C11 18.8 11.75 18.35 12.6 18.35C13.45 18.35 14.2 18.8 14.7 19.7C14.1 20.3 13.4 20.7 12.6 20.7C11.8 20.7 11.1 20.3 10.5 19.7Z"
          fill="#738784"
        />
      </svg>
    );
  }

  return (
    <svg
      width="24"
      height="22"
      viewBox="0 0 24 22"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Top-right main circle — warm amber/copper tone */}
      <circle cx="17.2" cy="6.4" r="5.3" fill="#8c5432" />
      <circle cx="17.2" cy="5.2" r="1.8" fill="#d99a6c" />
      <path
        d="M13.9 10.2C14.6 8.65 15.8 7.95 17.2 7.95C18.6 7.95 19.8 8.65 20.5 10.2C19.6 11.1 18.45 11.7 17.2 11.7C15.95 11.7 14.8 11.1 13.9 10.2Z"
        fill="#4f2d1a"
      />

      {/* Mid-left circle — muted rose/terracotta tone */}
      <circle cx="6.2" cy="11.4" r="4.1" fill="#7d5952" />
      <circle cx="6.2" cy="10.4" r="1.35" fill="#c79e95" />
      <path
        d="M3.6 14.3C4.15 13.15 5.1 12.6 6.2 12.6C7.3 12.6 8.25 13.15 8.8 14.3C8.1 15.05 7.2 15.5 6.2 15.5C5.2 15.5 4.3 15.05 3.6 14.3Z"
        fill="#4d3531"
      />

      {/* Bottom-center circle — deep charcoal-slate tone */}
      <circle cx="12.6" cy="17.3" r="3.4" fill="#3d3e42" />
      <circle cx="12.6" cy="16.5" r="1.05" fill="#8b8e96" />
      <path
        d="M10.5 19.7C11 18.8 11.75 18.35 12.6 18.35C13.45 18.35 14.2 18.8 14.7 19.7C14.1 20.3 13.4 20.7 12.6 20.7C11.8 20.7 11.1 20.3 10.5 19.7Z"
        fill="#242529"
      />
    </svg>
  );
};

/**
 * Threads authentic 2-line menu icon (longer top bar, shorter bottom bar)
 * used on desktop left sidebar "Ещё" and mobile top-left menu.
 */
export const SidebarMoreIcon: React.FC<IconProps> = ({ className = '' }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M2.5 7.2H17.5M2.5 12.8H12.5"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Threads header column/feed add icon ([|+]) matching top-center-right reference.
 */
export const FeedColumnAddIcon: React.FC<IconProps> = ({ className = '' }) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 22 22"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect
      x="2.5"
      y="3.5"
      width="17"
      height="15"
      rx="4"
      stroke="currentColor"
      strokeWidth="1.55"
    />
    <path
      d="M7.5 3.8V18.2"
      stroke="currentColor"
      strokeWidth="1.55"
    />
    <path
      d="M13.5 8.5V13.5M11 11H16"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Threads header circular outline with 3 horizontal dots matching top-center-right reference.
 */
export const FeedMoreCircleIcon: React.FC<IconProps> = ({ className = '' }) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 22 22"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle
      cx="11"
      cy="11"
      r="8.4"
      stroke="currentColor"
      strokeWidth="1.55"
    />
    <circle cx="7.6" cy="11" r="1.05" fill="currentColor" />
    <circle cx="11" cy="11" r="1.05" fill="currentColor" />
    <circle cx="14.4" cy="11" r="1.05" fill="currentColor" />
  </svg>
);


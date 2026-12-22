/**
 * Shared HTMLVideoElement registry for seamless inline <-> fullscreen handoff.
 *
 * Keeps ONE real HTMLVideoElement per media item so opening the fullscreen
 * viewer reuses the already-loaded video stream & decoded frame without
 * creating a second independent player or conflicting with React DOM ownership.
 */

export interface RegisteredVideoEntry {
  key: string;
  url: string;
  video: HTMLVideoElement;
  inlineHost: HTMLElement | null;
  claimedByViewer: boolean;
  onReturnToInline?: () => void;
}

const registry = new Map<string, RegisteredVideoEntry>();

const INLINE_VIDEO_CLASS = 'w-full h-full object-contain block bg-black/5';
const VIEWER_VIDEO_CLASS = 'w-full h-full object-contain block bg-black select-none';

function applyBaseAttributes(video: HTMLVideoElement, url: string) {
  video.controls = false;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.preload = 'metadata';
  video.disablePictureInPicture = false;
  if (video.getAttribute('src') !== url) {
    video.src = url;
  }
}

export function acquireInlineVideo(
  key: string,
  url: string,
  host: HTMLElement,
  onReturnToInline?: () => void
): HTMLVideoElement {
  let entry = registry.get(key);
  if (!entry) {
    const video = document.createElement('video');
    video.muted = true;
    video.loop = true;
    applyBaseAttributes(video, url);
    entry = {
      key,
      url,
      video,
      inlineHost: host,
      claimedByViewer: false,
      onReturnToInline,
    };
    registry.set(key, entry);
  } else {
    entry.inlineHost = host;
    entry.onReturnToInline = onReturnToInline;
    if (entry.url !== url) {
      entry.url = url;
      applyBaseAttributes(entry.video, url);
    }
  }

  if (!entry.claimedByViewer) {
    entry.video.className = INLINE_VIDEO_CLASS;
    entry.video.controls = false;
    entry.video.loop = true;
    if (entry.video.parentElement !== host) {
      host.replaceChildren(entry.video);
    }
  }

  return entry.video;
}

export function reloadInlineVideo(key: string, url: string): HTMLVideoElement | null {
  const entry = registry.get(key);
  if (!entry) return null;
  entry.url = url;
  entry.video.pause();
  entry.video.removeAttribute('src');
  entry.video.load();
  applyBaseAttributes(entry.video, url);
  entry.video.load();
  return entry.video;
}

export function releaseInlineHost(key: string, host: HTMLElement) {
  const entry = registry.get(key);
  if (!entry) return;
  if (entry.inlineHost === host) {
    entry.inlineHost = null;
    entry.onReturnToInline = undefined;
  }
  if (!entry.claimedByViewer) {
    entry.video.pause();
    entry.video.muted = true;
    if (entry.video.parentElement === host) {
      host.removeChild(entry.video);
    }
    registry.delete(key);
  }
}

export function claimVideoForViewer(key: string, viewerHost: HTMLElement): HTMLVideoElement | null {
  const entry = registry.get(key);
  if (!entry) return null;

  entry.claimedByViewer = true;
  entry.video.controls = false;
  entry.video.loop = false;
  entry.video.className = VIEWER_VIDEO_CLASS;
  if (entry.video.parentElement !== viewerHost) {
    viewerHost.replaceChildren(entry.video);
  }
  return entry.video;
}

export function returnVideoFromViewer(key: string) {
  const entry = registry.get(key);
  if (!entry) return;

  entry.claimedByViewer = false;
  // Guarantee zero background playback and zero leaked audio on close
  entry.video.pause();
  entry.video.muted = true;
  entry.video.controls = false;
  entry.video.loop = true;

  if (entry.inlineHost && entry.inlineHost.isConnected) {
    entry.video.className = INLINE_VIDEO_CLASS;
    if (entry.video.parentElement !== entry.inlineHost) {
      entry.inlineHost.replaceChildren(entry.video);
    }
    entry.onReturnToInline?.();
  } else {
    if (entry.video.parentElement) {
      entry.video.parentElement.removeChild(entry.video);
    }
    registry.delete(key);
  }
}

export function muteOtherInlineVideos(exceptKey: string) {
  registry.forEach((entry, key) => {
    if (key !== exceptKey && !entry.claimedByViewer && !entry.video.muted) {
      entry.video.muted = true;
    }
  });
}

export function pauseAllInlineVideos(exceptKey?: string) {
  registry.forEach((entry, key) => {
    if (key !== exceptKey && !entry.claimedByViewer && !entry.video.paused) {
      entry.video.pause();
    }
  });
}

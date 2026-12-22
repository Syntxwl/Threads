import { formatSupabaseError, getSupabase, type SupabaseRequestErrorCode } from './supabaseClient';

/**
 * Real Supabase Storage service matching buckets in supabase/migrations/010_storage.sql:
 *   - avatars       (public, 5 MB max, images)
 *   - post-media    (public, 25 MB max, images/videos)
 *   - message-media (private, 20 MB max, images/videos/audio)
 */

export const STORAGE_BUCKETS = {
  avatars: 'avatars',
  postMedia: 'post-media',
  messageMedia: 'message-media',
} as const;

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'] as const;
export const ALLOWED_MESSAGE_AUDIO_TYPES = ['audio/mpeg', 'audio/mp4', 'audio/ogg'] as const;

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB (matches 010_storage.sql)
export const MAX_MESSAGE_MEDIA_BYTES = 20 * 1024 * 1024; // 20 MB

export interface UploadedStorageFile {
  bucket: string;
  path: string;
  publicUrl: string;
  mimeType: string;
  sizeBytes: number;
  mediaType: 'image' | 'video' | 'audio';
  aspectRatio?: 'square' | 'landscape' | 'portrait';
  width?: number;
  height?: number;
  durationSec?: number;
}

export interface StorageResult<T> {
  ok: boolean;
  data?: T;
  code?: SupabaseRequestErrorCode;
  message?: string;
}

function getSafeExtension(file: File): string {
  const mimeMap: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/ogg': 'ogg',
  };
  if (mimeMap[file.type]) return mimeMap[file.type];
  const parts = file.name.split('.');
  const rawExt = parts.length > 1 ? parts[parts.length - 1].toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  return rawExt || 'bin';
}

function randomToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

function resolveSafeMimeType(file: File): string {
  if (file.type && file.type.trim().length > 0) {
    return file.type.trim().toLowerCase();
  }
  const parts = file.name.split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
  const extToMime: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    ogg: 'audio/ogg',
  };
  return extToMime[ext] ?? '';
}

export function validateAvatarFile(file: File): { valid: boolean; reason?: 'type' | 'size' } {
  const mime = resolveSafeMimeType(file);
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(mime)) {
    return { valid: false, reason: 'type' };
  }
  if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
    return { valid: false, reason: 'size' };
  }
  return { valid: true };
}

export function validatePostMediaFile(
  file: File
): { valid: boolean; mediaType?: 'image' | 'video'; mimeType?: string; reason?: 'type' | 'size' } {
  const mime = resolveSafeMimeType(file);
  const isImage = (ALLOWED_IMAGE_TYPES as readonly string[]).includes(mime);
  const isVideo = (ALLOWED_VIDEO_TYPES as readonly string[]).includes(mime);
  if (!isImage && !isVideo) {
    return { valid: false, reason: 'type' };
  }
  const limit = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (file.size <= 0 || file.size > limit) {
    return { valid: false, reason: 'size' };
  }
  return { valid: true, mediaType: isVideo ? 'video' : 'image', mimeType: mime };
}

export function validateMessageMediaFile(
  file: File
): { valid: boolean; mediaType?: 'image' | 'video' | 'audio'; reason?: 'type' | 'size' } {
  const isImage = (ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type);
  const isVideo = (ALLOWED_VIDEO_TYPES as readonly string[]).includes(file.type);
  const isAudio = (ALLOWED_MESSAGE_AUDIO_TYPES as readonly string[]).includes(file.type);
  if (!isImage && !isVideo && !isAudio) {
    return { valid: false, reason: 'type' };
  }
  if (file.size <= 0 || file.size > MAX_MESSAGE_MEDIA_BYTES) {
    return { valid: false, reason: 'size' };
  }
  return {
    valid: true,
    mediaType: isVideo ? 'video' : isAudio ? 'audio' : 'image',
  };
}

function classifyAspectRatio(width?: number, height?: number): 'square' | 'landscape' | 'portrait' {
  if (!width || !height) return 'square';
  const ratio = width / height;
  if (ratio > 1.15) return 'landscape';
  if (ratio < 0.85) return 'portrait';
  return 'square';
}

async function readImageDimensions(file: File): Promise<{ width?: number; height?: number }> {
  if (typeof Image === 'undefined' || typeof URL === 'undefined') return {};
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth || undefined, height: img.naturalHeight || undefined };
      URL.revokeObjectURL(objectUrl);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({});
    };
    img.src = objectUrl;
  });
}

async function readVideoMetadata(
  file: File
): Promise<{ width?: number; height?: number; durationSec?: number }> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return {};
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const finish = (meta: { width?: number; height?: number; durationSec?: number }) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      URL.revokeObjectURL(objectUrl);
      resolve(meta);
    };

    const timer = window.setTimeout(() => {
      finish({});
    }, 5000);

    video.onloadedmetadata = () => {
      finish({
        width: video.videoWidth || undefined,
        height: video.videoHeight || undefined,
        durationSec: Number.isFinite(video.duration) ? Number(video.duration.toFixed(2)) : undefined,
      });
    };
    video.onerror = () => {
      finish({});
    };
    video.src = objectUrl;
  });
}

export const storageService = {
  async uploadAvatar(userId: string, file: File): Promise<StorageResult<UploadedStorageFile>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const check = validateAvatarFile(file);
    if (!check.valid) {
      return {
        ok: false,
        code: check.reason === 'size' ? 'payload_too_large' : 'validation_error',
        message:
          check.reason === 'size'
            ? 'Avatar must be 5 MB or smaller'
            : 'Allowed formats: JPG, PNG, WebP, GIF',
      };
    }

    const ext = getSafeExtension(file);
    const path = `${userId}/avatar_${Date.now()}_${randomToken()}.${ext}`;
    const dims = await readImageDimensions(file);

    const { error } = await supabase.storage
      .from(STORAGE_BUCKETS.avatars)
      .upload(path, file, {
        contentType: file.type,
        cacheControl: '3600',
        upsert: false,
      });

    if (error) {
      const mapped = formatSupabaseError(error, 'Failed to upload avatar');
      return { ok: false, ...mapped };
    }

    const { data: urlData } = supabase.storage.from(STORAGE_BUCKETS.avatars).getPublicUrl(path);
    return {
      ok: true,
      data: {
        bucket: STORAGE_BUCKETS.avatars,
        path,
        publicUrl: urlData.publicUrl,
        mimeType: file.type,
        sizeBytes: file.size,
        mediaType: 'image',
        aspectRatio: 'square',
        width: dims.width,
        height: dims.height,
      },
    };
  },

  async removeAvatar(path: string): Promise<void> {
    const supabase = getSupabase();
    if (!supabase || !path) return;
    await supabase.storage.from(STORAGE_BUCKETS.avatars).remove([path]).catch(() => {});
  },

  async uploadPostMedia(
    userId: string,
    postId: string,
    file: File,
    orderIndex: number
  ): Promise<StorageResult<UploadedStorageFile>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const check = validatePostMediaFile(file);
    if (!check.valid || !check.mediaType) {
      return {
        ok: false,
        code: check.reason === 'size' ? 'payload_too_large' : 'validation_error',
        message:
          check.reason === 'size'
            ? 'Image limit: 10 MB, Video limit: 25 MB'
            : 'Allowed formats: JPG, PNG, WebP, GIF, MP4, WebM, MOV',
      };
    }

    const mimeType = check.mimeType || file.type;
    const ext = getSafeExtension(file);
    const path = `${userId}/${postId}/${orderIndex}_${Date.now()}_${randomToken()}.${ext}`;
    const meta =
      check.mediaType === 'video' ? await readVideoMetadata(file) : await readImageDimensions(file);

    const { error } = await supabase.storage
      .from(STORAGE_BUCKETS.postMedia)
      .upload(path, file, {
        contentType: mimeType,
        cacheControl: '3600',
        upsert: false,
      });

    if (error) {
      const mapped = formatSupabaseError(error, 'Failed to upload media');
      return { ok: false, ...mapped };
    }

    const { data: urlData } = supabase.storage.from(STORAGE_BUCKETS.postMedia).getPublicUrl(path);
    return {
      ok: true,
      data: {
        bucket: STORAGE_BUCKETS.postMedia,
        path,
        publicUrl: urlData.publicUrl,
        mimeType,
        sizeBytes: file.size,
        mediaType: check.mediaType,
        aspectRatio: classifyAspectRatio(meta.width, meta.height),
        width: meta.width,
        height: meta.height,
        durationSec:
          'durationSec' in meta && typeof meta.durationSec === 'number'
            ? meta.durationSec
            : undefined,
      },
    };
  },

  async removePostMediaFiles(paths: string[]): Promise<void> {
    const supabase = getSupabase();
    const validPaths = paths.filter((p) => typeof p === 'string' && p.trim().length > 0);
    if (!supabase || validPaths.length === 0) return;
    await supabase.storage.from(STORAGE_BUCKETS.postMedia).remove(validPaths).catch(() => {});
  },

  async uploadMessageMedia(
    conversationId: string,
    userId: string,
    file: File
  ): Promise<StorageResult<UploadedStorageFile>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const check = validateMessageMediaFile(file);
    if (!check.valid || !check.mediaType) {
      return {
        ok: false,
        code: check.reason === 'size' ? 'payload_too_large' : 'validation_error',
        message:
          check.reason === 'size'
            ? 'Attachment limit: 20 MB'
            : 'Unsupported attachment format',
      };
    }

    const ext = getSafeExtension(file);
    const path = `${conversationId}/${userId}/${Date.now()}_${randomToken()}.${ext}`;
    const meta =
      check.mediaType === 'image'
        ? await readImageDimensions(file)
        : check.mediaType === 'video'
          ? await readVideoMetadata(file)
          : {};

    const { error } = await supabase.storage
      .from(STORAGE_BUCKETS.messageMedia)
      .upload(path, file, {
        contentType: file.type,
        cacheControl: '3600',
        upsert: false,
      });

    if (error) {
      const mapped = formatSupabaseError(error, 'Failed to upload attachment');
      return { ok: false, ...mapped };
    }

    const signed = await this.getSignedMessageMediaUrl(path);
    return {
      ok: true,
      data: {
        bucket: STORAGE_BUCKETS.messageMedia,
        path,
        publicUrl: signed ?? '',
        mimeType: file.type,
        sizeBytes: file.size,
        mediaType: check.mediaType,
        width: meta.width,
        height: meta.height,
      },
    };
  },

  async getSignedMessageMediaUrl(path: string, expiresInSec = 3600): Promise<string | null> {
    const supabase = getSupabase();
    if (!supabase || !path) return null;
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKETS.messageMedia)
      .createSignedUrl(path, expiresInSec);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  },
};

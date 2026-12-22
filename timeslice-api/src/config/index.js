import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..', '..');

function parsePositiveInt(raw, fallback) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

function parseOrigins(raw) {
  const fallback = ['https://darfditskkj.github.io'];
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const list = raw
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter((item) => /^https?:\/\/[^/\s]+$/i.test(item));
  return list.length ? [...new Set(list)] : fallback;
}

const MAX_FILE_SIZE_BYTES = parsePositiveInt(
  process.env.MAX_FILE_SIZE_BYTES,
  Math.floor(1.5 * 1024 * 1024 * 1024) // 1.5 GB
);

export const config = {
  rootDir: ROOT_DIR,
  port: parsePositiveInt(process.env.PORT, 3000),
  host: (process.env.HOST || '0.0.0.0').trim(),
  trustProxy: parsePositiveInt(process.env.TRUST_PROXY, 1),
  allowedOrigins: parseOrigins(process.env.ALLOWED_ORIGINS),
  dataDir: path.resolve(process.env.DATA_DIR || path.join(ROOT_DIR, 'data', 'downloads')),
  ytdlpPath: (process.env.YTDLP_PATH || '').trim(),
  ffmpegPath: (process.env.FFMPEG_PATH || 'ffmpeg').trim(),
  ffprobePath: (process.env.FFPROBE_PATH || 'ffprobe').trim(),
  cookiesPath: (process.env.YTDLP_COOKIES_PATH || '').trim(),
  cookiesBase64: (process.env.YTDLP_COOKIES_BASE64 || '').trim(),
  allowAllYtDlpPlatforms: String(process.env.ALLOW_ALL_YTDLP_PLATFORMS || '').toLowerCase() === 'true',
  limits: {
    maxConcurrentDownloads: parsePositiveInt(process.env.MAX_CONCURRENT_DOWNLOADS, 2),
    maxActivePerIp: parsePositiveInt(process.env.MAX_ACTIVE_PER_IP, 3),
    maxQueuedJobs: parsePositiveInt(process.env.MAX_QUEUED_JOBS, 20),
    maxFileSizeBytes: MAX_FILE_SIZE_BYTES,
    maxFileSizeArg: `${Math.max(1, Math.floor(MAX_FILE_SIZE_BYTES / (1024 * 1024)))}M`,
    maxDurationSec: parsePositiveInt(process.env.MAX_DURATION_SEC, 3 * 3600),
    maxProbesPerMin: parsePositiveInt(process.env.MAX_PROBES_PER_MIN, 15),
    maxJobsPerMin: parsePositiveInt(process.env.MAX_JOBS_PER_MIN, 10),
    probeTimeoutMs: parsePositiveInt(process.env.PROBE_TIMEOUT_MS, 35 * 1000),
    jobTimeoutMs: parsePositiveInt(process.env.JOB_TIMEOUT_MS, 10 * 60 * 1000),
    ffmpegTimeoutMs: parsePositiveInt(process.env.FFMPEG_TIMEOUT_MS, 6 * 60 * 1000),
    jobTtlMs: parsePositiveInt(process.env.JOB_TTL_MS, 20 * 60 * 1000),
    downloadedGraceMs: parsePositiveInt(process.env.DOWNLOADED_GRACE_MS, 2 * 60 * 1000),
    maxThumbBytes: 2 * 1024 * 1024,
    thumbTtlMs: 10 * 60 * 1000,
    maxThumbEntries: 80
  }
};

export const PLATFORM_RULES = [
  {
    id: 'youtube',
    label: 'YouTube',
    hosts: ['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'youtube-nocookie.com']
  },
  {
    id: 'instagram',
    label: 'Instagram',
    hosts: ['instagram.com', 'm.instagram.com']
  },
  {
    id: 'twitter',
    label: 'Twitter / X',
    hosts: ['twitter.com', 'mobile.twitter.com', 'x.com', 'mobile.x.com']
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    hosts: ['tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com']
  },
  {
    id: 'facebook',
    label: 'Facebook',
    hosts: ['facebook.com', 'm.facebook.com', 'fb.watch']
  },
  {
    id: 'reddit',
    label: 'Reddit',
    hosts: ['reddit.com', 'v.redd.it', 'old.reddit.com']
  },
  {
    id: 'vimeo',
    label: 'Vimeo',
    hosts: ['vimeo.com', 'player.vimeo.com']
  },
  {
    id: 'twitch',
    label: 'Twitch',
    hosts: ['twitch.tv', 'clips.twitch.tv']
  },
  {
    id: 'dailymotion',
    label: 'Dailymotion',
    hosts: ['dailymotion.com', 'dai.ly']
  },
  {
    id: 'soundcloud',
    label: 'SoundCloud',
    hosts: ['soundcloud.com']
  }
];

export const THUMB_HOST_SUFFIXES = [
  'ytimg.com',
  'ggpht.com',
  'googleusercontent.com',
  'cdninstagram.com',
  'fbcdn.net',
  'twimg.com',
  'instagram.com',
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'vimeocdn.com',
  'redditmedia.com',
  'redd.it',
  'sndcdn.com',
  'jtvnw.net',
  'dmcdn.net'
];

export const ALLOWED_VIDEO_QUALITIES = new Set(['best', '2160', '1440', '1080', '720', '480', '360']);
export const ALLOWED_CONTAINERS = new Set(['mp4', 'mkv', 'webm']);
export const ALLOWED_AUDIO_FORMATS = new Set(['mp3', 'm4a', 'wav', 'opus']);
export const ALLOWED_AUDIO_BITRATES = new Set(['320', '256', '192', '128', '96']);

export const EXT_MIME = {
  '.mp4': 'video/mp4',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.opus': 'audio/ogg; codecs=opus',
  '.ogg': 'audio/ogg'
};

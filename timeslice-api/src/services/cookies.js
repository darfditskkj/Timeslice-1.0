import fs from 'fs';
import os from 'os';
import path from 'path';
import { config } from '../config/index.js';

let runtimeCookieFile = null;

export function initCookies() {
  if (config.cookiesPath && fs.existsSync(config.cookiesPath)) {
    runtimeCookieFile = path.resolve(config.cookiesPath);
    return true;
  }

  if (config.cookiesBase64) {
    try {
      const decoded = Buffer.from(config.cookiesBase64, 'base64');
      if (decoded.length > 0 && decoded.length <= 2 * 1024 * 1024) {
        const cookieDir = path.join(os.tmpdir(), 'timeslice-api-cookies');
        fs.mkdirSync(cookieDir, { recursive: true, mode: 0o700 });
        const target = path.join(cookieDir, 'cookies.txt');
        fs.writeFileSync(target, decoded, { mode: 0o600 });
        runtimeCookieFile = target;
        return true;
      }
    } catch {
      console.warn('[timeslice-api] Não foi possível decodificar YTDLP_COOKIES_BASE64.');
    }
  }

  return false;
}

export function getActiveCookiesPath() {
  if (runtimeCookieFile && fs.existsSync(runtimeCookieFile)) {
    return runtimeCookieFile;
  }
  return null;
}

export function hasCookiesConfigured() {
  return Boolean(getActiveCookiesPath());
}

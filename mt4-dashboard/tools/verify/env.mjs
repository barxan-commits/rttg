// Shared setup of the verification scripts: where Playwright and the browser are, and how a local file becomes a URL. Works on Windows, macOS and Linux.
//   PLAYWRIGHT_PATH  the playwright package folder or its index.mjs/index.js (default: the "playwright" package that Node finds)
//   BROWSER_PATH     the browser program to launch (default: the one Playwright installed). CHROME_PATH and PW_CHROMIUM are accepted as aliases.
import path from 'path';
import os from 'os';
import { pathToFileURL } from 'url';
import { existsSync, statSync } from 'fs';

// a local path -> a file: URL (file://C:\x is not a URL; this gives file:///C:/x on Windows and file:///x on Linux)
export const fileUrl = (p) => pathToFileURL(path.resolve(String(p))).href;
export const tmpFile = (name) => path.join(os.tmpdir(), name);

// import Playwright from PLAYWRIGHT_PATH (a file path is turned into a file: URL, which is what Node needs on Windows) or from the installed "playwright" package
export async function loadPlaywright() {
  let p = process.env.PLAYWRIGHT_PATH;
  if (!p) return await import('playwright');
  if (/^file:/i.test(p)) return await import(p);
  p = path.resolve(p);
  if (existsSync(p) && statSync(p).isDirectory()) { for (const f of ['index.mjs', 'index.js']) if (existsSync(path.join(p, f))) { p = path.join(p, f); break; } }
  return await import(pathToFileURL(p).href);
}

// the options of chromium.launch(): the caller's own plus the browser program named in the environment
export function launchOptions(opts) {
  const o = Object.assign({}, opts || {}), exe = process.env.BROWSER_PATH || process.env.CHROME_PATH || process.env.PW_CHROMIUM;
  if (exe) o.executablePath = exe;
  return o;
}

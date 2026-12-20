#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';

export const MANIFEST_FILE = 'unwind.json';

export const CATEGORIES = {
  pop: { name: '手感', emoji: '🫧', desc: '泡泡纸、捏捏乐、切肥皂，一下一下按掉烦躁', en: { name: 'Tactile', desc: 'Bubble wrap, squishies and soap cutting: press the stress away' } },
  smash: { name: '发泄', emoji: '💥', desc: '砸、撕、喊，把烦恼写下来烧掉，安全地发泄情绪', en: { name: 'Vent', desc: 'Smash, rip, shout or burn your worries: let it out safely' } },
  flow: { name: '治愈', emoji: '🌊', desc: '沙子、水流、颜色，慢慢放空', en: { name: 'Flow', desc: 'Sand, water and colour: slow down and drift' } },
  breathe: { name: '呼吸', emoji: '🌬️', desc: '跟着节奏呼吸、伸展一下，让心率降下来', en: { name: 'Breathe', desc: 'Breathe along and stretch to bring your heart rate down' } },
  fidget: { name: '指尖', emoji: '🌀', desc: '转、拨、滑，停不下来的小玩具', en: { name: 'Fidget', desc: 'Spin, flick and slide: toys you can\'t put down' } },
  clean: { name: '清洁', emoji: '🧽', desc: '冲洗、擦拭、撕膜，看着一点点变干净', en: { name: 'Clean', desc: 'Wash, scrub and peel: watch it come clean' } },
  tidy: { name: '整理', emoji: '🧺', desc: '分类、收纳、排整齐，乱的东西归位', en: { name: 'Tidy', desc: 'Sort, pack and line things up: everything in its place' } },
  paint: { name: '涂画', emoji: '🎨', desc: '涂色、填色、随手乱画，不用画得好', en: { name: 'Paint', desc: 'Colour, fill and doodle: no skill needed' } },
  music: { name: '音乐', emoji: '🎵', desc: '敲一敲、弹一弹，跟着节奏或混一段雨声', en: { name: 'Music', desc: 'Tap, play and mix sounds: rhythm, chimes and rain' } },
  puzzle: { name: '轻解谜', emoji: '🧩', desc: '拼图、配对、合成，慢慢来，不会输', en: { name: 'Puzzle', desc: 'Jigsaws, matching and merging: take your time, you can\'t lose' } },
  grow: { name: '养成', emoji: '🌱', desc: '种花、养鱼、撸猫，看着它慢慢长大', en: { name: 'Grow', desc: 'Plants, fish and pets: watch them grow' } },
  wander: { name: '漫游', emoji: '🏞️', desc: '散步、看风景、随便走走，什么都不用做', en: { name: 'Wander', desc: 'Walk around and take in the view: nothing to do' } },
  sleep: { name: '助眠', emoji: '🌙', desc: '暗色、慢节奏、白噪音，睡前玩一会儿', en: { name: 'Sleep', desc: 'Dark, slow and soothing: something to wind down before bed' } },
  other: { name: '其他', emoji: '✨', desc: '不属于上面几类的解压小游戏', en: { name: 'Other', desc: 'Stress-relief games that don\'t fit the other categories' } },
};

export const LIMITS = {
  maxFiles: 200,
  maxFileBytes: 10 * 1024 * 1024,
  maxTotalBytes: 15 * 1024 * 1024,
};

export const COVER = { exts: ['.png', '.jpg', '.jpeg', '.webp'], minWidth: 600, minHeight: 900, ratio: 2 / 3, tolerance: 0.05, maxBytes: 1024 * 1024 };

export const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.obj': 'model/obj',
  '.mtl': 'model/mtl',
  '.ktx2': 'image/ktx2',
  '.hdr': 'image/vnd.radiance',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

export const GAME_DATA = { stateMaxBytes: 64 * 1024, leaderboardMax: 100 };

export function extname(p) {
  const i = p.lastIndexOf('.');
  return i === -1 ? '' : p.slice(i).toLowerCase();
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const VERSION_RE = /^\d+\.\d+\.\d+$/;

export function isSafePath(p) {
  if (typeof p !== 'string' || !p || p.length > 200) return false;
  if (p.startsWith('/') || p.includes('\\') || p.includes('\0')) return false;
  return p.split('/').every((seg) => seg && seg !== '.' && seg !== '..' && !seg.startsWith('.'));
}

export function validateManifest(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { manifest: null, errors: [`${MANIFEST_FILE} must be a JSON object`] };
  }
  const str = (k, min, max, required = true) => {
    const v = raw[k];
    if (v === undefined || v === null || v === '') {
      if (required) errors.push(`missing field "${k}"`);
      return undefined;
    }
    if (typeof v !== 'string') return errors.push(`"${k}" must be a string`), undefined;
    const t = v.trim();
    if (t.length < min || t.length > max) errors.push(`"${k}" must be ${min}-${max} characters long`);
    return t;
  };

  const m = {
    slug: str('slug', 3, 40),
    name: str('name', 1, 24),
    description: str('description', 4, 140),
    category: str('category', 1, 20),
    version: str('version', 5, 20),
    entry: str('entry', 1, 200, false) || 'index.html',
    emoji: str('emoji', 1, 8, false) || '✨',
    cover: str('cover', 1, 200),
    orientation: str('orientation', 3, 10, false) || 'portrait',
    tags: [],
  };

  if (m.slug && !SLUG_RE.test(m.slug)) errors.push('"slug" must be 3-40 lowercase letters, digits or hyphens, and cannot start or end with a hyphen');
  if (m.category && !CATEGORIES[m.category]) errors.push(`"category" must be one of: ${Object.keys(CATEGORIES).join(', ')}`);
  if (m.version && !VERSION_RE.test(m.version)) errors.push('"version" must look like x.y.z, for example 1.0.0');
  if (!['portrait', 'landscape', 'any'].includes(m.orientation)) errors.push('"orientation" must be portrait, landscape or any');
  if (!isSafePath(m.entry) || extname(m.entry) !== '.html') errors.push('"entry" must be an .html file inside the package');
  if (m.cover && (!isSafePath(m.cover) || !COVER.exts.includes(extname(m.cover)))) {
    errors.push('"cover" must be a png/jpg/webp image inside the package (no svg: social share cards need a bitmap)');
  }
  if (raw.leaderboard !== undefined) {
    const lb = raw.leaderboard;
    if (!lb || typeof lb !== 'object' || Array.isArray(lb) || (lb.ascending !== undefined && typeof lb.ascending !== 'boolean')) {
      errors.push('"leaderboard" must be an object, for example { "ascending": true }');
    } else {
      m.leaderboard = { ascending: lb.ascending === true };
    }
  }
  if (raw.tags !== undefined) {
    if (!Array.isArray(raw.tags) || raw.tags.length > 5 || raw.tags.some((t) => typeof t !== 'string' || !t.trim() || t.length > 10)) {
      errors.push('"tags" must be an array of at most 5 strings, each at most 10 characters');
    } else {
      m.tags = raw.tags.map((t) => t.trim());
    }
  }
  return { manifest: errors.length ? null : m, errors };
}

export function validatePackage(manifestRaw, files) {
  const { manifest, errors } = validateManifest(manifestRaw);
  const paths = Object.keys(files || {});
  if (!paths.length) errors.push('the package has no files');
  if (paths.length > LIMITS.maxFiles) errors.push(`too many files (max ${LIMITS.maxFiles})`);
  let total = 0;
  for (const p of paths) {
    if (!isSafePath(p)) { errors.push(`invalid file path: ${p}`); continue; }
    if (!MIME[extname(p)]) errors.push(`unsupported file type: ${p} (allowed: ${Object.keys(MIME).join(' ')})`);
    const size = files[p].length;
    total += size;
    if (size > LIMITS.maxFileBytes) errors.push(`file too large: ${p} (max ${LIMITS.maxFileBytes / 1024 / 1024}MB)`);
  }
  if (total > LIMITS.maxTotalBytes) errors.push(`package too large (max ${LIMITS.maxTotalBytes / 1024 / 1024}MB in total)`);
  if (manifest) {
    if (!files[manifest.entry]) errors.push(`entry file ${manifest.entry} not found`);
    const cover = files[manifest.cover];
    if (!cover) errors.push(`cover file ${manifest.cover} not found`);
    else errors.push(...checkCover(cover));
  }
  return { manifest: errors.length ? null : manifest, errors, totalBytes: total };
}

export function imageSize(b) {
  const u16 = (i) => (b[i] << 8) | b[i + 1];
  const u32 = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const le24 = (i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return { width: u32(16), height: u32(20) };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { width: u16(i + 7), height: u16(i + 5) };
      }
      i += 2 + u16(i + 2);
    }
    return null;
  }
  const riff = String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP';
  if (riff && b.length > 30) {
    const chunk = String.fromCharCode(...b.slice(12, 16));
    if (chunk === 'VP8X') return { width: le24(24) + 1, height: le24(27) + 1 };
    if (chunk === 'VP8 ') return { width: (b[26] | (b[27] << 8)) & 0x3fff, height: (b[28] | (b[29] << 8)) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

export function checkCover(buf) {
  const size = imageSize(buf);
  if (!size) return ['cover is not a valid PNG / JPG / WebP image'];
  const errors = [];
  const { width, height } = size;
  if (width < COVER.minWidth || height < COVER.minHeight) {
    errors.push(`cover must be at least ${COVER.minWidth}×${COVER.minHeight}, got ${width}×${height}`);
  }
  if (Math.abs(width / height - COVER.ratio) > COVER.ratio * COVER.tolerance) {
    errors.push(`cover must be portrait 2:3 (for example 800×1200), got ${width}×${height}`);
  }
  if (buf.length > COVER.maxBytes) errors.push(`cover must be ${COVER.maxBytes / 1024 / 1024}MB or smaller; please compress it`);
  return errors;
}

export const PROFILE_LIMITS = { nameMin: 2, nameMax: 30, bioMax: 200, imageBytes: 2 * 1024 * 1024 };

export const AVATAR_PRESETS = {
  bear: { emoji: '🐻', bg: '#7fc77a' },
  owl: { emoji: '🦉', bg: '#e0574f' },
  robot: { emoji: '🤖', bg: '#8b6cf6' },
  tiger: { emoji: '🐯', bg: '#2f6f73' },
  cat: { emoji: '🐱', bg: '#f7c6d9' },
  panda: { emoji: '🐼', bg: '#b9e4c9' },
  fox: { emoji: '🦊', bg: '#ffd98a' },
  frog: { emoji: '🐸', bg: '#c4b5fd' },
  octopus: { emoji: '🐙', bg: '#5ec8ff' },
  unicorn: { emoji: '🦄', bg: '#ffb3c7' },
  koala: { emoji: '🐨', bg: '#a7d8f0' },
  rabbit: { emoji: '🐰', bg: '#ffe0a3' },
  penguin: { emoji: '🐧', bg: '#4c6ef5' },
  whale: { emoji: '🐳', bg: '#9be7ff' },
  cactus: { emoji: '🌵', bg: '#ffcf70' },
  mushroom: { emoji: '🍄', bg: '#7cf2d0' },
  dog: { emoji: '🐶', bg: '#ff9a4c' },
  hamster: { emoji: '🐹', bg: '#ffd6e8' },
  monkey: { emoji: '🐵', bg: '#6bb7ff' },
  dragon: { emoji: '🐲', bg: '#3fc98a' },
};

export const BANNER_PRESETS = {
  night: { colors: ['#1b1440', '#3a2f7a', '#7c4dff'], emoji: ['🌙', '✨', '⭐'] },
  sunset: { colors: ['#ff9a4c', '#ff3d6e', '#7c3aed'], emoji: ['☀️', '☁️', '☁️'] },
  ocean: { colors: ['#0ea5e9', '#2563eb', '#1e3a8a'], emoji: ['🌊', '🐚', '🫧'] },
  forest: { colors: ['#14532d', '#16a34a', '#86efac'], emoji: ['🌲', '🍃', '🌿'] },
  sakura: { colors: ['#fbcfe8', '#f472b6', '#a855f7'], emoji: ['🌸', '🌸', '💮'] },
  bubbles: { colors: ['#45d6c8', '#4c6ef5', '#8b6cf6'], emoji: ['🫧', '🫧', '🫧'] },
  candy: { colors: ['#ffd36b', '#ff7ad9', '#8b6cf6'], emoji: ['🍬', '🍭', '🧁'] },
  space: { colors: ['#020617', '#312e81', '#db2777'], emoji: ['🪐', '⭐', '☄️'] },
};

export const DEFAULT_BANNER = 'preset:night';

export function isPreset(value, kind) {
  const m = /^preset:([a-z]+)$/.exec(String(value || ''));
  return !!m && Object.hasOwn(kind === 'banner' ? BANNER_PRESETS : AVATAR_PRESETS, m[1]);
}

const CLI_VERSION = '0.4.2';
const DEFAULT_SERVER = "https://d2s7kx548t27n3.cloudfront.net";
const env = (name) => process.env[`PHEW_${name}`] || process.env[`UNWIND_${name}`];
const CONFIG_DIR = env('CONFIG_DIR') || path.join(os.homedir(), '.phew');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');
const LEGACY_CONFIG_FILE = path.join(os.homedir(), '.unwind', 'config.json');
const IGNORE = new Set(['node_modules', MANIFEST_FILE, 'AGENTS.md', 'CLAUDE.md', 'README.md']);
const PLACEHOLDER_DESC = 'One line on how to play and why it feels good';

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=', 2);
      if (v !== undefined) args[k] = v;
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) args[k] = argv[++i];
      else args[k] = true;
    } else if (a === '-h') args.help = true;
    else if (a === '-v') args.version = true;
    else args._.push(a);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const JSON_MODE = !!args.json;
const tty = process.stdout.isTTY && !JSON_MODE;
const color = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const c = { green: color(32), red: color(31), yellow: color(33), dim: color(2), bold: color(1), cyan: color(36) };

class CliError extends Error {
  constructor(message, details) { super(message); this.details = details; }
}

function out(human, data) {
  if (JSON_MODE) console.log(JSON.stringify({ ok: true, ...data }, null, 2));
  else if (human) console.log(human);
}

const catName = (id) => CATEGORIES[id]?.en?.name || id;

function readConfig() {
  for (const f of [CONFIG_FILE, LEGACY_CONFIG_FILE]) {
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
  }
  return {};
}
function writeConfig(cfg) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), { mode: 0o600 });
}
const config = readConfig();
const server = String(args.server || env('SERVER') || config.server || DEFAULT_SERVER).replace(/\/+$/, '');
const token = args.token && args._[0] !== 'login' ? args.token : env('TOKEN') || config.token || '';

async function request(method, p, body, { auth = false } = {}) {
  if (auth && !token) throw new CliError('Not logged in. Run `phew login` (Google account) first, or set PHEW_TOKEN');
  let res;
  try {
    res = await fetch(server + p, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new CliError(`Cannot reach ${server}: ${e.cause?.code || e.message}. Use --server or PHEW_SERVER to set the platform URL`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new CliError(data.error || `Request failed: HTTP ${res.status}`, data.details);
  return data;
}

function readPackage(dir) {
  const root = path.resolve(dir || '.');
  const mf = path.join(root, MANIFEST_FILE);
  if (!fs.existsSync(mf)) throw new CliError(`No ${MANIFEST_FILE} in ${root}. Run \`phew init\` to create a template`);
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(mf, 'utf8')); }
  catch (e) { throw new CliError(`${MANIFEST_FILE} is not valid JSON: ${e.message}`); }
  const files = {};
  const walk = (d, prefix) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || (!prefix && IGNORE.has(ent.name)) || ent.name === 'node_modules') continue;
      const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) walk(path.join(d, ent.name), rel);
      else if (ent.isFile()) files[rel] = fs.readFileSync(path.join(d, ent.name));
    }
  };
  walk(root, '');
  return { root, mf, manifestRaw: manifest, files };
}

function lint(manifest, files) {
  const warnings = [];
  if (manifest.description === PLACEHOLDER_DESC) warnings.push(`the description in ${MANIFEST_FILE} is still the template placeholder; describe the real gameplay`);
  const html = files[manifest.entry]?.toString('utf8') || '';
  if (!html.includes('/sdk.js')) warnings.push(`${manifest.entry} does not include <script src="/sdk.js">, so haptics, sounds, saves and relief stats won't work`);
  if (!/name=["']viewport["']/.test(html)) warnings.push(`${manifest.entry} has no viewport meta tag; it will render tiny on phones`);
  const entryBytes = files[manifest.entry]?.length || 0;
  if (entryBytes > 2 * 1024 * 1024) {
    warnings.push(`${manifest.entry} is ${kb(entryBytes)}: inlined images, audio or fonts make the game slow to load. Keep them as separate files next to ${manifest.entry}`);
  }
  if (!Object.entries(files).some(([p, buf]) => /\.(html|js|mjs)$/.test(p) && /\.ready\(\)/.test(buf.toString('utf8')))) {
    warnings.push('No Unwind.ready() call found: call it once the first frame is drawn, so the loading screen hides at the right moment');
  }
  const oggs = Object.keys(files).filter((p) => /\.ogg$/i.test(p));
  if (oggs.length) warnings.push(`${oggs.slice(0, 3).join(', ')}${oggs.length > 3 ? ' and others' : ''} are Ogg: iPhones can't decode Ogg Vorbis (silent). Convert to m4a or mp3`);
  for (const [p, buf] of Object.entries(files)) {
    if (!/\.(html|js|mjs|css)$/.test(p)) continue;
    const text = buf.toString('utf8');
    const abs = [...text.matchAll(/(?:src|href)=["'](\/[^"'/][^"']*)["']/g)].map((m) => m[1]).filter((u) => u !== '/sdk.js');
    if (abs.length) warnings.push(`${p} uses absolute paths ${abs.slice(0, 3).join(', ')}; use relative paths (./xxx)`);
    if (/\b(localStorage|sessionStorage|indexedDB)\b/.test(text) && !/try\s*{[^}]*(localStorage|sessionStorage|indexedDB)/s.test(text)) {
      warnings.push(`${p} uses localStorage/sessionStorage/indexedDB, which throw in the sandbox. Save with Unwind.storage.get() / set() instead (stored on the platform, follows the player across devices)`);
    }
    if (/https?:\/\/(cdn|unpkg|fonts\.googleapis)/.test(text)) warnings.push(`${p} loads from an external CDN and may fail on poor connections; bundle dependencies into the game folder`);
  }
  return warnings;
}

function checkPackage(dir) {
  const pkg = readPackage(dir);
  const { manifest, errors, totalBytes } = validatePackage(pkg.manifestRaw, pkg.files);
  if (!manifest) throw new CliError('Package validation failed', errors);
  return { ...pkg, manifest, totalBytes, warnings: lint(manifest, pkg.files) };
}

const kb = (n) => (n < 1024 * 1024 ? (n / 1024).toFixed(1) + ' KB' : (n / 1024 / 1024).toFixed(2) + ' MB');

function bumpPatch(v) {
  const [a, b, p] = v.split('.').map(Number);
  return `${a}.${b}.${p + 1}`;
}
function cmpVersion(x, y) {
  const a = x.split('.').map(Number), b = y.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

const commands = {
  async login() {
    if (args.token && typeof args.token === 'string') {
      const saved = { server, token: args.token };
      const prev = { ...config };
      writeConfig(saved);
      try {
        const me = await fetch(server + '/api/me', { headers: { Authorization: `Bearer ${args.token}` } }).then((r) => r.json());
        if (!me.developer) throw new Error(me.error || 'invalid token');
        writeConfig({ ...saved, name: me.developer.name });
        return out(`${c.green('✓')} Logged in as ${c.bold(me.developer.name)} @ ${server}`, { developer: me.developer, server });
      } catch (e) {
        writeConfig(prev);
        throw new CliError(`Token check failed: ${e.message}`);
      }
    }

    const name = typeof args.name === 'string' ? args.name : undefined;
    let session = typeof args.session === 'string' ? args.session : null;
    let r = null;
    if (!session) {
      const methods = await request('GET', '/api/auth/methods').catch(() => ({}));
      if (!methods.google && !methods.googleBrowser) throw new CliError(`${server} has not enabled Google sign-in; contact the platform admin`);
      if (methods.googleBrowser && !args.device && !args['no-wait'] && canUseBrowser()) {
        try {
          r = await browserLogin(methods.googleBrowser, name);
        } catch (e) {
          if (!methods.google) throw e;
          console.error(`${c.yellow('!')} ${e.message}; falling back to a device code`);
        }
      }
      if (!r) {
        if (!methods.google) throw new CliError('Browser sign-in did not finish. Run `phew login` again');
        const s = await request('POST', '/api/auth/google/start', {});
        session = s.sessionId;
        const minutes = Math.round(s.expiresIn / 60);
        const next = `phew login --session ${session}`;
        if (args['no-wait']) {
          return out(
            `Open ${c.cyan(s.verificationUrl)} in a browser on any device, enter the code ${c.bold(s.userCode)} and authorize with Google (valid for ${minutes} min)\nThen run: ${c.cyan(next)}`,
            { pending: true, sessionId: session, userCode: s.userCode, verificationUrl: s.verificationUrl, expiresIn: s.expiresIn, next },
          );
        }
        if (JSON_MODE) console.error(JSON.stringify({ event: 'authorize', userCode: s.userCode, verificationUrl: s.verificationUrl, sessionId: session, expiresIn: s.expiresIn }));
        else console.error(`${c.cyan('→')} Open ${c.cyan(s.verificationUrl)} in a browser on any device, enter the code ${c.bold(s.userCode)} and authorize with Google\n${c.dim(`  Waiting… (valid for ${minutes} min; if interrupted, resume with ${next})`)}`);
      }
    }

    if (!r) {
      const deadline = Date.now() + 30 * 60 * 1000;
      for (;;) {
        r = await request('POST', '/api/auth/google/poll', { sessionId: session, name });
        if (!r.pending) break;
        if (Date.now() > deadline) throw new CliError('Timed out waiting for authorization. Run `phew login` again');
        await new Promise((ok) => setTimeout(ok, (r.interval || 5) * 1000));
      }
    }
    const { developer, token: newToken, created, bound } = r;
    writeConfig({ server, token: newToken, name: developer.name, email: developer.email });
    const how = created ? 'Signed up with Google and logged in as' : bound ? 'Linked your Google account to your existing account' : 'Logged in as';
    out(
      `${c.green('✓')} ${how} ${c.bold(developer.name)} (${developer.email}) @ ${server}\n` +
        c.dim(`  Token saved to ${CONFIG_FILE}. New computer or lost token? Just run phew login again`),
      { developer, server, token: newToken, created, bound, configFile: CONFIG_FILE },
    );
  },

  async logout() {
    if (args.all) {
      await request('POST', '/api/auth/logout-all', {}, { auth: true });
      writeConfig({ server: config.server });
      return out(`${c.green('✓')} Revoked this account's tokens on every device. Run phew login when you need it again`, { revokedAll: true });
    }
    if (config.token && token === config.token) await request('POST', '/api/auth/logout', {}, { auth: true }).catch(() => {});
    writeConfig({ server: config.server });
    out(`${c.green('✓')} Logged out and revoked this machine's token (use --all to revoke tokens on every device)`, {});
  },

  async whoami() {
    const { developer, games } = await request('GET', '/api/me', null, { auth: true });
    const email = developer.email ? ` (${developer.email})` : c.yellow(' (no Google account linked: run phew login to link one, or a lost token cannot be recovered)');
    out(`${c.bold(developer.name)}${email} ${c.dim(developer.id)} @ ${server}\n${games.length} game${games.length === 1 ? '' : 's'} published`, { developer, games, server });
  },

  async profile() {
    const sub = args._[1];
    if (sub === 'presets') return showPresets();
    if (sub === 'set') return setProfile();
    if (sub) throw new CliError(`Unknown subcommand: profile ${sub}. Use phew profile, phew profile set or phew profile presets`);
    const { developer } = await request('GET', '/api/me', null, { auth: true });
    out(describeProfile(developer), { developer, url: profileLink(developer) });
  },

  async stats() {
    const slug = args._[1];
    const days = String(args.days) === '30' ? 30 : 7;
    const [{ games }, a] = await Promise.all([
      request('GET', '/api/me', null, { auth: true }),
      request('GET', `/api/me/analytics?days=${days}`, null, { auth: true }),
    ]);
    if (!games.length) return out("You haven't published any games yet", { days, games: [] });
    if (slug && !games.some((g) => g.slug === slug)) throw new CliError(`${slug} is not one of your games. Run phew whoami to list them`);
    const rows = a.games.filter((r) => !slug || r.game.slug === slug);
    const dayList = Array.from({ length: a.days }, (_, i) => new Date(Date.parse(a.from) + i * 86400e3).toISOString().slice(0, 10));
    const daily = dayList.map((day) => ({ day, plays: rows.reduce((s, r) => s + (r.daily.find((d) => d.day === day)?.plays ?? 0), 0) }));
    const sum = (f) => rows.reduce((s, r) => s + r.daily.reduce((x, d) => x + (d[f] ?? 0), 0), 0);
    const totals = {
      plays: sum('plays'), likes: sum('likes'), comments: sum('comments'),
      allTimePlays: games.filter((g) => !slug || g.slug === slug).reduce((s, g) => s + g.plays, 0),
    };
    const top = rows.map((r) => ({ slug: r.game.slug, name: r.game.name, plays: r.daily.reduce((x, d) => x + (d.plays ?? 0), 0) }))
      .sort((x, y) => y.plays - x.plays);
    const max = Math.max(1, ...daily.map((d) => d.plays));
    out(
      [
        `${c.bold(slug || 'All games')} · past ${days} days ${c.dim('(days in UTC)')}`,
        `Plays ${c.bold(totals.plays)} · Likes ${c.bold(totals.likes)} · Comments ${c.bold(totals.comments)} · All-time plays ${c.bold(totals.allTimePlays)}`,
        '',
        c.bold('Daily plays'),
        ...daily.map((d) => `  ${d.day.slice(5)}  ${c.cyan('█'.repeat(Math.round((d.plays / max) * 30)))} ${d.plays}`),
        ...(!slug && top.length > 1 ? ['', c.bold('Top games'), ...top.slice(0, 5).map((g, i) => `  ${i + 1}. ${g.name} ${c.dim(g.slug)}  ${g.plays}`)] : []),
      ].join('\n'),
      { days, from: a.from, slug: slug || null, totals, daily, games: top },
    );
  },

  async comments() {
    const slug = args._[1];
    const limit = Math.max(1, Number(args.limit) || 20);
    const n = await request('GET', '/api/me/notifications', null, { auth: true });
    const items = n.items.filter((x) => !slug || x.game.slug === slug).slice(0, limit);
    out(items.length ? items.map((x) => formatComment(x)).join('\n\n') : 'No comments on your games yet', { comments: items });
  },

  async notifications() {
    const limit = Math.max(1, Number(args.limit) || 20);
    const n = await request('GET', '/api/me/notifications', null, { auth: true });
    const isUnread = (x) => !n.seenAt || x.createdAt > n.seenAt;
    const items = (args.unread ? n.items.filter(isUnread) : n.items).slice(0, limit);
    const head = (n.unread ? `${c.bold(n.unread)} unread` : 'No unread notifications') + c.dim(' · open the Phew app to mark them as read');
    out(
      [head, ...items.map((x) => `${isUnread(x) ? c.cyan('●') : ' '} ${formatComment(x).replace(/\n/g, '\n  ')}`)].join('\n\n'),
      { seenAt: n.seenAt, unread: n.unread, notifications: items.map((x) => ({ ...x, unread: isUnread(x) })) },
    );
  },

  async init() {
    const dir = path.resolve(args._[1] || '.');
    const name = typeof args.name === 'string' ? args.name : path.basename(dir);
    const slug = (typeof args.slug === 'string' ? args.slug : path.basename(dir))
      .toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'my-game';
    const category = typeof args.category === 'string' ? args.category : 'pop';
    if (!CATEGORIES[category]) throw new CliError(`category must be one of: ${Object.keys(CATEGORIES).join(', ')}`);
    if (fs.existsSync(path.join(dir, MANIFEST_FILE)) && !args.force) {
      throw new CliError(`${dir} already has ${MANIFEST_FILE}; add --force to overwrite`);
    }
    fs.mkdirSync(dir, { recursive: true });
    const manifest = {
      slug, name,
      description: typeof args.description === 'string' ? args.description : PLACEHOLDER_DESC,
      category, version: '1.0.0',
      emoji: typeof args.emoji === 'string' ? args.emoji : CATEGORIES[category].emoji,
      cover: 'cover.png', orientation: 'portrait', tags: [],
    };
    fs.writeFileSync(path.join(dir, MANIFEST_FILE), JSON.stringify(manifest, null, 2) + '\n');
    fs.writeFileSync(path.join(dir, 'index.html'), TEMPLATE_HTML.replace('{{NAME}}', name));
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), agentsMd());
    out(
      `${c.green('✓')} Created a game template in ${dir}\n` +
        `  ${MANIFEST_FILE}  manifest (remember to edit the description)\n  index.html   entry point\n  AGENTS.md    instructions for your coding agent\n` +
        `  ${c.yellow('cover.png')}    you still need to add a cover: portrait 2:3, 800×1200 PNG/JPG recommended\n\n` +
        `Next: edit index.html → ${c.cyan(`phew validate ${args._[1] || '.'}`)} → ${c.cyan(`phew publish ${args._[1] || '.'}`)}`,
      { dir, manifest, files: [MANIFEST_FILE, 'index.html', 'AGENTS.md'] },
    );
  },

  async validate() {
    const { manifest, files, totalBytes, warnings } = checkPackage(args._[1]);
    const count = Object.keys(files).length;
    out(
      `${c.green('✓')} ${manifest.name} (${manifest.slug}@${manifest.version}) is valid · ${count} file${count === 1 ? '' : 's'} · ${kb(totalBytes)}` +
        (warnings.length ? '\n' + warnings.map((w) => `${c.yellow('⚠')} ${w}`).join('\n') : ''),
      { manifest, fileCount: count, totalBytes, warnings },
    );
  },

  async publish() {
    const pkg = checkPackage(args._[1]);
    let { manifest } = pkg;
    if (args.bump) {
      const remote = await request('GET', `/api/games/${manifest.slug}`).catch(() => null);
      if (remote && cmpVersion(manifest.version, remote.game.version) <= 0) {
        const next = bumpPatch(remote.game.version);
        pkg.manifestRaw.version = next;
        manifest = { ...manifest, version: next };
        fs.writeFileSync(pkg.mf, JSON.stringify(pkg.manifestRaw, null, 2) + '\n');
        if (!JSON_MODE) console.log(c.dim(`Version bumped to ${next} (written back to ${MANIFEST_FILE})`));
      }
    }
    if (!JSON_MODE) pkg.warnings.forEach((w) => console.log(`${c.yellow('⚠')} ${w}`));
    if (args['dry-run']) {
      return out(`${c.green('✓')} dry run: ${manifest.slug}@${manifest.version} is ready to publish (nothing uploaded)`, { dryRun: true, manifest, warnings: pkg.warnings });
    }
    const files = Object.fromEntries(Object.entries(pkg.files).map(([k, v]) => [k, v.toString('base64')]));
    const { game } = await request('POST', '/api/games', { manifest: pkg.manifestRaw, files }, { auth: true });
    const playUrl = `${server}/#/play/${game.slug}`;
    out(
      `${c.green('✓')} Published ${c.bold(game.name)} ${c.dim(`${game.slug}@${game.version}`)}\n` +
        `  Play: ${c.cyan(playUrl)}` +
        (game.hidden ? `\n${c.yellow('⚠')} This game is unlisted, so players can't see it yet. Run ${c.cyan(`phew relist ${game.slug}`)} to put it back` : ''),
      { game, playUrl, warnings: pkg.warnings },
    );
  },

  async list() {
    let games;
    if (args.mine) games = (await request('GET', '/api/me', null, { auth: true })).games;
    else {
      const q = new URLSearchParams({ sort: typeof args.sort === 'string' ? args.sort : 'hot' });
      if (typeof args.category === 'string') q.set('category', args.category);
      games = (await request('GET', `/api/games?${q}`)).games;
    }
    const lines = games.map((g) =>
      `${g.emoji} ${c.bold(g.name)} ${c.dim(`${g.slug}@${g.version}`)}${g.hidden ? ' ' + c.yellow('[unlisted]') : ''}  ${catName(g.category)}  ▶ ${g.plays}  ♥ ${g.likes}  ${c.dim('@' + g.author)}`);
    out(lines.length ? lines.join('\n') : 'No games yet', { games });
  },

  async info() {
    const slug = args._[1];
    if (!slug) throw new CliError('Usage: phew info <slug>');
    const { game } = await request('GET', `/api/games/${encodeURIComponent(slug)}`);
    out(
      `${game.emoji} ${c.bold(game.name)}  ${c.dim(game.slug)}\n${game.description}\n` +
        `Category: ${catName(game.category)}  Version: ${game.version} (history: ${game.versions.join(', ')})\n` +
        `Author: ${game.author}  ▶ ${game.plays}  ♥ ${game.likes}\nPlay: ${c.cyan(`${server}/#/play/${game.slug}`)}` +
        (game.hidden ? `\n${c.yellow('Unlisted')} since ${game.hiddenAt || '?'}: only you can see it. ${c.cyan(`phew relist ${game.slug}`)} puts it back` : ''),
      { game },
    );
  },

  async unlist() { await setListed(false); },
  async relist() { await setListed(true); },

  async delete() {
    const slug = args._[1];
    if (!slug) throw new CliError('Usage: phew delete <slug> --yes');
    if (!args.yes) {
      if (!process.stdin.isTTY || JSON_MODE) throw new CliError('Deleting cannot be undone; add --yes to confirm');
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const ans = await rl.question(`Delete ${slug} and all its versions? Type the slug to confirm: `);
      rl.close();
      if (ans.trim() !== slug) throw new CliError('Cancelled');
    }
    await request('DELETE', `/api/games/${encodeURIComponent(slug)}`, null, { auth: true });
    out(`${c.green('✓')} Deleted ${slug}`, { slug });
  },

  async spec() {
    const file = args.lang === 'zh' ? '/llms.txt' : '/llms-en.txt';
    const res = await fetch(server + file).catch(() => null);
    if (!res || !res.ok || !/text\/plain/.test(res.headers.get('content-type') || '')) throw new CliError(`Could not fetch the spec from ${server}${file}`);
    const text = await res.text();
    if (JSON_MODE) out(null, { spec: text });
    else console.log(text);
  },

  async categories() {
    out(Object.entries(CATEGORIES).map(([k, v]) => `${v.emoji} ${c.bold(k.padEnd(8))} ${v.en.name.padEnd(8)} ${c.dim(v.en.desc)}`).join('\n'), {
      categories: Object.entries(CATEGORIES).map(([id, v]) => ({ id, emoji: v.emoji, name: v.en.name, desc: v.en.desc })),
    });
  },
};

async function setListed(listed) {
  const slug = args._[1];
  if (!slug) throw new CliError(`Usage: phew ${listed ? 'relist' : 'unlist'} <slug>`);
  const { game } = await request('POST', `/api/games/${encodeURIComponent(slug)}/${listed ? 'relist' : 'unlist'}`, {}, { auth: true });
  out(
    listed
      ? `${c.green('✓')} ${c.bold(game.name)} is back on Phew ${c.dim(`${game.slug}@${game.version}`)}\n  Play: ${c.cyan(`${server}/#/play/${game.slug}`)}`
      : `${c.green('✓')} Unlisted ${c.bold(game.name)} ${c.dim(game.slug)}: players can't find or open it now\n` +
          `  Kept: versions ${game.versions.join(', ')}, player saves, leaderboards, stats and comments\n` +
          `  Put it back any time: ${c.cyan(`phew relist ${game.slug}`)}`,
    { game },
  );
}

function ago(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return iso.slice(0, 10);
}

function formatComment(x) {
  const body = [x.text, x.image ? c.dim('[screenshot]') : ''].filter(Boolean).join(' ');
  return `${c.bold(x.author.name)} on ${x.game.name} ${c.dim(`(${x.game.slug}) · ${ago(x.createdAt)}`)}\n  ${body}`;
}

const profileLink = (d) => `${server}/u/${d.id}`;

function imageLabel(value, kind) {
  if (!value) return c.dim('default');
  const presets = kind === 'avatar' ? AVATAR_PRESETS : BANNER_PRESETS;
  const id = /^preset:([a-z]+)$/.exec(value)?.[1];
  if (id && presets[id]) return `${id} ${[presets[id].emoji].flat().join('')}`;
  return `uploaded image ${c.dim(value.startsWith('/') ? server + value : value)}`;
}

function describeProfile(d) {
  return [
    `${c.dim('Name     ')} ${c.bold(d.name)}`,
    `${c.dim('Bio      ')} ${d.bio || c.dim('(empty)')}`,
    `${c.dim('Avatar   ')} ${imageLabel(d.avatar, 'avatar')}`,
    `${c.dim('Banner   ')} ${imageLabel(d.banner, 'banner')}`,
    `${c.dim('Email    ')} ${d.email || c.dim('(no Google account linked)')}`,
    `${c.dim('Followers')} ${d.followers ?? 0} · following ${d.following ?? 0}`,
    `${c.dim('Profile  ')} ${c.cyan(profileLink(d))}`,
  ].join('\n');
}

function showPresets() {
  const avatars = Object.entries(AVATAR_PRESETS).map(([id, p]) => ({ id, emoji: p.emoji }));
  const banners = Object.entries(BANNER_PRESETS).map(([id, p]) => ({ id, emoji: p.emoji.join('') }));
  out(
    `${c.bold('Avatars')}  (phew profile set --avatar <name>)\n` + avatars.map((a) => `  ${a.emoji} ${a.id}`).join('\n') +
      `\n\n${c.bold('Banners')}  (phew profile set --banner <name>)\n` + banners.map((b) => `  ${b.emoji} ${b.id}`).join('\n'),
    { avatars, banners },
  );
}

function readImage(file, kind) {
  const buf = fs.readFileSync(file);
  const png = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const jpg = buf[0] === 0xff && buf[1] === 0xd8;
  if (!png && !jpg) throw new CliError(`--${kind} ${file}: only JPEG or PNG images are supported`);
  if (buf.length > PROFILE_LIMITS.imageBytes) {
    throw new CliError(`--${kind} ${file}: image is ${kb(buf.length)}, the limit is ${kb(PROFILE_LIMITS.imageBytes)}`);
  }
  return buf.toString('base64');
}

async function setProfile() {
  const patch = {};
  if (args.name !== undefined) {
    const name = typeof args.name === 'string' ? args.name.trim() : '';
    if (name.length < PROFILE_LIMITS.nameMin || name.length > PROFILE_LIMITS.nameMax) {
      throw new CliError(`--name must be ${PROFILE_LIMITS.nameMin}-${PROFILE_LIMITS.nameMax} characters`);
    }
    patch.name = name;
  }
  if (args.bio !== undefined) {
    const bio = typeof args.bio === 'string' ? args.bio.trim() : '';
    if (bio.length > PROFILE_LIMITS.bioMax) throw new CliError(`--bio can be at most ${PROFILE_LIMITS.bioMax} characters (got ${bio.length})`);
    patch.bio = bio;
  }
  const uploads = [];
  for (const kind of ['avatar', 'banner']) {
    const v = args[kind];
    if (v === undefined) continue;
    const presets = kind === 'avatar' ? AVATAR_PRESETS : BANNER_PRESETS;
    if (typeof v !== 'string' || !v) throw new CliError(`--${kind} needs a value: a preset name (see phew profile presets), an image file, or none`);
    const id = v.replace(/^preset:/, '');
    if (v === 'none') patch[kind] = null;
    else if (Object.hasOwn(presets, id)) patch[kind] = `preset:${id}`;
    else if (fs.existsSync(v) && fs.statSync(v).isFile()) uploads.push({ kind, data: readImage(v, kind) });
    else throw new CliError(`--${kind} "${v}" is neither a preset nor an image file. Presets: ${Object.keys(presets).join(', ')}`);
  }
  if (!Object.keys(patch).length && !uploads.length) {
    throw new CliError('Nothing to change. Use --name, --bio, --avatar or --banner (see phew --help)');
  }

  let developer;
  if (Object.keys(patch).length) developer = (await request('PATCH', '/api/me', patch, { auth: true })).developer;
  for (const u of uploads) developer = (await request('POST', '/api/me/image', u, { auth: true })).developer;
  if (patch.name && config.token && token === config.token) writeConfig({ ...config, name: developer.name });
  out(`${c.green('✓')} Profile updated\n${describeProfile(developer)}`, { developer, url: profileLink(developer) });
}

function canUseBrowser() {
  if (process.env.CI || process.env.SSH_CONNECTION || process.env.SSH_TTY) return false;
  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return false;
  return true;
}

function openBrowser(url) {
  if (env('NO_OPEN')) return false;
  const [cmd, argv] =
    process.platform === 'darwin' ? ['open', [url]] :
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url.replace(/&/g, '^&')]] : ['xdg-open', [url]];
  try {
    const child = spawn(cmd, argv, { stdio: 'ignore', detached: true });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

const CALLBACK_PAGE = (ok, msg) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Phew</title><body style="font-family:-apple-system,system-ui,sans-serif;background:#f5f1ea;color:#2b2a33;display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center"><div style="font-size:56px">${ok ? '🫧' : '😕'}</div><h2>${msg}</h2><p style="color:#7d7a85">${ok ? 'You can close this tab and go back to the terminal.' : 'Go back to the terminal and run phew login again.'}</p></div></body></html>`;

async function browserLogin(info, name) {
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('base64url');

  let finish;
  const done = new Promise((resolve) => (finish = resolve));
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (!u.searchParams.has('code') && !u.searchParams.has('error')) { res.writeHead(404); return res.end(); }
    const ok = u.searchParams.get('state') === state && u.searchParams.has('code');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(CALLBACK_PAGE(ok, ok ? 'Signed in' : 'Sign-in did not finish'));
    finish(ok ? { code: u.searchParams.get('code') } : { error: u.searchParams.get('error') || 'state mismatch' });
  });
  await new Promise((ok, fail) => srv.listen(0, '127.0.0.1', ok).on('error', fail));
  const redirectUri = `http://127.0.0.1:${srv.address().port}`;
  const url = `${info.authUrl}?${new URLSearchParams({
    client_id: info.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: info.scope,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    prompt: 'select_account',
  })}`;

  const opened = openBrowser(url);
  if (JSON_MODE) console.error(JSON.stringify({ event: 'browser', url, opened }));
  else console.error(opened
    ? `${c.cyan('→')} Opened Google sign-in in your browser; pick an account and click "Allow"\n${c.dim(`  Nothing opened? Visit: ${url}`)}`
    : `${c.cyan('→')} Open this URL in a browser on this computer and sign in with Google:\n  ${url}`);

  const BROWSER_TIMEOUT = 5 * 60 * 1000;
  let timer;
  const result = await Promise.race([done, new Promise((ok) => (timer = setTimeout(() => ok({ timeout: true }), BROWSER_TIMEOUT)))]);
  clearTimeout(timer);
  srv.close();
  if (result.timeout) throw new CliError('Browser sign-in did not finish within 5 minutes');
  if (result.error) throw new CliError(`Browser sign-in did not finish (${result.error})`);
  return request('POST', '/api/auth/google/exchange', { code: result.code, codeVerifier: verifier, redirectUri, name });
}

const HELP = `phew ${CLI_VERSION} — publish stress-relief mini-games to Phew

Usage: phew <command> [options]

Account
  login [--name <name>]        Sign in with Google (first sign-in creates the account); opens your browser
  login --device               Use a device code instead: authorize in a browser on any device (e.g. your phone)
  login --no-wait              Device code flow: print the URL and code, then exit (for agents handing off to a human)
  login --session <id>         Collect the token after authorizing (pairs with --no-wait)
  login --token <token>        Log in with an existing token
  whoami                       Show the current account and its published games
  profile                      Show your profile (name, bio, avatar, banner)
  profile set [--name <name>] [--bio <text>] [--avatar <preset|image|none>] [--banner <preset|image|none>]
                               Change your profile. Images are JPEG/PNG up to 2MB; none resets to the default
  profile presets              List the built-in avatars and banners
  logout [--all]               Log out and revoke this machine's token; --all revokes tokens on every device

Develop
  init [dir] [--name <name>] [--category ${Object.keys(CATEGORIES).join('|')}] [--slug] [--emoji] [--force]
                               Create a game template (including AGENTS.md for coding agents)
  validate [dir]               Validate locally (same rules as the server) and flag common problems
  publish [dir] [--bump] [--dry-run]
                               Upload and publish; --bump raises the patch version if it's already taken
  spec [--lang zh]             Print the full game spec (meant for agents to read)
  categories                   List the categories

Your games
  stats [slug] [--days 7|30]   Plays per day (days in UTC), likes, comments and top games for your games
  comments [slug] [--limit n]  Comments players left on your games, newest first
  notifications [--unread] [--limit n]
                               Your notifications (comments on your games). Read-only: open the Phew app to mark them as read

Browse
  list [--mine] [--category <c>] [--sort hot|new]
  info <slug>
  unlist <slug>                Take one of your games off Phew: players can't find or open it any more.
                               All versions, player saves, leaderboards, stats and comments are kept
  relist <slug>                Put an unlisted game back, exactly as it was
  delete <slug> --yes          Delete one of your games with all its saves and scores (cannot be undone;
                               use unlist to take it down for now)

Global options
  --server <url>               Platform URL (default ${DEFAULT_SERVER}; or PHEW_SERVER)
  --token <token>              Use this token for one command (or PHEW_TOKEN)
  --json                       JSON output for agents; errors print {"ok":false,"error":...}

Now: server=${server}  ${token ? 'logged in' + (config.name ? ' as ' + config.name : '') : 'not logged in'}`;

function agentsMd() {
  return `# Notes for coding agents

This is a mobile web stress-relief mini-game to be published on Phew (${server}).

**Read the full spec before you start:** \`phew spec\` or ${server}/llms-en.txt

## Key rules (summary)

- Static front end only: \`index.html\` is the entry; reference assets by **relative path**, no external CDNs
- Runs in a sandboxed iframe: **no localStorage / cookies**, no popups, no navigation
- The platform SDK lives on the global \`Unwind\` and the manifest file is \`${MANIFEST_FILE}\` (Phew's SDK names)
- Saves go through the SDK: \`await Unwind.storage.get()\` / \`Unwind.storage.set(obj)\` (stored on the platform per player × game, ≤64KB, cheap to call often);
  leaderboards: \`Unwind.leaderboard.submit(score)\` / \`top(10)\` (for timed games add \`"leaderboard": { "ascending": true }\` to ${MANIFEST_FILE})
- 3D: three.js and other WebGL engines work; put the engine and .glb / .gltf / .ktx2 / .hdr assets in the game folder and load them by relative path
- Built for phones: touch input (pointer events), full screen, buttons ≥44px, keep the top 56px clear for the platform's back bar
- Relief first: no failing, no timers, instant visual + sound + haptic feedback
- Use the platform SDK: \`<script src="/sdk.js"></script>\` → \`Unwind.ready() / haptic() / relieve(n) / sound.pop()\`
- Categories: ${Object.entries(CATEGORIES).map(([k, v]) => `\`${k}\` ${v.en.name}`).join(' · ')}
- Limits: ≤${LIMITS.maxFileBytes / 1024 / 1024}MB per file, ≤${LIMITS.maxTotalBytes / 1024 / 1024}MB in total
- **A cover is required**: \`cover.png\` (or jpg/webp), portrait 2:3, 800×1200 recommended, ≤1MB, leave room for the title at the top.
  You can write an 800×1200 poster page and screenshot it headlessly: \`chrome --headless=new --window-size=800,1200 --screenshot=cover.png file://$PWD/poster.html\`

## Publishing

\`\`\`bash
phew whoami              # not logged in? phew login --no-wait, give the URL and code to the user, then phew login --session <id>
phew validate .          # validate first and fix every error and warning
phew publish . --bump    # publish; --bump handles the version number
\`\`\`

Every command supports \`--json\`.
`;
}

const TEMPLATE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <title>{{NAME}}</title>
  <style>
    html, body { height: 100%; margin: 0; overflow: hidden; touch-action: none; user-select: none;
                 -webkit-user-select: none; overscroll-behavior: none; background: #1d2333; }
    canvas { display: block; width: 100%; height: 100%; }
  </style>
</head>
<body>
  <canvas id="c"></canvas>
  <script src="/sdk.js"></script>
  <script>
    const c = document.getElementById('c'), ctx = c.getContext('2d');
    let dpr = 1;
    const fit = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      c.width = innerWidth * dpr; c.height = innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    addEventListener('resize', fit); fit();

    // TODO: replace this with your stress-relief mechanic
    c.addEventListener('pointerdown', (e) => {
      ctx.fillStyle = \`hsl(\${Math.random() * 360} 80% 70%)\`;
      ctx.beginPath(); ctx.arc(e.clientX, e.clientY, 30, 0, Math.PI * 2); ctx.fill();
      Unwind.haptic(8);
      Unwind.sound.pop();
      Unwind.relieve(1);
    });

    Unwind.ready();
  </script>
</body>
</html>
`;

async function main() {
  if (args.version) return console.log(CLI_VERSION);
  const cmd = args._[0];
  if (!cmd || args.help || cmd === 'help') return console.log(HELP);
  const fn = commands[cmd];
  if (!fn) throw new CliError(`Unknown command: ${cmd}. Run phew --help for usage`);
  await fn();
}

main().catch((err) => {
  if (JSON_MODE) {
    console.log(JSON.stringify({ ok: false, error: err.message, ...(err.details ? { details: err.details } : {}) }, null, 2));
  } else {
    console.error(`${c.red('✗')} ${err.message}`);
    if (err.details) err.details.forEach((d) => console.error(`  - ${d}`));
    if (!(err instanceof CliError)) console.error(err.stack);
  }
  process.exit(1);
});

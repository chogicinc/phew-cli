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
  maxTotalBytes: 30 * 1024 * 1024,
};

export const COVER = { exts: ['.png', '.jpg', '.jpeg', '.webp'], minWidth: 600, minHeight: 900, ratio: 2 / 3, tolerance: 0.05 };

export const ICON = { exts: ['.png'], size: 512, maxBytes: 1024 * 1024 };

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
    icon: str('icon', 1, 200),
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
  if (m.icon && (!isSafePath(m.icon) || !ICON.exts.includes(extname(m.icon)))) {
    errors.push('"icon" must be a .png image inside the package');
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
    const icon = files[manifest.icon];
    if (!icon) errors.push(`icon file ${manifest.icon} not found`);
    else errors.push(...checkIcon(icon));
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
  return errors;
}

export function checkIcon(buf) {
  const png = buf.length > 26 && buf.toString('hex', 0, 8) === '89504e470d0a1a0a' && buf.toString('latin1', 12, 16) === 'IHDR';
  if (!png) return ['icon is not a valid PNG image'];
  const errors = [];
  const width = buf.readUInt32BE(16), height = buf.readUInt32BE(20);
  if (width !== ICON.size || height !== ICON.size) errors.push(`icon must be exactly ${ICON.size}×${ICON.size}, got ${width}×${height}`);
  if (buf[24] !== 8 || (buf[25] !== 2 && buf[25] !== 6)) errors.push('icon must be a 24-bit or 32-bit PNG (8-bit RGB or RGBA)');
  if (buf.length > ICON.maxBytes) errors.push(`icon must be ${ICON.maxBytes / 1024 / 1024}MB or smaller`);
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

import { deflateSync, inflateSync } from 'node:zlib';
import { posix as paths } from 'node:path';

const crcTable = Array.from({ length: 256 }, (_, c) => {
  for (let i = 0; i < 8; i++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
  return c;
});

function pngCrc(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
  return (~crc) >>> 0;
}

function optimizePng(src) {
  if (src.toString('hex', 0, 8) !== '89504e470d0a1a0a') return src;
  const parts = [];
  let start, end;
  for (let p = 8; p < src.length;) {
    const size = src.readUInt32BE(p);
    const type = src.toString('latin1', p + 4, p + 8);
    const next = p + 12 + size;
    if (next > src.length || type === 'acTL') return src;
    if (type === 'IDAT') {
      if (parts.length >= 8192 || (end && end !== p)) return src;
      if (pngCrc(src.subarray(p + 4, next - 4)) !== src.readUInt32BE(next - 4)) return src;
      start ??= p;
      end = next;
      parts.push(src.subarray(p + 8, next - 4));
    }
    p = next;
  }
  if (!parts.length) return src;
  const raw = inflateSync(Buffer.concat(parts), { maxOutputLength: 48 * 1024 * 1024 });
  const data = deflateSync(raw, { level: 9 });
  if (data.length + 12 >= end - start) return src;
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length);
  chunk.write('IDAT', 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(pngCrc(chunk.subarray(4, -4)), chunk.length - 4);
  return Buffer.concat([src.subarray(0, start), chunk, src.subarray(end)]);
}

function optimizeJpeg(src) {
  if (src.readUInt16BE(0) !== 0xffd8) return src;
  const tables = new Map(), samples = new Map(), blocks = [];
  let cols, rows, restart = 0, p = 2;
  while (p < src.length) {
    if (src[p++] !== 255) return src;
    const marker = src[p++];
    const end = p + src.readUInt16BE(p);
    p += 2;
    if (end < p || end > src.length) return src;
    if (marker === 0xc0) {
      if (src[p] !== 8 || samples.size || end - p !== 6 + 3 * src[p + 5] || src[p + 5] > 4) return src;
      let h = 1, v = 1;
      for (let q = p + 6; q < end; q += 3) {
        const x = src[q + 1] >> 4, y = src[q + 1] & 15;
        if (!x || !y || x > 4 || y > 4) return src;
        h = Math.max(h, x); v = Math.max(v, y);
        samples.set(src[q], x * y);
      }
      cols = Math.ceil(src.readUInt16BE(p + 3) / (8 * h));
      rows = Math.ceil(src.readUInt16BE(p + 1) / (8 * v));
    } else if (marker === 0xdd) {
      if (end - p !== 2) return src;
      restart = src.readUInt16BE(p);
    } else if (marker === 0xc4) {
      while (p < end) {
        if (tables.size >= 8 || end - p < 17) return src;
        const id = src[p++], codes = [], lookup = new Array(1 << 17);
        const offset = p + 16;
        let code = 0;
        for (let width = 1; width <= 16; width++) {
          code *= 2;
          const count = src[p++];
          for (let n = 0; n < count; n++) {
            if (code >= (1 << width) - 1 || codes.length >= 256) return src;
            const item = { code, width, value: src[offset + codes.length], count: 0 };
            lookup[(1 << width) | code] = item;
            codes.push(item);
            code++;
          }
        }
        p += codes.length;
        if (p > end || tables.has(id)) return src;
        tables.set(id, { lookup, codes, offset });
      }
    } else if (marker === 0xda) {
      if (!rows || !cols || src[p] !== samples.size || end - p !== 4 + 2 * src[p]) return src;
      for (let q = p + 1; q < end - 3; q += 2) {
        const n = samples.get(src[q]), id = src[q + 1];
        const pair = [tables.get(id >> 4), tables.get(16 + (id & 15))];
        if (!n || !pair[0] || !pair[1]) return src;
        for (let j = 0; j < n; j++) blocks.push(pair);
      }
      p = end;
      break;
    } else if (marker !== 0xdb && marker !== 0xfe && (marker < 0xe0 || marker > 0xef)) return src;
    p = end;
  }
  if (!blocks.length || blocks.length > 10 || cols * rows * blocks.length > 600000) return src;
  const dest = Buffer.from(src);
  function scan(write) {
    let input = p, output = p, left = 0, byte = 0, pending = 0, size = 0;
    function read(bits) {
      while (left < bits) {
        if (input >= src.length) throw Error('Short JPEG');
        const next = src[input++];
        if (next === 255 && src[input++] !== 0) throw Error('Unexpected marker');
        byte = (byte << 8) | next;
        left += 8;
      }
      left -= bits;
      return (byte >>> left) & ((1 << bits) - 1);
    }
    function sendBits(value, bits) {
      pending = (pending << bits) | value;
      size += bits;
      while (size >= 8) {
        size -= 8;
        const b = (pending >>> size) & 255;
        dest[output++] = b;
        if (b === 255) dest[output++] = 0;
      }
    }
    for (let m = 0; m < cols * rows; m++) {
      if (restart && m && m % restart === 0) {
        const marker = 0xffd0 + ((m / restart - 1) & 7);
        if (src.readUInt16BE(input) !== marker) throw Error('Missing restart');
        input += 2;
        left = 0;
        if (size) sendBits(255 >>> size, 8 - size);
        dest[output++] = 255;
        dest[output++] = marker & 255;
      }
      for (let j = 0; j < blocks.length; j++) {
        const pair = blocks[j];
        for (let k = 0; k < 64;) {
          const { lookup } = pair[k ? 1 : 0];
          let key = 1;
          while (!lookup[key] && key < 65536) key = key * 2 + read(1);
          const symbol = lookup[key];
          if (!symbol || (!k && symbol.value > 11)) throw Error('Invalid symbol');
          const bits = symbol.value & 15;
          const value = read(bits);
          if (write) {
            sendBits(symbol.replacement.code, symbol.replacement.width);
            sendBits(value, bits);
          } else symbol.count++;
          if (k && !symbol.value) break;
          k += 1 + (symbol.value >> 4);
          if (k > 64) throw Error('Invalid run');
        }
      }
    }
    if (input + 2 !== src.length || src.readUInt16BE(input) !== 0xffd9) throw Error('Extra scans');
    if (size) sendBits(255 >>> size, 8 - size);
    return output;
  }
  scan(false);
  for (const { codes, offset } of tables.values()) {
    const sorted = [...codes].sort((a, b) => b.count - a.count);
    sorted.forEach((symbol, i) => {
      symbol.replacement = codes[i];
      dest[offset + i] = symbol.value;
    });
  }
  const end = scan(true);
  if (end + 2 >= src.length) return src;
  dest.writeUInt16BE(0xffd9, end);
  return dest.subarray(0, end + 2);
}

export function optimizeImages(files) {
  const images = [];
  let originalBytes = 0, savedBytes = 0;
  for (const [name, data] of Object.entries(files)) {
    originalBytes += data.length;
    if (!/\.(?:jpe?g|png)$/i.test(name)) continue;
    let result = data;
    try {
      result = /\.png$/i.test(name) ? optimizePng(data) : optimizeJpeg(data);
    } catch { result = data; }
    if (result.length < data.length) {
      files[name] = result;
      savedBytes += data.length - result.length;
    }
    images.push({ name, before: data.length, after: files[name].length });
  }
  return { images, originalBytes, savedBytes, totalBytes: originalBytes - savedBytes };
}

export function checkStartup(manifest, files) {
  const budgetBytes = 500 * 1024;
  const queue = new Set([manifest.entry]);
  const warnings = [];
  const list = [];
  let bytes = 0, references = 0;
  function add(base, url) {
    if (!url || url.length > 1024 || ++references > 20000) return;
    if (/^(?:[a-z]+:|\/|#)/i.test(url)) return;
    let path;
    try { path = decodeURIComponent(url.split(/[?#]/, 1)[0]); } catch { return; }
    const name = paths.join(paths.dirname(base), path);
    if (Object.hasOwn(files, name)) queue.add(name);
  }
  function css(base, source) {
    for (const m of source.matchAll(/(?:url\(\s*|@import\s+)["']?([^"')\s]+)/gi)) add(base, m[1]);
  }
  function js(base, source) {
    for (const m of source.matchAll(/(["'\x60])([^"'\x60\s<>]{1,300}\.[a-z0-9]{2,6}(?:[?#][^"'\x60\s<>]{0,200})?)\1/gi)) {
      add(/\.[mc]?js(?:[?#]|$)/i.test(m[2]) ? base : manifest.entry, m[2]);
    }
  }
  for (const name of queue) {
    const data = files[name];
    list.push({ name, bytes: data.length });
    bytes += data.length;
    if (references > 20000) continue;
    if (/\.css$/i.test(name)) css(name, data.toString());
    if (/\.m?js$/i.test(name)) js(name, data.toString());
    if (!/\.html$/i.test(name)) continue;
    const html = data.toString().replace(/<!--[\s\S]*?(?:-->|$)/g, '');
    for (const m of html.matchAll(/<(img|script|link|video|audio|source)\b([^<>]*)>/gi)) {
      const attrs = Object.create(null);
      for (const a of m[2].matchAll(/(?:^|\s)([\w:-]{1,40})\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
        attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4];
      }
      if (/^lazy$/i.test(attrs.loading)) continue;
      if (/^(stylesheet|preload|modulepreload)$/i.test(attrs.rel)) add(name, attrs.href);
      if (attrs.preload !== 'none') add(name, attrs.src);
      add(name, attrs.poster);
      if (attrs.srcset && attrs.srcset.length < 65536 && !attrs.srcset.includes('data:')) {
        for (const item of attrs.srcset.split(',')) add(name, item.trim().split(/\s/, 1)[0]);
      }
    }
    css(name, html);
    for (const m of html.matchAll(/<script\b[^<>]*>([\s\S]*?)(?:<\/script\s*>|$)/gi)) js(name, m[1]);
  }
  list.sort((a, b) => b.bytes - a.bytes);
  if (references > 20000) warnings.push('Startup scan reached its reference limit. Check loading in a browser.');
  if (bytes > budgetBytes) {
    const largest = list.slice(0, 3).map(f => f.name + ' (' + Math.ceil(f.bytes / 1024) + ' KiB)');
    warnings.push('Estimated first screen exceeds 500 KiB. Load later levels after Unwind.ready() and split large assets. Largest files: ' + largest.join(', '));
  }
  return { bytes, budgetBytes, overBudget: bytes > budgetBytes, files: list, warnings };
}

// Keep this file dependency-free. Both CLI distribution paths inline it.
import { brotliCompressSync, brotliDecompressSync, constants as brConstants } from 'node:zlib';
import { randomBytes as speedRandomBytes } from 'node:crypto';
import { createServer as speedServer } from 'node:http';
import { readFileSync as readSdk } from 'node:fs';
import { posix as speedPath } from 'node:path';

const speedProfile = { budgetMs: 1000, mbps: 10, latencyMs: 70, width: 390, height: 740 };
const sdkForPreview = () => "/* Unwind 解压岛 游戏 SDK —— 游戏在 iframe 中通过 postMessage 与平台通信。\n * 用法：<script src=\"/sdk.js\"></script>，然后调用 Unwind.ready() / haptic() / relieve() / sound.xxx()\n * 存档 Unwind.storage.get() / set(obj) / clear()，排行榜 Unwind.leaderboard.submit(score) / top(n)，都返回 Promise。\n * 不在平台内运行时（本地直接打开）自动降级：存档放在内存（能用 localStorage 时也存一份），排行榜只有自己。 */\n(function () {\n  'use strict';\n  var embedded = window.parent !== window;\n  var muted = false;\n  var paused = false; // 平台把游戏切到后台（App 里切走、预热中）时为 true，重的游戏可以停掉渲染\n  var listeners = [];\n\n  function post(type, data) {\n    if (!embedded) return;\n    try { window.parent.postMessage({ __unwind: true, type: type, data: data }, '*'); } catch (e) {}\n  }\n\n  window.addEventListener('message', function (e) {\n    if (e.source !== window.parent || !e.data || !e.data.__unwind) return;\n    if (e.data.type === 'reply') {\n      var r = e.data.data || {}, p = waiting[r.id];\n      if (!p) return;\n      delete waiting[r.id];\n      if (r.error) p.reject(new Error(r.error)); else p.resolve(r.value === undefined ? null : r.value);\n      return;\n    }\n    if (e.data.type === 'config') {\n      muted = !!e.data.data.muted;\n      var wasPaused = paused;\n      paused = !!e.data.data.paused;\n      if (wasPaused && !paused) resumeFrames();\n      if (master) master.gain.value = muted ? 0 : 0.6;\n      listeners.forEach(function (fn) { try { fn({ muted: muted, paused: paused }); } catch (err) {} });\n    }\n  });\n\n  var nativeRaf = window.requestAnimationFrame && window.requestAnimationFrame.bind(window);\n  var nativeCancel = window.cancelAnimationFrame && window.cancelAnimationFrame.bind(window);\n  var held = {}, released = {}, heldSeq = 0; // 扣住的回调用负数 id，和浏览器给的正数 id 区分开\n  function release(id, cb) {\n    released[id] = nativeRaf(function (t) { delete released[id]; cb(t); });\n  }\n  if (nativeRaf) {\n    window.requestAnimationFrame = function (cb) {\n      if (!paused) return nativeRaf(cb);\n      var id = -(++heldSeq);\n      held[id] = cb;\n      return id;\n    };\n    window.cancelAnimationFrame = function (id) {\n      if (id >= 0) return nativeCancel(id);\n      delete held[id];\n      if (released[id] != null) { nativeCancel(released[id]); delete released[id]; }\n    };\n  }\n  function resumeFrames() {\n    var waiting = held;\n    held = {};\n    for (var id in waiting) release(id, waiting[id]);\n  }\n\n  var ctx = null, master = null, noiseBuf = null;\n\n  function ac() {\n    if (!ctx) {\n      var AC = window.AudioContext || window.webkitAudioContext;\n      if (!AC) return null;\n      ctx = new AC();\n      master = ctx.createGain();\n      master.gain.value = muted ? 0 : 0.6;\n      master.connect(ctx.destination);\n      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);\n      var d = noiseBuf.getChannelData(0);\n      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;\n    }\n    if (ctx.state === 'suspended') ctx.resume();\n    return ctx;\n  }\n  ['pointerdown', 'touchstart', 'keydown', 'pointerup', 'touchend', 'click'].forEach(function (ev) {\n    window.addEventListener(ev, function () { ac(); }, { capture: true, passive: true });\n  });\n\n  function env(g, t, attack, decay, peak) {\n    g.gain.setValueAtTime(0.0001, t);\n    g.gain.exponentialRampToValueAtTime(peak, t + attack);\n    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);\n  }\n\n  function tone(type, f0, f1, dur, vol) {\n    var c = ac(); if (!c || muted) return;\n    var t = c.currentTime, o = c.createOscillator(), g = c.createGain();\n    o.type = type;\n    o.frequency.setValueAtTime(f0, t);\n    o.frequency.exponentialRampToValueAtTime(f1, t + dur);\n    env(g, t, 0.004, dur, vol);\n    o.connect(g); g.connect(master);\n    o.start(t); o.stop(t + dur + 0.05);\n  }\n\n  function noise(filterType, freq, dur, vol, sweepTo) {\n    var c = ac(); if (!c || muted) return;\n    var t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();\n    s.buffer = noiseBuf;\n    f.type = filterType;\n    f.frequency.setValueAtTime(freq, t);\n    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);\n    env(g, t, 0.003, dur, vol);\n    s.connect(f); f.connect(g); g.connect(master);\n    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);\n  }\n\n  var jitter = function (p) { return (p || 1) * (0.92 + Math.random() * 0.16); };\n\n  var sound = {\n    pop: function (pitch) { var k = jitter(pitch); tone('sine', 700 * k, 120 * k, 0.07, 0.5); noise('bandpass', 2500 * k, 0.03, 0.35); },\n    tap: function (pitch) { var k = jitter(pitch); tone('triangle', 900 * k, 600 * k, 0.04, 0.25); },\n    crack: function (pitch) { var k = jitter(pitch); noise('highpass', 1800 * k, 0.18, 0.7); tone('square', 180 * k, 60 * k, 0.08, 0.15); },\n    whoosh: function (pitch) { var k = jitter(pitch); noise('bandpass', 300 * k, 0.4, 0.25, 2400 * k); },\n    chime: function (freq) {\n      var f = freq || 660;\n      tone('sine', f, f * 0.999, 1.4, 0.25);\n      tone('sine', f * 2.01, f * 2, 0.9, 0.08);\n      tone('sine', f * 3.02, f * 3, 0.5, 0.04);\n    },\n  };\n\n  var STATE_MAX = 64 * 1024;\n  var seq = 0, waiting = {};\n\n  function request(type, data) {\n    if (!embedded) return Promise.resolve(offline(type, data));\n    return new Promise(function (resolve, reject) {\n      var id = ++seq;\n      waiting[id] = { resolve: resolve, reject: reject };\n      post(type, { id: id, data: data });\n      setTimeout(function () {\n        if (waiting[id]) { delete waiting[id]; reject(new Error('平台没有响应')); }\n      }, 15000);\n    });\n  }\n\n  var mem = { state: null, best: null };\n  try { mem.state = JSON.parse(localStorage.getItem('unwind.dev.state')); } catch (e) {}\n  function offline(type, data) {\n    if (type === 'storage-get') return mem.state;\n    if (type === 'storage-set' || type === 'storage-clear') {\n      mem.state = type === 'storage-set' ? data : null;\n      try { localStorage.setItem('unwind.dev.state', JSON.stringify(mem.state)); } catch (e) {}\n      return null;\n    }\n    if (type === 'score-submit') {\n      if (mem.best == null || data > mem.best) mem.best = data;\n      return { best: mem.best, rank: 1, improved: mem.best === data, week: { best: mem.best, rank: 1, improved: mem.best === data } };\n    }\n    if (type === 'score-top') {\n      var me = mem.best == null ? null : { rank: 1, score: mem.best };\n      return { entries: me ? [{ rank: 1, name: '我', avatar: null, guest: false, score: mem.best, me: true }] : [], me: me, total: me ? 1 : 0, period: (data && data.period) || 'all' };\n    }\n  }\n\n  var storage = {\n    /** 读取存档；没存过返回 null */\n    get: function () { return request('storage-get'); },\n    /** 保存存档：任意可以 JSON 序列化的值（对象 / 数组 / 数字…），序列化后不超过 64KB；整份覆盖 */\n    set: function (state) {\n      var json;\n      try { json = JSON.stringify(state); } catch (e) { return Promise.reject(new Error('存档必须能被 JSON 序列化')); }\n      if (json === undefined) return Promise.reject(new Error('存档必须能被 JSON 序列化'));\n      if (json.length > STATE_MAX) return Promise.reject(new Error('存档不能超过 64KB'));\n      return request('storage-set', JSON.parse(json));\n    },\n    /** 删除存档 */\n    clear: function () { return request('storage-clear'); },\n  };\n\n  var leaderboard = {\n    /** 提交分数（总榜和本周榜各保留最好成绩），返回 { best, rank, improved, week: { best, rank, improved } } */\n    submit: function (score) {\n      var n = Number(score);\n      if (!isFinite(n)) return Promise.reject(new Error('分数必须是数字'));\n      return request('score-submit', n);\n    },\n    /**\n     * 前 n 名（默认 10，最多 100）。opts.period：'all' 总榜（默认）/ 'week' 本周榜（UTC 每周日 0 点重置）。\n     * 返回 { entries: [{ rank, name, avatar, guest, score, me }], me: { rank, score } | null, total, period, resetsAt? }\n     */\n    top: function (n, opts) {\n      return request('score-top', { limit: Math.max(1, Math.min(100, Number(n) || 10)), period: opts && opts.period === 'week' ? 'week' : 'all' });\n    },\n  };\n\n  var pendingRelief = 0, reliefTimer = null;\n\n  window.Unwind = {\n    version: '1.3.0',\n    embedded: embedded,\n    get muted() { return muted; },\n    get paused() { return paused; },\n    ready: function () { post('ready'); },\n    haptic: function (pattern) {\n      pattern = pattern == null ? 10 : pattern;\n      if (embedded) post('haptic', pattern); // 由平台页面执行，iframe 里的 vibrate 常被浏览器拦截\n      else if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch (e) {} }\n    },\n    relieve: function (points) {\n      var n = Number(points == null ? 1 : points);\n      if (!(n > 0)) return;\n      pendingRelief += Math.min(n, 10);\n      if (!reliefTimer) reliefTimer = setTimeout(function () { post('relieve', pendingRelief); pendingRelief = 0; reliefTimer = null; }, 250);\n    },\n    onConfig: function (fn) { listeners.push(fn); },\n    sound: sound,\n    storage: storage,\n    leaderboard: leaderboard,\n    audioContext: function () { return ac(); },\n  };\n\n  post('hello', { sdk: '1.2.0' });\n  window.addEventListener('load', function () { setTimeout(function () { post('ready'); }, 3000); });\n})();\n";

function wireFile(name, data) {
  if (data.length >= 1000 && /\.(?:html|css|m?js|svg|json|txt|wasm)$/i.test(name)) {
    const bytes = brotliCompressSync(data, { params: { [brConstants.BROTLI_PARAM_QUALITY]: 5 } });
    if (bytes.length < data.length) return { bytes, compressed: true };
  }
  return { bytes: data, compressed: false };
}

function wireMs(bytes) {
  return (bytes * 8) / (1000 * speedProfile.mbps);
}

export function estimateSpeed(startup, files) {
  const parts = startup.files.map(({ name }) => wireFile(name, files[name]));
  const wireBytes = parts.reduce((n, part) => n + part.bytes.length, 0);
  const start = performance.now();
  for (const part of parts) if (part.compressed) brotliDecompressSync(part.bytes);
  const unpackMs = Math.round((performance.now() - start) * 10) / 10;
  return {
    wireBytes,
    unpackMs,
    transferEstimateMs: Math.ceil(wireMs(wireBytes) + speedProfile.latencyMs * (parts.length > 1 ? 2 : 1)),
  };
}

// Only transform plain synchronous local scripts. Keep the original paths available for
// other pages, fetch(), and workers. Never inline a module, event handler or an SDK.
export function startupCandidate(pkg, observed, limits) {
  const { entry } = pkg.manifest;
  const original = pkg.files[entry];
  const html = original.toString('utf8');
  if (
    html.length > 2 * 1024 * 1024 ||
    !Buffer.from(html).equals(original) ||
    /<base\b|content-security-policy|<template\b|<noscript\b|document\.(?:scripts|currentScript)|document\.write\s*\(|<!--|<svg\b[^>]*\bonload\b/i.test(
      html,
    )
  )
    return null;
  const base = speedPath.dirname(entry);
  const safe = /^(?:\.\/)?[\w/-][\w./-]*$/;
  const selected = new Set(observed.map((f) => f.name));
  const bundled = [],
    preloaded = [],
    promoted = [];
  let remaining = 128 * 1024;
  const scripts = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi;
  const hints = new Set();
  for (const m of html.matchAll(/<link\b[^>]*\brel=["'](?:module)?preload["'][^>]*>/gi)) {
    const url = m[0].match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (url) hints.add(speedPath.join(base, url));
  }
  const replacements = new Map();
  const tags = Array.from(html.matchAll(scripts), (m) => m[0]);
  const occurrences = new Map();
  for (const tag of tags) occurrences.set(tag, (occurrences.get(tag) || 0) + 1);
  for (const tag of tags) {
    const src = tag.match(/^<script\s+src=(["'])([^"']+)\1\s*>\s*<\/script\s*>$/i)?.[2];
    if (!src || src.startsWith('/') || !safe.test(src) || occurrences.get(tag) !== 1 || !/\.js$/i.test(src))
      continue;
    const name = speedPath.join(base, src);
    const data = pkg.files[name];
    if (
      !selected.has(name) ||
      !data ||
      hints.has(name) ||
      data.length > remaining ||
      data.length > 64 * 1024 ||
      bundled.includes(name)
    )
      continue;
    const js = data.toString('utf8');
    if (
      !Buffer.from(js).equals(data) ||
      /<\/?script\b|<!--|-->|currentScript|document\s*\.\s*(?:scripts|write)|\bimport\s*(?:\(|\.)|sourceMappingURL|sourceURL/i.test(
        js,
      )
    )
      continue;
    replacements.set(tag, '<script>\n' + js + '\n</script>');
    bundled.push(name);
    remaining -= data.length;
  }
  // A hint never introduces a guessed level or a previously unrequested resource.
  // Match the browser's destination and credentials. Leave fetch, modules and CORS alone.
  for (const { name, dest, query, cors } of observed) {
    if (
      preloaded.length >= 5 ||
      !safe.test(name) ||
      hints.has(name) ||
      query ||
      cors ||
      !['image', 'script', 'style'].includes(dest) ||
      bundled.includes(name) ||
      !Object.hasOwn(pkg.files, name) ||
      name === entry ||
      !/\.(?:png|jpe?g|webp|gif|avif|css|js)$/i.test(name)
    )
      continue;
    const url = speedPath.relative(base, name);
    if (!safe.test(url.replace(/^(?:\.\.\/)+/, ''))) continue;
    const priority = dest === 'image' && !promoted.length ? ' fetchpriority="high"' : '';
    if (priority) promoted.push(name);
    preloaded.push({
      name,
      tag: '<link rel="preload" as="' + dest + '" href="' + url + '"' + priority + '>',
    });
    hints.add(name);
  }
  let out = html;
  const head = html.match(
    /^(?:\s*<!doctype\s+html\s*>\s*)?(?:<html\b[^>]*>\s*)?(?:<head\b[^>]*>\s*)?(?:<meta\b[^>]*>\s*)*/i,
  )?.[0];
  if (head && preloaded.length && (/<head\b/i.test(head) || /<meta\b/i.test(head)))
    out = head + preloaded.map((x) => x.tag).join('') + html.slice(head.length);
  else preloaded.length = 0;
  if (bundled.length) out = out.replace(scripts, (tag) => replacements.get(tag) || tag);
  const data = Buffer.from(out);
  const delta = data.length - original.length;
  if (
    data.equals(original) ||
    data.length > limits.maxFileBytes ||
    pkg.totalBytes + delta > limits.maxTotalBytes
  )
    return null;
  return { data, delta, bundled, preloaded: preloaded.map((x) => x.name) };
}

function medianSpeed(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  return Math.round((sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2);
}

export function speedSummary(runs) {
  const valid = runs.length && runs.every((x) => !x.error && Number.isFinite(x.ms) && x.ms >= 0);
  if (!valid) return { status: 'failed', runs, withinTarget: false };
  const medianMs = medianSpeed(runs.map((x) => x.ms));
  return {
    status: 'measured',
    runs,
    medianMs,
    maxMs: Math.max(...runs.map((x) => x.ms)),
    withinTarget: medianMs <= speedProfile.budgetMs,
    withinCount: runs.filter((x) => x.ms <= speedProfile.budgetMs).length,
    wireBytes: Math.max(...runs.map((x) => x.wireBytes)),
  };
}

// This controller runs outside the opaque-origin game. No access to account credentials,
// real saves, leaderboard writes or the publishing API. Keep its result channel private.
async function runSpeedPage(cfg) {
  const label = document.querySelector('output');
  const post = async (name, obj) => {
    const r = await fetch(cfg.base + name, { method: 'POST', body: JSON.stringify(obj) });
    if (!r.ok) throw Error('The local test session ended.');
    return r.json();
  };
  async function measure(url) {
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts allow-pointer-lock');
    f.setAttribute('allow', 'autoplay ' + String.fromCharCode(39) + 'none' + String.fromCharCode(39));
    f.width = cfg.width;
    f.height = cfg.height;
    const start = performance.now();
    const result = await new Promise((resolve) => {
      let readyMs,
        ended = false;
      const elapsed = () => Math.round(performance.now() - start);
      function finish(error) {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        removeEventListener('message', receive);
        resolve({ ms: elapsed(), readyMs, error });
      }
      function receive(event) {
        if (event.source !== f.contentWindow) return;
        const obj = event.data;
        if (obj?.speedError) return finish('Game error: ' + String(obj.speedError).slice(0, 160));
        if (!obj?.__unwind) return;
        if (obj.data?.id)
          f.contentWindow.postMessage(
            { __unwind: true, type: 'reply', data: { id: obj.data.id, result: null } },
            '*',
          );
        if (obj.type === 'hello')
          f.contentWindow.postMessage(
            { __unwind: true, type: 'config', data: { muted: true, paused: false } },
            '*',
          );
        if (obj.type !== 'ready' || readyMs !== undefined) return;
        readyMs = elapsed();
        requestAnimationFrame(() => requestAnimationFrame(() => finish()));
      }
      const timer = setTimeout(() => finish('No playable frame within 8 seconds'), 8000);
      addEventListener('message', receive);
      f.src = url;
      document.querySelector('main').append(f);
    });
    f.remove();
    return result;
  }
  try {
    let next = await post('begin', {});
    while (next.url) {
      label.textContent = next.label;
      const result = await measure(next.url);
      next = await post('sample', result);
    }
    label.textContent = next.label;
  } catch (e) {
    label.textContent = e.message;
  }
}

export function selectSpeedPlan(before, after) {
  return (
    before.status === 'measured' &&
    after.status === 'measured' &&
    after.medianMs + 10 <= before.medianMs &&
    after.maxMs <= before.maxMs + 60 &&
    after.wireBytes <= before.wireBytes + 4096
  );
}

async function measurePackage(pkg, options) {
  const { entry } = pkg.manifest;
  const base = '/' + speedRandomBytes(24).toString('hex') + '/';
  const sdk = Buffer.from(
    sdkForPreview().replace("setTimeout(function () { post('ready'); }, 3000)", 'void 0'),
  );
  const cache = new Map(),
    runs = [],
    trials = [];
  let origin,
    session,
    candidate,
    finished,
    timer,
    started = false;
  const result = new Promise((resolve) => {
    finished = resolve;
  });
  const finish = (data) => {
    clearTimeout(timer);
    finished(data);
  };
  const arm = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(
      () =>
        finish({
          status: 'unavailable',
          reason: started ? 'Browser test timed out' : 'Browser did not connect',
        }),
      ms,
    );
  };
  function next() {
    const id = speedRandomBytes(12).toString('hex');
    const prefix = '/game/' + id + '/';
    session = { prefix, log: [], end: 0, start: 0 };
    const count = (candidate ? trials : runs).length + 1;
    return {
      url: prefix + entry.split('/').map(encodeURIComponent).join('/'),
      label: (candidate ? 'Checking optimized build ' : 'Testing startup ') + count + ' / ' + options.runs,
    };
  }
  function record(sample) {
    const { ms, readyMs, error } = sample;
    const log = session.log;
    const assets = log.filter((x) => x.sent <= readyMs);
    const bad = error || log.find((x) => x.missing && x.start < readyMs)?.missing;
    const delivered = Math.round(Math.max(0, ...assets.map((x) => x.sent)));
    const run = {
      ms,
      readyMs,
      deliveredMs: delivered,
      remainingMs: Math.max(0, (readyMs || 0) - delivered),
      wireBytes: assets.reduce((n, x) => n + x.bytes, 0),
      requests: assets.length,
      files: assets.map((x) => x.name),
      largest: assets
        .map(({ name, bytes }) => ({ name, bytes }))
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 3),
      ...(bad ? { error: String(bad).slice(0, 180) } : {}),
    };
    if (!Number.isFinite(readyMs) || !assets.find((x) => x.name === entry))
      run.error ||= 'No game ready signal';
    const list = candidate ? trials : runs;
    list.push(run);
    if (!run.error && list.length < options.runs) return next();
    const before = speedSummary(runs);
    if (!candidate && before.status === 'measured') {
      const common = assets.filter((x) => runs.every((r) => r.files.includes(x.name)));
      candidate = startupCandidate(pkg, common, options.limits);
      if (candidate) return next();
    }
    const after = trials.length ? speedSummary(trials) : null;
    // Keep the original if a resource needed on the baseline disappeared unintentionally.
    const sameInputs = before.runs.every((run) =>
      run.files.every(
        (name) => candidate?.bundled.includes(name) || trials.some((r) => r.files.includes(name)),
      ),
    );
    const use = after && sameInputs && selectSpeedPlan(before, after);
    const selected = use ? after : before;
    const plan = candidate
      ? {
          applied: !!use,
          bundled: candidate.bundled,
          preloaded: candidate.preloaded,
          beforeMs: before.medianMs,
          trialMs: after.medianMs,
          trialError: after.runs.find((x) => x.error)?.error,
        }
      : { applied: false };
    const label =
      selected.status === 'measured'
        ? 'Startup median ' + selected.medianMs + ' ms. You can close this tab.'
        : 'Startup check failed. See the terminal for details.';
    return { label, report: { ...selected, plan }, data: use ? candidate.data : null };
  }
  const errorHook =
    '<script>(()=>{const fail=n=>parent.postMessage({speedError:n},"*");' +
    'addEventListener("error",e=>{if(e.target===window)fail("script at line "+e.lineno);else if(e.target.tagName==="SCRIPT")fail("script load")},true);' +
    'addEventListener("unhandledrejection",()=>fail("unhandled rejection"));document.currentScript.remove()})()</script>';
  const web = speedServer(async (req, res) => {
    const deny = () => {
      res.writeHead(404);
      res.end();
    };
    try {
      if ('http://' + req.headers.host !== origin) return deny();
      const pathname = new URL(req.url, origin).pathname;
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (req.method === 'GET' && pathname === base && !started) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        );
        const cfg = JSON.stringify({ ...speedProfile, base });
        return res.end(
          '<!doctype html><meta charset=utf-8><title>Phew startup test</title>' +
            '<style>body{background:#f3f6f1;color:#274339;font:16px system-ui;text-align:center}output{display:block;margin:16px}iframe{border:none;border-radius:18px}</style>' +
            '<main><output>Starting local game test</output></main><script>(' +
            runSpeedPage.toString() +
            ')(' +
            cfg +
            ')</script>',
        );
      }
      if (
        req.method === 'POST' &&
        req.headers.origin === origin &&
        [base + 'begin', base + 'sample'].includes(pathname)
      ) {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 4096) return deny();
        }
        let reply;
        if (pathname === base + 'begin' && !started) {
          started = true;
          reply = next();
        } else if (pathname === base + 'sample' && session) {
          const sample = JSON.parse(body);
          if (!Number.isFinite(sample.ms) || sample.ms < 0 || sample.ms > 60000) return deny();
          reply = record(sample);
        } else return deny();
        res.setHeader('Content-Type', 'application/json');
        if (!reply.report) {
          arm(15000);
          return res.end(JSON.stringify(reply));
        }
        session = null;
        return res.end(JSON.stringify({ label: reply.label }), () => finish(reply));
      }
      const current = session;
      if (
        !current ||
        req.method !== 'GET' ||
        !(pathname.startsWith(current.prefix) || pathname === '/sdk.js')
      )
        return deny();
      const name =
        pathname === '/sdk.js' ? pathname : decodeURIComponent(pathname.slice(current.prefix.length));
      const now = performance.now();
      if (!current.start) current.start = now;
      const start = now - current.start;
      if (current.log.length >= 600) return deny();
      if (name !== '/sdk.js' && !Object.hasOwn(pkg.files, name)) {
        current.log.push({ missing: 'Missing local resource: ' + name.slice(0, 130), start });
        return deny();
      }
      const file = name === '/sdk.js' ? sdk : name === entry && candidate ? candidate.data : pkg.files[name];
      if (!cache.has(file)) cache.set(file, wireFile(name, file));
      const packed = cache.get(file);
      const sent = Math.max(start + speedProfile.latencyMs, current.end) + wireMs(packed.bytes.length);
      current.end = sent;
      current.log.push({
        name,
        start,
        sent,
        bytes: packed.bytes.length,
        query: req.url.includes('?'),
        dest: req.headers['sec-fetch-dest'],
        cors: req.headers['sec-fetch-mode'] === 'cors',
      });
      res.setHeader('Access-Control-Allow-Origin', '*');
      const ext = speedPath.extname(name).toLowerCase();
      res.setHeader('Content-Type', options.mime[ext] || 'application/octet-stream');
      res.setHeader(
        'Content-Security-Policy',
        "sandbox allow-scripts allow-pointer-lock; frame-ancestors 'self'; default-src " +
          origin +
          " blob: data: 'unsafe-inline' 'unsafe-eval'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'",
      );
      const br = name !== entry && packed.compressed && /\bbr\b/.test(req.headers['accept-encoding'] || '');
      if (br) res.setHeader('Content-Encoding', 'br');
      // The error observer is preview-only and is excluded from the traffic budget.
      const body =
        name === entry
          ? file
              .toString('utf8')
              .replace(
                /^(\s*(?:<!doctype\s+html\s*>\s*)?(?:<html\b[^>]*>\s*)?(?:<head\b[^>]*>\s*)?(?:<meta\b[^>]*>\s*)*)/i,
                (prefix) => prefix + errorHook,
              )
          : br
            ? packed.bytes
            : file;
      const task = setTimeout(() => res.end(body), Math.max(0, current.start + sent - performance.now()));
      task.unref();
      res.on('close', () => clearTimeout(task));
    } catch {
      deny();
    }
  });
  try {
    await new Promise((resolve, reject) => {
      web.once('error', reject);
      web.listen(0, '127.0.0.1', resolve);
    });
    origin = 'http://127.0.0.1:' + web.address().port;
    arm(options.attach ? 90000 : 18000);
    const connected = options.open(origin + base);
    if (!connected) return { status: 'unavailable', reason: 'Could not open local test page' };
    const reply = await result;
    if (reply.data) {
      pkg.totalBytes += reply.data.length - pkg.files[entry].length;
      pkg.files[entry] = reply.data;
    }
    return reply.report || reply;
  } finally {
    clearTimeout(timer);
    web.close();
    web.closeAllConnections();
  }
}

export async function checkPlayable(pkg, options) {
  const estimated = estimateSpeed(pkg.startup, pkg.files);
  const output = { ...speedProfile, estimated };
  if (!options.open)
    return {
      ...output,
      status: 'unavailable',
      reason: 'No browser available. Use --browser=attach to connect one.',
    };
  try {
    return { ...output, ...(await measurePackage(pkg, options)) };
  } catch (e) {
    return { ...output, status: 'unavailable', reason: e.message };
  }
}

const CLI_VERSION = '0.7.0';
const DEFAULT_SERVER = "https://phew.fun";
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
      else if (k === 'no-leaderboard') args[k] = true;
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

function hasScoreSubmission(file, text) {
  if (!/\.(html|m?js)$/i.test(file) || !text.includes('leaderboard')) return false;
  const scripts = /\.html$/i.test(file)
    ? Array.from(text.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi), m => m[1])
    : [text];
  return scripts.some(source => {
    const code = source.replace(/\/\/[^\n\r]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n\r])*"|'(?:\\.|[^'\\\n\r])*'|`(?:\\.|[^`\\])*`/g, ' ');
    return /\bleaderboard\s*\??\.\s*submit\s*(?:\?\.\s*)?\(/.test(code);
  });
}

function lint(manifest, files) {
  const warnings = [];
  if (manifest.description === PLACEHOLDER_DESC) warnings.push(`the description in ${MANIFEST_FILE} is still the template placeholder; describe the real gameplay`);
  const html = files[manifest.entry]?.toString('utf8') || '';
  if (!html.includes('/sdk.js') && !/window\.Unwind\s*=/.test(html)) warnings.push(`${manifest.entry} does not include <script src="/sdk.js">, so haptics, sounds, saves, leaderboards and relief stats won't work`);
  if (!/name=["']viewport["']/.test(html)) warnings.push(`${manifest.entry} has no viewport meta tag; it will render tiny on phones`);
  const entryBytes = files[manifest.entry]?.length || 0;
  if (entryBytes > 2 * 1024 * 1024) {
    warnings.push(`${manifest.entry} is ${kb(entryBytes)}: inlined images, audio or fonts make the game slow to load. Keep them as separate files next to ${manifest.entry}`);
  }
  if (!Object.entries(files).some(([p, buf]) => /\.(html|js|mjs)$/.test(p) && /\.ready(?:\?\.)?\s*\(\)/.test(buf.toString('utf8')))) {
    warnings.push('No Unwind.ready() call found: call it once the first frame is drawn, so the loading screen hides at the right moment');
  }
  const oggs = Object.keys(files).filter((p) => /\.ogg$/i.test(p));
  if (oggs.length) warnings.push(`${oggs.slice(0, 3).join(', ')}${oggs.length > 3 ? ' and others' : ''} are Ogg: iPhones can't decode Ogg Vorbis (silent). Convert to m4a or mp3`);
  let submitsScore = false;
  for (const [p, buf] of Object.entries(files)) {
    if (!/\.(html|js|mjs|css)$/i.test(p)) continue;
    const text = buf.toString('utf8');
    submitsScore ||= hasScoreSubmission(p, text);
    const abs = [...text.matchAll(/(?:src|href)=["'](\/[^"'/][^"']*)["']/g)].map((m) => m[1]).filter((u) => u !== '/sdk.js');
    if (abs.length) warnings.push(`${p} uses absolute paths ${abs.slice(0, 3).join(', ')}; use relative paths (./xxx)`);
    if (/\b(localStorage|sessionStorage|indexedDB)\b/.test(text) && !/try\s*{[^}]*(localStorage|sessionStorage|indexedDB)/s.test(text)) {
      warnings.push(`${p} uses localStorage/sessionStorage/indexedDB, which throw in the sandbox. Save with Unwind.storage.get() / set() instead (stored on the platform, follows the player across devices)`);
    }
    if (/https?:\/\/(cdn|unpkg|fonts\.googleapis)/.test(text)) warnings.push(`${p} loads from an external CDN and may fail on poor connections; bundle dependencies into the game folder`);
  }
  if (manifest.leaderboard && !submitsScore) {
    warnings.push('Leaderboard declared but no Unwind.leaderboard.submit(score) call found. The trophy may show an empty board. Verify a real gameplay result is submitted or remove the declaration.');
  } else if (!manifest.leaderboard && !submitsScore && !args['no-leaderboard']) {
    warnings.push('No leaderboard detected. For games with a natural score, declare "leaderboard": { "ascending": false } in unwind.json and call Unwind.leaderboard.submit(score) on a real result. Unwind.relieve() only tracks relief. Use --no-leaderboard for intentionally scoreless games.');
  }
  return warnings;
}

function checkPackage(dir) {
  const pkg = readPackage(dir);
  const optimization = optimizeImages(pkg.files);
  const { manifest, errors, totalBytes } = validatePackage(pkg.manifestRaw, pkg.files);
  if (!manifest) throw new CliError('Package validation failed', errors);
  const startup = checkStartup(manifest, pkg.files);
  const warnings = [...lint(manifest, pkg.files), ...startup.warnings];
  return { ...pkg, manifest, totalBytes, startup, optimization, warnings };
}

async function preflight(pkg) {
  const mode = args.browser || 'auto';
  if (!['auto', 'attach', 'none'].includes(mode)) throw new CliError('Use --browser=auto, attach or none');
  const runs = Number(args['speed-runs'] ?? 3);
  if (args['speed-runs'] === true || !Number.isInteger(runs) || runs < 1 || runs > 9) throw new CliError('--speed-runs must be 1 to 9');
  const attach = mode === 'attach' || (mode === 'auto' && !env('NO_OPEN') && !!process.env.CODEX_SESSION_ID);
  const open = attach ? url => {
    console.error('Open this local benchmark in the connected browser now (90 s): ' + url);
    return true;
  } : mode === 'auto' && canUseBrowser() && !env('NO_OPEN') ? openBrowser : null;
  const speed = await checkPlayable(pkg, { runs, attach, open, mime: MIME, limits: LIMITS });
  if (speed.plan?.applied) {
    const check = validatePackage(pkg.manifestRaw, pkg.files);
    if (!check.manifest) throw new CliError('Optimized package validation failed', check.errors);
    pkg.totalBytes = check.totalBytes;
    pkg.startup = checkStartup(pkg.manifest, pkg.files);
    pkg.warnings = [...lint(pkg.manifest, pkg.files), ...pkg.startup.warnings];
  }
  if (speed.status !== 'measured') {
    pkg.warnings.push('Playable time unverified. ' + (speed.reason || speed.runs.at(-1).error));
  } else {
    // The static list includes runtime strings for later levels. Keep it in JSON but prefer
    // actual first-frame traffic for the user-facing warning.
    pkg.warnings = pkg.warnings.filter(w => !w.startsWith('Estimated first screen exceeds '));
    const worst = speed.runs.reduce((a,b) => a.ms > b.ms ? a : b);
    if (!speed.withinTarget) pkg.warnings.push(worst.remainingMs > 350
      ? 'Above 1 s. Profile initialization after the last response. Defer shader, texture and sound setup that the first interaction does not use.'
      : 'Above 1 s. Load later images, models and audio after Unwind.ready(). Largest startup files: ' +
        worst.largest.map(x => x.name + ' (' + kb(x.bytes) + ')').join(', '));
    else if (speed.maxMs > speed.budgetMs) pkg.warnings.push('Some runs exceeded 1 s. Check network variance and first-frame initialization.');
    if (speed.wireBytes > pkg.startup.budgetBytes) pkg.warnings.push('Browser startup traffic exceeded 500 KiB. Check the first-frame request list.');
    if (speed.plan?.trialError) pkg.warnings.push('Kept original loading order after a failed optimization trial.');
  }
  pkg.startup.speed = speed;
  if (args['require-fast'] && !speed.withinTarget) throw new CliError('Startup did not pass the measured 1 s median target. Nothing uploaded.', pkg.warnings);
}

function speedText(speed) {
  if (!speed) return '';
  if (speed.status !== 'measured') return '\nTransfer estimate only: ' + speed.estimated.transferEstimateMs + ' ms (no browser result)';
  const plan = speed.plan;
  return '\nLocal cold start (' + speed.mbps + ' Mbps, ' + speed.latencyMs + ' ms latency): ' +
    speed.medianMs + ' ms median, ' + speed.maxMs + ' ms max, ' + speed.withinCount + '/' + speed.runs.length +
    ' within 1 s, ' + kb(speed.wireBytes) + ' delivered' +
    (plan?.applied ? '\nApplied faster entry: ' + plan.beforeMs + ' → ' + speed.medianMs + ' ms (' +
      plan.bundled.length + ' bundled, ' + plan.preloaded.length + ' preloaded)' : '');
}

function formatReport({ optimization, startup }) {
  const { images, savedBytes } = optimization;
  const changed = images.filter(img => img.after < img.before).length;
  return 'Lossless compression: ' + changed + '/' + images.length + ' PNG/JPEG files reduced, ' + kb(savedBytes) +
    ' saved (source files unchanged)\nFirst screen estimate: ' + Math.ceil(startup.bytes / 1024) +
    ' / ' + startup.budgetBytes / 1024 + ' KiB (static scan, dynamic or deferred assets may differ)' + speedText(startup.speed);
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
    const ranked = !args['no-leaderboard'];
    const target = (args._[1] || '.') + (ranked ? '' : ' --no-leaderboard');
    const manifest = {
      slug, name,
      description: typeof args.description === 'string' ? args.description : PLACEHOLDER_DESC,
      category, version: '1.0.0',
      emoji: typeof args.emoji === 'string' ? args.emoji : CATEGORIES[category].emoji,
      cover: 'cover.png', icon: 'icon.png', orientation: 'portrait', tags: [],
      ...(ranked && { leaderboard: { ascending: false } }),
    };
    fs.writeFileSync(path.join(dir, MANIFEST_FILE), JSON.stringify(manifest, null, 2) + '\n');
    fs.writeFileSync(path.join(dir, 'index.html'), templateHtml(ranked).replace('{{NAME}}', () => name));
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), agentsMd(ranked));
    out(
      `${c.green('✓')} Created a game template in ${dir}\n` +
        `  ${MANIFEST_FILE}  manifest (remember to edit the description)\n  index.html   entry point\n  AGENTS.md    instructions for your coding agent\n` +
        `  ${c.yellow('cover.png')}    you still need to add a cover: portrait 2:3, 800×1200 PNG/JPG recommended\n` +
        `  ${c.yellow('icon.png')}     you still need to add an icon: 512×512 PNG, ≤1MB\n\n` +
        (ranked ? 'Leaderboard included. Adapt the score to the game and test a real submission.\n' : 'Created without a leaderboard.\n') +
        `Next: edit index.html → ${c.cyan(`phew validate ${target}`)} → ${c.cyan(`phew publish ${target}`)}`,
      { dir, manifest, files: [MANIFEST_FILE, 'index.html', 'AGENTS.md'] },
    );
  },

  async validate() {
    const { manifest, files, totalBytes, warnings, optimization, startup } = checkPackage(args._[1]);
    startup.estimate = estimateSpeed(startup, files);
    const count = Object.keys(files).length;
    out(
      `${c.green('✓')} ${manifest.name} (${manifest.slug}@${manifest.version}) is valid · ${count} file${count === 1 ? '' : 's'} · ${kb(totalBytes)}\n${formatReport({ optimization, startup })}` +
        (warnings.length ? '\n' + warnings.map((w) => `${c.yellow('⚠')} ${w}`).join('\n') : ''),
      { manifest, fileCount: count, totalBytes, warnings, optimization, startup },
    );
  },

  async publish() {
    const pkg = checkPackage(args._[1]);
    await preflight(pkg);
    let { manifest } = pkg;
    if (args.bump) {
      const remote = await request('GET', `/api/games/${manifest.slug}`).catch(() => null);
      if (remote && cmpVersion(manifest.version, remote.game.version) <= 0) {
        const next = bumpPatch(remote.game.version);
        pkg.manifestRaw.version = next;
        manifest = { ...manifest, version: next };
        if (!args['dry-run']) fs.writeFileSync(pkg.mf, JSON.stringify(pkg.manifestRaw, null, 2) + '\n');
        if (!JSON_MODE && !args['dry-run']) console.log(c.dim(`Version bumped to ${next} (written back to ${MANIFEST_FILE})`));
      }
    }
    const report = { totalBytes: pkg.totalBytes, optimization: pkg.optimization, startup: pkg.startup, warnings: pkg.warnings };
    if (!JSON_MODE) console.log(formatReport(pkg));
    if (!JSON_MODE) pkg.warnings.forEach((w) => console.log(`${c.yellow('⚠')} ${w}`));
    if (args['dry-run']) {
      return out(`${c.green('✓')} dry run: ${manifest.slug}@${manifest.version} is ready to publish (nothing uploaded)`, { dryRun: true, manifest, ...report });
    }
    const files = Object.fromEntries(Object.entries(pkg.files).map(([k, v]) => [k, v.toString('base64')]));
    const { game, warnings = [] } = await request('POST', '/api/games', { manifest: pkg.manifestRaw, files }, { auth: true });
    for (const warning of warnings) {
      if (pkg.warnings.includes(warning) || (pkg.startup.speed.status === 'measured' &&
          warning.startsWith('Estimated first screen exceeds '))) continue;
      pkg.warnings.push(warning);
      if (!JSON_MODE) console.log(c.yellow('⚠') + ' ' + warning);
    }
    const playUrl = `${server}/#/play/${game.slug}`;
    out(
      `${c.green('✓')} Published ${c.bold(game.name)} ${c.dim(`${game.slug}@${game.version}`)}\n` +
        `  Play: ${c.cyan(playUrl)}` +
        (game.hidden ? `\n${c.yellow('⚠')} This game is unlisted, so players can't see it yet. Run ${c.cyan(`phew relist ${game.slug}`)} to put it back` : ''),
      { game, playUrl, ...report },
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
    let text = await res.text();
    if (text.includes('Unwind.leaderboard') && !text.includes('--no-leaderboard')) {
      const tip = args.lang === 'zh'
        ? 'CLI 建议优先用自然玩法的成绩接入内置排行榜，验证 Unwind.leaderboard.submit(score) 后再发布。无自然计分方式时可用 phew init <dir> --no-leaderboard。'
        : 'CLI tip — Prefer the built-in leaderboard when the game has a natural score. Test Unwind.leaderboard.submit(score) before publishing. Use phew init <dir> --no-leaderboard for scoreless games.';
      text = tip + '\n\n' + text;
    }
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
  let buf = fs.readFileSync(file);
  const png = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const jpg = buf[0] === 0xff && buf[1] === 0xd8;
  if (!png && !jpg) throw new CliError(`--${kind} ${file}: only JPEG or PNG images are supported`);
  const key = png ? 'image.png' : 'image.jpg';
  const files = { [key]: buf };
  const { savedBytes } = optimizeImages(files);
  buf = files[key];
  if (savedBytes && !JSON_MODE) console.log(kind + ' compressed losslessly, ' + kb(savedBytes) + ' saved');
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
                               Create a game with a built-in leaderboard example and AGENTS.md
  --no-leaderboard             Skip scoring in init or the missing-board reminder in validate and publish
  validate [dir]               Preview lossless compression and check first-screen size locally
  publish [dir] [--bump] [--dry-run]
                               Optimize and test local startup before upload. --bump handles taken versions
    --speed-runs 1..9          Cold starts per build (default 3), target median 1 s
    --browser auto|attach|none Use desktop browser, print a local URL, or report estimates only
    --require-fast             Stop before upload unless measured median is at most 1 s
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

function agentsMd(ranked) {
  return `# Notes for coding agents

This is a mobile web stress-relief mini-game to be published on Phew (${server}).

**Read the full spec before you start:** \`phew spec\` or ${server}/llms-en.txt

## Phew leaderboard

${ranked ? `Include the built-in leaderboard by default. Pick one result that fits normal play, such as completed folds per session or the longest spin in milliseconds. Replace the sample stamp counter when you change the mechanic.

- Keep \`"leaderboard": { "ascending": false }\` in \`unwind.json\` for higher scores. Set true only when lower wins.
- Call \`Unwind.leaderboard.submit(score)\` on a real result. Coalesce frequent actions and handle network failures without interrupting play. \`Unwind.relieve(n)\` only records relief.
- Phew provides the trophy, weekly and all-time boards. Keep the canvas calm. Avoid extra timers, rank popups and duplicate leaderboards.
- Test with a mock SDK or a development game. Verify the result, sort direction and no score on load or reset. Report what you measured and when you submitted it.
- If the user opts out or scoring would undermine the game, remove the declaration and submission together. Explain why and use \`--no-leaderboard\` during validation and publishing.` : 'This project was created with \`--no-leaderboard\`. Keep it scoreless unless requested otherwise. Use \`--no-leaderboard\` during validation and publishing.'}

## Key rules (summary)

- Static front end only: \`index.html\` is the entry; reference assets by **relative path**, no external CDNs
- Runs in a sandboxed iframe: **no localStorage / cookies**, no popups, no navigation
- The platform SDK lives on the global \`Unwind\` and the manifest file is \`${MANIFEST_FILE}\` (Phew's SDK names)
- Use \`await Unwind.storage.get()\` and \`Unwind.storage.set(obj)\` for per-player saves up to 64KB.
- 3D: three.js and other WebGL engines work; put the engine and .glb / .gltf / .ktx2 / .hdr assets in the game folder and load them by relative path
- Built for phones: touch input (pointer events), full screen, buttons ≥44px, keep the top 56px clear for the platform's back bar
- Keep startup under 500 KiB. Draw the first playable frame, call Unwind.ready(), then load later levels on demand. Aim for a playable frame in 1 s. Run phew publish . --dry-run. If a local benchmark URL is printed, open it with the connected browser.
- Relief first: no failing, no timers, instant visual + sound + haptic feedback
- Use the platform SDK: \`<script src="/sdk.js"></script>\` → \`Unwind.ready() / haptic() / relieve(n) / sound.pop()\`
- Categories: ${Object.entries(CATEGORIES).map(([k, v]) => `\`${k}\` ${v.en.name}`).join(' · ')}
- Limits: ≤${LIMITS.maxFileBytes / 1024 / 1024}MB per file, ≤${LIMITS.maxTotalBytes / 1024 / 1024}MB in total
- **A cover is required**: \`cover.png\` (or jpg/webp), portrait 2:3, at least 600×900, 800×1200 recommended, leave room for the title at the top.
  You can write an 800×1200 poster page and screenshot it headlessly: \`chrome --headless=new --window-size=800,1200 --screenshot=cover.png file://$PWD/poster.html\`
- **An icon is required**: \`icon.png\`, exactly 512×512, 24-bit or 32-bit PNG, ≤1MB. Design it separately; don't crop the cover.
  Fill the whole square: no rounded corners or shadows, the app rounds the corners. One bold shape, readable at 40px.

## Publishing

\`\`\`bash
phew whoami              # not logged in? phew login --no-wait, give the URL and code to the user, then phew login --session <id>
phew validate .${ranked ? '' : ' --no-leaderboard'}          # fix errors and review warnings
phew publish . --bump${ranked ? '' : ' --no-leaderboard'}    # publish when authorized
\`\`\`

Every command supports \`--json\`.
`;
}

function templateHtml(ranked) {
  return `<!doctype html>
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

${ranked ? `
    // Count completed stamps in this session. Replace this metric with your own.
    let stamps = 0, pending = 0;
    function submitStamps() {
      clearTimeout(pending);
      pending = 0;
      Unwind.leaderboard.submit(stamps).catch(err => console.warn('Score unavailable', err));
    }
    function recordStamp() {
      stamps++;
      if (stamps === 1) submitStamps();
      else if (!pending) pending = setTimeout(submitStamps, 2000);
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && pending) submitStamps();
    });
` : ''}
    // TODO: replace this with your stress-relief mechanic
    c.addEventListener('pointerdown', (e) => {
      ctx.fillStyle = \`hsl(\${Math.random() * 360} 80% 70%)\`;
      ctx.beginPath(); ctx.arc(e.clientX, e.clientY, 30, 0, Math.PI * 2); ctx.fill();
      Unwind.haptic(8);
      Unwind.sound.pop();
      Unwind.relieve(1);${ranked ? '\n      recordStamp();' : ''}
    });

    Unwind.ready();
  </script>
</body>
</html>
`;
}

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

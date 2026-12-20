#!/usr/bin/env node
// Local & LAN static server for the PAI download website.
// Automatically serves PAI-Windows.zip and PAI_0.1.60_x64-setup.exe from the workspace if present on disk,
// and rewrites install.ps1's default download URL to this server's address so LAN installs work offline.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(root, '..');
const projectsRoot = path.resolve(repoRoot, '..');
const port = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.ps1': 'text/plain; charset=utf-8',
  '.sh': 'text/plain; charset=utf-8',
  '.cmd': 'application/octet-stream',
  '.zip': 'application/zip',
  '.exe': 'application/vnd.microsoft.portable-executable',
};

const DOWNLOAD_MAP = {
  '/downloads/PAI-Windows.zip': [
    path.join(root, 'downloads', 'PAI-Windows.zip'),
    path.join(repoRoot, 'PAI-Windows.zip'),
    path.join(projectsRoot, 'PAI-Windows.zip'),
  ],
  '/downloads/PAI_0.1.60_x64-setup.exe': [
    path.join(root, 'downloads', 'PAI_0.1.60_x64-setup.exe'),
    path.join(repoRoot, 'Windows', 'PAI_0.1.60_x64-setup.exe'),
  ],
  '/downloads/SHA256.txt': [
    path.join(repoRoot, 'Windows', 'SHA256.txt'),
  ],
  '/art/hero.png': [path.join(repoRoot, 'docs', 'art', 'hero.png')],
  '/art/hero.gif': [path.join(repoRoot, 'docs', 'art', 'hero.gif')],
};

const firstExisting = (paths) => paths?.find((p) => existsSync(p) && statSync(p).isFile()) ?? null;

const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const host = req.headers.host || `127.0.0.1:${port}`;
  const origin = `http://${host}`;

  if (urlPath === '/api/downloads') {
    const hasZip = !!firstExisting(DOWNLOAD_MAP['/downloads/PAI-Windows.zip']);
    const hasExe = !!firstExisting(DOWNLOAD_MAP['/downloads/PAI_0.1.60_x64-setup.exe']);
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ hasZip, hasExe, origin }));
    return;
  }

  if (urlPath === '/install.ps1') {
    const scriptPath = path.join(root, 'install.ps1');
    const hasZip = !!firstExisting(DOWNLOAD_MAP['/downloads/PAI-Windows.zip']);
    const hasExe = !!firstExisting(DOWNLOAD_MAP['/downloads/PAI_0.1.60_x64-setup.exe']);
    let body = readFileSync(scriptPath, 'utf8');
    if (hasZip) body = body.replace('https://github.com/RiteshGmoger/PAI/releases/latest/download/PAI-Windows.zip', `${origin}/downloads/PAI-Windows.zip`);
    if (hasExe) body = body.replace('https://github.com/RiteshGmoger/PAI/releases/latest/download/PAI_0.1.60_x64-setup.exe', `${origin}/downloads/PAI_0.1.60_x64-setup.exe`);
    res.writeHead(200, { 'Content-Type': MIME['.ps1'], 'Cache-Control': 'no-store' });
    res.end(body);
    return;
  }

  const mapped = firstExisting(DOWNLOAD_MAP[urlPath]);
  let target = mapped;
  if (!target) {
    const rel = (urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, ''));
    const candidate = path.resolve(root, rel);
    if ((candidate === root || candidate.startsWith(root + path.sep)) && existsSync(candidate) && statSync(candidate).isFile()) {
      target = candidate;
    }
  }

  if (!target) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const ext = path.extname(target).toLowerCase();
  const stat = statSync(target);
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
  };
  if (ext === '.cmd' || ext === '.zip' || ext === '.exe') {
    headers['Content-Disposition'] = `attachment; filename="${path.basename(target)}"`;
  }

  const range = req.headers.range;
  if (range && /^bytes=\d*-\d*$/.test(range) && stat.size > 0) {
    const [rawStart, rawEnd] = range.slice(6).split('-');
    const start = rawStart === '' ? Math.max(0, stat.size - Number(rawEnd || 0)) : Number(rawStart);
    const end = rawStart === '' ? stat.size - 1 : (rawEnd === '' ? stat.size - 1 : Math.min(stat.size - 1, Number(rawEnd)));
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= stat.size) {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      ...headers,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Content-Length': end - start + 1,
    });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(target, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(target).pipe(res);
});

server.listen(port, '0.0.0.0', () => {
  const lan = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  console.log(`\n  PAI Website live at:`);
  console.log(`    Local:   http://127.0.0.1:${port}`);
  if (lan) console.log(`    Network: http://${lan}:${port}`);
  console.log(`    Windows Zip available: ${!!firstExisting(DOWNLOAD_MAP['/downloads/PAI-Windows.zip'])}`);
  console.log(`    Windows Exe available: ${!!firstExisting(DOWNLOAD_MAP['/downloads/PAI_0.1.60_x64-setup.exe'])}\n`);
});

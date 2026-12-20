import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../../..');
const site = path.join(repo, 'website');

for (const rel of [
  'index.html', 'styles.css', 'app.js', 'install.ps1', 'Install-PAI.cmd', 'install.sh', 'serve.mjs',
  'fonts/doto.woff2', 'fonts/martian-mono.woff2', 'fonts/aperture.svg',
]) {
  assert.ok(existsSync(path.join(site, rel)), `website/${rel} exists`);
}

// JS syntax check on browser app.js.
new vm.Script(readFileSync(path.join(site, 'app.js'), 'utf8'), { filename: 'website/app.js' });

// Aesthetic guardrails: daylight color-scheme, no purple hex codes.
const css = readFileSync(path.join(site, 'styles.css'), 'utf8');
const html = readFileSync(path.join(site, 'index.html'), 'utf8');
const js = readFileSync(path.join(site, 'app.js'), 'utf8');
assert.match(css, /color-scheme:\s*light/);
for (const [name, content] of [['styles.css', css], ['index.html', html], ['app.js', js]]) {
  for (const hexMatch of content.matchAll(/#([0-9a-f]{6})\b/gi)) {
    const hex = hexMatch[1];
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    // Purple has both high red and high blue significantly above green.
    const isPurple = b > 140 && r > 100 && b - g > 50 && r - g > 40;
    assert.equal(isPurple, false, `${name} contains a purple hex #${hex}`);
  }
}

// SHA-256 hashes in website match Windows/SHA256.txt byte-for-byte.
const shaLines = readFileSync(path.join(repo, 'Windows', 'SHA256.txt'), 'utf8').trim().split(/\r?\n/);
const ps1 = readFileSync(path.join(site, 'install.ps1'), 'utf8');
for (const line of shaLines) {
  const [hash, file] = line.trim().split(/\s+/);
  assert.ok(html.includes(hash), `website/index.html lists exact SHA-256 for ${file}`);
  if (file.endsWith('-setup.exe')) {
    assert.ok(ps1.includes(hash), `website/install.ps1 verifies exact SHA-256 for ${file}`);
  }
}

// Windows PowerShell installers enforce TLS 1.2 and fast ZipFile extraction.
const cmd = readFileSync(path.join(site, 'Install-PAI.cmd'), 'utf8');
assert.match(ps1, /Tls12/);
assert.match(cmd, /Tls12/);
assert.match(ps1, /ZipFile\]::ExtractToDirectory/);
assert.match(js, /ZipFile\]::ExtractToDirectory/);

// Ephemeral port HTTP server checks (routes, 206 Partial Content range support, and path-traversal block).
const freePort = await new Promise((resolve, reject) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => resolve(port));
  });
  s.on('error', reject);
});

const child = spawn(process.execPath, [path.join(site, 'serve.mjs')], {
  env: { ...process.env, PORT: String(freePort) },
  stdio: ['ignore', 'pipe', 'pipe'],
});

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('serve.mjs startup timeout')), 5000);
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('PAI Website live')) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`serve.mjs exited early (${code})`));
    });
  });

  const base = `http://127.0.0.1:${freePort}`;
  for (const route of ['/', '/styles.css', '/app.js', '/api/downloads', '/install.ps1', '/Install-PAI.cmd', '/install.sh']) {
    const res = await fetch(`${base}${route}`);
    assert.equal(res.status, 200, `GET ${route} returns 200`);
  }

  // Partial Content (resumable downloads)
  const rangeRes = await fetch(`${base}/index.html`, { headers: { Range: 'bytes=0-14' } });
  assert.equal(rangeRes.status, 206, 'Range request returns 206 Partial Content');
  assert.equal(await rangeRes.text(), '<!doctype html>');
  assert.match(rangeRes.headers.get('content-range') ?? '', /^bytes 0-14\/\d+$/);

  const badRange = await fetch(`${base}/index.html`, { headers: { Range: 'bytes=99999999-999999999' } });
  assert.equal(badRange.status, 416, 'Out-of-bounds range returns 416');

  // Path traversal attempt must return 404
  const traversal = await new Promise((resolve, reject) => {
    const sock = net.connect(freePort, '127.0.0.1', () => {
      sock.write(`GET /..%2fAGENTS.md HTTP/1.1\r\nHost: 127.0.0.1:${freePort}\r\nConnection: close\r\n\r\n`);
    });
    let raw = '';
    sock.on('data', (d) => { raw += d.toString('utf8'); });
    sock.on('end', () => resolve(raw));
    sock.on('error', reject);
  });
  assert.match(traversal, /^HTTP\/1\.1 404 /);
} finally {
  child.kill();
}

console.log('website tests: passed');

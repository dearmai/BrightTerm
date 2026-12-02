// Android SSH 터미널 — 점프 호스트(저장된 서버·여러 단계·서버 안에 적은 베스천)와 프록시(SOCKS5·HTTP CONNECT).
// 격리된 에뮬레이터(개인 기기 금지)에서 podman sshd(ksh 이미지) 세 대: 베스천 b1 만 호스트 포트로 열고,
// b2·target 은 podman 네트워크 안에만 있다. 프록시는 이 테스트가 호스트에 띄운다(에뮬레이터의 10.0.2.2).
// make android-build && ANDROID_SERIAL=emulator-5554 node test/e2e-android-jump.mjs
// 필요: podman, test/podman/ksh 이미지(없으면 만든다)
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdirSync, writeFileSync} from 'node:fs';
import net from 'node:net';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const serial = process.env.ANDROID_SERIAL;
assert(serial?.startsWith('emulator-'), 'Set ANDROID_SERIAL to an isolated emulator (never a personal device).');
const adbBin = process.env.ADB || `${process.env.ANDROID_HOME || `${process.env.HOME}/Library/Android/sdk`}/platform-tools/adb`;
const adb = (...args) => execFileSync(adbBin, ['-s', serial, ...args], {encoding: 'utf8'}).trim();
const podman = (...a) => execFileSync('podman', a, {encoding: 'utf8'}).trim();
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const here = dirname(fileURLToPath(import.meta.url));
const pkg = 'kr.balkeunter.brightterm';
const NET = 'bt-jump-net', B1 = 'bt-jump-b1', B2 = 'bt-jump-b2', TARGET = 'bt-jump-target';
const SSH_PORT = 12431, SOCKS_PORT = 12441, HTTP_PORT = 12442, IMAGE = 'localhost/bt-ksh-sshd:test';
const USER = 'kshuser', PASS = 'KshPass!1', PROXY_USER = 'proxy-user', PROXY_PASS = 'proxy-pass';
const shots = new URL('../android/build/screenshots/', import.meta.url);
mkdirSync(shots, {recursive: true});

// ------------------------------------------------------------ 호스트의 프록시 (인증 필수, 사용 기록)
const proxyLog = [];
function pipe(a, b) { a.pipe(b); b.pipe(a); a.on('error', () => b.destroy()); b.on('error', () => a.destroy()); }
function readBytes(sock, n) {
  return new Promise((resolve, reject) => {
    let buf = Buffer.alloc(0);
    const onError = e => { sock.off('data', onData); reject(e); };
    const onData = d => {
      buf = Buffer.concat([buf, d]);
      if (buf.length >= n) { sock.off('data', onData); sock.off('error', onError); sock.pause(); const rest = buf.subarray(n); if (rest.length) sock.unshift(rest); resolve(buf.subarray(0, n)); }
    };
    sock.on('data', onData); sock.once('error', onError); sock.resume();
  });
}
const socks = net.createServer(async c => {
  try {
    const [, n] = await readBytes(c, 2); const methods = await readBytes(c, n);
    if (!methods.includes(2)) { c.end(Buffer.from([5, 0xff])); return; }
    c.write(Buffer.from([5, 2]));
    const [, ul] = await readBytes(c, 2); const user = (await readBytes(c, ul)).toString();
    const [pl] = await readBytes(c, 1); const pass = (await readBytes(c, pl)).toString();
    if (user !== PROXY_USER || pass !== PROXY_PASS) { c.end(Buffer.from([1, 1])); return; }
    c.write(Buffer.from([1, 0]));
    const [, cmd, , atyp] = await readBytes(c, 4);
    let host;
    if (atyp === 1) host = [...await readBytes(c, 4)].join('.');
    else if (atyp === 3) { const [len] = await readBytes(c, 1); host = (await readBytes(c, len)).toString(); }
    else throw new Error('IPv6 not used in test');
    const port = (await readBytes(c, 2)).readUInt16BE(0);
    assert.equal(cmd, 1);
    proxyLog.push(`socks5 ${user} ${host}:${port}`);
    const up = net.connect(port, host, () => { c.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0])); pipe(c, up); c.resume(); });
    up.on('error', () => c.destroy());
  } catch { c.destroy(); }
}).listen(SOCKS_PORT, '127.0.0.1');
const http = net.createServer(c => {
  let head = '';
  const onData = d => {
    head += d.toString('latin1');
    const end = head.indexOf('\r\n\r\n'); if (end < 0) return;
    c.off('data', onData); c.pause();
    const rest = Buffer.from(head.slice(end + 4), 'latin1'); if (rest.length) c.unshift(rest);
    const [line, ...headers] = head.slice(0, end).split('\r\n');
    const m = line.match(/^CONNECT (\S+):(\d+) HTTP\/1\.[01]$/);
    const auth = headers.find(h => /^proxy-authorization:/i.test(h))?.split(' ').pop();
    if (!m || Buffer.from(auth || '', 'base64').toString() !== `${PROXY_USER}:${PROXY_PASS}`) { c.end('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n'); return; }
    proxyLog.push(`http ${m[1]}:${m[2]}`);
    const up = net.connect(+m[2], m[1], () => { c.write('HTTP/1.1 200 Connection established\r\nX-Test: 1\r\n\r\n'); pipe(c, up); c.resume(); });
    up.on('error', () => c.destroy());
  };
  c.on('data', onData);
}).listen(HTTP_PORT, '127.0.0.1');

// ------------------------------------------------------------ WebView 제어
let socket, sequence = 0;
const pending = new Map();
function cdp(method, params = {}) { return new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, {resolve, reject}); socket.send(JSON.stringify({id, method, params})); }); }
async function evaluate(expression) {
  const r = await cdp('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true});
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
  return r.result?.value;
}
async function until(check, message, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { try { if (await check()) return; } catch { /* 다시 */ } await delay(250); }
  let state = '';
  try { state = await evaluate(`JSON.stringify({state: current()?.state, toast: $('toast').textContent})`); } catch { /* */ }
  throw new Error(`${message} ${state}`);
}
async function attach() {
  let targets;
  for (const deadline = Date.now() + 30000;;) {
    try {
      const pid = adb('shell', 'pidof', pkg).split(' ')[0];
      adb('forward', 'tcp:9225', `localabstract:webview_devtools_remote_${pid}`);
      targets = await (await fetch('http://127.0.0.1:9225/json')).json();
      if (targets.some(t => t.url.endsWith('/assets/index.html'))) break;
    } catch (error) { if (Date.now() > deadline) throw error; }
    await delay(500);
  }
  socket = new WebSocket(targets.find(t => t.url.endsWith('/assets/index.html')).webSocketDebuggerUrl);
  socket.onmessage = e => { const r = JSON.parse(e.data); if (r.id && pending.has(r.id)) { const p = pending.get(r.id); pending.delete(r.id); r.error ? p.reject(new Error(JSON.stringify(r.error))) : p.resolve(r.result); } };
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  await until(() => evaluate('!!window.nativeEvent'), 'App script did not load');
}
let trusting = true;
async function trustLoop() {
  while (trusting) {
    try {
      adb('shell', 'uiautomator', 'dump', '/sdcard/bt-jump.xml');
      const xml = adb('shell', 'cat', '/sdcard/bt-jump.xml');
      const node = xml.match(/<node[^>]*text="신뢰하고 연결"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
      if (node) adb('shell', 'input', 'tap', String((+node[1] + +node[3]) / 2 | 0), String((+node[2] + +node[4]) / 2 | 0));
    } catch { /* */ }
    await delay(700);
  }
}
const screen = () => evaluate(`(() => { const b = current().term.buffer.active; return Array.from({length: b.length}, (_, i) => b.getLine(i).translateToString(true)).join('\\n'); })()`);
/** 저장된 서버로 접속 → hostname 으로 도착한 서버 확인 → 연결 끊기 */
async function hop(id, expected) {
  const before = await evaluate('sessions.size');
  await evaluate(`Android.connect(JSON.stringify({savedId: '${id}'}), 100, 30); 1`);
  await until(() => evaluate(`sessions.size > ${before} && current()?.state === 'connected'`), `${id}: SSH did not connect`, 90000);
  await evaluate(`current().term.input('echo AT-$(hostname)-END\\r'); 1`);
  await until(async () => (await screen()).includes(`AT-${expected}-END`), `${id}: did not reach ${expected}`);
  await evaluate('Android.disconnect(active); 1');
  await until(() => evaluate(`current()?.state === 'disconnected'`), `${id}: did not disconnect`);
  console.log(`${id} → ${expected} OK`);
}
/** 베스천에 남은 kshuser sshd 세션 수 */
const sessionsOn = name => +podman('exec', name, 'sh', '-c', "ps -eo user,args | grep '^kshuser' | grep sshd | grep -v grep | wc -l");

const ssh = {port: 22, username: USER, password: PASS, command: ''};
const profiles = [
  {...ssh, id: 'b1', name: 'bastion1', host: '10.0.2.2', port: SSH_PORT},
  {...ssh, id: 'b2', name: 'bastion2', host: B2, jumpHostId: 'b1'},
  {...ssh, id: 'one-hop', name: '한 단계', host: TARGET, jumpHostId: 'b1'},
  {...ssh, id: 'two-hop', name: '두 단계', host: TARGET, jumpHostId: 'b2'},
  {...ssh, id: 'inline', name: '서버 안 베스천', host: TARGET, jump: {host: '10.0.2.2', port: SSH_PORT, username: USER, password: PASS}},
  {...ssh, id: 'socks', name: 'SOCKS5', host: '127.0.0.1', port: SSH_PORT, proxy: {type: 'socks5', host: '10.0.2.2', port: SOCKS_PORT, username: PROXY_USER, password: PROXY_PASS}},
  {...ssh, id: 'http', name: 'HTTP', host: '127.0.0.1', port: SSH_PORT, proxy: {type: 'http', host: '10.0.2.2', port: HTTP_PORT, username: PROXY_USER, password: PROXY_PASS}},
  // 프록시는 첫 연결(베스천)에 물려준다 — 127.0.0.1 은 호스트에서 본 주소라 프록시 없이는 닿지 않는다
  {...ssh, id: 'proxy-jump', name: '프록시+베스천', host: TARGET, jump: {host: '127.0.0.1', port: SSH_PORT, username: USER, password: PASS}, proxy: {type: 'socks5', host: '10.0.2.2', port: SOCKS_PORT, username: PROXY_USER, password: PROXY_PASS}},
];

try {
  for (const n of [TARGET, B2, B1]) spawnSync('podman', ['rm', '-f', n]);
  spawnSync('podman', ['network', 'rm', NET]);
  if (spawnSync('podman', ['image', 'exists', IMAGE]).status !== 0) podman('build', '-t', IMAGE, '-f', join(here, 'podman', 'ksh', 'Containerfile'), join(here, 'podman', 'ksh'));
  podman('network', 'create', NET);
  podman('run', '-d', '--name', B1, '--hostname', B1, '--network', NET, '-p', `${SSH_PORT}:22`, IMAGE);
  podman('run', '-d', '--name', B2, '--hostname', B2, '--network', NET, IMAGE);
  podman('run', '-d', '--name', TARGET, '--hostname', TARGET, '--network', NET, IMAGE);
  adb('shell', 'am', 'force-stop', pkg);
  adb('shell', 'pm', 'clear', pkg);
  adb('shell', 'pm', 'grant', pkg, 'android.permission.POST_NOTIFICATIONS');
  adb('shell', 'am', 'start', '-W', '-n', `${pkg}/.MainActivity`);
  await attach();
  for (const p of profiles) await evaluate(`Android.save(${JSON.stringify(JSON.stringify(p))}); 1`);
  await until(() => evaluate(`profiles.length === ${profiles.length}`), 'Profiles not saved');
  // 화면 목록에는 경로 주소만 — 베스천·프록시 비밀번호는 내려오지 않는다
  const visible = await evaluate(`JSON.stringify(profiles.filter(p => p.jump || p.proxy).map(p => [p.jump, p.proxy]))`);
  assert(!visible.includes(PASS) && !visible.includes(PROXY_PASS), `route secrets exposed: ${visible}`);
  assert(visible.includes('"host":"10.0.2.2"'), 'route address missing');
  trustLoop();

  await hop('b1', B1);
  await hop('one-hop', TARGET);
  await hop('two-hop', TARGET);
  await hop('inline', TARGET);
  await hop('socks', B1);
  await hop('http', B1);
  await hop('proxy-jump', TARGET);
  assert.deepEqual(proxyLog.filter(l => l.startsWith('socks5')), [`socks5 ${PROXY_USER} 127.0.0.1:${SSH_PORT}`, `socks5 ${PROXY_USER} 127.0.0.1:${SSH_PORT}`]);
  assert.deepEqual(proxyLog.filter(l => l.startsWith('http')), [`http 127.0.0.1:${SSH_PORT}`]);

  // 연결을 끊으면 거친 베스천 세션도 닫힌다
  await until(() => sessionsOn(B1) === 0 && sessionsOn(B2) === 0, `bastion sessions left: b1=${sessionsOn(B1)} b2=${sessionsOn(B2)}`, 15000);

  // 연결을 연 채로 화면 저장(편집)해도 베스천 비밀번호가 지워지지 않는다
  await evaluate(`Android.save(JSON.stringify({...profiles.find(p => p.id === 'inline'), name: '서버 안 베스천 (수정)'})); 1`);
  await until(() => evaluate(`profiles.some(p => p.name === '서버 안 베스천 (수정)')`), 'Edit not saved');
  await hop('inline', TARGET);

  // 없는 점프 호스트는 분명한 오류
  await evaluate(`Android.save(JSON.stringify({id: 'missing', name: '없는 베스천', host: '${TARGET}', port: 22, username: '${USER}', password: 'x', command: '', jumpHostId: 'nope'})); 1`);
  await until(() => evaluate(`profiles.some(p => p.id === 'missing')`), 'missing profile not saved');
  await evaluate(`Android.connect(JSON.stringify({savedId: 'missing'}), 100, 30); 1`);
  await until(async () => (await evaluate(`$('toast').textContent`) + await screen()).includes('점프 호스트가 Android 서버 목록에 없습니다'), 'missing jump host error not shown');
  console.log('e2e-android-jump OK');
} catch (error) {
  console.error(error);
  try { writeFileSync(new URL('jump-fail.png', shots), execFileSync(adbBin, ['-s', serial, 'exec-out', 'screencap', '-p'])); } catch { /* */ }
  process.exitCode = 1;
} finally {
  trusting = false;
  socket?.close(); socks.close(); http.close();
  for (const n of [TARGET, B2, B1]) spawnSync('podman', ['rm', '-f', n]);
  spawnSync('podman', ['network', 'rm', NET]);
  // 프록시로 이어 둔 소켓이 남아도 끝나게
  setTimeout(() => process.exit(), 500);
}

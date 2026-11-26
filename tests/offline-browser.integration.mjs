import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

async function until(check) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await wait(250);
  }
  throw new Error('Browser fixture timed out');
}

export async function verifyOfflineBrowser(browserPath, origin, stopApp, startApp) {
  const profile = await mkdtemp(join(tmpdir(), 'escapade-browser-'));
  const browser = spawn(browserPath, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], {
    windowsHide: true, stdio: 'ignore',
  });
  let socket;
  try {
    const port = await until(async () => {
      try { return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0]; }
      catch { return null; }
    });
    const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    const target = targets.find(item => item.type === 'page');
    assert.ok(target);
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let nextId = 0;
    const commands = new Map();
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      const command = commands.get(message.id);
      if (!command) return;
      commands.delete(message.id);
      clearTimeout(command.timer);
      if (message.error) command.reject(new Error(message.error.message));
      else command.resolve(message.result);
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => { commands.delete(id); reject(new Error(method + ' timed out')); }, 10000);
      commands.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
    async function evaluate(expression) {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      return result.result?.value;
    }

    await send('Network.enable');
    await send('Page.navigate', { url: origin + '/login' });
    await until(() => evaluate('Boolean(navigator.serviceWorker?.controller)'));
    const cached = await evaluate('caches.open("escapade-offline-v1").then(c => c.keys()).then(rows => rows.map(r => new URL(r.url).pathname))');
    assert.deepEqual(cached, ['/offline.html']);

    await stopApp();
    await send('Page.navigate', { url: origin + '/planner' });
    await until(() => evaluate('document.title === "Escapade is offline"'));
    assert.match(await evaluate('document.body.innerText'), /Reconnect to open your synced planner/);
    await startApp();
    await send('Page.navigate', { url: origin + '/login' });
    await until(() => evaluate('location.pathname === "/login" && document.readyState === "complete" && document.title !== "Escapade is offline"'));
    console.log('Verified Chromium offline navigation, a public-only cache, and online recovery.');
  } finally {
    socket?.close();
    if (browser.exitCode === null) {
      browser.kill();
      await once(browser, 'exit');
    }
  }
}

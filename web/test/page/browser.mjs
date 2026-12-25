import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const port = Number(process.env.PORT ?? 9555);
const site = process.env.SITE ?? 'http://127.0.0.1:8124';
const edgePath = process.env.EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const out = fileURLToPath(new URL('../../tmp/page/', import.meta.url));

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function attach(target) {
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const waiting = new Map();
  let id = 0;
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data);
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  const send = (method, params = {}) => new Promise((resolve) => { waiting.set(++id, resolve); socket.send(JSON.stringify({ id, method, params })); });
  const run = async (expression, until = Date.now() + 3000) => {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    const failure = result.exceptionDetails?.exception?.description ?? '';
    if (/Cannot read properties of (?:undefined|null)/.test(failure) && Date.now() < until) return sleep(50).then(() => run(expression, until));
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const key = async (name, code, windowsVirtualKeyCode, modifiers = 0, text) => {
    await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: name, code, windowsVirtualKeyCode, modifiers, text });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode, modifiers });
  };
  const shot = async (file) => {
    mkdirSync(`${out}shots`, { recursive: true });
    writeFileSync(`${out}shots/${basename(process.argv[1], '.mjs')}-${file}.png`, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  };
  return { send, run, key, shot, close: () => socket.close() };
}

async function firstPage() {
  for (let i = 0; i < 50; i++) {
    await sleep(150);
    try {
      const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((target) => target.type === 'page');
      if (page) return page;
    } catch {}
  }
  throw new Error('Edge did not start.');
}

export async function open(width = 786, height = 796, dracula = true, hash = '') {
  const edge = spawn(edgePath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${out}edge-${port}`, '--no-first-run', '--disable-extensions', '--disable-popup-blocking', 'about:blank'], { stdio: 'ignore' });
  const page = await attach(await firstPage());
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  if (process.env.SLOW) await page.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });
  await page.send('Network.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await page.send('Page.enable');
  await page.send('Storage.clearDataForOrigin', { origin: site, storageTypes: 'all' });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__errors=[];addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));` });
  await page.send('Page.navigate', { url: `${site}/index.html${hash}` });
  await sleep(700);
  if (dracula) await page.run(`demoHost.emit({kind:'theme',background:'#282a36',text:'#f8f8f2',link:'#65adff',highlight:'#6272a4',button:'#44475a',dark:true})`);
  const move = (x, y) => page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  const press = async (x, y) => {
    await move(x - 1, y);
    for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  };
  const at = (selector, index = 0) => page.run(`(()=>{const r=document.querySelectorAll(${JSON.stringify(selector)})[${index}].getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  return {
    ...page,
    edge,
    move,
    at,
    click: async (selector, index) => press(...(await at(selector, index))),
    hover: async (selector, index) => {
      const [x, y] = await at(selector, index);
      await move(x - 3, y);
      await move(x, y);
    },
    type: (text) => page.send('Input.insertText', { text }),
    stop: () => {
      page.close();
      edge.kill();
    },
  };
}

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const port = Number(process.env.PORT ?? 9333);
const origin = 'https://claude-code.invalid/';
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function script(name, ...args) {
  return execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL(`./${name}.ps1`, import.meta.url)), ...args], { encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

const pages = async () => {
  try {
    return (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((page) => page.url.startsWith(origin));
  } catch {
    return [];
  }
};

export async function openChat() {
  for (let i = 0; i < 12; i++) {
    if ((await pages()).length && (await sleep(1500), await pages()).length) return;
    try {
      script('command', '-Command', 'View.ClaudeCodeforVisualStudio');
    } catch {}
    await sleep(2500);
  }
  throw new Error('The chat did not open.');
}

export async function connect(index = 0) {
  const found = await pages();
  if (!found[index]) throw new Error('No chat is open in the test Visual Studio.');
  const socket = new WebSocket(found[index].webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const waiting = new Map();
  let id = 0;
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data);
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  const gone = { result: { exceptionDetails: { text: 'The chat is gone.' } } };
  socket.onclose = () => waiting.forEach((resolve) => resolve(gone));
  const send = (method, params = {}) => new Promise((resolve) => {
    if (socket.readyState !== WebSocket.OPEN) return resolve(gone);
    waiting.set(++id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
  const run = async (expression) => {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const until = async (expression, seconds = 40) => {
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(150)) if (await run(expression)) return true;
    return false;
  };
  const say = (text) => run(`(()=>{const i=document.getElementById('input');i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input'));document.getElementById('send').click()})()`);
  return { send, run, until, say, count: found.length, close: () => socket.close() };
}

export async function forget({ run, until }, sessions) {
  await run(`document.getElementById('new').click()`);
  await run(`(()=>{if(window.__done)return;window.__done=[];window.chrome.webview.addEventListener('message',({data})=>{if(data.kind==='sessions'||data.kind==='sessionDone')__done.push(data)})})()`);
  let left = sessions.filter(Boolean);
  for (let i = 0; i < 8 && left.length; i++) {
    await sleep(1000);
    await run(`__done.length=0;window.chrome.webview.postMessage({kind:'listSessions'})`);
    await until(`__done.some((m)=>m.kind==='sessions')`, 10);
    await run(`window.chrome.webview.postMessage({kind:'sessionAction',action:'delete',archived:false,items:__done.find((m)=>m.kind==='sessions').items.filter((item)=>${JSON.stringify(left)}.includes(item.id)).map(({id,version})=>({id,version}))})`);
    await until(`__done.some((m)=>m.kind==='sessionDone')`, 10);
    const done = await run(`__done.find((m)=>m.kind==='sessionDone')?.done??[]`);
    left = left.filter((id) => !done.includes(id));
  }
  await run(`(()=>{const input=document.getElementById('input');input.value='';input.dispatchEvent(new Event('input'))})()`);
  await sleep(500);
  await run(`Object.keys(localStorage).filter((key)=>key.startsWith('draft:')).forEach((key)=>localStorage.removeItem(key))`);
  console.log(left.length ? `test sessions not deleted: ${left.join(', ')}` : `${sessions.length} test sessions deleted`);
}

export async function talk(chat) {
  const { run, until, say } = chat;
  const made = [];
  const post = (message) => run(`window.chrome.webview.postMessage(${JSON.stringify(message)})`);
  const events = (test) => run(`__live.filter((m)=>m.kind==='cli'&&(${test}))`);
  await run(`window.__live=[];window.chrome.webview.addEventListener('message',(e)=>__live.push(e.data))`);
  await run(`document.getElementById('new').click()`);
  await until(`__live.some((m)=>m.kind==='cli'&&String(m.event.response?.request_id).startsWith('initialize'))`, 30);
  await post({ kind: 'setModel', value: 'haiku' });
  const send = async (text) => {
    await run(`__live.length=0`);
    await say(text);
  };
  const answer = async (seconds = 60) => {
    const done = await until(`__live.some((m)=>m.kind==='cli'&&m.event.type==='result')`, seconds);
    const id = (await events(`m.event.subtype==='init'`)).at(-1)?.event.session_id;
    if (id && !made.includes(id)) made.push(id);
    return {
      done,
      asked: (await events(`m.event.type==='control_request'`)).length > 0,
      tool: (await events(`m.event.type==='assistant'`)).flatMap((m) => m.event.message.content).filter((part) => part.type === 'tool_use').map((part) => part.name),
      list: (await events(`m.event.type==='user'`)).flatMap((m) => m.event.message.content).filter((part) => part.type === 'tool_result').map((part) => (typeof part.content === 'string' ? part.content : part.content.map((c) => c.text).join('\n'))).join('\n---\n'),
      text: (await events(`m.event.type==='result'`)).at(-1)?.event.result ?? '',
    };
  };
  const ask = async (text, seconds) => (await send(text), answer(seconds));
  return { answer, ask, made, post, send };
}

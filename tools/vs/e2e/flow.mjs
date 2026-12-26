import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, openChat, script, sleep } from '../chat.mjs';
import { checkClaude, makePlace, pathWithStandIn } from './place.mjs';
import { createUser } from './user.mjs';

const onGitHub = !!process.env.CI;
const pictures = fileURLToPath(new URL('../../../tmp/user-flows/', import.meta.url));

export const expect = (value, what) => {
  if (!value) throw new Error(what);
};

async function step(name, work) {
  const began = Date.now();
  const seconds = () => `${((Date.now() - began) / 1000).toFixed(1)} s`;
  try {
    const result = await work();
    console.log(`ok   ${name} ${seconds()} ${result ?? ''}`.trimEnd());
  } catch (error) {
    console.log(`FAIL ${name} ${seconds()} ${error.message} ${error.stdout ?? ''}`.trimEnd());
    throw error;
  }
}

function start(place, { studio, vsix }) {
  const starter = fileURLToPath(new URL('../start.ps1', import.meta.url));
  const more = [...(vsix ? ['-Vsix', vsix] : []), ...(studio ? ['-VisualStudio', studio] : [])];
  return execFileSync('pwsh', ['-NoProfile', '-File', starter, '-Target', place.solution, '-Data', place.data, ...more], { encoding: 'utf8' }).trim();
}

async function visible(chat) {
  await chat.run(`document.body.append(Object.assign(document.createElement('div'),{id:'paint',style:'position:fixed;inset:0;background:#ff00c8;z-index:9999'}))`);
  await sleep(1000);
  const seen = Number(script('seen', '-Color', '#ff00c8'));
  await chat.run(`document.getElementById('paint').remove()`);
  expect(seen > 5, `Only ${seen} % of the window shows the page.`);
  return `${seen} %`;
}

async function trust({ chat, place, user }) {
  if (onGitHub) return user.click('Trust this folder');
  place.trust();
  await chat.run(`setTimeout(()=>location.reload(),50)`);
}

async function picture(chat, name) {
  mkdirSync(pictures, { recursive: true });
  const { result } = await chat.send('Page.captureScreenshot', { format: 'png' });
  if (result.data) writeFileSync(join(pictures, `${name}.png`), Buffer.from(result.data, 'base64'));
}

export async function play(name, { run, trusted = true }, options) {
  process.env.PATH = pathWithStandIn(process.env.PATH);
  checkClaude(process.env.PATH);
  const place = makePlace(trusted);
  let chat;
  let passed = false;
  try {
    await step('start Visual Studio', () => start(place, options));
    await step('open the solution', () => script('first-start', '-Title', 'Shop'));
    await step('open the chat', openChat);
    chat = await connect();
    const user = createUser(chat);
    await run({ chat, place, step, trust: () => trust({ chat, place, user }), user, visible: () => visible(chat) });
    await step('the stand-in had no problem', () => expect(!place.log().includes('FAIL'), 'It met something that it does not know.'));
    passed = true;
  } catch {
    console.log(place.log());
    if (chat) await picture(chat, name);
  }
  chat?.close();
  try {
    await step('close Visual Studio', () => script('close'));
    await step('no claude is left', () => place.ended());
    place.remove();
  } catch {
    passed = false;
  }
  return passed;
}

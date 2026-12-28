import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, openChat, script, sleep } from '../chat.mjs';
import { checkClaude, makePlace, pathWithStandIn } from './place.mjs';
import { makeRealPlace } from './real.mjs';
import { studio, until } from './studio.mjs';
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

function start(place, { again, studio, vsix }) {
  const starter = fileURLToPath(new URL('../start.ps1', import.meta.url));
  const more = [...(again ? [] : ['-FirstLayout']), ...(vsix ? ['-Vsix', vsix] : []), ...(studio ? ['-VisualStudio', studio] : []), ...(place.real ? ['-RealClaude'] : [])];
  return execFileSync('pwsh', ['-NoProfile', '-File', starter, '-Target', place.solution, '-Data', place.data, ...more], { encoding: 'utf8' }).trim();
}

async function newest() {
  for (let i = 0, count = 1; i < count; i++) {
    const chat = await connect(i);
    count = chat.count;
    if (await chat.run(`document.readyState==='complete'&&!!document.getElementById('place')&&!window.known&&(window.known=true)`)) return chat;
    chat.close();
  }
}

async function visible(chat) {
  if (process.env.HIDDEN_DESKTOP) return 'not checked, Windows does not draw a hidden desktop';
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
  await chat.run(`window.old=true;setTimeout(()=>location.reload(),50)`);
  await user.finds(`!window.old&&document.readyState==='complete'`, 'The page did not load again.');
}

async function picture(chat, name) {
  mkdirSync(pictures, { recursive: true });
  const { result } = await Promise.race([chat.send('Page.captureScreenshot', { format: 'png' }), sleep(5000).then(() => ({}))]);
  if (result?.data) writeFileSync(join(pictures, `${name}.png`), Buffer.from(result.data, 'base64'));
}

function placeFor({ files, trusted }, real) {
  if (real) return makeRealPlace({ files });
  process.env.PATH = pathWithStandIn(process.env.PATH);
  checkClaude(process.env.PATH);
  return makePlace({ files, trusted });
}

export async function pickHaiku(user) {
  await user.click('#model');
  await user.click('Haiku 5.5');
  await user.sees('Haiku 5.5');
}

export async function play(name, flow, options) {
  const place = placeFor(flow, options.real);
  let chat;
  const others = [];
  let passed = false;
  try {
    const open = async (how) => {
      await step('start Visual Studio', () => start(place, how));
      await step('open the solution', () => script('first-start', '-Title', place.title));
      await step('open the chat', openChat);
      return reach();
    };
    const reach = async () => {
      chat = await until(newest, 'The page of the chat did not come.');
      return createUser(chat, place.real);
    };
    const appears = async () => {
      others.push(await until(newest, 'No other chat opened.'));
      return createUser(others.at(-1));
    };
    const another = () => {
      studio.command('View.NewClaudeCodeChat');
      return appears();
    };
    const user = await open(options);
    if (place.real && name !== 'first-start') await step('pick a cheap model', () => pickHaiku(user));
    const restart = async (between) => {
      await place.note?.(chat);
      chat.close();
      await step('close Visual Studio', () => script('close'));
      between?.();
      return open({ again: true, studio: options.studio });
    };
    await flow.run({ another, appears, place, reach, restart, sessions: () => (place.real ? place.sessions(chat) : place.sessions()), step, studio, trust: () => trust({ chat, place, user }), user, visible: () => visible(chat) });
    await step('the stand-in had no problem', () => expect(!place.log().includes('FAIL'), 'It met something that it does not know.'));
    passed = true;
  } catch {
    console.log(place.log());
    if (chat && place.real) console.log(await chat.run(`document.getElementById('content').innerText.slice(-900)`).catch(() => ''));
    else if (chat) await picture(chat, name);
  }
  if (place.real && chat) await step('delete the test sessions', () => place.forget(chat)).catch(() => (passed = false));
  for (const open of [chat, ...others]) open?.close();
  try {
    await step('close Visual Studio', () => script('close'));
    await step('no claude is left', () => until(() => (place.ended(), true), '', 5));
  } catch {
    passed = false;
  }
  if (passed || place.real) place.remove();
  return passed;
}

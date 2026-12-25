import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { connect, forget, openChat, script, talk } from './chat.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const solution = join(root, 'live-check.slnx');

export const startStudio = (vsix) =>
  console.log(execFileSync('pwsh', ['-NoProfile', '-File', fileURLToPath(new URL('./start.ps1', import.meta.url)), '-Target', solution, ...(vsix ? ['-Vsix', vsix] : [])], { encoding: 'utf8' }).trim());

export async function check(name, files, work) {
  if (existsSync(solution)) throw new Error(`${solution} is already there.`);
  const place = join(root, 'tmp', name);
  let failed = 0;
  const ok = (what, value, detail = '') => {
    if (!value) failed++;
    console.log(value ? 'ok  ' : 'FAIL', what, value ? '' : JSON.stringify(detail).slice(0, 700));
  };
  rmSync(place, { recursive: true, force: true });
  mkdirSync(place, { recursive: true });
  const all = { 'Shop.csproj': '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n', ...files };
  for (const [file, text] of Object.entries(all)) writeFileSync(join(place, file), text);
  writeFileSync(solution, `<Solution><Project Path="tmp/${name}/Shop.csproj" /></Solution>\n`);
  const made = new Set();
  let chat;
  const open = async () => {
    await openChat();
    chat = await connect();
    ok('the chat is ready', await chat.until(`!document.getElementById('input').disabled`, 40));
    return chat;
  };
  try {
    startStudio(process.argv[2]);
    await open();
    const session = await talk(chat);
    await work({ chat, session, ok, open, place, made });
    session.made.forEach((id) => made.add(id));
  } catch (error) {
    failed++;
    console.log(error);
  } finally {
    const last = await chat?.run(`window.__live?.findLast((m)=>m.kind==='cli'&&m.event.session_id)?.event.session_id??''`).catch(() => '');
    if (last) made.add(last);
    if (chat && made.size) await forget(chat, [...made]).catch((error) => console.log(`test sessions not deleted: ${[...made].join(', ')} ${error.message}`));
    chat?.close();
    console.log(script('close'));
    rmSync(solution, { force: true });
    rmSync(place, { recursive: true, force: true });
  }
  process.exit(failed ? 1 : 0);
}

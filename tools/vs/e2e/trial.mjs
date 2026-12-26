import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, openChat, script, sleep } from '../chat.mjs';
import { checkClaude, makePlace, pathWithStandIn } from './place.mjs';

const [vsix, studio] = process.argv.slice(2);
const pictures = fileURLToPath(new URL('../../../tmp/trial/', import.meta.url));
mkdirSync(pictures, { recursive: true });
process.env.PATH = pathWithStandIn(process.env.PATH);
checkClaude(process.env.PATH);
const place = makePlace();

const step = async (name, work) => {
  const began = Date.now();
  const result = await work();
  console.log(`ok   ${name} ${((Date.now() - began) / 1000).toFixed(1)} s ${result ?? ''}`);
  return result;
};
const desktop = (name) => {
  const draw = `Add-Type -AssemblyName System.Windows.Forms,System.Drawing;$s=[Windows.Forms.Screen]::PrimaryScreen.Bounds;$b=New-Object Drawing.Bitmap $s.Width,$s.Height;$g=[Drawing.Graphics]::FromImage($b);$g.CopyFromScreen(0,0,0,0,$b.Size);$b.Save('${join(pictures, name)}.png')`;
  execFileSync('powershell.exe', ['-NoProfile', '-Command', draw]);
};
const expect = (value, what) => {
  if (!value) throw new Error(what);
};

let chat;
try {
  const starter = fileURLToPath(new URL('../start.ps1', import.meta.url));
  await step('install and start', () => execFileSync('pwsh', ['-NoProfile', '-File', starter, '-Target', place.solution, '-Vsix', vsix, '-VisualStudio', studio, '-Data', place.data], { encoding: 'utf8' }).trim());
  await step('answer the first questions', () => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('../first-start.ps1', import.meta.url)), '-Title', 'Shop'], { encoding: 'utf8' }).trim());
  if (process.env.CI) desktop('started');
  await step('open the chat', openChat);
  chat = await connect();
  await step('the page is ready', async () => expect(await chat.until(`document.readyState==='complete'&&!!document.getElementById('commands').firstChild`), 'The page did not start.'));
  if (process.env.CI) {
    console.log(await chat.run(`JSON.stringify({text:document.body.innerText.slice(0,300),width:innerWidth,height:innerHeight,shown:document.visibilityState})`));
    writeFileSync(join(pictures, 'page.png'), Buffer.from((await chat.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  }
  await step('the page is on the screen', async () => {
    await chat.run(`document.body.append(Object.assign(document.createElement('div'),{id:'paint',style:'position:fixed;inset:0;background:#ff00c8;z-index:9999'}))`);
    await sleep(1000);
    const seen = Number(script('seen', '-Color', '#ff00c8'));
    await chat.run(`document.getElementById('paint').remove()`);
    expect(seen > 5, `Only ${seen} % of the window shows the page.`);
    return `${seen} %`;
  });
  await step('a click opens the command menu', async () => {
    const [x, y] = await chat.run(`(()=>{const r=document.getElementById('commands').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
    for (const type of ['mousePressed', 'mouseReleased']) await chat.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    expect(await chat.until(`!!document.querySelector('.menu')`, 10), 'The menu did not open.');
  });
  await step('a key closes it', async () => {
    for (const type of ['rawKeyDown', 'keyUp']) await chat.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    expect(await chat.until(`!document.querySelector('.menu')`, 10), 'The menu did not close.');
  });
  await step('a chat without a login', async () => {
    expect(await chat.until(`!document.getElementById('input').disabled`, 30), 'The message box is not ready.');
    await chat.run(`document.getElementById('input').focus()`);
    await chat.send('Input.insertText', { text: 'Answer with the single word pear.' });
    for (const type of ['keyDown', 'keyUp']) await chat.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
    expect(await chat.until(`[...document.querySelectorAll('.answer')].some((row)=>row.textContent.trim()==='pear')`, 30), 'The answer did not come.');
    const saved = readdirSync(join(place.config, 'projects'), { recursive: true }).filter((name) => name.endsWith('.jsonl'));
    expect(saved.length === 1, `${saved.length} sessions were saved in the test folder.`);
    expect(place.log().includes('> result') && !place.log().includes('FAIL'), 'The stand-in did not finish the turn.');
  });
} catch (error) {
  process.exitCode = 1;
  console.log('FAIL', error.message, error.stdout ?? '');
  console.log(place.log());
} finally {
  chat?.close();
  if (process.env.CI) desktop('end');
  await step('close', () => script('close')).catch((error) => console.log('FAIL close', error.message));
  place.remove();
}

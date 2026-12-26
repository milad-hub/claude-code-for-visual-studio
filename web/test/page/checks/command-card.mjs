import { ok, sleep, start } from '../check.mjs';
const p = await start(700, 800);
const { js, log } = p;
await p.until(`document.querySelector('#recent .recent')`);
const cli = (event) => `(()=>{for(let run=0;run<9;run++)demoHost.emit({kind:'cli',run,event:${JSON.stringify(event)}})})()`;
const asks = (id, input) => cli({ type: 'control_request', request_id: id, request: { subtype: 'can_use_tool', tool_name: 'Bash', input } });
const card = () => js(`document.querySelector('#cards .card')?.innerText??''`);
const idle = async () => {
  await p.until(`!document.querySelector('#cards .card')&&document.getElementById('send').getAttribute('aria-label')!=='Stop'`);
  await sleep(1500);
};
const no = async () => {
  await js(`[...document.querySelectorAll('.choice')].find(e=>e.querySelector('span').textContent==='No').click()`);
  await idle();
};
await p.say('hello');
await p.until(`document.querySelector('#cards .card')`);
await no();

const rewind = `[...document.querySelectorAll('.bubble-rewind')].at(-1).click()`;
await js(`${rewind};${asks('s4', { command: 'npm test' })}`);
await sleep(200);
ok('the preview was asked for', (await log('rewindPreview')).length === 1, await js(`document.body.innerText.slice(-300)`));
ok('a normal command has no sandbox line', /npm test/.test(await card()) && !/sandbox/.test(await card()), await card());
await no();
await js(rewind);
ok('rewind works after a request came first', await p.until(`/Rewind to before/.test(document.querySelector('#cards .card')?.innerText??'')`, 2000));
await js(`[...document.querySelectorAll('.choice')].at(-1).click()`);

await js(asks('s2', { command: 'npm test', dangerouslyDisableSandbox: true }));
ok('a command outside the sandbox says so', /outside the sandbox/.test(await card()), await card());
await p.shot('sandbox');
await no();
await js(asks('s3', { command: 'echo \u202Etxt.exe\u001b[2K\tمی\u200cشود\ndone' }));
ok('hidden characters are shown', /echo ⟨U\+202E⟩txt\.exe⟨U\+001B⟩\[2K\tمی\u200cشود\ndone/.test(await js(`document.querySelector('#cards pre').textContent`)), await js(`JSON.stringify(document.querySelector('#cards pre').textContent)`));
await p.finish();

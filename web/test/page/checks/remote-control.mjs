import { ok, sleep, start } from '../check.mjs';
const p = await start(700, 800);
const { js, log, until } = p;
const press = (key, code, vk, extra = {}) => p.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, text: key.length === 1 ? key : undefined, ...extra });
const enter = () => press('Enter', 'Enter', 13, { text: '\r' });
const row = (name) => js(`(()=>{const x=[...document.querySelectorAll('.menu-row')].find(e=>e.innerText.startsWith('${name}'));return x&&x.className+'|'+(x.title||x.dataset.tip)+'|'+x.innerText+'|'+!!x.querySelector('.switch.on')})()`);
const dialog = () => js(`document.getElementById('dialog-place').hidden?'':document.getElementById('dialog-place').innerText`);
const dialogButton = (name) => js(`[...document.querySelectorAll('.dialog-buttons button')].find(b=>b.innerText==='${name}').click()`);
const bar = () => js(`(()=>{const b=document.getElementById('remote');return b.hidden?'hidden':b.dataset.shown+'|'+b.innerText})()`);
const menu = async () => { await js(`document.getElementById('commands').click()`); await sleep(150); };
const escape = async () => { await press('Escape', 'Escape', 27); await sleep(150); };

await sleep(400);
ok('a button beside the model', await bar() === '|Remote Control', await bar());
await p.click('#remote'); await sleep(150);
ok('it explains what is stored', /stored on Anthropic servers/.test(await dialog()), await dialog());
ok('Cancel has the focus', await js(`document.activeElement.innerText`) === 'Cancel');
ok('no terminal without messages', await js(`[...document.querySelectorAll('.dialog-buttons button')].find(b=>b.innerText.startsWith('Open in terminal')).disabled`));
await p.shot('ask');
await dialogButton('Cancel'); await sleep(150);
ok('cancel sends nothing', !(await log('remoteOn', 'remoteControl')).length && await bar() === '|Remote Control');

await p.click('#input'); await p.type('/rc'); await sleep(150); await enter(); await sleep(200);
ok('/rc opens it', /Turn on/.test(await dialog()));
await dialogButton('Turn on'); await sleep(100);
ok('says that it connects', /Connecting/.test(await dialog()) && /^starting/.test(await bar()), await bar());
ok('shows the link when connected', await until(`/claude\\.ai\\/code\\/session_demo/.test(document.getElementById('dialog-place').innerText)`), await dialog());
ok('the button is on', /^on/.test(await bar()), await bar());
await p.shot('on');
await dialogButton('Open in browser'); await sleep(100);
ok('opens only that link', (await p.last('openLink'))?.url === 'https://claude.ai/code/session_demo');
await escape();
await menu(); ok('the menu says On', /On/.test((await row('Remote Control')).split('|')[2]), await row('Remote Control')); await escape();

const far = 'aaaaaaaa-1111-4222-8333-444444444444';
await js(`demoHost.cli({type:'user',isReplay:true,uuid:'${far}',message:{role:'user',content:'Written on my phone'}})`); await sleep(200);
ok('a message from the phone is shown', /Written on my phone/.test(await js(`document.querySelector('[data-prompt="${far}"]')?.innerText ?? ''`)) && await js(`!document.getElementById('working').hidden`));
await js(`demoHost.cli({type:'assistant',message:{content:[{type:'text',text:'Read on the computer'}]}});demoHost.cli({type:'result',subtype:'success'})`); await sleep(300);
ok('and the answer below it', /Read on the computer/.test(await js(`document.querySelector('[data-prompt="${far}"]').innerText`)) && await js(`document.getElementById('working').hidden`));
await js(`demoHost.cli({type:'user',isReplay:true,uuid:'bbbbbbbb-1111-4222-8333-444444444444',message:{role:'user',content:'<local-command-stdout>done</local-command-stdout>'}})`); await sleep(100);
ok('output of a command is no message', await js(`document.querySelectorAll('.turn').length`) === 1 && await js(`document.getElementById('working').hidden`));
await p.say('hello'); await sleep(200); const mine = (await p.last('send')).id;
await js(`demoHost.cli({type:'user',isReplay:true,uuid:'${mine}',message:{role:'user',content:'hello'}})`); await sleep(100);
ok('an own message is not shown twice', await js(`document.querySelectorAll('.turn').length`) === 2, await js(`document.querySelectorAll('.turn').length`));
await js(`demoHost.cli({type:'system',subtype:'bridge_state',state:'reconnecting'})`); await sleep(100);
ok('a lost connection is seen', /^starting/.test(await bar()), await bar());
await js(`demoHost.cli({type:'system',subtype:'bridge_state',state:'connected'})`); await sleep(100);
ok('and its return', /^on/.test(await bar()), await bar());
await js(`demoHost.cli({type:'system',subtype:'bridge_state',state:'failed',detail:'The session was closed elsewhere.'})`); await sleep(100);
ok('an end is told', await bar() === '|Remote Control' && /closed elsewhere/.test(await js(`document.getElementById('notice').innerText`)), await bar());
ok('no page errors so far', !(await js('__errors.join()')));

await p.click('#remote'); await sleep(150); await dialogButton('Turn on'); await until(`document.getElementById('remote').dataset.shown==='on'`);
await dialogButton('Turn off'); await until(`document.getElementById('remote').dataset.shown===''`);
ok('Turn off', await bar() === '|Remote Control' && !!(await p.last('remoteOff')), await bar());
await escape();
await p.click('#remote'); await sleep(150); await dialogButton('Turn on'); await until(`document.getElementById('remote').dataset.shown==='on'`); await escape();
await js(`demoHost.log.length=0`); await js(`document.getElementById('new').click()`); await sleep(300);
await js(`[...document.querySelectorAll('#notice button')].find(b=>b.innerText==='Stop and leave')?.click()`); await sleep(300);
ok('a new session is not connected', await bar() === '|Remote Control' && !(await log('remoteOn')).length, await bar());

await p.click('.recent'); await sleep(500);
await p.click('#remote'); await sleep(200); await dialogButton('Open in terminal instead'); await sleep(200);
const sent = await log('remoteControl');
ok('the terminal gets the session once', sent.length === 1 && /^[0-9a-f-]{36}$/.test(sent[0].id) && sent[0].mode, JSON.stringify(sent));
await p.shot('away');
ok('typing blocked, button gone', await js(`document.getElementById('input').disabled && document.getElementById('send').disabled`) && await bar() === 'hidden');
await menu(); ok('off while away', /off.*\|This session is already open/.test(await row('Remote Control')), await row('Remote Control')); await escape();
await js(`demoHost.log.length=0`); await js(`document.querySelector('#away button').click()`); await sleep(500);
const back = await log('start', 'history');
ok('continue here resumes the same session', back.length === 2 && back.every((x) => (x.resume ?? x.id) === sent[0].id), JSON.stringify(back));

const always = 'Enable Remote Control for all sessions';
await menu(); await js(`[...document.querySelectorAll('.menu-row')].find(e=>e.innerText.startsWith('${always}')).click()`); await sleep(200);
ok('all sessions: asked first', /Every Claude Code session/.test(await dialog()) && !(await log('setRemoteAlways')).length, await dialog());
await p.shot('always');
await dialogButton('Turn on for all sessions'); await until(`document.getElementById('remote').dataset.shown==='on'`);
ok('saved, and this session is connected', (await p.last('setRemoteAlways'))?.on === true && /^on/.test(await bar()), await bar());
await menu(); ok('the switch is on', /true$/.test(await row(always)), await row(always));
await js(`[...document.querySelectorAll('.menu-row')].find(e=>e.innerText.startsWith('${always}')).click()`); await sleep(150);
ok('and off again without a question', (await p.last('setRemoteAlways')).on === false && /false$/.test(await row(always)), await row(always)); await escape();

await p.visit('?always#always-remote');
ok('connects by itself when it is on for all', await until(`document.getElementById('remote').dataset.shown==='on'`) && (await log('remoteOn')).length === 1, await bar());
await p.visit('?fails#fails');
await p.click('#remote'); await sleep(150); await dialogButton('Turn on'); await sleep(250);
ok('a failure gives its reason', /Session creation failed/.test(await js(`document.getElementById('notice').innerText`)) && await bar() === '|Remote Control', await bar());
await escape();

await p.visit('?stays#stays');
await p.click('#remote'); await sleep(150); await dialogButton('Turn on'); await until(`document.getElementById('remote').dataset.shown==='on'`); await dialogButton('Turn off'); await sleep(150);
ok('a failed Turn off is told and stays on', /still on/.test(await js(`document.getElementById('notice').innerText`)) && /^on/.test(await bar()) && /session_demo/.test(await dialog()), await bar());

await p.visit('?slow#slow');
const answer = (id, response) => js(`demoHost.cli({type:'control_response',response:{subtype:'success',request_id:'${id}',response:${JSON.stringify(response)}}})`);
await p.click('#remote'); await sleep(150); await dialogButton('Turn on'); await dialogButton('Turn off'); await sleep(100);
await answer('remoteOn-1', { session_url: 'https://claude.ai/code/session_late' }); await sleep(100);
ok('a late connection does not hide that it is still being turned off', /^stopping/.test(await bar()), await bar());
await js(`demoHost.log.length=0`); await js(`demoHost.cli({type:'control_response',response:{subtype:'success',request_id:'initialize-1',response:{models:[],commands:[]}}})`); await sleep(100);
ok('a restart while turning off does not connect again', !(await log('remoteOn')).length && await bar() === '|Remote Control', await bar());

await p.visit('?no-remote#no-remote');
ok('not allowed: a lock', /^locked/.test(await bar()), await bar());
await p.click('#remote'); await sleep(150);
ok('and a reason', /not available for this account/.test(await js(`document.getElementById('notice').innerText`)) && !(await dialog()) && !(await log('remoteOn')).length);
await menu();
for (const name of ['Remote Control', always]) ok(`${name}: off with a reason`, /off.*\|Remote Control is not available for this account/.test(await row(name)), await row(name));
await p.shot('locked');
await p.finish();

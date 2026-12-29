import { ok, sleep, start } from '../check.mjs';

const p = await start(620, 700, false);
const { js, until, log, last } = p;
const session = 's1';
await until(`!document.getElementById('input').disabled`);
await p.say('steps');
await until(`document.querySelectorAll('.step.tool').length>=3`);

const input = (command, more = {}) => ({ command, description: 'Remove the build output', ...more });
const suggestions = [{ type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [{ toolName: 'Bash', ruleContent: 'rm:*' }] }];
const ask = async (id, command, { tool = 'Bash', agent, ...more } = {}) => {
  const request = { subtype: 'can_use_tool', tool_name: tool, tool_use_id: `t-${id}`, input: input(command, more), permission_suggestions: suggestions, ...(agent ? { agent_id: agent } : {}) };
  await js(`demoHost.cli(${JSON.stringify({ type: 'control_request', request_id: id, session_id: session, request })})`);
  await sleep(500);
};
const card = () => js(`!!document.querySelector('.card .choice')`);
const labels = () => js(`[...document.querySelectorAll('.card .choice > span:not(.esc)')].map((el)=>el.innerText).join('|')`);
const off = () => js(`[...document.querySelectorAll('.card .choice')].map((el)=>Number(el.disabled)).join('')`);
const edit = () => js(`document.querySelector('.edit-command').click()`);
const value = () => js(`document.querySelector('.command-box textarea')?.value`);
const key = async (name, code, modifiers = 0) => {
  await p.key(name, name, code, modifiers, name === 'Enter' ? '\r' : undefined);
  await sleep(120);
};
const answered = async (id) => (await log('answer')).find((x) => x.id === id);

await ask('own-1', 'rm -rf bin obj');
ok('the card offers Edit', (await js(`document.querySelector('.edit-command').innerText`)) === 'Edit');
await p.shot('card');
await edit();
ok('the command can be typed', (await value()) === 'rm -rf bin obj' && (await js(`document.activeElement.matches('.command-box textarea')`)));
ok('nothing changes before you type', (await labels()).startsWith('Yes|') && (await off()) === '000', await labels());
await key('End', 35);
await p.type(' 1');
ok('digits are typed, not chosen', (await value()) === 'rm -rf bin obj 1' && !(await answered('own-1')));
ok('Yes says what it does', (await labels()).startsWith('Tell Claude to run this instead|Yes, allow'), await labels());
ok('always allow is off', (await off()) === '010', await off());
await key('Enter', 13, 8);
await p.type('ls');
ok('Shift+Enter starts a line', (await value()) === 'rm -rf bin obj 1\nls', await value());
await p.shot('edited');
await key('Escape', 27);
ok('Escape only leaves the text', (await card()) && !(await answered('own-1')) && (await value()) === undefined && (await labels()).startsWith('Yes|') && (await off()) === '000', await labels());
await edit();
await js(`(()=>{const box=document.querySelector('.command-box textarea');box.value=' ';box.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await key('Enter', 13);
ok('an empty command cannot be sent', (await off()) === '110' && !(await answered('own-1')), await off());
await js(`document.querySelector('.command-box textarea').select()`);
await p.type('rm -rf bin');
await key('Enter', 13);
const said = await answered('own-1');
ok('it goes back as a no with the new command', said && !said.allow && !said.always && /^The user doesn't want to[\s\S]+the user said:\nI changed this command\.[\s\S]+\n\nrm -rf bin$/.test(said.message), said?.message);

await ask('own-2', 'rm -rf bin');
ok('the same command needs no second yes', (await answered('own-2'))?.allow === true && !(await card()));
await ask('own-3', 'rm -rf bin');
ok('but only once', !(await answered('own-3')) && (await card()));

const change = async (id) => {
  await edit();
  await key('End', 35);
  await p.type(' -v');
  await key('Enter', 13);
  return answered(id);
};
await change('own-3');
await ask('own-4', 'rm -rf bin -v', { dangerouslyDisableSandbox: true });
ok('not outside the sandbox', !(await answered('own-4')) && (await card()));
await change('own-4');
await ask('own-5', 'rm -rf bin -v -v', { agent: 'other' });
ok('not for a subagent', !(await answered('own-5')) && (await card()));
await change('own-5');
await ask('own-6', 'rm -rf bin -v -v -v && ls', { agent: 'other' });
ok('not for another command', !(await answered('own-6')) && (await card()));
await change('own-6');
await js(`demoHost.cli({type:'result',subtype:'success',session_id:'s1'})`);
await sleep(100);
await ask('own-7', 'rm -rf bin -v -v -v && ls -v', { agent: 'other' });
ok('not in a later reply', !(await answered('own-7')) && (await card()));
await change('own-7');
await js(`document.getElementById('new').click()`);
await sleep(300);
await ask('own-8', 'rm -rf bin -v -v -v && ls -v -v', { agent: 'other' });
ok('not in another session', !(await answered('own-8')) && (await card()));

await js(`document.querySelector('.card-reply').focus()`);
await p.type('Use dotnet clean');
await key('Enter', 13);
ok('Claude is told that the words are yours', /the user said:\nUse dotnet clean$/.test((await last('answer')).message), (await last('answer')).message);
await js(`demoHost.cli({type:'assistant',message:{id:'m9',content:[{type:'tool_use',id:'t9',name:'Bash',input:{command:'x'}}]}})`);
await js(`demoHost.cli(${JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't9', is_error: true, content: (await last('answer')).message }] } })})`);
await sleep(200);
const step = `[...document.querySelectorAll('.step.tool')].at(-1)`;
ok('the step shows only your words', await js(`${step}.classList.contains('stopped')&&(${step}.querySelector('button').click(),true)`) && (await until(`/You said: Use dotnet clean/.test(${step}.innerText)&&!/tool use was rejected/.test(${step}.innerText)`)), await js(`${step}.innerText`));
await p.finish();

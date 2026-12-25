import { open, sleep } from './browser.mjs';
const r = []; const ok = (n, v, x = '') => { r.push(!!v); console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const p = await open(700, 760, true, '#own'); const js = (s) => p.run(s); await sleep(300);
const cli = (event) => js(`demoHost.emit({kind:'cli',run:demoHost.log.filter(x=>x.kind==='start').length,event:${JSON.stringify(event)}})`);
const until = async (f, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await f()) return true; await sleep(100); } return false; };
const ask = async (id, tool_name, mcp_server, input = {}) => {
  await cli({ type: 'control_request', request_id: id, request: { subtype: 'can_use_tool', tool_name, mcp_server, input, permission_suggestions: [{ type: 'addRules', rules: [{ toolName: tool_name }], behavior: 'allow', destination: 'localSettings' }] } });
  await until(() => js(`!!document.querySelector('.card')`));
  if (id === 'v1') {
    await sleep(400);
    await p.shot('s36-build');
    ok('the lasting yes is readable', /Yes, allow building for this project/.test(await js(`document.querySelector('.card').innerText`)));
  }
  const title = await js(`document.querySelector('.card-title').innerText.replace(/\\s+/g,' ').trim()`);
  await js(`[...document.querySelectorAll('.card button')].find(b=>/Yes/.test(b.innerText)).click()`); await until(() => js(`!document.querySelector('.card')`));
  return title;
};
const own = await ask('v1', 'mcp__visual-studio__build', { name: 'visual-studio', source: 'sdk' }); ok('the build question names the solution', own === 'Build Shop in Visual Studio?', own);
const one = await ask('v4', 'mcp__visual-studio__build', { name: 'visual-studio', source: 'sdk' }, { project: 'Tax', rebuild: true }); ok('or the project', one === 'Rebuild Tax in Visual Studio?', one);
const other = await ask('v2', 'mcp__visual-studio__build', { name: 'visual-studio', source: 'project' }); ok('another server with the same name does not look like ours', /Allow Visual-studio MCP build/.test(other), other);
await cli({ type: 'assistant', uuid: 'v3', message: { id: 'v3', content: [{ type: 'tool_use', id: 'e1', name: 'mcp__visual-studio__get_errors', input: {} }] } });
await cli({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'e1', content: [{ type: 'text', text: '1 error\nOrder.cs(12,5): error CS0103' }] }] } });
ok('the step has a readable name', await until(async () => /Visual Studio · Read the Error List/.test(await js(`document.getElementById('content').innerText.replace(/\\s+/g,' ')`))), await js(`document.getElementById('content').innerText.slice(0,500)`));
await p.shot('s36-tools');
await js(`(()=>{const i=document.querySelector('#input');i.value='/mcp';i.dispatchEvent(new Event('input'));document.getElementById('send').click()})()`); await until(() => js(`/visual-studio/.test(document.querySelector('.dialog')?.innerText??'')`));
await js(`document.querySelector('[data-key="mcp:visual-studio"]').click()`); await sleep(200); const group = await js(`document.querySelector('[data-key="mcp:visual-studio"]').closest('.dialog-group').innerText`);
ok('our server is shown as part of the extension, without buttons that would fail', /part of the extension/.test(group) && !/Reconnect|Disable|Remove/.test(group) && /This extension \(1\)/i.test(await js(`document.querySelector('.dialog').innerText`)), group); await p.shot('s36-mcp');
console.log(`${r.filter(Boolean).length}/${r.length} errors ${await js('__errors.length')} ${await js('__errors.join()')}`); process.exit(r.every(Boolean) ? 0 : 1);

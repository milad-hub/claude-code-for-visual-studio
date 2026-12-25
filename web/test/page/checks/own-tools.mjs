import { ok, sleep, start } from '../check.mjs';
const p = await start(700, 760, true, '#own'); const { js, until } = p; await sleep(300);
const cli = (event) => js(`demoHost.emit({kind:'cli',run:demoHost.log.filter(x=>x.kind==='start').length,event:${JSON.stringify(event)}})`);
const ask = async (id, tool_name, mcp_server, input = {}) => {
  await cli({ type: 'control_request', request_id: id, request: { subtype: 'can_use_tool', tool_name, mcp_server, input, permission_suggestions: [{ type: 'addRules', rules: [{ toolName: tool_name }], behavior: 'allow', destination: 'localSettings' }] } });
  await until(() => js(`!!document.querySelector('.card')`));
  if (id === 'v1') {
    await sleep(400);
    await p.shot('build');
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
await cli({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'e1', content: [{ type: 'text', text: 'Error List: 1 error, 2 warnings, 0 messages.\nRows come from the last build.\nsrc\\__Order__.cs(12,5): error CS0103: No such name [Shop]\nOrder.cs(3,1): warning CS0168: Never used [Shop]' }] }] } });
ok('the step has a readable name', await until(async () => /Visual Studio · Read the Error List/.test(await js(`document.getElementById('content').innerText.replace(/\\s+/g,' ')`))), await js(`document.getElementById('content').innerText.slice(0,500)`));
const marks = await js(`[...document.querySelectorAll('.step.tool .problem')].map(e=>e.className+'='+e.textContent).join('|')`);
ok('the step counts errors and warnings, and marks them in the rows', marks === 'problem error=1 error|problem warning=2 warnings|problem error=error CS0103|problem warning=warning CS0168', marks);
ok('a path in a row is shown as it is', await js(`document.getElementById('content').innerText.includes('src\\\\__Order__.cs(12,5)')`));
await cli({ type: 'assistant', uuid: 'v5', message: { id: 'v5', content: [{ type: 'tool_use', id: 'e2', name: 'mcp__visual-studio__build', input: {} }] } });
await cli({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'e2', content: [{ type: 'text', text: 'The build succeeded after 2 s: 1 of 1 projects without errors.\nError List: 0 errors, 0 warnings, 0 messages.' }] }] } });
ok('a clean build says so', await until(`[...document.querySelectorAll('.step.tool')].at(-1).querySelector('.count').innerText.trim()==='No errors'`));
await p.shot('tools');
await js(`(()=>{const i=document.querySelector('#input');i.value='/mcp';i.dispatchEvent(new Event('input'));document.getElementById('send').click()})()`); await until(() => js(`/visual-studio/.test(document.querySelector('.dialog')?.innerText??'')`));
await js(`document.querySelector('[data-key="mcp:visual-studio"]').click()`); await sleep(200); const group = await js(`document.querySelector('[data-key="mcp:visual-studio"]').closest('.dialog-group').innerText`);
ok('our server is shown as part of the extension, without buttons that would fail', /part of the extension/.test(group) && !/Reconnect|Disable|Remove/.test(group) && /This extension \(1\)/i.test(await js(`document.querySelector('.dialog').innerText`)), group); await p.shot('mcp');
await p.finish();

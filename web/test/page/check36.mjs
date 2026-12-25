import { open, sleep } from './browser.mjs';
const r = []; const ok = (n, v, x = '') => { r.push(!!v); console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const p = await open(700, 760); const js = (s) => p.run(s); await sleep(300);
const cli = (event) => js(`demoHost.emit({kind:'cli',run:demoHost.log.filter(x=>x.kind==='start').length,event:${JSON.stringify(event)}})`);
const until = async (f, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await f()) return true; await sleep(100); } return false; };
const ask = async (id, tool_name, mcp_server) => {
  await cli({ type: 'control_request', request_id: id, request: { subtype: 'can_use_tool', tool_name, mcp_server, input: {} } });
  await until(() => js(`!!document.querySelector('.card')`));
  const title = await js(`document.querySelector('.card-title').innerText.replace(/\\s+/g,' ').trim()`);
  await js(`[...document.querySelectorAll('.card button')].find(b=>/Yes/.test(b.innerText)).click()`); await until(() => js(`!document.querySelector('.card')`));
  return title;
};
const own = await ask('v1', 'mcp__visual-studio__build', { name: 'visual-studio', source: 'sdk' }); ok('our own tool has a readable name in the question', /Allow Visual Studio Build\b/.test(own), own);
const other = await ask('v2', 'mcp__visual-studio__build', { name: 'visual-studio', source: 'project' }); ok('another server with the same name does not look like ours', /Allow Visual-studio MCP build/.test(other), other);
await cli({ type: 'assistant', uuid: 'v3', message: { id: 'v3', content: [{ type: 'tool_use', id: 'e1', name: 'mcp__visual-studio__get_errors', input: {} }] } });
await cli({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'e1', content: [{ type: 'text', text: '1 error\nOrder.cs(12,5): error CS0103' }] }] } });
ok('the step has a readable name', await until(async () => /Visual Studio · Read the Error List/.test(await js(`document.getElementById('content').innerText.replace(/\\s+/g,' ')`))), await js(`document.getElementById('content').innerText.slice(0,500)`));
await p.shot('s36-tools');
console.log(`${r.filter(Boolean).length}/${r.length} errors ${await js('__errors.length')} ${await js('__errors.join()')}`); process.exit(r.every(Boolean) ? 0 : 1);

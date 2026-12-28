import { ok, sleep, start } from '../check.mjs';

const { js, say, until, shot, send, finish } = await start(700, 900);
const loaded = () => js(`performance.getEntriesByType('resource').some((entry)=>entry.name.endsWith('diagrams.js'))`);
await say('refuse');
await sleep(300);
await js(`window.__blocked=[];document.addEventListener('securitypolicyviolation',(event)=>__blocked.push(event.violatedDirective));
window.__cli=(event)=>demoHost.emit({kind:'cli',run:demoHost.log.filter((entry)=>entry.kind==='start').length,event});
window.__say=(id,text)=>__cli({type:'assistant',uuid:id,message:{id,content:[{type:'text',text}]}});
window.__result=(id,name,input,content)=>{__cli({type:'assistant',message:{content:[{type:'tool_use',id,name,input}]}});__cli({type:'user',message:{content:[{type:'tool_result',tool_use_id:id,content}]}})};
window.__frame=()=>[...document.querySelectorAll('.code-frame')].at(-1);0`);

await js(`__say('d0','\`\`\`csharp\\nvar total = 1;\\n\`\`\`')`);
await sleep(500);
ok('the library is not loaded without a diagram', !(await loaded()));

const flow = 'flowchart TD\n  A[Open the solution] --> B{Trusted?}\n  B -->|yes| C[Start claude]\n  B -->|no| D[Ask first]\n  C --> E[(Session)]';
const fence = (code) => `\`\`\`mermaid\n${code}\n\`\`\`\n`;
await js(`__say('d1',${JSON.stringify(`This is the order:\n\n${fence(flow)}`)})`);
ok('a diagram is drawn', await until(`__frame().classList.contains('drawn')&&__frame().querySelector('.diagram img').naturalWidth>0`));
ok('it fits the chat', await js(`(()=>{const image=__frame().querySelector('img').getBoundingClientRect(),frame=__frame().getBoundingClientRect();return image.width>100&&image.height>100&&image.right<=frame.right&&image.left>=frame.left})()`));
const atEnd = `(()=>{const at=document.getElementById('scroller');return at.scrollHeight-at.scrollTop-at.clientHeight<60})()`;
ok('the page follows the drawing', await until(atEnd, 1500));
ok('the code is hidden', await js(`!__frame().querySelector('pre').checkVisibility()`));
ok('the button has a name', (await js(`__frame().querySelector('.show-code').ariaLabel`)) === 'Show code');
await shot('drawn');
await js(`__frame().querySelector('.show-code').click()`);
ok('the code comes back', await js(`__frame().querySelector('pre').checkVisibility()&&!__frame().querySelector('.diagram').checkVisibility()&&__frame().querySelector('pre').innerText.trim()===${JSON.stringify(flow)}`));
await js(`__frame().querySelector('.show-code').click();__frame().querySelector('.thumbnail').click()`);
await sleep(250);
ok('a click makes it big', await js(`document.querySelector('.dialog h2').innerText==='Diagram'&&document.querySelector('.big-picture img').getBoundingClientRect().width>200`));
await shot('big');
await js(`document.querySelector('.dialog-close').click()`);

const others = {
  sequence: 'sequenceDiagram\n  Panel->>claude: message\n  claude-->>Panel: text',
  classes: 'classDiagram\n  class Chat{\n    +Handle(json)\n  }\n  Chat --> Process',
  states: 'stateDiagram-v2\n  [*] --> Idle\n  Idle --> Busy: send',
  entities: 'erDiagram\n  ORDER ||--o{ LINE : has',
  gantt: 'gantt\n  title Plan\n  dateFormat YYYY-MM-DD\n  Build :a, 2026-01-01, 5d',
  pie: 'pie title Files\n  "C#" : 60\n  "TS" : 40',
  git: 'gitGraph\n  commit\n  branch feat\n  commit',
  mindmap: 'mindmap\n  root((Chat))\n    Page\n    Core',
};
for (const [name, code] of Object.entries(others)) {
  await js(`document.getElementById('scroller').scrollTop=1e6`);
  await sleep(60);
  await js(`__say(${JSON.stringify(name)},${JSON.stringify(fence(code))})`);
  ok(`${name} is drawn`, await until(`__frame().querySelector('.diagram img')?.naturalWidth>0`, 4000));
}

await js(`__say('d2',${JSON.stringify(fence('flowchart TD\n  A[[[ --> '))})`);
await sleep(700);
ok('a mistake stays code', await js(`!__frame().classList.contains('drawn')&&__frame().querySelector('pre').checkVisibility()&&!__frame().querySelector('.show-code')`));
await js(`__say('d3',${JSON.stringify(fence('flowchart TD\n  A["<img src=x onerror=alert(1)><script>alert(2)</script>"] --> B\n  click A "javascript:alert(3)"'))})`);
await sleep(700);
ok('a label cannot bring scripts into the page', await js(`!document.querySelector('#content script, #content img[src="x"], #content a[href^="javascript"]')`));

const light = `demoHost.emit({kind:'theme',background:'#ffffff',text:'#1e1e1e',link:'#0066bf',highlight:'#cccedb',button:'#eeeef2',dark:false})`;
await js(`__say('d4',${JSON.stringify(fence(flow))})`);
ok('the same diagram is there at once', await js(`__frame().classList.contains('drawn')`));
await js(light);
await js(`document.getElementById('scroller').scrollTop=1e6`);
await sleep(300);
await shot('light');

const dot = await js(`(()=>{const paper=document.createElement('canvas');paper.width=640;paper.height=360;const pen=paper.getContext('2d');pen.fillStyle='#d97757';pen.fillRect(0,0,640,360);pen.fillStyle='#fff';pen.fillRect(40,40,300,60);return paper.toDataURL('image/png').split(',')[1]})()`);
const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: dot } };
const steps = `[...document.querySelectorAll('.step.tool')].at(-1)`;
await js(`__result('p1','Read',{file_path:'C:/Work/Shop/logo.png'},${JSON.stringify([image])})`);
await sleep(200);
ok('a picture that was read is shown small', await js(`(()=>{const at=${steps}.querySelector('.pictures img').getBoundingClientRect();return at.width>50&&at.width<=240&&at.height<=160})()`));
ok('no count of lines for a picture', !/line/.test(await js(`${steps}.querySelector('.count').innerText`)));
await js(`__result('p2','mcp__browser__take_screenshot',{},${JSON.stringify([{ type: 'text', text: 'Took a screenshot' }, image])})`);
await sleep(200);
ok('the page follows a picture', await until(atEnd, 1500));
ok('a picture of a server is below its text', await js(`/Took a screenshot/.test(${steps}.innerText)&&!/\\[image\\]/.test(${steps}.innerText)&&!!${steps}.querySelector('.pictures img')`));
await js(`document.getElementById('scroller').scrollTop=1e6`);
await sleep(150);
await shot('pictures');
await js(`${steps}.querySelector('.thumbnail').click()`);
await sleep(200);
ok('a click makes it big', await js(`document.querySelector('.big-picture img').getBoundingClientRect().width>400`));
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
await sleep(100);
ok('Escape closes it', !(await js(`!!document.querySelector('.big-picture')`)));
await js(`__result('p3','mcp__browser__take_screenshot',{},${JSON.stringify([{ type: 'image', source: { type: 'url', url: 'https://example.com/a.png' } }])})`);
await sleep(150);
ok('nothing is loaded from the internet', await js(`!${steps}.querySelector('img')&&/\\[image\\]/.test(${steps}.innerText)`));
ok('the page rules refused nothing', !(await js('__blocked.join()')), await js('__blocked.join()'));
await finish();

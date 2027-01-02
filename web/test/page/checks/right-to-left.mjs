import { ok, sleep, start } from '../check.mjs';

const p = await start(620, 860, false);
const { js, until } = p;
await until(`!document.getElementById('input').disabled`);
const dir = (place) => js(`[...document.querySelectorAll(${JSON.stringify(place)})].map((el)=>el.dir||'-').join()`);
const empty = async () => {
  await js(`(()=>{const el=document.getElementById('input');el.value='';el.dispatchEvent(new Event('input'))})()`);
  await p.click('#input');
};
const card = async (id, tool, input) => {
  const request = { subtype: 'can_use_tool', tool_name: tool, tool_use_id: `t-${id}`, input };
  await js(`demoHost.cli(${JSON.stringify({ type: 'control_request', request_id: id, session_id: 's1', request })})`);
  await sleep(500);
};

await p.click('#input');
await p.type('Fix the total');
ok('English text gets no direction', (await dir('#input, #tint, #suggestion')) === '-,-,-');
await empty();
await p.type('OrderTotal.cs را درست کن');
ok('the message box turns', (await dir('#input')) === 'rtl');
await empty();
ok('an empty box turns back', (await dir('#input')) === '-');
await p.type('/btw این پرسش کوتاه است');
await sleep(100);
const sides = await js(`(()=>{const t=document.getElementById('tint').getBoundingClientRect(),i=document.getElementById('input').getBoundingClientRect();return [i.right-t.right,t.left-i.left].map(Math.round)})()`);
ok('a coloured command is on the right', sides[0] < 14 && sides[1] > 200, String(sides));
await p.shot('box');
await empty();

await p.say('steps فایل OrderTotal.cs را درست کن و بعد تست بنویس');
ok('a message turns', (await dir('.bubble-text')) === 'rtl');
await until(`document.querySelectorAll('.step.tool').length>=3`);
const text = [
  '# چه چیزی تغییر کرد',
  '`OrderTotal.cs` مالیات را فقط یک بار اضافه می‌کند.',
  'This paragraph is English.',
  '- تست تازه در [OrderTotal.cs](src/OrderTotal.cs)\n- بدون `static` کار می‌کند',
  '> یادداشت',
  '| سفارش | قیمت |\n|---|---|\n| ساده | 120 |',
  '```csharp\nvar total = 1; // سلام\n```',
  'عبارت <b dir="ltr">پررنگ</b>',
].join('\n\n');
await js(`demoHost.cli(${JSON.stringify({ type: 'assistant', message: { id: 'rtl', content: [{ type: 'text', text }] } })})`);
await until(`document.querySelector('.answer .code-frame')`);
await js(`window.__all=[...document.querySelectorAll('.answer')].at(-1);__all.classList.add('this-one');0`);
ok('every part has its own direction', (await dir('.this-one > *')) === 'rtl,rtl,-,rtl,rtl,rtl,-,rtl', await dir('.this-one > *'));
ok('a heading is on the right', await js(`getComputedStyle(document.querySelector('.this-one h1')).textAlign!=='left'`));
ok('code stays left to right', await js(`[...document.querySelectorAll('.this-one :is(code,pre)')].every((el)=>getComputedStyle(el).direction==='ltr')`));
ok('a reply cannot set a direction itself', (await dir('.this-one b')) === '-');
ok('the list has its points on the right', await js(`getComputedStyle(document.querySelector('.this-one ul')).paddingRight==='23.4px'`));
await js(`__all.scrollIntoView({block:'end'})`);
await p.shot('reply');

const options = [{ label: 'پایگاه داده', description: 'برای سفارش‌های زیاد' }, { label: 'فایل', description: 'ساده‌تر است' }];
await card('q-rtl', 'AskUserQuestion', { questions: [{ header: 'ذخیره', question: 'سفارش‌ها کجا ذخیره شوند؟', options }] });
ok('a question turns', (await dir('.question')) === 'rtl');
await p.shot('question');
await p.key('Escape', 'Escape', 27);
await until(`document.getElementById('send').ariaLabel!=='Stop'`);
await p.say('steps');
await until(`document.getElementById('send').ariaLabel==='Stop'&&document.querySelectorAll('.step.tool').length>=6`);
await card('p-rtl', 'ExitPlanMode', { plan: '# برنامه\n\n1. مالیات را یک بار اضافه کن\n2. تست `OrderTests` را بنویس' });
ok('a plan turns', (await dir('.plan-text > div > :not(button), .plan-text > ol')) === 'rtl,rtl', await dir('.plan-text > div > :not(button), .plan-text > ol'));
await js(`document.querySelectorAll('.plan-text .comment-line').forEach((el)=>el.style.opacity=1)`);
ok('the comment buttons are inside the card', await js(`[...document.querySelectorAll('.plan-text .comment-line')].every((el)=>el.getBoundingClientRect().left>=document.querySelector('.card').getBoundingClientRect().left)`));
await p.shot('plan');
await p.finish();

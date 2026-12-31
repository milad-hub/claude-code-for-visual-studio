import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '../flow.mjs';

const own = join(process.env.LOCALAPPDATA, 'ClaudeCodeForVisualStudio', 'own-advisersAgentSession.json');
const adviser = `let question = '';
process.stdin.on('data', (part) => (question += part)).on('end', () => {
  if (question.includes('find the cause') || question.includes('possible causes')) return setInterval(() => {}, 1000);
  if (question.includes('This is about: UI design. Look above all at: Contrast')) return console.log('The contrast is fine');
  if (question.includes('Give a recommendation')) {
    console.error('WARNING: old version\\nError: You have hit your usage limit.');
    return process.exit(1);
  }
  console.log(question.includes('Is price * 2 the right total?') && question.includes('You cannot read files') ? 'The total is right' : 'I did not get the question');
});
`;

const dot = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export const files = { 'adviser.cjs': adviser, 'Order.cs': 'public static class Order { }\n' };

export async function run({ another, place, step, user }) {
  const placeBox = '.own-adviser > .own-field:nth-child(3) input';
  const opinion = 'The other AI says: The total is right';
  const settings = (chat = user) => chat.commands('Consult settings');
  rmSync(own, { force: true });
  await step('switch it on', async () => {
    await settings();
    await user.click('Consult another AI');
    await user.sees('Found on this computer');
    await user.sees('Per action');
  });
  await step('add an own AI, first with a wrong command', async () => {
    await user.click('Add your own AI');
    await user.types('My adviser', '.own-adviser > .own-field:nth-child(1) input');
    await user.click('Command');
    await user.types('no-such-program', placeBox);
    await user.click('Test');
    await user.sees('The command was not found on this computer.');
    await user.clears(placeBox);
    await user.types(`node "${place.path('adviser.cjs')}"`, placeBox);
    await user.click('Test');
    await user.finds(`document.querySelector('.own-said')?.innerText==='Found.'`, 'The command was not found.');
    await user.click('Save');
  });
  await step('choose it', async () => {
    await user.click('AI');
    await user.click('My adviser');
    await user.finds(`[...document.querySelectorAll('.menu-consult .menu-next')].some((el)=>el.innerText.trim()==='My adviser')`, 'It is not chosen.');
    await user.presses('Escape');
  });
  await step('ask it', async () => {
    await user.asks('/consult Is the total right?');
    await user.hears(opinion);
    await user.finds(`/Answered in/.test(document.querySelector('.consult-time').innerText)&&document.querySelector('.consult-answer').innerText.trim()==='The total is right'`, 'The window does not have the answer.');
    await user.waits();
    await user.click('Close');
  });
  await step('stop only the other AI', async () => {
    await user.asks('/consult cause');
    await user.finds(`!!document.querySelector('.consult-now')&&/Reads the question/.test(document.querySelector('.consult-now').innerText)`, 'The other AI does not start.');
    await user.click('.consult-stop');
    await user.sees('You stopped it. Claude goes on without this opinion.');
    await user.finds(`/The user stopped the other AI/.test([...document.querySelectorAll('.answer')].at(-1)?.textContent)`, 'Claude does not know that it was stopped.');
    await user.waits();
    await user.click('Close');
  });
  await step('a failure says why, and Claude goes on', async () => {
    await user.asks('/consult research');
    await user.sees('The limit of your plan or account at My adviser is reached.');
    await user.finds(`document.querySelector('.consult-detail')?.innerText==='You have hit your usage limit.'`, 'The original text is missing.');
    await user.finds(`/gave no opinion: The limit of your plan/.test([...document.querySelectorAll('.answer')].at(-1)?.textContent)`, 'Claude does not know why.');
    await user.waits();
    await user.click('Change AI');
    await user.sees('Which AI');
    for (const _ of [1, 2]) await user.presses('Escape');
  });
  await step('Claude may suggest it, and needs a yes', async () => {
    await settings();
    await user.click('Let Claude suggest a consult');
    await user.presses('Escape');
    await user.asks('Fix the total, with help if you want it.');
    await user.sees('Let Claude ask My adviser to check the plan?');
    await user.click('No');
    await user.finds(`/No second opinion this time/.test([...document.querySelectorAll('.answer')].at(-1)?.textContent)`, 'A No was not heard.');
    await user.waits();
    await user.asks('Fix the total, with help if you want it.');
    await user.sees('Let Claude ask My adviser to check the plan?');
    await user.click('Yes');
    await user.hears(opinion);
    await user.waits();
    await user.click('Close');
  });
  await step('an own action', async () => {
    await settings();
    await user.click('Add your own action');
    await user.types('UI design', '.own-adviser > .own-field:nth-child(1) input');
    await user.types('Contrast', '.own-adviser textarea');
    await user.click('Save');
    await user.sees('UI design');
    await user.presses('Escape');
    await user.asks('/consult ui-design the dialog');
    await user.hears('The other AI says: The contrast is fine');
    await user.finds(`document.querySelector('.consult').parentElement.querySelector('.aside-title').innerText==='UI design'`, 'The window does not have the name of the action.');
    await user.waits();
    await user.click('Close');
  });
  await step('a picture for an AI that takes none', async () => {
    await user.finds(`(()=>{const clipboardData=new DataTransfer();clipboardData.items.add(new File([Uint8Array.from(atob('${dot}'),(c)=>c.charCodeAt(0))],'shot.png',{type:'image/png'}));document.getElementById('input').dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));return true})()`, 'It cannot be pasted.');
    await user.finds(`/\\[@/.test(document.getElementById('input').value)`, 'The picture is not in the box.');
    await user.presses('Home');
    await user.writes('/consult ');
    await user.presses('Enter');
    await user.finds(`/It cannot take pictures/.test(document.querySelector('.consult-steps')?.textContent)`, 'The window does not say that the picture was left out.');
    await user.hears(opinion);
    await user.waits();
    await user.click('Close');
  });
  let second;
  await step('a second chat has the settings, but not the switch of this chat', async () => {
    second = await another();
    await settings(second);
    await second.finds(`[...document.querySelectorAll('.menu-consult .menu-next')].some((el)=>el.innerText.trim()==='My adviser')`, 'The chosen AI is not there.');
    await second.finds(`document.getElementById('consult').ariaChecked!=='true'&&document.getElementById('consult').ariaPressed!=='true'`, 'The switch is on.');
    await second.presses('Escape');
  });
  await step('remove it and switch all off', async () => {
    await settings(second);
    await second.click('My adviser');
    await second.click('Remove');
    await second.click('Remove for good?');
    await second.click('Consult another AI');
    await second.presses('Escape');
    await second.finds(`document.getElementById('consult').hidden`, 'The switch stays in the message box.');
  });
  await step('the chat behind it knows it too', async () => {
    await user.finds(`document.visibilityState==='hidden'&&document.getElementById('consult').hidden`, 'The first chat does not know it.');
  });
  await step('the session has the question of the user, not the hidden request', async () => {
    await user.finds(`[...document.querySelectorAll('.bubble')][0].innerText.trim()==='/consult Is the total right?'`, 'The message is not the one that was typed.');
    expect(place.sessions().length === 1, 'There is not one session.');
  });
}

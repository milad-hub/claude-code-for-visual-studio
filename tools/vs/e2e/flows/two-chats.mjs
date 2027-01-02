import { expect } from '../flow.mjs';

const which = 'Which word should you remember? Answer with that word only.';

export const files = { 'Order.cs': '// VAT is 9 percent\npublic static class Order { }\n' };

export async function run({ another, place, step, studio, user }) {
  let second;
  const moves = async (chat, tip) => {
    await chat.click('#place');
    await chat.finds(`document.getElementById('place').dataset.tip==='${tip}'`, 'The chat did not move.');
  };
  const fills = (chat, yes) => chat.finds(`document.body.classList.contains('docked')===${yes}`, `The message box ${yes ? 'does not fill' : 'fills'} the pane.`);
  await step('the message box fills the pane, but not a floating window', async () => {
    await fills(user, true);
    studio.command('View.ClaudeCodeforVisualStudio');
    studio.command('Window.Float');
    await fills(user, false);
    studio.command('Window.Dock');
    await fills(user, true);
  });
  await step('one chat in the editor area, one at the side', async () => {
    await user.asks('Remember the word walrus. Answer with the two letters ok only.');
    await user.hears('ok');
    await user.waits();
    await moves(user, 'Move back to the side');
    second = await another();
    await second.finds(`document.getElementById('place').dataset.tip==='Move back to the side'`, 'The second chat is not next to the first one.');
    await moves(second, 'Open in the editor area');
    await user.finds(`document.visibilityState==='visible'`, 'The first chat is hidden.');
    await fills(user, false);
    await fills(second, true);
  });
  await step('larger text is for both chats', async () => {
    const width = async (chat) => chat.finds(`(window.wideBefore??=innerWidth)>0`, 'There is no width.');
    await Promise.all([width(user), width(second)]);
    await user.presses('Ctrl+=');
    for (const chat of [user, second]) await chat.finds(`innerWidth<window.wideBefore`, 'The text did not grow.');
    await second.presses('Ctrl+0');
    for (const chat of [user, second]) await chat.finds(`innerWidth===window.wideBefore`, 'The text is not back to normal.');
  });
  await step('code has the font of the editor, in both chats', async () => {
    const has = (chat, name) => chat.finds(`document.documentElement.style.getPropertyValue('--own-mono')===${JSON.stringify(JSON.stringify(name))}`, `The code font is not ${name}.`);
    const before = studio.font('Courier New');
    for (const chat of [user, second]) await has(chat, 'Courier New');
    studio.font(before);
    for (const chat of [user, second]) await has(chat, before);
    await user.finds(`/^"[^"]+"$/.test(document.documentElement.style.getPropertyValue('--own-sans'))`, 'There is no text font.');
    return before;
  });
  await step('a problem report has the versions', async () => {
    await user.finds(`(window.sent=[],window.before=chrome.webview.postMessage,chrome.webview.postMessage=(message)=>void sent.push(message),true)`, 'The messages cannot be read.');
    await user.commands('Report a problem');
    await user.finds(`sent.some((message)=>message.kind==='openLink'&&/[?&]version=\\d+\\.\\d+\\.\\d+&visual-studio=\\w+\\+1\\d\\.\\d+\\S*&claude=\\d/.test(message.url))`, 'The link has no versions.');
    await user.finds(`(chrome.webview.postMessage=window.before,true)`, 'The messages are not sent again.');
  });
  await step('it answers while the first one is busy', async () => {
    place.hold();
    await user.asks('Count until I stop you.');
    await user.finds(`document.getElementById('send').ariaLabel==='Stop'`, 'The first chat is not busy.');
    await second.asks('Remember the word giraffe. Answer with the two letters ok only.');
    await second.hears('ok');
    await second.waits();
    await user.finds(`document.getElementById('send').ariaLabel==='Stop'`, 'The first chat stopped too.');
  });
  await step('open another solution during the reply', async () => {
    studio.open(place.neighbour('Depot'));
    for (const one of [user, second]) await one.finds(`/This chat stays in .+Shop\\. New sessions use .+Depot\\./.test(document.body.innerText)`, 'The chat does not say that it stays.');
    place.go();
    await user.waits();
  });
  await step('both chats go on where they were', async () => {
    await user.asks(which);
    await user.hears('walrus');
    await second.asks(which);
    await second.hears('giraffe');
    await second.waits();
  });
  await step('a new session is in the new folder', async () => {
    await second.click('#new');
    await second.asks('Remember the word otter. Answer with the two letters ok only.');
    await second.hears('ok');
    const folders = place.sessions().map((lines) => /[^\\/]+$/.exec(lines.find((line) => line.cwd).cwd)[0]);
    expect(folders.sort().join() === 'Depot,Shop,Shop', `The sessions are in ${folders}.`);
  });
  await step('code goes to the chat that is still open', async () => {
    await moves(second, 'Move back to the side');
    studio.command('Window.CloseToolWindow');
    studio.select(place.path('Order.cs'), 1, 3);
    studio.command('EditorContextMenus.CodeWindow.ClaudeCode.AddtoChat');
    await user.has('[@Order.cs:1-2] ');
  });
}

import { expect } from '../flow.mjs';

const walrus = 'Remember the word walrus. Answer with the two letters ok only.';
const giraffe = 'Talk about a giraffe';
const which = 'Which word should you remember? Answer with that word only.';

export async function run({ place, step, user }) {
  const list = '.menu-list';
  const rows = `[...document.querySelectorAll('${list} .menu-label')].map((el)=>el.textContent).join()`;
  const lists = (names) => user.finds(`${rows}===${JSON.stringify(names.join())}`, `The list is not ${names.join(', ')}.`);
  const does = async (name, choice) => {
    await user.opens(name);
    await user.click(choice);
  };
  await step('say something to remember', async () => {
    await user.asks(walrus);
    await user.hears('ok');
    await user.waits();
  });
  await step('go on in a copy', async () => {
    await user.commands('Fork session');
    await user.sees('Your next message continues in a copy.');
    await user.asks('Remember the word giraffe. Answer with the two letters ok only.');
    await user.finds(`document.querySelectorAll('.answer').length===2`, 'There is no second answer.');
    await user.waits();
    const said = place.sessions().map((lines) => lines.filter((line) => line.type === 'user').length);
    expect(said.sort().join() === '1,2', `The sessions have ${said} messages and not 1 and 2.`);
  });
  await step('rename the copy', async () => {
    await user.click('#history');
    await does('.menu-row.current', 'Rename…');
    await user.writes(giraffe);
    await user.click('Rename');
    await lists([giraffe, walrus]);
  });
  await step('pin the first session', async () => {
    await does(walrus, 'Pin');
    await lists([walrus, giraffe]);
    await user.finds(`document.querySelector('${list} .menu-title').textContent==='Pinned'`, 'There is no group Pinned.');
  });
  await step('put it into a group', async () => {
    await does(walrus, 'Group…');
    await user.click('New Group…');
    await user.writes('Animals');
    await user.click('Create');
    await user.finds(`document.querySelector('${list} .menu-title').textContent==='Animals'`, 'There is no group Animals.');
    await user.click('Animals');
    await user.click('Delete Group, Keep Sessions');
    await user.finds(`document.querySelector('${list} .menu-title').textContent==='Pinned'`, 'The group is still there.');
    await lists([walrus, giraffe]);
  });
  await step('archive it', async () => {
    await does(walrus, 'Archive');
    await lists([giraffe]);
    expect(place.sessions().length === 1 && place.sessions('agent-session-archive').length === 1, 'The file did not move into the archive.');
  });
  await step('an archived session does not open', async () => {
    await user.click('Show archived sessions');
    await lists([walrus]);
    await user.click(walrus);
    await user.sees('Unarchive this session to open it.');
  });
  await step('bring it back', async () => {
    await does(walrus, 'Unarchive');
    await lists([]);
    await user.click('Show active sessions');
    await lists([walrus, giraffe]);
    expect(place.sessions().length === 2 && !place.sessions('agent-session-archive').length, 'The file did not come back.');
  });
  await step('find a sentence in the messages', async () => {
    await user.types('the word', '.menu-filter');
    await user.sees('Found in the messages of 2 sessions');
    await user.clears('.menu-filter');
    await user.writes('word giraffe');
    await user.sees('Found in the messages of 1 session');
    await user.click('.menu-row:has(.found-text)');
    await user.finds(`document.getElementById('title').textContent.trim()===${JSON.stringify(giraffe)}&&/^1 of/.test(document.querySelector('.find-count').textContent)`, 'The session did not open at the sentence.');
    await user.presses('Escape');
    await user.click('#history');
    await lists([walrus, giraffe]);
  });
  await step('open it and talk on', async () => {
    await user.click(walrus);
    await user.sees(walrus);
    await user.asks(which);
    await user.hears('walrus');
    await user.waits();
  });
  await step('delete the copy', async () => {
    await user.click('#history');
    await lists([which, giraffe]);
    await does(giraffe, 'Delete…');
    await user.sees(`Delete “${giraffe}”?`);
    expect(place.sessions().length === 2, 'It was deleted before the answer.');
    await user.click('Delete');
    await lists([which]);
    const left = place.sessions();
    expect(left.length === 1 && !JSON.stringify(left).includes('giraffe'), 'The copy is still there.');
  });
}

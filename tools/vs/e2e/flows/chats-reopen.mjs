import { expect } from '../flow.mjs';
import { until } from '../studio.mjs';

export async function run({ another, appears, place, restart, sessions, step, studio, user }) {
  const remember = async (chat, word) => {
    await chat.asks(`Remember the word ${word}. Answer with the two letters ok only.`);
    await chat.hears('ok');
    await chat.waits();
  };
  const knows = async (chat, word) => {
    await shows(chat, word);
    await chat.asks('Which word should you remember? Answer with that word only.');
    await chat.hears(word);
    await chat.waits();
  };
  const moves = async (chat, tip) => {
    await chat.click('#place');
    await chat.finds(`document.getElementById('place').dataset.tip==='${tip}'`, 'The chat did not move.');
  };
  const shows = (chat, words) => chat.finds(`/^Remember the word (${words})\\./.test(document.querySelector('.turn .bubble-text')?.innerText.trim())`, `The chat does not show the session with ${words}.`);
  const starts = () => place.log().split(' start ').length - 1;
  const inEditor = `document.getElementById('place').dataset.tip==='Move back to the side'`;

  await step('three chats, one in the editor area', async () => {
    await remember(user, 'walrus');
    const second = await another();
    await remember(second, 'giraffe');
    const third = await another();
    await remember(third, 'otter');
    studio.showTab(0);
    await moves(user, 'Move back to the side');
    studio.showTab(2);
    expect(studio.tabs() === 3, `${studio.tabs()} tabs are open.`);
  });

  const before = starts();
  const one = await restart();
  const other = await appears();
  const isFirst = await one.finds(inEditor, 'no', 3).then(() => true, () => false);
  const [walrus, otter] = isFirst ? [one, other] : [other, one];
  await step('the chats in front are back with their sessions', async () => {
    await walrus.finds(inEditor, 'The first chat is not in the editor area.');
    await shows(walrus, 'walrus');
    await shows(otter, 'otter');
    expect(studio.tabs() === 3, `${studio.tabs()} tabs are open.`);
    expect(starts() === before + 2, `Claude was started ${starts() - before} times and not twice.`);
    expect(sessions().length === 3, `${sessions().length} sessions were saved.`);
  });
  await step('the chat behind starts when it is shown', async () => {
    studio.showTab(1);
    await knows(await appears(), 'giraffe');
    expect(starts() === before + 3, `Claude was started ${starts() - before} times and not three times.`);
  });
  await step('a new chat is a new one', async () => {
    const fourth = await another();
    await fourth.sees('Recent sessions');
    await remember(fourth, 'heron');
    expect(studio.tabs() === 4, `${studio.tabs()} tabs are open.`);
  });
  await step('open the closed chat again', async () => {
    studio.command('Window.CloseToolWindow');
    expect(studio.tabs() === 3, `${studio.tabs()} tabs are open.`);
    await walrus.click('#input');
    await walrus.presses('Ctrl+Shift+T');
    await knows(await appears(), 'heron');
    studio.command('Window.CloseToolWindow');
  });
  await step('another solution has its own chats', async () => {
    studio.open(place.neighbour('Depot'));
    await walrus.sees('This chat stays in');
    await remember(await another(), 'badger');
    expect(studio.tabs() === 4, `${studio.tabs()} tabs are open.`);
  });
  const later = await restart(() => place.forgetSession('otter'));
  await step('only the chats of this solution are back, without the deleted session', async () => {
    await shows(later, 'walrus|giraffe');
    expect(studio.tabs() === 2, `${studio.tabs()} tabs are open.`);
  });
  await step('the other solution brings its chat back', async () => {
    const count = starts();
    studio.open(place.path('../Depot/Depot.slnx'));
    await until(() => studio.tabs() === 2, 'The tab did not come.');
    expect(starts() === count, 'Claude was started before the chat was shown.');
    await studio.showTabBehind();
    await knows(await appears(), 'badger');
  });
  await step('back in the first solution, the chat that was not looked at is there too', async () => {
    studio.open(place.solution);
    await shows(await appears(), 'walrus|giraffe');
    expect(studio.tabs() === 3, `${studio.tabs()} tabs are open.`);
  });
}

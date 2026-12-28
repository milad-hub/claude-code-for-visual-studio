import { expect } from '../flow.mjs';

const word = (name) => `Answer with the single word ${name}.`;

export async function run({ place, step, user }) {
  const count = async () => {
    await user.asks('Count until I stop you.');
    await user.hears('1 2 3');
  };
  const aside = (answer) => user.finds(`[...document.querySelectorAll('.aside-answer.md')].at(-1)?.innerText.trim()==='${answer}'`, 'There is no side answer.');
  await step('ask something on the side in a new chat', async () => {
    await user.asks('/btw What is 1 + 2?');
    await aside('3');
    await user.asks('Add 4 to your first side answer.', '.aside-form textarea');
    await aside('7');
    await user.click('Close');
  });
  await step('say something to remember', async () => {
    await user.asks('My cat is called Biscuit. Answer with ok.');
    await user.hears('ok');
  });
  await step('a message sent during a reply waits for its end', async () => {
    await count();
    await user.asks(word('apple'));
    await user.finds(`document.querySelectorAll('.queued').length===1`, 'The message does not wait.');
    place.go();
    await user.hears('apple');
    await user.finds(`!document.querySelector('.queued')`, 'The message still waits.');
    await user.waits();
    place.hold();
  });
  await step('queue two messages', async () => {
    await count();
    await user.asks(word('pear'));
    await user.asks(word('plum'));
    await user.finds(`document.querySelectorAll('.queued').length===2`, 'There are not two messages waiting.');
  });
  await step('edit one of them', async () => {
    await user.click('Edit', 'plum');
    await user.has(word('plum'));
    await user.clears();
    await user.asks(word('kiwi'));
    await user.finds(`document.querySelectorAll('.queued').length===2&&!document.getElementById('queue').innerText.includes('plum')`, 'The edited message does not wait.');
  });
  await step('ask something on the side', async () => {
    await user.asks('/btw What is my cat called? One word.');
    await aside('Biscuit');
    await user.finds(`document.getElementById('send').ariaLabel==='Stop'&&document.querySelectorAll('.queued').length===2`, 'The side question changed the chat.');
    await user.asks('What is 20 + 3?', '.aside-form textarea');
    await aside('23');
    await user.click('Close');
  });
  await step('stop gives the waiting messages back', async () => {
    await user.click('Stop');
    await user.waits();
    await user.has(`${word('pear')}\n${word('kiwi')}`);
    await user.finds(`!document.querySelector('.queued')`, 'A message still waits.');
  });
  await step('send them again', async () => {
    await user.click('Send message');
    await user.hears('pear kiwi');
    await user.waits();
  });
  await step('quote a reply, and ask about it on the side', async () => {
    const place = await user.selects();
    await user.click('Quote');
    await user.has('> pear kiwi\n\n');
    await user.clears();
    await user.selects();
    await user.opensAt(place);
    await user.click('Ask a side question');
    await user.finds(`document.querySelector('.aside-form textarea').value==='> pear kiwi\\n\\n'`, 'The side panel does not have the quote.');
    await user.click('Close');
  });
  await step('every message is saved once, the side questions are not', () => {
    const sessions = place.sessions();
    expect(sessions.length === 1, `${sessions.length} sessions were saved.`);
    const said = sessions[0].filter((line) => line.type === 'user').map((line) => line.message.content.at(-1).text);
    const wanted = ['My cat is called Biscuit. Answer with ok.', 'Count until I stop you.', word('apple'), 'Count until I stop you.', '[Request interrupted by user]', `${word('pear')}\n${word('kiwi')}`];
    expect(JSON.stringify(said) === JSON.stringify(wanted), `The session has: ${JSON.stringify(said)}`);
  });
}

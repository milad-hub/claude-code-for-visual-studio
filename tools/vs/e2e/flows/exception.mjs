import { expect } from '../flow.mjs';
import { framework } from '../place.mjs';

const program = `using System;

public static class Program
{
    public static void Main() => Parse("tea and milk", 3);

    private static int Parse(string text, int count)
    {
        var apiKey = "sk-112233";
        return int.Parse(text) * count + apiKey.Length;
    }
}
`;

export const files = {
  'Program.cs': program,
  'Shop.csproj': `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>WinExe</OutputType><TargetFramework>${framework}</TargetFramework></PropertyGroup></Project>\n`,
};

async function debug({ place, step, studio, user }) {
  const secret = () => expect(!JSON.stringify(place.sessions()).includes('sk-112233'), 'Claude got the secret.');
  await step('the program stops at its exception', () => studio.debug());
  await step('Ask Claude Code', async () => {
    const { first, keyboard } = await studio.askAboutException();
    expect(first && keyboard, 'Ask Claude Code is not the first button, or the keyboard does not reach it.');
    await user.sees('Program.Parse(string, int) in Program.cs:10');
    await user.sees('Program.Main() in Program.cs:5');
    await user.hears('Line 10 of Program.cs throws a System.FormatException.', 40);
    await user.waits();
    expect(!JSON.stringify(place.sessions()).includes('tea and milk'), 'Claude got a value without a question.');
  });
  await step('let Claude read the debugger', async () => {
    await user.commands('Let Claude read the debugger');
    await user.presses('Escape');
  });
  await step('say no to the variables', async () => {
    await user.asks('Read the variables.');
    await user.sees('Let Claude read the variables of Program.Parse(string, int)?');
    await user.click('No');
    await user.finds(`/The user said no/.test([...document.querySelectorAll('.answer')].at(-1).innerText)`, 'Claude does not know about the No.');
    await user.waits();
    expect(!JSON.stringify(place.sessions()).includes('tea and milk'), 'Claude got the values after a No.');
  });
  await step('say yes once', async () => {
    await user.asks('Read the variables.');
    await user.click('Yes, this time');
    await user.sees('text: string = "tea and milk"');
    await user.sees('count: int = 3');
    await user.sees('apiKey: string = (hidden');
    await user.waits();
    secret();
  });
}

export async function run(flow) {
  try {
    await debug(flow);
  } finally {
    await flow.step('stop the program', flow.studio.stopDebugging);
  }
}

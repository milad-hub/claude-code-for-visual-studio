const longest = 1500;
const blocks = 'p, li, h1, h2, h3, h4, h5, h6, th, td, blockquote';

export function spokenText(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  for (const code of copy.querySelectorAll('.code-frame, pre:not(.code-frame pre)')) {
    const lines = (code.querySelector('code') ?? code).textContent.trimEnd().split('\n').length;
    code.replaceWith(` Code, ${lines} ${lines === 1 ? 'line' : 'lines'}. `);
  }
  for (const block of copy.querySelectorAll(blocks)) block.append(' ');
  const text = copy.textContent.replace(/\s+/g, ' ').trim();
  return text.length > longest ? `${text.slice(0, longest).replace(/\s\S*$/, '')}… The rest is in the chat.` : text;
}

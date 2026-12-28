import { post } from '../host.ts';
import { h } from '../ui/dom.ts';
import { whenSeen } from '../ui/highlight.ts';
import { address, type Mention, mentions } from './path-text.ts';

const most = 200;
const asked = new Map<number, { node: Text; mention: Mention }[]>();
let requests = 0;

function ask(answer: HTMLElement): void {
  const places: { node: Text; mention: Mention }[] = [];
  const walker = document.createTreeWalker(answer, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.parentElement?.closest('a, pre')) for (const mention of mentions(node.data)) places.push({ node, mention });
  }
  const paths = [...new Set(places.map(({ mention }) => mention.path))].slice(0, most);
  if (!paths.length) return;
  asked.set(++requests, places);
  post({ kind: 'findPaths', request: requests, paths });
}

export function findPaths(answer: HTMLElement, later: boolean): void {
  if (later) whenSeen(answer, () => ask(answer));
  else ask(answer);
}

export function onPaths(request: number, files: Record<string, string>): void {
  const places = asked.get(request) ?? [];
  asked.delete(request);
  for (const { node, mention } of places.reverse()) {
    const file = Object.hasOwn(files, mention.path) ? files[mention.path] : undefined;
    if (!file || !node.data.startsWith(mention.text, mention.at)) continue;
    const found = node.splitText(mention.at);
    found.splitText(mention.text.length);
    const link = h('a', { title: file });
    link.setAttribute('href', address(file, mention));
    found.replaceWith(link);
    link.append(found);
  }
}

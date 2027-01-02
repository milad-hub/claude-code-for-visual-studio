import { listen, post } from './host.ts';
import { byId } from './ui/dom.ts';
import { openTarget } from './ui/markdown.ts';
import { startTips } from './ui/tips.ts';
import { startComposer } from './app/composer.ts';
import { startDrop } from './app/drop.ts';
import { startNews } from './app/extension.ts';
import { startIdle } from './app/idle.ts';
import { onHost } from './app/messages.ts';
import { startUsage } from './app/meters.ts';
import { drawTime, render } from './app/render.ts';
import { nextPrompt, startScroll } from './app/scroll.ts';
import { applyView } from './app/settings.ts';
import { startTextSize } from './app/text-size.ts';
import { startUpdates } from './app/updates.ts';
import { find, menu, panel } from './app/view.ts';
import { connectPanels, connectView, startButtons, startQuotes } from './app/wiring.ts';

connectView();
startNews();
startUsage();
startIdle();
startButtons();
startQuotes();
startTextSize();
startComposer();
startDrop();
document.addEventListener('keydown', (event) => {
  if (!event.ctrlKey || !byId('dialog-place').hidden) return;
  if (event.altKey) {
    if (event.shiftKey || !/^Arrow(?:Up|Down)$/.test(event.key)) return;
    event.preventDefault();
    return nextPrompt(event.key === 'ArrowUp');
  }
  if (event.shiftKey && event.code === 'KeyT' && !event.repeat) return post({ kind: 'reopenChat' });
  if (event.shiftKey || event.code !== 'KeyF') return;
  event.preventDefault();
  menu.close();
  panel.close();
  find.open();
});
document.addEventListener('click', (event) => {
  const href = (event.target as Element).closest?.('a[href]')?.getAttribute('href');
  if (!href) return;
  event.preventDefault();
  openTarget(href);
});
document.addEventListener('visibilitychange', render);
startScroll();
setInterval(drawTime, 1000);
startUpdates();
startTips();
applyView();
connectPanels();
listen(onHost);
render();
post({ kind: 'ready' });

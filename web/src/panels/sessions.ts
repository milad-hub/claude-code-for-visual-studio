import { dropBookmarks } from '../chat/bookmarks.ts';
import { closeDialog, note, row, showDialog } from '../ui/dialog.ts';
import { h, type Child } from '../ui/dom.ts';
import { matches } from '../chat/matches.ts';
import type { ChatState, Command, HostMessage, SearchStep, Session, SessionMatch } from '../host.ts';
import { icon, type IconName } from '../ui/icons.ts';
import type { Group, Item, Menu } from '../ui/menu.ts';
import { popup, type Choice } from '../ui/popup.ts';
import { isNear, move, readGroups, saveGroups, type SessionGroup } from './groups.ts';

interface Chat {
  panel: Menu;
  opener: HTMLElement;
  post: (command: Command) => void;
  notice: (text: string) => void;
  current: () => string | null;
  isCurrent: (id: string) => boolean;
  open: (session: Session, message?: string, query?: string) => void;
  changed: () => void;
}

type Flag = 'pinned' | 'locked' | 'hidden';
type Flags = Record<Flag, string[]>;

const storageKey = 'session-flags';
const day = 86_400_000;
const recentlyUsed = 600_000;
const ages = [1, 3, 7, 14, 30, 90];
const shortestSearch = 3;
const signs: Record<Exclude<ChatState, ''>, [sign: string, words: string]> = {
  working: ['\u25d4', 'Claude is working'],
  needs: ['\u25cf', 'Claude needs you'],
  done: ['\u2713', 'Claude is done'],
  error: ['\u26a0', 'Claude stopped with an error'],
};
const filters: { label: string; states: ChatState[] }[] = [
  { label: 'All sessions', states: [] },
  { label: 'Needs you', states: ['needs', 'error'] },
  { label: 'Working', states: ['working'] },
  { label: 'Done', states: ['done'] },
];
const plural = (count: number): string => `${count} session${count === 1 ? '' : 's'}`;

function readFlags(): Flags {
  let saved: Partial<Record<Flag, unknown>> = {};
  try {
    saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}') ?? {};
  } catch {
    saved = {};
  }
  const ids = (value: unknown): string[] => (Array.isArray(value) ? value.filter((id) => typeof id === 'string') : []);
  return { pinned: ids(saved.pinned), locked: ids(saved.locked), hidden: ids(saved.hidden) };
}

export function ago(time: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  return minutes < 1440 ? `${Math.round(minutes / 60)}h` : `${Math.round(minutes / 1440)}d`;
}

export class SessionList {
  private active: Session[] = [];
  private stored: Session[] = [];
  private archived = false;
  private showHidden = false;
  private filter = filters[0]!;
  private states: Record<string, ChatState> = {};
  private marked: string[] = [];
  private query = '';
  private hits: SessionMatch[] = [];
  private left = 0;
  private waiting?: number;
  private readonly progress = h('div', { class: 'search-progress', role: 'status' });
  private readonly tab = h('span');
  private readonly tools = h('div', { class: 'menu-tools' });

  constructor(private readonly chat: Chat) {}

  get recent(): Session[] {
    return this.active.filter((s) => !this.has('hidden', s.id) && s.id !== this.chat.current()).slice(0, 5);
  }

  find(id: string | null): Session | undefined {
    return this.active.find((s) => s.id === id);
  }

  drawRecent(place: HTMLElement): void {
    const flags = readFlags();
    const items = this.recent;
    const focused = place.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : undefined;
    place.hidden = !items.length;
    place.replaceChildren(h('div', { class: 'recent-title' }, 'Recent sessions'), ...items.map((session) => this.recentRow(session, flags)));
    if (focused) place.querySelector<HTMLElement>(`[data-id="${focused}"]`)?.focus();
  }

  receive(items: Session[], archived: boolean): void {
    if (archived) this.stored = items;
    else this.active = items;
    this.refresh();
  }

  reset(): void {
    this.active = this.stored = [];
    this.archived = this.showHidden = false;
    this.marked = [];
    this.refresh();
  }

  show(states: Record<string, ChatState>): void {
    if (JSON.stringify(states) === JSON.stringify(this.states)) return;
    this.states = states;
    this.refresh();
    this.chat.changed();
  }

  toggle(): void {
    const { panel, opener } = this.chat;
    if (panel.kind) return panel.close();
    this.archived = false;
    this.filter = filters[0]!;
    this.marked = [];
    this.load();
    this.drawHead();
    this.forget('');
    panel.open(
      {
        kind: 'sessions',
        label: 'Sessions',
        groups: this.groups(),
        tab: this.tab,
        tools: this.tools,
        filter: 'Search titles and messages…',
        top: this.progress,
        typing: (text) => this.search(text),
        closed: () => this.search(''),
        empty: 'No sessions to show',
      },
      opener,
    );
  }

  done(message: Extract<HostMessage, { kind: 'sessionDone' }>): void {
    const { action, done, failed } = message;
    if (action === 'delete' && done.length) {
      const flags = readFlags();
      const left = (ids: string[]): string[] => ids.filter((id) => !done.includes(id));
      this.save({ pinned: left(flags.pinned), locked: left(flags.locked), hidden: left(flags.hidden) });
      saveGroups(move(readGroups(), done, '', []));
      dropBookmarks(done);
      this.refresh();
    }
    const texts: Record<string, string> = { import: `${plural(done.length)} imported.`, export: 'Session exported.' };
    const good = texts[action] ?? '';
    const reasons = failed.slice(0, 3).map((f) => (action === 'import' ? `${f.id}: ${f.text}` : f.text));
    const bad = failed.length ? `${plural(failed.length)} ${action === 'import' ? 'skipped' : 'not changed'}. ${[...new Set(reasons)].join(' ')}` : '';
    const text = [done.length ? good : '', bad].filter(Boolean).join(' ');
    if (text) this.chat.notice(text);
  }

  search(text: string): void {
    const query = text.trim().length < shortestSearch ? '' : text.trim();
    if (query === this.query) return;
    clearTimeout(this.waiting);
    const wasSearching = this.left > 0;
    this.forget(query);
    this.refresh();
    if (!query && wasSearching) this.chat.post({ kind: 'searchSessions', query, archived: this.archived });
    if (query) this.waiting = window.setTimeout(() => this.startSearch(), 250);
  }

  found({ query, archived, left, item }: SearchStep): void {
    if (query !== this.query || archived !== this.archived || !this.left) return;
    this.left = left;
    if (item) this.hits.push(item);
    this.drawProgress();
    if (item) this.refresh();
  }

  private forget(query: string): void {
    this.query = query;
    this.hits = [];
    this.left = 0;
    this.drawProgress();
  }

  private startSearch(): void {
    this.hits = [];
    this.left = Math.max(1, (this.archived ? this.stored : this.active).length);
    this.drawProgress();
    this.chat.post({ kind: 'searchSessions', query: this.query, archived: this.archived });
  }

  private drawProgress(): void {
    const { left, progress, query } = this;
    const rows = this.hitRows().length;
    progress.hidden = !query;
    if (!query) return progress.replaceChildren();
    if (!left) return progress.replaceChildren(rows ? `Found in the messages of ${plural(rows)}` : 'Not found in any message');
    const stop = h('button', { class: 'stop-search', click: () => {
      this.chat.post({ kind: 'searchSessions', query: '', archived: this.archived });
      this.left = 0;
      this.drawProgress();
    } }, 'Stop');
    progress.replaceChildren(`Searching messages, ${plural(left)} left`, stop);
  }

  private hitRows(): Item[] {
    const { shown: list, query } = this;
    return this.hits.flatMap(({ id, message, text, count }) => {
      const session = list.find((s) => s.id === id);
      if (!session) return [];
      const [[from, to] = [0, 0]] = matches(text, query);
      const run = (): void => (this.archived ? this.chat.notice('Unarchive this session to open it.') : this.chat.open(session, message, query));
      return [{
        ...this.item(session, readFlags()),
        current: false,
        detail: h('span', { class: 'found-text' }, text.slice(0, from), h('mark', {}, text.slice(from, to)), text.slice(to)),
        right: h('span', { class: 'session-side' }, count > 1 && h('span', {}, `${count.toLocaleString()} times`), ago(session.modified)),
        run,
      }];
    });
  }

  private get list(): Session[] {
    const all = this.archived ? this.stored : this.active;
    return this.showHidden ? all : all.filter((s) => !this.has('hidden', s.id));
  }

  private get shown(): Session[] {
    const { states } = this.filter;
    return this.archived || !states.length ? this.list : this.list.filter((s) => states.includes(this.states[s.id] ?? ''));
  }

  private get near(): string[] {
    return [...this.active, ...this.stored].map((s) => s.id);
  }

  private load(): void {
    this.chat.post({ kind: 'listSessions', archived: this.archived });
  }

  private refresh(): void {
    if (!this.tools.isConnected) return;
    this.drawHead();
    this.chat.panel.update(this.groups());
  }

  private has(flag: Flag, id: string): boolean {
    return readFlags()[flag].includes(id);
  }

  private save(flags: Flags): void {
    localStorage.setItem(storageKey, JSON.stringify(flags));
  }

  private flip(flag: Flag, id: string): void {
    const flags = readFlags();
    flags[flag] = flags[flag].includes(id) ? flags[flag].filter((other) => other !== id) : [...flags[flag], id];
    this.save(flags);
    this.refresh();
    this.chat.changed();
  }

  private drawHead(): void {
    this.tab.textContent = this.archived ? 'Archived' : 'Local';
    const focused = this.tools.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    const tool = (name: IconName, label: string, run: () => void, on = false): HTMLElement => {
      const el = h('button', { class: `ghost${on ? ' active' : ''}`, label, title: label, click: run }, icon(name, 14));
      el.dataset.key = name;
      return el;
    };
    const filter = tool('filter', this.filter === filters[0] ? 'Filter by state' : `Filter by state: ${this.filter.label}`, () => {
      const { left, bottom } = filter.getBoundingClientRect();
      const pick = (one: (typeof filters)[number]): Choice => ({ label: one.label, checked: one === this.filter, run: () => {
        this.filter = one;
        this.refresh();
      } });
      popup(left, bottom + 4, 'Filter by state', [filters.map(pick)]);
    }, this.filter !== filters[0]);
    filter.hidden = this.archived;
    this.tools.replaceChildren(
      filter,
      tool('archive', this.archived ? 'Show active sessions' : 'Show archived sessions', () => {
        this.archived = !this.archived;
        this.marked = [];
        this.load();
        if (this.query) this.startSearch();
        this.refresh();
      }, this.archived),
      tool('eye', this.showHidden ? 'Hide hidden sessions' : 'Show hidden sessions', () => {
        this.showHidden = !this.showHidden;
        this.refresh();
      }, this.showHidden),
      tool('import', 'Import sessions…', () => this.chat.post({ kind: 'importSessions' })),
      tool('refresh', 'Refresh', () => this.load()),
      tool('history', 'Delete unlocked sessions older than…', () => this.askAge()),
      tool('clear', 'Delete all unlocked sessions…', () => this.askBulk(0)),
    );
    if (focused) this.tools.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus();
  }

  private groups(): Group[] {
    const flags = readFlags();
    const today = new Date().setHours(0, 0, 0, 0);
    const { shown: list, near } = this;
    const isPinned = (s: Session): boolean => flags.pinned.includes(s.id);
    const named = readGroups().filter((group) => isNear(group, near)).sort((a, b) => a.name.localeCompare(b.name));
    const free = list.filter((s) => !named.some((group) => group.ids.includes(s.id)));
    const loose = free.filter((s) => !isPinned(s));
    const between = (from: number, to: number): Session[] => loose.filter((s) => s.modified >= from && s.modified < to);
    const parts: [string, Session[]][] = [
      ['Today', between(today, Infinity)],
      ['Yesterday', between(today - day, today)],
      ['Past week', between(today - 7 * day, today - day)],
      ['Older', between(-Infinity, today - 7 * day)],
    ];
    const titled = (title: string, sessions: Session[]): Group => ({ title, items: sessions.map((s) => this.item(s, flags)) });
    const own = named.map((group) => {
      const inside = list.filter((s) => group.ids.includes(s.id));
      const sorted = [...inside.filter(isPinned), ...inside.filter((s) => !isPinned(s))];
      return { ...titled(group.name, sorted), menu: (x: number, y: number) => this.groupMenu(group, x, y) };
    });
    const byAge = parts.map(([title, sessions]) => titled(title, sessions));
    return [titled('Pinned', free.filter(isPinned)), ...own, ...byAge, { title: 'In messages', items: this.hitRows() }];
  }

  private recentRow(session: Session, flags: Flags): HTMLElement {
    const el = h('button', { class: 'recent', click: () => this.chat.open(session) }, h('span', {}, session.title), this.side(session, flags));
    el.dataset.id = session.id;
    el.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      el.classList.add('selected');
      this.showMenu(session, event.clientX, event.clientY, false, () => el.classList.remove('selected'));
    });
    el.addEventListener('keydown', (event) => {
      if (event.key !== 'F2') return;
      event.preventDefault();
      this.askName(session, false);
    });
    return el;
  }

  private side({ id, modified, tree, gone }: Session, flags: Flags): HTMLElement {
    const about = { class: `session-tree${gone ? ' gone' : ''}`, title: gone ? 'This worktree was removed' : `Worktree ${tree}` };
    const mark = tree && h('span', about, icon('branch', 12), h('span', {}, tree));
    const marks = [flags.locked.includes(id) && icon('lock', 12), flags.pinned.includes(id) && icon('pin', 12)];
    const state = this.states[id];
    const [sign, words] = state ? signs[state] : [];
    const doing = sign && h('span', { role: 'img', label: words, title: words }, sign);
    return h('span', { class: 'session-side' }, doing, mark, ...marks, ago(modified));
  }

  private item(session: Session, flags: Flags): Item {
    const { id } = session;
    const current = !this.archived && this.chat.isCurrent(id);
    const menu = (x: number, y: number): void =>
      this.marked.length > 1 && this.marked.includes(id) ? this.moveMenu(this.marked, x, y) : this.showMenu(session, x, y, this.archived);
    const mark = (): void => {
      this.marked = this.marked.includes(id) ? this.marked.filter((other) => other !== id) : [...this.marked, id];
      this.refresh();
    };
    return {
      label: session.title,
      current,
      quiet: flags.hidden.includes(id),
      right: this.side(session, flags),
      keepOpen: this.archived,
      run: () => (this.archived ? this.chat.notice('Unarchive this session to open it.') : !current && this.chat.open(session)),
      menu,
      marked: this.marked.includes(id),
      mark,
      key: (event, at) => {
        if (event.key === 'F2') this.askName(session, this.archived);
        else if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) menu(at.left + 40, at.bottom);
        else if (event.key === ' ' && event.ctrlKey) mark();
        else return false;
        return true;
      },
    };
  }

  private showMenu(session: Session, x: number, y: number, archived: boolean, closed?: () => void): void {
    const { chat } = this;
    const { id } = session;
    const current = chat.isCurrent(id);
    const inUse = !archived && id === chat.current() ? 'This session is open in this chat' : undefined;
    const locked = this.has('locked', id);
    const act = (action: 'archive' | 'unarchive'): void => this.act(action, [session], archived);
    const groups: (Choice | false)[][] = [
      [
        !archived && { label: 'Open', off: current ? inUse : undefined, run: () => (chat.panel.close(), chat.open(session)) },
        !archived && { label: 'Resume in Terminal', off: inUse, run: () => chat.post({ kind: 'resumeTerminal', id }) },
      ],
      [
        { label: this.has('pinned', id) ? 'Unpin' : 'Pin', run: () => this.flip('pinned', id) },
        { label: locked ? 'Unlock' : 'Lock', run: () => this.flip('locked', id) },
        { label: this.has('hidden', id) ? 'Unhide' : 'Hide', run: () => this.flip('hidden', id) },
        { label: 'Group…', run: () => this.moveMenu([id], x, y) },
      ],
      [
        { label: 'Rename…', keys: 'F2', run: () => this.askName(session, archived) },
        { label: 'Copy Session ID', run: () => this.copy(id) },
        !archived && { label: 'Copy Resume Command', run: () => this.copy(`claude --resume ${id}`) },
        { label: 'Reveal Session File', run: () => chat.post({ kind: 'revealSession', id, archived }) },
      ],
      [
        { label: 'Export Claude Code Session…', run: () => chat.post({ kind: 'exportSession', id, archived }) },
        !locked && (archived ? { label: 'Unarchive', run: () => act('unarchive') } : { label: 'Archive', off: inUse, run: () => act('archive') }),
        !locked && {
          label: 'Delete…',
          off: inUse,
          run: () => this.ask(`Delete “${session.title}”?`, 'This cannot be undone.', 'Delete', () => this.act('delete', [session], archived)),
        },
      ],
    ];
    popup(x, y, `Actions for ${session.title}`, groups.map((g) => g.filter((c): c is Choice => !!c)).filter((g) => g.length), closed);
  }

  private moveMenu(ids: string[], x: number, y: number): void {
    const { near } = this;
    const groups = readGroups().filter((group) => isNear(group, near));
    const holds = (group: SessionGroup): boolean => ids.every((id) => group.ids.includes(id));
    const known = groups.map((group) => ({ label: group.name, checked: holds(group), run: () => this.regroup(ids, group.name) }));
    const ask = (): void => this.askText('New group', 'Group name', '', 'Create', (name) => this.regroup(ids, name));
    const out = { label: 'Remove from Group', run: () => this.regroup(ids, '') };
    const isIn = groups.some((group) => isNear(group, ids));
    popup(x, y, `Group for ${plural(ids.length)}`, [known, [{ label: 'New Group…', run: ask }, ...(isIn ? [out] : [])]].filter((part) => part.length));
  }

  private groupMenu({ name, ids }: SessionGroup, x: number, y: number): void {
    const rename = (): void => this.askText('Rename group', 'Group name', name, 'Rename', (next) => this.regroup(ids, next));
    popup(x, y, `Actions for the group ${name}`, [[
      { label: 'Rename Group…', run: rename },
      { label: 'Delete Group, Keep Sessions', run: () => this.regroup(ids, '') },
    ]]);
  }

  private regroup(ids: string[], name: string): void {
    saveGroups(move(readGroups(), ids, name, this.near));
    this.marked = [];
    this.refresh();
  }

  private copy(text: string): void {
    void navigator.clipboard.writeText(text).then(
      () => this.chat.notice('Copied to the clipboard.'),
      () => this.chat.notice('Could not copy to the clipboard.'),
    );
  }

  private act(action: 'archive' | 'unarchive' | 'delete' | 'rename', sessions: Session[], archived: boolean, title?: string): void {
    this.chat.post({ kind: 'sessionAction', action, archived, title, items: sessions.map(({ id, version }) => ({ id, version })) });
  }

  private ask(title: string, text: string, label: string, run: () => void, danger = true): void {
    const cancel = h('button', { class: 'dialog-button', click: () => closeDialog() }, 'Cancel');
    cancel.dataset.first = '';
    const go = h('button', { class: `dialog-button${danger ? ' danger' : ' primary'}`, click: () => (closeDialog(), run()) }, label);
    showDialog({ name: 'session', title, draw: () => [note(text), h('div', { class: 'dialog-buttons dialog-form-end' }, go, cancel)] });
  }

  private askName(session: Session, archived: boolean): void {
    this.askText('Rename session', 'Session name', session.title, 'Rename', (name) => this.act('rename', [session], archived, name));
  }

  private askText(title: string, label: string, old: string, button: string, run: (text: string) => void): void {
    const input = h('input', { class: 'dialog-input', label });
    input.value = old;
    input.maxLength = 200;
    input.spellcheck = false;
    input.dataset.first = '';
    const save = (): void => {
      const text = input.value.trim();
      if (!text) return input.focus();
      closeDialog();
      if (text !== old) run(text);
    };
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      save();
    });
    const buttons = h(
      'div',
      { class: 'dialog-buttons dialog-form-end' },
      h('button', { class: 'dialog-button primary', click: save }, button),
      h('button', { class: 'dialog-button', click: () => closeDialog() }, 'Cancel'),
    );
    showDialog({ name: 'session', title, draw: () => [h('div', { class: 'dialog-form-end' }, input), buttons] });
    input.select();
  }

  private bulk(days: number): Session[] {
    const flags = readFlags();
    const before = Date.now() - Math.max(recentlyUsed, days * day);
    return this.list.filter(
      (s) =>
        s.modified < before &&
        !flags.locked.includes(s.id) &&
        !flags.pinned.includes(s.id) &&
        !flags.hidden.includes(s.id) &&
        (this.archived || s.id !== this.chat.current()),
    );
  }

  private askAge(): void {
    const draw = (): Child[] =>
      ages.map((days) => {
        const count = this.bulk(days).length;
        return row(
          `age:${days}`,
          `Older than ${days} day${days === 1 ? '' : 's'}`,
          count ? `${plural(count)} to delete` : 'Nothing to delete',
          null,
          count ? () => this.askBulk(days) : undefined,
        );
      });
    showDialog({ name: 'session', title: `Delete unlocked ${this.archived ? 'archived ' : ''}sessions`, draw });
  }

  private askBulk(days: number): void {
    const { archived } = this;
    const chosen = this.bulk(days);
    if (!chosen.length) return this.chat.notice('No unlocked sessions to delete.');
    const kept = (archived ? this.stored : this.active).length - chosen.length;
    const where = `${archived ? 'in the archive of this folder' : 'of this folder'}${chosen.some(({ tree }) => tree) ? ' and its worktrees' : ''}`;
    const age = days ? ` not used for ${days} day${days === 1 ? '' : 's'}` : '';
    const stay = kept ? `${plural(kept)} will stay: locked, pinned, hidden, open or used recently. ` : '';
    const grouped = readGroups().some((group) => isNear(group, chosen.map((s) => s.id))) ? 'A group does not protect its sessions. ' : '';
    const text = `These are all unlocked sessions ${where}${age}, whatever the search shows. ${stay}${grouped}This cannot be undone.`;
    this.ask(`Delete ${plural(chosen.length)}?`, text, `Delete ${plural(chosen.length)}`, () =>
      this.chat.post({ kind: 'sessionAction', action: 'delete', archived, items: chosen.map(({ id, version }) => ({ id, version })) }),
    );
  }
}

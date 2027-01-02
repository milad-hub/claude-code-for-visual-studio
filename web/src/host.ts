import type { Attachment, Embedded } from './chat/attachments.ts';

export interface Session { id: string; title: string; modified: number; version: string; tree?: string; gone?: boolean }
interface StartOptions {
  resume?: string;
  model?: string;
  effort?: string;
  mode?: string;
  switchOnFlag?: boolean;
  suggestions?: boolean;
  saveAll?: boolean;
  readDebugger?: boolean;
  consult?: ConsultSettings;
  rewindTo?: string;
  fork?: boolean;
  browser?: boolean;
  reopened?: boolean;
}

export interface Setup {
  claude: string | null;
  others: string[];
  git: boolean;
  version?: string;
  problem?: string;
  signedIn?: boolean;
  key?: string;
  days?: number;
}
export type PluginAction = 'enable' | 'disable' | 'install' | 'uninstall' | 'update' | 'addMarket' | 'removeMarket' | 'refreshMarket';

export interface AdviserModel { id: string; name: string; efforts?: string[] }
export interface OwnAdviser { id: string; name: string; type: 'server' | 'command' | 'acp'; place: string; key?: string | null }
export interface Adviser {
  id: string;
  name: string;
  about: string;
  installed: boolean;
  own?: Pick<OwnAdviser, 'type' | 'place' | 'key'>;
  models?: AdviserModel[];
  problem?: string;
  detail?: string;
}
export interface ConsultChoice { provider: string; model?: string; effort?: string }
export interface ConsultWish extends ConsultChoice { action: string }
export interface ConsultOwn { id: string; name: string; when: string; check: string; changes: boolean }
export interface ConsultSettings {
  on?: boolean;
  choice?: ConsultChoice;
  actions?: Record<string, ConsultChoice | undefined>;
  own?: ConsultOwn[];
  self?: boolean;
}

export type ChatState = '' | 'working' | 'needs' | 'done' | 'error';

export type Command =
  | { kind: 'ready' | 'trust' | 'chooseFolder' | 'interrupt' | 'importSessions' | 'context' | 'settings' }
  | { kind: 'attach' | 'dictate' | 'plugins' | 'checkUpdate' | 'checkSetup' | 'reopenChat' | 'ownActions' | 'stopConsult' | 'advisers' }
  | { kind: 'setConsult'; consult: ConsultSettings }
  | { kind: 'adviserModels'; provider: string; model?: string }
  | { kind: 'tryAdviser'; item: OwnAdviser }
  | { kind: 'saveOwnAdvisers'; items: OwnAdviser[] }
  | { kind: 'saveOwnActions'; request: number; items: OwnAction[] }
  | { kind: 'listSessions'; archived?: boolean }
  | {
      kind: 'sessionAction';
      action: 'archive' | 'unarchive' | 'delete' | 'rename';
      archived: boolean;
      title?: string;
      items: { id: string; version: string }[];
    }
  | { kind: 'revealSession' | 'exportSession'; id: string; archived: boolean }
  | { kind: 'resumeTerminal' | 'openElsewhere'; id: string }
  | { kind: 'newWorktree'; name: string }
  | { kind: 'leaveWorktree' | 'worktreeWork' | 'openWorktreeSolution' }
  | { kind: 'removeWorktree'; files: number }
  | { kind: 'panel' | 'mcpReconnect'; name: string }
  | { kind: 'mcpToggle'; name: string; on: boolean }
  | { kind: 'setOutputStyle'; value: string }
  | { kind: 'pluginChange'; request: number; action: PluginAction; name: string; scope: string }
  | { kind: 'setPluginOptions'; request: number; name: string; values: Record<string, string> }
  | { kind: 'pluginOptions'; name: string }
  | { kind: 'pluginSearch'; query: string }
  | { kind: 'addRule' | 'removeRule'; request: number; source: string; behavior: string; rule: string }
  | { kind: 'saveHook'; request: number; source: string; event: string; matcher: string; hook: CliEvent; oldMatcher?: string; oldHook?: CliEvent }
  | { kind: 'removeHook'; request: number; source: string; event: string; matcher: string; hook: CliEvent }
  | { kind: 'addStyle'; request: number; name: string; description: string; instructions: string; keepCoding: boolean; project: boolean }
  | { kind: 'setSkill'; request: number; name: string; value: string }
  | { kind: 'setAutoMemory' | 'setRemoteAlways'; request: number; on: boolean }
  | { kind: 'installClaude' | 'remoteOn' | 'remoteOff' }
  | { kind: 'addMcp'; request: number; name: string; scope: string; transport: string; target: string; extra: string }
  | { kind: 'removeMcp'; request: number; name: string; scope: string }
  | { kind: 'openTerminal'; account?: 'login' | 'logout'; mcp?: string; update?: boolean }
  | { kind: 'remoteControl'; id: string; model?: string; effort?: string; mode?: string; browser?: boolean }
  | { kind: 'openClaudeFile'; which: 'user' | 'project' | 'settings' }
  | { kind: 'openFolder'; path: string }
  | ({ kind: 'start' } & StartOptions)
  | {
      kind: 'history' | 'title' | 'changes' | 'previewEdit' | 'closePreview' | 'cancelQueued' | 'taskOutput' | 'liveOutput' | 'stopTask' | 'moveToBackground';
      id: string;
    }
  | { kind: 'searchSessions'; query: string; archived: boolean }
  | { kind: 'openChange'; id: string; path: string }
  | { kind: 'turnChanges'; id: string; prompt: string; next?: string }
  | { kind: 'openTurnChange' | 'undoChange'; id: string; prompt: string; next?: string; path: string; part?: number }
  | { kind: 'send'; id: string; text: string; images: Embedded[]; paths?: string[]; pasted?: string[]; share?: boolean; now?: boolean; consult?: ConsultWish }
  | {
      kind: 'answer';
      id: string;
      allow: boolean;
      choice?: string;
      always?: boolean;
      mode?: string;
      message?: string;
      answers?: Record<string, string>;
      consult?: ConsultWish;
    }
  | { kind: 'answerForm'; id: string; action: 'accept' | 'decline' | 'cancel'; content?: Record<string, unknown> }
  | { kind: 'pick'; id: string; text: string }
  | { kind: 'sideQuestion'; number: number; question: string }
  | { kind: 'setModel' | 'setEffort' | 'setMode'; value: string }
  | { kind: 'usage'; full?: boolean }
  | { kind: 'attention'; why: 'needs' | 'done' | 'error'; flash: boolean; notify: boolean }
  | { kind: 'moveChat'; editor: boolean }
  | { kind: 'sessionShown'; id: string }
  | { kind: 'chatState'; state: ChatState; title: string }
  | { kind: 'readFiles'; paths: string[] }
  | { kind: 'setFastMode' | 'setSwitchOnFlag' | 'setSaveAll' | 'setReadDebugger' | 'setUltracode'; on: boolean }
  | { kind: 'files'; query: string }
  | { kind: 'gitItems' }
  | { kind: 'gitAsk'; action: GitAction }
  | { kind: 'openFile'; path: string; line?: number; to?: number }
  | { kind: 'openLink'; url: string }
  | { kind: 'findPaths'; request: number; paths: string[] }
  | { kind: 'insertCode'; text: string }
  | { kind: 'textSize'; step: 1 | 0 | -1 }
  | { kind: 'rewindPreview' | 'rewindFiles'; id: string }
  | { kind: 'drop' };

export type CliEvent = Record<string, any>;

export interface ChangePart { oldStart: number; newStart: number; lines: string[]; more: number; undone: boolean }
export interface TurnChange { path: string; added: number; removed: number; created: boolean; note: string; parts: ChangePart[] }
export interface OtherChange { path: string; subagent: boolean; created: boolean; deleted: boolean; added: number; removed: number; parts: ChangePart[] }
export interface SessionMatch { id: string; message: string; text: string; count: number }
export interface SearchStep { query: string; archived: boolean; left: number; item: SessionMatch | null }
export interface McpProblem { name: string | null; scope: string; text: string }
export interface Saved { request: number; change: string; panel: string; name: string | null; error?: string }

export interface OwnAction { name: string; prompt: string }

export type GitAction = 'review' | 'commit';
export interface GitItem { type: 'staged' | 'uncommitted' | 'branch' | 'commit'; name: string; detail: string; text: string }

interface PickedError { text: string; file?: Attachment; missing?: string }

export type HostMessage =
  | {
      kind: 'state';
      folder: string | null;
      trusted: boolean;
      installed: boolean;
      resume?: string | null;
      solution?: string | null;
      tree?: string | null;
      treeShown?: boolean;
    }
  | { kind: 'worktreeWork'; files: number; commits: number; branch: string }
  | { kind: 'worktreeFailed'; text: string }
  | { kind: 'focus' }
  | { kind: 'place'; editor: boolean; docked: boolean }
  | { kind: 'folderChanged'; folder: string | null; solution?: string | null }
  | { kind: 'cli'; run: number; event: CliEvent }
  | { kind: 'exit'; run: number; code: number; error: string }
  | { kind: 'started'; run: number }
  | { kind: 'sameFile'; run: number; tool: string; path: string; chat: string }
  | { kind: 'history'; id: string; records: CliEvent[]; partial?: boolean }
  | { kind: 'sessions'; items: Session[]; archived?: boolean }
  | { kind: 'chatStates'; states: Record<string, ChatState> }
  | ({ kind: 'sessionMatch' } & SearchStep)
  | { kind: 'sessionDone'; action: string; done: string[]; failed: { id: string; text: string }[] }
  | { kind: 'title'; id: string; title: string }
  | { kind: 'handedOff'; id: string }
  | { kind: 'changes'; id: string; items: { path: string; added: number; removed: number }[] }
  | { kind: 'filesRead'; files: Attachment[] }
  | { kind: 'turnChanges'; id: string; prompt: string; items: TurnChange[]; others: OtherChange[] }
  | { kind: 'undone'; id: string; prompt: string; problem?: string | null }
  | { kind: 'files'; query: string; items: string[] }
  | { kind: 'paths'; request: number; files: Record<string, string> }
  | { kind: 'gitItems'; items: GitItem[] }
  | { kind: 'gitAsked'; action: GitAction; item: GitItem }
  | { kind: 'mcpProblems'; items: McpProblem[] }
  | { kind: 'plugins'; items: CliEvent[]; markets: CliEvent[] }
  | { kind: 'pluginResults'; query: string; total: number; items: CliEvent[] }
  | { kind: 'pluginOptions'; name: string; options: CliEvent }
  | { kind: 'ownActions'; items: OwnAction[] }
  | ({ kind: 'saved' } & Saved)
  | { kind: 'attached'; files: Attachment[] }
  | { kind: 'active'; file: Attachment | null; editor?: string | null }
  | { kind: 'edited'; id: string; state: 'changed' | 'same' | 'closed' }
  | { kind: 'answered'; id: string; problem?: string | null }
  | { kind: 'notSent'; id: string; text: string }
  | { kind: 'errors'; action: 'add' | 'fix'; items: PickedError[]; more: number }
  | { kind: 'code'; action: 'add' | 'explain' | 'fix' | 'review' | 'test' | 'document' | 'own'; prompt?: string | null; files: Attachment[]; more?: number }
  | { kind: 'output'; action: 'add' | 'explain'; pane: string; text: string; cut: boolean }
  | { kind: 'crash'; exception: string; file: Attachment | null; stack: string[]; more: boolean }
  | { kind: 'about'; host: string }
  | { kind: 'theme'; background: string; text: string; link: string; highlight: string; button: string; dark: boolean; codeFont?: string; textFont?: string }
  | { kind: 'update'; current: string; newer: string | null }
  | ({ kind: 'setup' } & Setup)
  | { kind: 'advisers'; items: Adviser[]; problem?: string }
  | { kind: 'adviserModels' | 'adviserTried'; provider: string; models?: AdviserModel[]; problem?: string; detail?: string }
  | {
      kind: 'consultStarted';
      number: number;
      action: string;
      provider: { id: string; name: string };
      model?: string | null;
      effort?: string | null;
      question: string;
      pictures?: number;
    }
  | { kind: 'consultNews'; number: number; step?: string; text?: string }
  | { kind: 'consultEnded'; number: number; state: 'done' | 'failed' | 'stopped'; text: string; changed?: boolean; problem?: string; detail?: string }
  | { kind: 'consultMissed'; action: string }
  | { kind: 'error'; text: string };

export interface Bridge {
  postMessage(message: Command): void;
  postMessageWithAdditionalObjects?(message: Command, objects: ArrayLike<unknown>): void;
  addEventListener(type: 'message', listener: (event: { data: HostMessage }) => void): void;
}

declare global {
  interface Window {
    chrome?: { webview?: Bridge };
    demoHost?: Bridge;
  }
}

function connect(): Bridge {
  const bridge = window.demoHost ?? window.chrome?.webview;
  if (!bridge) throw new Error('No host');
  return bridge;
}

const bridge = connect();

export const post = (command: Command): void => bridge.postMessage(command);
export const postFiles = (files: ArrayLike<File>): void => bridge.postMessageWithAdditionalObjects?.({ kind: 'drop' }, files);
export const listen = (listener: (message: HostMessage) => void): void => bridge.addEventListener('message', (event) => listener(event.data));

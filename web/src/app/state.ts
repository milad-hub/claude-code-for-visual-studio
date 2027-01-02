import { type Attachment, type Message } from '../chat/attachments.ts';
import { type Retry } from '../chat/retry.ts';
import { type Prompt } from '../chat/prompt.ts';
import { type CliEvent, type ConsultSettings } from '../host.ts';
import { type IconName } from '../ui/icons.ts';

interface Model {
  value: string;
  resolvedModel: string;
  displayName: string;
  description: string;
  supportedEffortLevels?: string[];
  supportsFastMode?: boolean;
  supportsAutoMode?: boolean;
}
export interface SlashCommand { name: string; description: string; argumentHint?: string }
interface Preferences {
  model?: string;
  effort?: string;
  mode?: string;
  switchOnFlag?: boolean;
  suggestions?: boolean;
  saveAll?: boolean;
  readDebugger?: boolean;
  consult?: ConsultSettings;
  flash?: boolean;
  notify?: boolean;
  share?: boolean;
  focusView?: boolean;
  pinPrompt?: boolean;
  ctrlEnter?: boolean;
  escStops?: boolean;
  updateCheck?: boolean;
  browserDefault?: boolean;
  skippedUpdate?: string;
  seenVersion?: string;
}

export const modes: { value: string; label: string; detail: string; icon: IconName }[] = [
  { value: 'default', label: 'Manual', detail: 'Asks before edits and most commands', icon: 'hand' },
  { value: 'acceptEdits', label: 'Accept edits', detail: 'Edits and deletes project files without asking', icon: 'edit' },
  { value: 'plan', label: 'Plan', detail: 'Explores and presents a plan before editing', icon: 'plan' },
  { value: 'auto', label: 'Auto', detail: 'Runs what it judges lower-risk, blocks the rest, rarely asks', icon: 'auto' },
];

export const effortNames: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };

export const state = {
  folder: null as string | null,
  ready: false,
  host: '',
  alive: false,
  busy: false,
  run: -1,
  sessionId: '',
  title: '',
  models: [] as Model[],
  commands: [] as SlashCommand[],
  model: 'default',
  effort: '',
  mode: 'default',
  fast: false,
  switchOnFlag: true,
  ultracode: false,
  ultracodeAvailable: false,
  flaggedEnd: '' as '' | 'edit' | 'stop',
  since: 0,
  active: null as Attachment | null,
  cacheEnds: 0,
  cacheMinutes: 0,
  restoring: '',
  reveal: '',
  words: '',
  stale: false,
  rewindTo: '',
  partial: false,
  word: '',
  retry: null as Retry | null,
  browser: false,
  context: null as CliEvent | null,
  version: '',
  solution: '',
  tree: '',
  styles: [] as string[],
  style: 'default',
  stylesDir: '',
  consultSelf: false,
  remoteAllowed: true,
  remoteAlways: false,
  remote: '' as '' | 'starting' | 'on' | 'stopping',
  remoteLink: '',
  planModel: '',
  stopping: false,
  askedStop: false,
  between: false,
  suggestion: '',
  thinking: false,
  thinkingTokens: 0,
  fork: false,
  away: false,
  inEditorArea: false,
  lastOpen: '',
  ended: '' as '' | 'done' | 'error',
  titleAsked: 0,
  rewinding: null as { prompt: Prompt; conversation: boolean; edit: boolean; restoring?: boolean } | null,
};

export const preferences: Preferences = readPreferences();
export const attached: Attachment[] = [];
export interface Queued extends Message { id: string; sent: boolean; recalled?: () => void }
export const queue: Queued[] = [];
export const requests = new Map<string, CliEvent>();

export function readPreferences(): Preferences {
  try {
    return JSON.parse(localStorage.getItem('preferences') ?? '{}') ?? {};
  } catch {
    return {};
  }
}

export function prefer(change: Preferences): void {
  Object.assign(preferences, change);
  localStorage.setItem('preferences', JSON.stringify(preferences));
}

export const nameOf = (id: unknown): string =>
  state.models.find((m) => m.value !== 'default' && (m.resolvedModel === id || m.value === id))?.displayName ?? (typeof id === 'string' ? id : 'another model');
export const model = (): Model | undefined => state.models.find((m) => m.value === state.model);

export function modelName(): string {
  const planning = state.mode === 'plan' && state.models.find((m) => m.value !== 'default' && m.resolvedModel === state.planModel);
  if (planning) return planning.displayName;
  const current = model();
  if (!current) return state.model === 'default' ? 'Default' : state.model;
  return (state.models.find((m) => m.value !== 'default' && m.resolvedModel === current.resolvedModel) ?? current).displayName;
}

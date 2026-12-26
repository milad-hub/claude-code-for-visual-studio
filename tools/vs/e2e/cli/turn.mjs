import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { modelName, version } from './replies.mjs';
import { play } from './scenes.mjs';
import { config } from './session.mjs';
import { fileTools } from './tools.mjs';

const usage = { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 20_000, output_tokens: 5 };
const pieces = (text) => text.match(/\S+\s*|\s+/g) ?? [''];

export async function runTurn({ host, message, options, send, server, session, settings, stop, signal }) {
  const began = Date.now();
  const model = modelName(options.model);
  let last = '';
  let inTool = false;
  let steps = 0;
  const emit = (event) => send({ ...event, session_id: session.id, uuid: event.uuid ?? randomUUID() });
  const stream = (event) => emit({ type: 'stream_event', event, parent_tool_use_id: null });
  const heard = (content, more = {}) => {
    const uuid = more.uuid ?? randomUUID();
    const { tool_use_result: toolUseResult } = more;
    session.add('user', { role: 'user', content }, uuid, { ...(toolUseResult === undefined ? {} : { toolUseResult }), ...(more.isReplay ? { permissionMode: options.mode } : {}) });
    emit({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null, timestamp: new Date().toISOString(), ...more, uuid });
  };

  async function reply(reason, start, write) {
    const id = `msg_${randomUUID().replaceAll('-', '')}`;
    const base = { model, id, type: 'message', role: 'assistant', stop_reason: null, stop_sequence: null, usage };
    const said = (part, more = {}) => {
      const uuid = randomUUID();
      session.add('assistant', { ...base, content: [part] }, uuid);
      emit({ type: 'assistant', message: { ...base, content: [part] }, parent_tool_use_id: null, timestamp: new Date().toISOString(), ...more, uuid });
      return uuid;
    };
    steps++;
    emit({ type: 'system', subtype: 'status', status: 'requesting' });
    stream({ type: 'message_start', message: { ...base, content: [] } });
    stream({ type: 'content_block_start', index: 0, content_block: start });
    await write(said, (delta) => stream({ type: 'content_block_delta', index: 0, delta }));
    stream({ type: 'content_block_stop', index: 0 });
    stream({ type: 'message_delta', delta: { stop_reason: reason, stop_sequence: null }, usage });
    stream({ type: 'message_stop' });
  }

  const say = (text, { waits = false } = {}) =>
    reply('end_turn', { type: 'text', text: '' }, async (said, delta) => {
      let shown = '';
      const rest = async (ms) => {
        await pause(ms);
        if (!signal.aborted) return;
        said({ type: 'text', text: shown }, { aborted: true });
        signal.throwIfAborted();
      };
      for (const word of pieces(text)) {
        delta({ type: 'text_delta', text: word });
        shown += word;
        await rest(5);
      }
      while (waits && !existsSync(join(config, 'go'))) await rest(50);
      last = text;
      said({ type: 'text', text });
    });

  async function hook(name, input, id) {
    const wanted = settings.hooks.filter(({ matcher }) => !matcher || new RegExp(`^(?:${matcher})$`).test(name)).flatMap((entry) => entry.hookCallbackIds);
    for (const callback_id of wanted) {
      const about = { session_id: session.id, cwd: session.cwd, hook_event_name: 'PreToolUse', tool_name: name, tool_input: input, tool_use_id: id };
      const { response, subtype } = await host.ask({ subtype: 'hook_callback', callback_id, input: about, tool_use_id: id }, { signal });
      if (subtype !== 'success') throw new Error('the hook was refused');
      const answer = response?.hookSpecificOutput;
      if (answer?.permissionDecision === 'deny') return answer.permissionDecisionReason;
    }
    return null;
  }

  const suggestion = (name) => (name.startsWith('mcp__') ? { type: 'addRules', rules: [{ toolName: name }], behavior: 'allow', destination: 'localSettings' } : { type: 'setMode', mode: 'acceptEdits', destination: 'session' });
  const isFree = (name) => name === 'Read' || settings.allowed.has(name) || (options.mode === 'acceptEdits' && ['Edit', 'Write'].includes(name));

  async function permission(name, input, id) {
    if (isFree(name)) return { input };
    const inside = name.startsWith('mcp__') ? { mcp_server: { name: server.name, source: 'sdk' } } : { description: relative(session.cwd, input.file_path ?? session.cwd) };
    const request = { subtype: 'can_use_tool', tool_name: name, display_name: name.split('__').at(-1), input, ...inside, permission_suggestions: [suggestion(name)], tool_use_id: id };
    const { response, subtype } = await host.ask(request, { signal });
    if (subtype !== 'success' || !['allow', 'deny'].includes(response?.behavior)) throw new Error('the permission question got no valid answer');
    if (response.behavior === 'deny' && response.interrupt) stop();
    signal.throwIfAborted();
    if (response.behavior === 'deny') return { refused: response.message };
    if (!response.updatedInput) throw new Error('an approval needs updatedInput');
    for (const change of response.updatedPermissions ?? []) {
      if (change.type === 'setMode') options.mode = change.mode;
      else if (change.type === 'addRules') change.rules.forEach((rule) => settings.allowed.add(rule.toolName));
      else throw new Error(`the permission change ${change.type} is not known here`);
    }
    return { input: response.updatedInput };
  }

  async function act(name, input, id, said) {
    if (['Edit', 'Write'].includes(name)) session.copies.track(input.file_path, said);
    if (!name.startsWith('mcp__')) return { ...fileTools[name](input), content: null };
    const { content, isError } = await server.call('tools/call', { name: name.split('__').at(-1), arguments: input, _meta: { 'claudecode/toolUseId': id } }, signal);
    return { text: content.map((part) => part.text ?? '').join('\n'), content, result: content, failed: isError };
  }

  async function step(name, input, id, said) {
    const refusal = await hook(name, input, id);
    const allowed = refusal ? { refused: refusal } : await permission(name, input, id);
    if (allowed.refused) {
      heard([{ type: 'tool_result', content: allowed.refused, is_error: true, tool_use_id: id }], { tool_use_result: `Error: ${allowed.refused}` });
      return { refused: allowed.refused, text: '' };
    }
    const done = await act(name, allowed.input, id, said);
    const userModified = JSON.stringify(allowed.input) !== JSON.stringify(input);
    const text = done.text + (userModified ? '\n\nThe user modified your proposed changes before accepting them.' : '');
    const own = ['Edit', 'Write'].includes(name);
    heard([{ tool_use_id: id, type: 'tool_result', content: done.content ?? text, ...(done.failed ? { is_error: true } : {}) }], { tool_use_result: own ? { ...done.result, userModified } : done.result });
    return { text };
  }

  async function use(name, input) {
    const id = `toolu_${randomUUID().replaceAll('-', '')}`;
    const part = { type: 'tool_use', id, name, input };
    let work;
    inTool = true;
    await reply('tool_use', { ...part, input: {} }, (said, delta) => {
      delta({ type: 'input_json_delta', partial_json: JSON.stringify(input) });
      work = step(name, input, id, said(part));
      work.catch(() => {});
    });
    try {
      const done = await work;
      inTool = false;
      return done;
    } catch (error) {
      if (signal.aborted) heard([{ type: 'tool_result', content: "The user doesn't want to proceed with this tool use.", is_error: true, tool_use_id: id }], { tool_use_result: 'User rejected tool use' });
      signal.throwIfAborted();
      throw error;
    }
  }

  const tools = (await server?.tools()) ?? [];
  const names = [...Object.keys(fileTools), ...tools.map((tool) => `mcp__${server.name}__${tool.name}`)];
  emit({ type: 'system', subtype: 'init', cwd: session.cwd, tools: names, mcp_servers: server ? [{ name: server.name, status: 'connected' }] : [], model, permissionMode: options.mode, slash_commands: ['compact', 'usage'], apiKeySource: 'none', claude_code_version: version, output_style: 'default' });
  const { text } = message.message.content.findLast((part) => part.type === 'text');
  const texts = session.texts();
  heard(message.message.content, { uuid: message.uuid, isReplay: true });
  session.copies.begin(message.uuid);
  const result = (more) => {
    session.end(text);
    const cost = { inputTokens: 2, outputTokens: 5, cacheReadInputTokens: 20_000, cacheCreationInputTokens: 0, costUSD: 0, contextWindow: 200_000, maxOutputTokens: 32_000 };
    emit({ type: 'result', duration_ms: Date.now() - began, duration_api_ms: 0, num_turns: steps, total_cost_usd: 0, usage, modelUsage: { [model]: cost }, permission_denials: [], fast_mode_state: 'off', ...more });
  };
  try {
    await play(text, { path: (name) => (isAbsolute(name) ? name : join(session.cwd, name)), say, texts, use });
    result({ subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', result: last });
  } catch (error) {
    if (!signal.aborted) throw error;
    heard([{ type: 'text', text: `[Request interrupted by user${inTool ? ' for tool use' : ''}]` }]);
    result({ subtype: 'error_during_execution', is_error: true, stop_reason: null, terminal_reason: inTool ? 'aborted_tools' : 'aborted_streaming', errors: [] });
  }
}

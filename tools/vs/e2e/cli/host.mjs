import { randomUUID } from 'node:crypto';

export function createHost(send) {
  const waiting = new Map();
  const over = new Set();

  function ask(request, { quiet = false, signal } = {}) {
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const stop = () => {
        waiting.delete(id);
        over.add(id);
        if (!quiet) send({ type: 'control_cancel_request', request_id: id });
        reject(signal.reason);
      };
      signal?.addEventListener('abort', stop, { once: true });
      waiting.set(id, (response) => {
        signal?.removeEventListener('abort', stop);
        resolve(response);
      });
      send({ type: 'control_request', request_id: id, request });
    });
  }

  function answered(message) {
    const { response } = message;
    if (over.delete(response?.request_id)) return;
    const done = waiting.get(response?.request_id);
    if (!done) throw new Error(`an answer to a question that nobody asked: ${response?.request_id}`);
    waiting.delete(response.request_id);
    send(message);
    done(response);
  }
  return { answered, ask };
}

export function createServer(host, name) {
  let last = -1;
  let tools = Promise.resolve([]);

  const call = async (method, params, signal) => {
    const id = ++last;
    const cancel = () => void tell('notifications/cancelled', { requestId: id, reason: 'AbortError: remote-cancel' });
    signal?.addEventListener('abort', cancel, { once: true });
    const message = { method, ...(params ? { params } : {}), jsonrpc: '2.0', id };
    const { error, response } = await host.ask({ subtype: 'mcp_message', server_name: name, message }, { quiet: true, signal });
    signal?.removeEventListener('abort', cancel);
    const answer = response?.mcp_response;
    if (answer?.id !== id) throw new Error(`${method} was answered with another number: ${error ?? answer?.id}`);
    if (answer.error) throw new Error(`${method} failed: ${answer.error.message}`);
    return answer.result;
  };
  const tell = async (method, params) => {
    const message = { jsonrpc: '2.0', method, ...(params ? { params } : {}) };
    const { subtype } = await host.ask({ subtype: 'mcp_message', server_name: name, message });
    if (subtype !== 'success') throw new Error(`${method} was not accepted`);
  };
  const list = () => (tools = call('tools/list').then((result) => result.tools));
  const connect = async () => {
    const protocolVersion = '2025-11-25';
    const { protocolVersion: chosen } = await call('initialize', { protocolVersion, capabilities: {}, clientInfo: { name: 'claude-code', version: '0' } });
    if (chosen !== protocolVersion) throw new Error(`the server speaks ${chosen}`);
    await tell('notifications/initialized');
    return list();
  };
  const start = () => (tools = connect());
  return { call, list, name, start, tools: () => tools };
}

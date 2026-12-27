import assert from 'node:assert/strict';
import { Swarm } from '../controller.js';

// The board is private to one fixture. Return detached views so that a later
// transition cannot change an earlier expectedRevision or a staged dispatch.
export function board(root, cards, children) {
  let enabled = false;
  function getTask(_caller, id) {
    const card = cards.get(id);
    assert.ok(card, `Unknown task ${id}`);
    return structuredClone(card);
  }
  function commit(card) {
    cards.set(card.id, card);
    for (const row of cards.values()) {
      row.ready = row.status === 'pending' && row.blockedBy.every(id => cards.get(id)?.status === 'completed');
    }
    return getTask(root, card.id);
  }
  return {
    isEnabled: () => enabled,
    async setEnabled(caller, value, signal) {
      signal?.throwIfAborted();
      assert.equal(caller, root);
      enabled = value;
    },
    getTask,
    listTasks: () => structuredClone([...cards.values()]),
    async createTask(_caller, input, signal) {
      signal?.throwIfAborted();
      assert.ok(enabled);
      return commit({ blockedBy: [], writeScopes: [], ...structuredClone(input),
        id: String(cards.size + 1), revision: 1, status: 'pending', writeScopeWarnings: [] });
    },
    async updateTask(caller, { taskId, expectedRevision, action }, signal) {
      signal?.throwIfAborted();
      assert.ok(enabled);
      const card = getTask(caller, taskId);
      assert.equal(expectedRevision, card.revision, `Stale revision for ${taskId}`);
      switch (action) {
        case 'claim':
          assert.ok(card.ready && !card.ownerId);
          card.status = 'in_progress';
          card.ownerId = caller.id;
          card.ownerName = children.get(caller.id)?.name ?? 'lead';
          break;
        case 'complete':
        case 'release':
          assert.equal(card.status, 'in_progress');
          assert.ok(caller === root || card.ownerId === caller.id);
          card.status = action === 'complete' ? 'completed' : 'pending';
          break;
        case 'reopen':
          assert.equal(caller, root);
          assert.equal(card.status, 'completed');
          card.status = 'pending';
          break;
        default: assert.fail(`Unsupported fixture transition: ${action}`);
      }
      if (card.status === 'pending') {
        delete card.ownerId;
        delete card.ownerName;
      }
      card.revision++;
      return commit(card);
    },
  };
}

export async function setup(size = 3, Controller = Swarm) {
  const signal = new AbortController().signal;
  const route = { provider: 'fixture', model: 'offline' };
  const root = { id: 'root', model: { current: () => ({ ...route }) } };
  const cards = new Map(), children = new Map(), results = new Map();
  const starts = [], sends = [], wakes = [];
  let record, sequence = 0;

  // Match the synchronous subagent/start binding for fresh and resumed turns.
  function publish(child) {
    const member = s.busy.find(m => m.child === child.id);
    assert.ok(member && !member.runId, 'Expected a fresh reserved turn');
    member.runId = `run-${++sequence}`;
    child.activity = 'running';
    children.set(child.id, child);
    return `message-${sequence}`;
  }
  const host = {
    teams: board(root, cards, children),
    journal: {
      verify() {},
      async load() { return structuredClone(record); },
      async put(data) { record = JSON.parse(JSON.stringify(data)); },
    },
    async library() { return { defaults: {}, templates: [] }; },
    async routes() { return [{ ...route, efforts: ['low', 'medium', 'high'] }]; },
    preflight() {},
    attach() { host.attached = true; },
    detach() { host.attached = false; },
    capacity: () => ({ running: [...children.values()].filter(c => c.activity === 'running').length, limit: 16 }),
    async descendants() { return structuredClone([...children.values()]); },
    notices: [], nudges: [], interrupts: [], disposals: [],
    wake(text) { wakes.push(text); },
    fallback(text) { wakes.push(text); },
    notice(text) { host.notices.push(text); },
    nudge(child, text) {
      if (children.get(child)?.activity !== 'running') return false;
      host.nudges.push({ child, text });
      return true;
    },
    interrupt(child) { host.interrupts.push(child); }, // Only settle() confirms exit.
    async start(spec) {
      spec.signal.throwIfAborted();
      const { childId, name, label } = spec;
      assert.ok(!children.has(childId));
      starts.push(spec);
      const messageId = publish({ id: childId, name, label, parentId: root.id, depth: 1,
        kind: 'child', mode: 'continuable', hasChildren: false });
      const result = new Promise(resolve => results.set(childId, resolve));
      return { childId, name, messageId, result, async dispose() { host.disposals.push(childId); } };
    },
    async select(child, selection, signal) {
      signal.throwIfAborted();
      assert.equal(children.get(child)?.activity, 'inactive');
      return { ...selection };
    },
    async send(child, prompt, signal) {
      signal.throwIfAborted();
      assert.equal(children.get(child)?.activity, 'inactive');
      sends.push({ child, childId: child, prompt, signal });
      return publish(children.get(child));
    },
  };
  const s = new Controller(root, host);
  await s.hydrate();
  await s.serial(() => s.human({ action: 'on', rev: s.rev, budget: size }, signal));
  await s.serial(() => s.human({ action: 'start', rev: s.rev, goal: '离线测试' }, signal));
  // freePreset caps the initial roster at three, even with a larger budget.
  const count = size - s.settings.members.length;
  if (count > 0) await s.serial(() => s.control({ action: 'expand', count, text: '补齐测试席位' }, signal));

  async function dispatch(seat = 's1', job = {}) {
    const defaults = job.task === undefined ? { subject: `任务 ${seat}`, brief: '验证结果并回报', paths: [] } : {};
    const jobs = [{ ...defaults, ...job, seat }];
    const [out] = await s.serial(() => s.control({ action: 'dispatch', jobs }, signal));
    return out;
  }

  async function settle(seat, reason = 'completed', opts = {}) {
    const m = s.members.get(seat);
    assert.ok(m?.active && m.runId, `No running turn for ${seat}`);
    const id = m.child, taskId = m.task;
    const update = action => host.teams.updateTask({ id }, { taskId, action, expectedRevision: cards.get(taskId).revision });
    if (!m.consult) {
      if (cards.get(taskId).status === 'pending') await update('claim');
      // The controller, not the captain, completes or releases a module card.
      if (!m.captain && reason === 'completed' && opts.complete !== false && cards.get(taskId).status === 'in_progress') {
        await update('complete');
      }
    }
    const output = [{ type: 'text', text: opts.text ?? `${taskId} ${reason}` }];
    const info = { id, runId: m.runId, provider: 'spawn', local: true, parentSessionId: root.id,
      stopReason: reason, lastAssistantMessage: output };
    if (opts.error) m.error = opts.error; // Synthetic diagnostic: subagent/end itself has no error field.
    children.get(id).activity = 'inactive';
    results.get(id)?.({ output, stopReason: reason });
    results.delete(id);
    return s.serial(() => s.ended(info));
  }
  return { s, host, cards, starts, sends, wakes, signal, dispatch, settle };
}

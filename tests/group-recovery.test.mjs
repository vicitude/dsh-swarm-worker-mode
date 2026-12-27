import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './host.mjs';

// Each array describes one captain's staff. Time passes only at tick boundaries;
// no sleeps, real teams or model requests are involved.
async function group(t, teams = [['s1']]) {
  const roster = teams.flatMap((staff, i) => {
    const id = `c${i + 1}`;
    return [{ id, role: 'captain', parent: 'lead' }, ...staff.map(id2 => ({ id: id2, role: 'staff', parent: id }))];
  });
  const f = await setup(roster.length);
  const { s, host, signal, cards, dispatch, settle } = f;
  let now = 1_800_000_000_000;
  host.now = () => now;
  t.after(() => s.recovery.cancel());
  await s.serial(() => s.control({ action: 'regroup', text: '组内故障恢复验证', roster }, signal));
  const tick = ms => {
    now += ms;
    return s.serial(() => s.recovery.tick());
  };
  const human = (action, opts = {}) => s.serial(() => s.human({ action, rev: s.rev, ...opts }, signal));
  async function captain(seat, args) {
    const m = s.members.get(seat);
    assert.ok(m?.active && m.captain);
    const agent = { id: m.child }, card = cards.get(m.task);
    if (card.ready) await host.teams.updateTask(agent, { action: 'claim', taskId: card.id, expectedRevision: card.revision });
    return s.serial(() => s.groups.control(m, agent, args, signal));
  }
  async function wave(seat = 'c1') {
    const { task } = await dispatch(seat, { kind: 'module' });
    const jobs = roster.filter(slot => slot.parent === seat).map(({ id }) => ({
      seat: id, subject: `核验 ${id}`, brief: '验证产物并汇报证据', paths: [`lib/${id}`],
    }));
    const { queued } = await captain(seat, { action: 'dispatch', jobs });
    await settle(seat);
    return [task, ...queued];
  }
  async function accept(seat = 'c1') {
    const { tasks } = await captain(seat, { action: 'status' });
    assert.ok(tasks.length && tasks.every(task => task.verified));
    await captain(seat, { action: 'accept', text: '组内复验完成', evidence: '原卡核对通过' });
    await settle(seat);
  }
  const busy = () => s.busy.map(m => m.task).sort();
  return { ...f, tick, human, captain, wave, accept, busy };
}

test('组内执行员限流：遵守供应方等待时间，续作原卡，最后只复核一次', async t => {
  const { s, wave, settle, starts, cards, tick, busy, accept } = await group(t);
  const [mod, worker] = await wave();
  const prior = s.members.get('s1').child;
  await settle('s1', 'error', { error: { status: 429, providerRetryAfterMs: 42_000 } });
  assert.equal(cards.get(worker).status, 'pending');
  assert.equal(s.retries.get(worker)?.type, 'rate');
  await tick(41_999);
  assert.deepEqual(busy(), []);
  await tick(1);
  assert.deepEqual(busy(), [worker]);
  assert.notEqual(s.members.get('s1').child, prior);
  await settle('s1');
  assert.deepEqual(busy(), [mod]);
  await accept();
  assert.equal(s.groups.allAccepted(), true);
  assert.deepEqual(starts.map(x => x.delivery), Array(4).fill('caller'));
  assert.equal(cards.size, 2);
});

test('组长复核时输出截断：保留子卡证据，不重做执行员任务', async t => {
  const { s, wave, settle, cards, starts, tick, busy, accept } = await group(t);
  const [mod, worker] = await wave();
  await settle('s1');
  const verified = structuredClone(cards.get(worker));
  const prior = s.members.get('c1').child;
  await settle('c1', 'max-tokens');
  assert.equal(s.retries.get(mod)?.type, 'output');
  await tick(1_499);
  assert.deepEqual(busy(), []);
  await tick(1);
  assert.deepEqual(busy(), [mod]);
  assert.notEqual(s.members.get('c1').child, prior);
  await accept();
  assert.deepEqual(cards.get(worker), verified);
  assert.equal(cards.get(mod).status, 'completed');
  assert.equal(starts.length, 4);
});

test('组长已提交分工却异常退出：不擅自启动子卡，重派原模块后再批准', async t => {
  const { s, dispatch, settle, captain, tick, cards, starts, busy, accept } = await group(t);
  const { task } = await dispatch('c1', { kind: 'module' });
  const { queued: [worker] } = await captain('c1', { action: 'dispatch', jobs: [
    { seat: 's1', subject: '预建任务', brief: '等待交接', paths: [] },
  ] });
  await settle('c1', 'error', { error: { status: 503 } });
  await tick(60_000);
  assert.equal(starts.length, 1);
  assert.equal(s.groups.modules.get(task).stage, 'blocked');
  assert.equal(cards.get(worker).status, 'pending');
  await dispatch('c1', { task });
  await captain('c1', { action: 'dispatch', jobs: [{ seat: 's1', task: worker }] });
  await settle('c1');
  assert.deepEqual(busy(), [worker]);
  await settle('s1');
  await accept();
  assert.equal(cards.size, 2);
});

test('并发故障恢复受宿主剩余容量约束：仅补空位，最后一张返回才复核', async t => {
  const { s, host, wave, settle, tick, busy, starts, accept } = await group(t, [['s1', 's2']]);
  const [mod, a, b] = await wave();
  assert.deepEqual(busy(), [a, b]);
  await Promise.all(['s1', 's2'].map(id => settle(id, 'error', { error: { status: 503 } })));
  assert.equal(s.retries.size, 2);
  const capacity = host.capacity;
  host.capacity = () => ({ ...capacity(), limit: 1 });
  await tick(5_000);
  assert.equal(s.busy.length, 1);
  assert.equal(s.retries.size, 1);
  const first = s.busy[0];
  await settle(first.id);
  assert.deepEqual(busy(), [a, b].filter(task => task !== first.task));
  await settle(s.busy[0].id);
  assert.deepEqual(busy(), [mod]);
  await accept();
  assert.equal(starts.length, 6);
  assert.equal(s.retries.size, 0);
});

test('组内 hold 只冻结本组恢复；另一组仍能续作和验收', async t => {
  const { s, wave, settle, human, tick, busy, cards, accept } = await group(t, [['s1'], ['s2']]);
  const [mod, first] = await wave();
  const [other, second] = await wave('c2');
  await human('hold', { seat: 'c1' });
  await Promise.all(['s1', 's2'].map(id => settle(id, 'max-tokens')));
  await tick(2_000);
  assert.deepEqual(busy(), [second]);
  assert.ok(s.retries.has(first));
  await settle('s2');
  await accept('c2');
  assert.equal(cards.get(other).status, 'completed');
  assert.equal(cards.get(mod).status, 'pending');
  await human('unhold', { seat: 'c1' });
  assert.deepEqual(busy(), [first]);
  await settle('s1');
  await accept();
  assert.equal(s.groups.allAccepted(), true);
});

test('并发中单卡隔离不丢兄弟成果：核实后重委原模块，仅复派故障子卡', async t => {
  const { s, wave, settle, human, tick, dispatch, busy, captain, cards, accept } = await group(t, [['s1', 's2']]);
  const [mod, bad, good] = await wave();
  await settle('s1', 'error', { error: { status: 401 } });
  assert.ok(s.recovery.frozen.has(bad));
  assert.deepEqual(busy(), [good]);
  await settle('s2');
  const verified = structuredClone(cards.get(good));
  await tick(30_000);
  assert.deepEqual(busy(), []);
  assert.equal(s.groups.modules.get(mod).stage, 'blocked');
  await assert.rejects(dispatch('c1', { task: mod }));
  await human('verified', { task: bad });
  assert.deepEqual(busy(), []);
  await dispatch('c1', { task: mod });
  await assert.rejects(captain('c1', { action: 'accept', text: '提前收工', evidence: '仅部分完成' }));
  await captain('c1', { action: 'dispatch', jobs: [{ seat: 's1', task: bad }] });
  await settle('c1');
  assert.deepEqual(busy(), [bad]);
  await settle('s1');
  await accept();
  assert.deepEqual(cards.get(good), verified);
  assert.equal(cards.size, 3);
  assert.equal(s.stale.size, 0);
  assert.equal(s.groups.allAccepted(), true);
});

test('全局暂停期间解除 hold 不启动到期任务；恢复后仅派一次', async t => {
  const { s, wave, human, settle, tick, busy, starts, accept } = await group(t);
  const [, worker] = await wave();
  await human('hold', { seat: 'c1' });
  await human('pause');
  await settle('s1', 'error', { error: { code: 'TIMEOUT' } });
  await human('unhold', { seat: 'c1' });
  await tick(20_000);
  assert.equal(s.phase, 'paused');
  assert.equal(starts.length, 2);
  assert.ok(s.retries.has(worker));
  await human('resume');
  await tick(1);
  assert.deepEqual(busy(), [worker]);
  assert.equal(starts.length, 3);
  await settle('s1');
  await accept();
});

test('模块级重试超时：容量耗尽持续十五分钟，隔离原模块，人工核实后才可复派', async t => {
  const { s, host, dispatch, settle, tick, busy, starts, human } = await group(t);
  const { task } = await dispatch('c1', { kind: 'module' });
  await settle('c1', 'error', { error: { status: 503 } });
  const capacity = host.capacity;
  host.capacity = () => ({ limit: 1, running: 1 });
  await tick(15 * 60_000 - 1);
  assert.ok(s.retries.has(task));
  host.capacity = capacity;
  await tick(1);
  assert.equal(s.retries.size, 0);
  assert.ok(s.recovery.frozen.has(task));
  assert.equal(s.groups.modules.get(task).stage, 'blocked');
  assert.equal(starts.length, 1);
  await assert.rejects(dispatch('c1', { task }));
  await human('verified', { task });
  assert.deepEqual(busy(), []);
  await dispatch('c1', { task });
  assert.deepEqual(busy(), [task]);
});

test('子卡退出回执丢失：一次漏报不释放，连续两次隔离本模块，不误验收', async t => {
  const { s, host, wave, tick, busy, starts, dispatch, human } = await group(t);
  const [mod, worker] = await wave();
  const descendants = host.descendants;
  host.descendants = async () => [];
  await tick(60_000);
  assert.deepEqual(busy(), [worker]);
  await tick(60_000);
  assert.deepEqual(busy(), []);
  assert.ok(s.recovery.frozen.get(worker)?.uncertain);
  assert.equal(s.groups.modules.get(mod).stage, 'blocked');
  assert.equal(s.groups.allAccepted(), false);
  host.descendants = descendants; // 原席位仍在运行，不能当作已确认离线。
  await assert.rejects(human('verified', { task: worker }));
  await assert.rejects(dispatch('c1', { task: mod }));
  assert.equal(starts.length, 2);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './host.mjs';

const human = ({ s, signal }, action, data) => s.serial(() => s.human({ rev: s.rev, action, ...data }, signal));
const control = ({ s, signal }, action, data) => s.serial(() => s.control({ action, ...data }, signal));
const job = (seat, ...paths) => ({ seat, subject: `检查 ${seat}`, brief: '执行检查', paths });
const delivery = { text: '交付测试结果', evidence: '核对任务卡与测试报告' };

test('开工按自由额度编队，仅唤醒总管，不提前建卡或拉起成员', async () => {
  const { s, host, cards, starts, wakes } = await setup(5);
  assert.equal(s.phase, 'running');
  assert.equal(s.team, true);
  assert.equal(s.round, 1);
  assert.equal(s.settings.formation, 'free');
  assert.equal(s.settings.parallel, 5);
  assert.deepEqual(s.settings.members.map(m => m.id), ['s1', 's2', 's3', 's4', 's5']);
  assert.equal(cards.size, 0);
  assert.equal(starts.length, 0);
  assert.equal(wakes.length, 1);
  assert.match(wakes[0], /开工/);
  assert.equal((await host.journal.load()).phase, 'running');
});

test('直属任务送达 parent，同席换卡换会话，迟到的旧结算不能关闭新卡', async () => {
  const { s, host, starts, sends, cards, dispatch, settle } = await setup();
  const first = await dispatch();
  assert.equal(first.started, true);
  const { child, runId } = s.members.get('s1');
  assert.equal(starts[0].delivery, 'parent');
  assert.equal(starts[0].childId, child);
  await settle('s1', 'completed', { text: '样例核验通过' });
  assert.equal(cards.get(first.task).ownerId, child);
  assert.match(s.snapshots.get('s1').text, /样例核验通过/);
  assert.equal((await host.descendants())[0].activity, 'inactive');

  const next = await dispatch('s1', { brief: '独立二次核验' });
  assert.equal(next.started, true);
  assert.equal(starts.length, 2);
  assert.equal(sends.length, 0);
  assert.notEqual(starts[1].childId, child);
  assert.match(starts[1].prompt[0].text, /独立二次核验/);
  assert.doesNotMatch(starts[1].prompt[0].text, /样例核验通过/);
  assert.notEqual(s.members.get('s1').runId, runId);
  await s.serial(() => s.ended({ id: child, runId, stopReason: 'completed' }));
  assert.deepEqual(s.busy.map(m => m.task), [next.task]);
  await settle('s1');
  assert.equal(cards.get(next.task).status, 'completed');
});

test('并发限制分别受蜂群和宿主约束，超限不留卡或预占席位', async () => {
  const f = await setup();
  const { s, host, starts, cards, dispatch, settle } = f;
  await human(f, 'save', { settings: { ...s.settings, parallel: 2, matchParallel: false } });
  const ownCapacity = host.capacity;
  host.capacity = () => ({ running: 15, limit: 16 });
  const batch = () => control(f, 'dispatch', { jobs: [job('s1'), job('s2')] });
  await assert.rejects(batch(), /并发余量/);
  assert.equal(cards.size, 0);
  host.capacity = ownCapacity;
  const results = await batch();
  assert.deepEqual(results.map(r => r.started), [true, true]);
  assert.equal(s.busy.length, 2);
  await assert.rejects(dispatch('s3'), /并发上限/);
  assert.equal(cards.size, 2);
  assert.equal(starts.length, 2);
  await settle('s2');
  assert.equal((await dispatch('s3')).started, true);
  await Promise.all([settle('s1'), settle('s3')]);
  assert.equal(s.busy.length, 0);
});

test('写锁拒绝批内和在途路径重叠；只读、同名前缀及退场后重派均可用', async () => {
  const f = await setup();
  const { dispatch, cards, settle } = f;
  const jobs = [job('s1', 'Src/UI'), job('s2', 'src\\ui\\button.js')];
  await assert.rejects(control(f, 'dispatch', { jobs }), /写入范围重叠/);
  assert.equal(cards.size, 0);
  await dispatch('s1', jobs[0]);
  await assert.rejects(dispatch('s2', jobs[1]), /写入范围重叠/);
  await assert.rejects(dispatch('s1'), /繁忙/);
  assert.equal((await dispatch('s2', { paths: ['src/ui2'] })).started, true);
  assert.equal((await dispatch('s3')).started, true);
  await settle('s1');
  assert.equal((await dispatch('s1', jobs[1])).started, true);
  await Promise.all(['s1', 's2', 's3'].map(seat => settle(seat)));
});

test('变更重开原卡及下游，按依赖顺序复验，不克隆卡片', async () => {
  const f = await setup();
  const { s, cards, starts, dispatch, settle } = f;
  const { task } = await dispatch();
  const [dep] = await control(f, 'plan', { jobs: [{ ...job('s2'), blockedBy: [task] }] });
  const downstream = () => dispatch('s2', { task: dep.id });
  assert.equal(dep.ready, false);
  await assert.rejects(downstream(), /尚未就绪/);
  await settle('s1');
  await downstream();
  await settle('s2');
  await control(f, 'change', { affected: [task], text: '改为校验两份样例' });
  assert.equal(s.version, 2);
  assert.deepEqual(s.stale, new Set([task, dep.id]));
  assert.equal(cards.get(task).status, 'pending');
  assert.equal(cards.get(dep.id).status, 'pending');
  await assert.rejects(downstream(), /尚未就绪/);
  await dispatch('s1', { task });
  assert.match(starts.at(-1).prompt[0].text, /改为校验两份样例/);
  await settle('s1');
  await downstream();
  await settle('s2');
  assert.equal(s.stale.size, 0);
  assert.equal(cards.size, 2);
});

test('暂停冻结新派工但容许在途任务收尾，恢复不另开一轮', async () => {
  const f = await setup();
  const { s, cards, host, dispatch, settle } = f;
  const run = s.run;
  const { task } = await dispatch();
  await human(f, 'pause');
  assert.equal(s.phase, 'paused');
  await assert.rejects(dispatch('s2'), /未执行/);
  assert.deepEqual(host.interrupts, []);
  await settle('s1');
  assert.equal(cards.get(task).status, 'completed');
  assert.equal(s.phase, 'paused');
  await human(f, 'resume');
  assert.equal(s.phase, 'running');
  assert.equal(s.run, run);
  assert.equal((await dispatch('s2')).started, true);
  await settle('s2');
});

test('关停先请求中断，确认最后一名成员退出后才释放任务板', async () => {
  const f = await setup();
  const { s, host, cards, dispatch, settle } = f;
  const { task } = await dispatch();
  await dispatch('s2');
  const expected = s.busy.map(m => m.child);
  for (const m of s.busy) {
    await host.teams.updateTask({ id: m.child }, { action: 'claim', taskId: m.task, expectedRevision: 1 });
  }
  await human(f, 'off');
  assert.deepEqual(host.interrupts, expected);
  assert.equal(s.phase, 'releasing');
  assert.equal(s.team, true);
  await settle('s1', 'aborted');
  assert.equal(cards.get(task).status, 'pending');
  assert.equal(s.phase, 'releasing');
  await settle('s2', 'aborted');
  assert.equal(s.phase, 'off');
  assert.equal(s.team, false);
  assert.equal(host.attached, false);
  assert.equal(s.history[0].outcome, 'stopped');
  assert.deepEqual((await host.journal.load()).owners, []);
});

test('交付须无在途任务且覆盖共识，冷待命保留历史与可复用席位', async () => {
  const f = await setup();
  const { s, dispatch, settle, starts, sends } = f;
  await control(f, 'consensus', { consensus: { goal: '交付样例', acceptance: ['核验样例'] } });
  await dispatch();
  assert.match(starts[0].prompt[0].text, /AC1/);
  await assert.rejects(control(f, 'finish', delivery), /尚未全部返回/);
  await settle('s1');
  await assert.rejects(control(f, 'finish', delivery), /checks/);
  await control(f, 'finish', { ...delivery, checks: ['AC1 原卡复核通过'] });
  assert.equal(s.phase, 'standby');
  assert.equal(s.team, false);
  assert.equal(s.history[0].outcome, 'delivered');
  assert.equal(s.history[0].completed, 1);
  await human(f, 'start', { goal: '第二轮' });
  assert.equal(s.round, 2);
  assert.equal(s.consensus, null);
  assert.equal(s.ids.size, 0);
  await dispatch();
  assert.equal(sends.length,0);
  assert.notEqual(starts[1].childId, starts[0].childId);
  await settle('s1');
});

test('模块由组长领取分工，执行员退出后自动复核，验收仅在组长返回后生效', async () => {
  const f = await setup(2);
  const { s, host, signal, cards, dispatch, settle, starts, wakes } = f;
  await control(f, 'regroup', { text: '组内拆分验证', roster: [
    { id: 'c1', role: 'captain', parent: 'lead' }, { id: 's1', role: 'staff', parent: 'c1' },
  ] });
  const { task } = await dispatch('c1', { kind: 'module' });
  async function captain(args) {
    const m = s.members.get('c1'), agent = { id: m.child };
    const card = cards.get(task);
    if (card.ready) await host.teams.updateTask(agent, { taskId: task, action: 'claim', expectedRevision: card.revision });
    return s.serial(() => s.groups.control(m, agent, args, signal));
  }
  const { queued: [worker] } = await captain({ action: 'dispatch', jobs: [job('s1', 'lib')] });
  assert.equal(starts.length, 1);
  await settle('c1');
  assert.equal(cards.get(task).status, 'pending');
  assert.deepEqual(s.busy.map(m => m.task), [worker]);
  await settle('s1', 'completed', { text: '组内用例通过' });
  assert.deepEqual(s.busy.map(m => m.task), [task]);
  const { tasks: [review] } = await captain({ action: 'status' });
  assert.equal(review.verified, true);
  assert.equal(review.report, '组内用例通过');
  await captain({ action: 'accept', text: '通过', evidence: review.report });
  assert.equal(cards.get(task).status, 'in_progress');
  await settle('c1');
  assert.equal(cards.get(task).status, 'completed');
  assert.equal(s.groups.allAccepted(), true);
  assert.deepEqual(starts.map(r => r.delivery), ['caller', 'caller', 'caller']);
  assert.notEqual(starts[0].childId, starts[2].childId);
  assert.match(wakes.at(-1), /已验收/);
  await control(f, 'finish', delivery);
  assert.equal(s.history[0].completed, 2);
});

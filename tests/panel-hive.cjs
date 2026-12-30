// Exercise the pure functions used by the DSH panel. No substitute UI or renderer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Hive } = require('../hive.js');
const source = fs.readFileSync(path.join(__dirname, '../client.js'), 'utf8');
function fragment(from, until) {
  const start = source.indexOf(from), end = source.indexOf(until, start + 1);
  assert.ok(start >= 0 && end > start, `Missing client fragment: ${from}`);
  return source.slice(start, end);
}
const ui = new Function(`'use strict';
  ${fragment('const words =', 'const dockCss =')}
  ${fragment('const viewOnly =', 'const budget =')}
  ${fragment('function tabsFor(', 'const initialTab =')}
  ${fragment('function progressPlan(', 'function HiveEntry(')}
  ${fragment('function createEditors(', 'function Dock(')}
  return {dictionary, tabsFor, roundLabel, hivePage, progressPlan, progressBadge, createEditors};`)();
const locale = index => {
  const words = ui.dictionary(index);
  return key => { assert.ok(words[key], `Missing translation: ${key}`); return words[key]; };
};
const zh = locale(0), en = locale(1);

test('调度受阻优先于原卡就绪，隔离、复验与交接仍有更高优先级', () => {
  const badge = ui.progressBadge;
  for (const state of ['blocked','expired','held','conditional','retiring']) {
    const key = badge('ready', {state});
    assert.equal(key, `state_${state}`); zh(key); en(key);
  }
  for (const status of ['isolatedCard','auditCard','retest','frozen','awaiting'])
    assert.equal(badge(status, {state:'blocked',exempt:true}), status);
  assert.equal(badge('ready', {state:'conditional',exempt:true}), 'exempt');
  assert.equal(badge('ready'), 'ready');
  assert.equal(badge('in_progress', {state:'retiring'}), 'state_retiring');
});

test('蜂巢检索和分页跨页签及同轮刷新保留，跨轮、切换会话及锁定时清除', () => {
  const lookup = ui.createEditors(), binding = {}, editor = lookup(binding,'a');
  const view = {teamId:'one',run:'current',round:2,hive:{entries:[]}};
  const filter = {level:'share',run:'old',query:'proof',page:2,planType:''};
  for (const change of [{round:3},{run:'new'},{teamId:'two'},{locked:true},{hive:null}]) {
    editor.set('view',view); editor.set('hiveFilter',filter);
    editor.set('tab','progress'); editor.set('view',{...view,rev:3}); editor.set('tab','hive');
    assert.deepEqual(lookup(binding,'a').read().hiveFilter, filter);
    editor.set('view',{...view,...change});
    assert.equal(editor.read().hiveFilter.query,''); assert.equal(editor.read().hiveFilter.page,1);
  }
  editor.set('hiveFilter',filter);
  assert.equal(lookup(binding,'b').read().hiveFilter.query,'');
});

test('蜂巢入口兼容旧宿主和锁定档案，不额外执行命令', () => {
  const live = {phase: 'running', hive: {entries: []}};
  for (const phase of ['running', 'standby', 'recovery', 'paused']) {
    assert.ok(ui.tabsFor({...live, phase}).includes('hive'));
  }
  for (const change of [{locked: true}, {legacy: true}, {hive: undefined}, {hive: []}]) {
    assert.ok(!ui.tabsFor({...live, ...change}).includes('hive'));
  }
  assert.equal(ui.hivePage(live, {}, en).count, 0);
  assert.doesNotMatch(fragment('function progressPlan(', 'function Metrics('), /\b(send|execute|fetch|eval)\(|innerHTML|dangerouslySetInnerHTML/);
  assert.equal(zh('hive'), '蜂巢'); assert.equal(en('hive'), 'Hive');
});

test('实际蜂巢条目：按轮次、级别、证据和采用影响检索，纠正及答复保留出处', () => {
  const s = {run: 'old', ids: new Set(['t1','t2'])};
  const hive = new Hive(s);
  const a = {id: 's1', task: 't1'}, b = {id: 's2', task: 't2'};
  const fact = hive.act(a, {action: 'post', kind: 'finding', summary: 'v1', appliesTo: 'legacy', evidence: 'Doc.MD:23'}).entry;
  s.run = 'current';
  const ask = hive.act(a, {action: 'ask', summary: 'check', to: 't2'}).entry;
  hive.act(b, {action: 'reply', replyTo: ask.id, summary: 'ok'});
  hive.act(b, {action: 'reply', kind: 'adopt', replyTo: fact.id, summary: 'applicable'});
  const correction = hive.act(null, {action: 'reply', kind: 'correction', replyTo: fact.id,
    summary: 'v2', appliesTo: 'updated', evidence: 'Doc.MD:37'}).entry;
  const view = {run: s.run, round: 2, history: [{run: 'old', round: 1}], hive: hive.view()};
  const before = JSON.stringify(view);
  const page = (options, t = zh) => ui.hivePage(view, options, t);
  assert.deepEqual(page({}).runs, ['current','old']);
  assert.equal(ui.roundLabel(view, 'old', zh), '轮次 1 · old');
  const result = page({level: 'share', run: 'old', query: '  doc.md:23 '});
  assert.equal(result.count, 1);
  assert.equal(result.rows[0].status, '已纠正');
  assert.equal(result.rows[0].item.correctedBy, correction.id);
  assert.deepEqual(result.rows[0].adopted, ['t2 · 轮次 2 · current']);
  assert.equal(page({level: 'help', query: 'answer'}, en).rows[0].source.id, ask.id);
  assert.equal(page({level: 'feedback'}).count, 2);
  const fixed = page({level: 'decision', run: 'current', query: 't2'}, en).rows[0];
  assert.equal(fixed.kind, 'Correction'); assert.equal(fixed.source.id, fact.id);
  assert.deepEqual(fixed.item.affected, ['t2']);
  assert.equal(page({level: 'share', run: 'current'}).count, 0);
  assert.equal(JSON.stringify(view), before);
});

test('分页在筛选后计算、保持倒序；快照裁剪时不伪造来源或页数', () => {
  const entries = Array.from({length: 19}, (_, i) => ({id: `h${20-i}`, kind: 'artifact', run: 'current',
    level: 'share', summary: i % 2 ? '<img src=x>' : 'ok', replyTo: 'h1'}));
  const view = {hive: {entries, total: 20}};
  const result = ui.hivePage(view, {query: '<img', page: 999}, en);
  assert.deepEqual([result.count, result.pages, result.current], [9,2,2]);
  assert.deepEqual(result.rows.map(r => r.item.id), ['h3']);
  assert.equal(result.rows[0].source, undefined);
  assert.equal(ui.hivePage(view, {query: 'missing', page: 2}, zh).current, 1);
});

test('调度事件与任务分开查找，只关联当前任务；临时岗位不改编队，验收只排除明确豁免', () => {
  const view = {run: 'current', needsRetest: ['t2'], tasks: [
    {id:'t1', status:'completed', seat:'s1', subject:'UI'}, {id:'t2', status:'completed'},
    {id:'t3', status:'pending'}, {id:'t4', status:'pending'}, {id:'t5', status:'pending'},
  ], planner: {converging: true, events: ['stop exploration'], items: [
    {task:'t1', workRole:'界面校验', state:'returned', mode:'review', reviewOf:['t2'], resources:['GPU']},
    {task:'t3', state:'replaced', replacement:'t1', evidence:'trace:27', exempt:true},
    {task:'t4', state:'conditional', exempt:true}, {task:'t5', state:'conditional', exempt:false},
  ]}};
  const before = JSON.stringify(view);
  const page = (query, planType) => ui.hivePage(view, {level:'plan', query, planType, run:'old'}, en);
  assert.equal(page('exploration', 'events').count, 1);
  assert.equal(page('exploration', 'items').count, 0);
  assert.equal(page('界面校验').rows[0].task.seat, 's1');
  assert.equal(page('gpu').rows[0].state, 'Returned');
  assert.equal(page('trace:27').rows[0].item.replacement, 't1');
  const {complete, total} = ui.progressPlan(view);
  assert.deepEqual([complete, total], [1,3]);
  assert.equal(ui.progressPlan({...view, planner: null}).total, 5);
  assert.equal(JSON.stringify(view), before);
});

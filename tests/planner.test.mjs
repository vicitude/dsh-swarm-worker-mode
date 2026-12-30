import test from 'node:test';
import assert from 'node:assert/strict';
import {Planner} from '../planner.js';
import {preset} from '../policy.js';

const signal=new AbortController().signal;
function fixture(n=3) {
  const rows=[], calls=[], inbox=[], decisions=[], stops=[];
  const s={phase:'running',version:1,team:true,settings:preset(n),ids:new Set(),members:new Map(),assignments:new Map(),
    groups:{work:new Map(),modules:new Map()},retries:new Map(),held:new Set(),stale:new Set(),auditOnly:new Set(),
    unresolved:[],points:new Map(),isHeld:()=>false,log(){},signalDecision:msg=>decisions.push(msg),
    get busy(){return [...this.members.values()].filter(m=>m.active);},
    recovery:{now:()=>0,frozen:new Map(),scopes:()=>[],reserved:()=>[]},
    host:{capacity:()=>({running:0,limit:16}),inbox:(child,msg)=>inbox.push({child,msg}),
      teams:{listTasks:()=>structuredClone(rows),getTask:(_,id)=>structuredClone(rows.find(t=>t.id===id))}},
    async requestRetire(m){stops.push(m.id);m.cancelled=true;},
    async batch(jobs,dispatch,sig){
      assert.equal(dispatch,true);
      assert.equal(sig,signal);
      calls.push(jobs);
      const wave=new Set();
      for(const j of jobs) p.prepare(j,seat(j.seat),'execute',true,wave);
      await p.pump(sig); // recursive scheduling must not cause duplicate starts
      return jobs.map(j=>{start(j.task,j.seat);return {...j,started:true};});
    }};
  const p=new Planner(s),seat=id=>s.settings.members.find(m=>m.id===id);
  function add(id,j={}) {
    const plan=p.prepare({paths:[],...j},seat(j.seat),j.kind??'execute',false);
    const card={id,status:'pending',ready:true,revision:1,blockedBy:j.blockedBy??[],writeScopes:j.paths??[]};
    rows.push(card);s.ids.add(id);p.register(card,plan);return card;
  }
  function start(id,who) {
    const card=rows.find(t=>t.id===id);
    p.check(card,seat(who));
    const m={task:id,id:who,child:`child-${who}`,active:true,revision:card.revision,paths:card.writeScopes};
    s.members.set(who,m);s.assignments.set(id,who);return m;
  }
  function finish(card,who) {
    const m=s.members.get(who);
    m.active=false;
    Object.assign(card,{status:'completed',ownerId:m.child,revision:card.revision+2,ready:false});
    p.ended(card.id,true);
  }
  const item=id=>p.view().items.find(r=>r.task===id);
  const replan=(op,task,args={})=>p.replan({op,task,text:'真实需求变化',...args},signal);
  return {s,p,seat,add,start,finish,item,replan,calls,inbox,decisions,stops};
}

test('zero side effects when off; mutating a view cannot grant dispatch',async()=>{
  assert.deepEqual(new Planner({}).view(),{converging:false,items:[],events:[]});
  const {s,p,add,calls,item}=fixture();
  add('a',{resources:['ADB'],needs:'说明',offers:'验收报告'});
  assert.equal(p.meta('unknown').mode,'shared');
  assert.equal(p.meta('a').needs,'说明');
  item('a').auto=true;p.meta('a').resources.push('webdriver');
  assert.deepEqual(p.meta('a').resources,['adb']);
  await p.pump(signal);
  assert.equal(calls.length,0);
  s.team=false;s.host.teams.listTasks=()=>{throw Error('unexpected board access');};
  assert.equal(item('a').auto,false);
  assert.throws(()=>add('optional',{necessity:'optional'}),/可选/);
});

test('event-driven wave respects duty, pinned seat, model overrides and native capacity',async()=>{
  const {s,p,seat,add,calls,finish}=fixture(4);
  seat('s1').route={provider:'fixed',model:'custom'};
  seat('s2').duty='测试';seat('s4').parent='captain';
  const a=add('a',{auto:true,workRole:'测试'});
  add('b',{auto:true,workRole:'开发',seat:'s1'});
  add('c',{auto:true,workRole:'集成'});
  s.host.capacity=()=>({running:14,limit:16});
  await p.pump(signal);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0],[{seat:'s1',task:'b'},{seat:'s3',task:'c'}]);
  s.host.capacity=()=>({running:2,limit:16});
  await p.pump(signal);
  assert.deepEqual(calls[1],[{seat:'s2',task:'a'}]);
  assert.doesNotThrow(()=>p.check(a,seat('s2')));
  finish(a,'s2');
  await p.pump(signal);
  assert.equal(calls.length,2);
});

test('review is read only and excludes all past authors, including grouped contributors',async()=>{
  const {s,p,add,seat,start,finish,calls}=fixture();
  const a=add('a');start('a','s1');p.ended('a',false);s.members.clear();
  start('a','s2');finish(a,'s2');
  assert.throws(()=>add('no-deps',{mode:'review',blockedBy:[]}),/复核/);
  assert.throws(()=>add('bad',{mode:'review',blockedBy:['a'],paths:['w']}),/只读/);
  const r=add('review',{mode:'review',blockedBy:['a'],auto:true});
  assert.throws(()=>p.check(r,seat('s1')),/原作者/);
  assert.throws(()=>p.prepare({task:'review',mode:'shared'},seat('s1'),'execute',true),/元数据/);
  await p.pump(signal);
  assert.deepEqual(calls,[[{seat:'s3',task:'review'}]]);
  add('m',{kind:'module'});s.groups.modules.set('m',{id:'m'});s.groups.work.set('a',{id:'a',parent:'m'});
  const mr=add('mr',{mode:'review',blockedBy:['m']});
  assert.equal(p.available(mr,seat('s2')),false);
});

test('native dependencies, path overlap, named resources and manual batch lock',async()=>{
  const {s,p,add,start,finish,calls,seat,item}=fixture(6);
  const a=add('a',{resources:['USB'],paths:['SRC']});
  const m=start('a','s1');
  add('b',{auto:true,paths:['src/file']});
  add('c',{auto:true,resources:['usb']});
  add('d',{auto:true,blockedBy:['a']});
  add('e',{auto:true,resources:['device']});
  add('f',{auto:true,resources:['device']});
  assert.throws(()=>p.prepare({resources:['uSb']},seat('s2'),'execute',true),/资源/);
  const wave=new Set();p.prepare({resources:['cam']},seat('s2'),'execute',true,wave);
  assert.throws(()=>p.prepare({resources:[' CAM ']},seat('s3'),'execute',true,wave),/资源/);
  a.status='completed'; // completed on board before owner has actually exited
  await p.pump(signal);
  assert.deepEqual(calls[0].map(j=>j.task),['e']);
  assert.equal(item('d').state,'blocked');
  finish(a,m.id);s.stale.add('a');s.recovery.frozen.set('c',{task:'c',seat:'s3',uncertain:true});
  await p.pump(signal);
  assert.deepEqual(calls[1].map(j=>j.task),['b']);
  s.stale.clear();s.recovery.frozen.clear();await p.pump(signal);
  assert.deepEqual(calls[2].map(j=>j.task).sort(),['c','d']);
});

test('pause, barriers, release, signal and both revisions invalidate admission',async()=>{
  const {s,p,add,item,replan,calls}=fixture();
  const card=add('a',{auto:true});
  for(const prop of ['barriers','closed','locked','halted']) {s[prop]=true;await p.pump(signal);s[prop]=false;}
  for(const phase of ['paused','releasing','recovery']) {s.phase=phase;await p.pump(signal);}
  s.phase='running';await p.pump(AbortSignal.abort());
  card.revision++;await p.pump(signal);assert.equal(item('a').state,'expired');
  await replan('authorize','a');s.version++;await p.pump(signal);
  assert.equal(calls.length,0);assert.equal(item('a').auto,false);
  await replan('authorize','a');await p.pump(signal);assert.equal(calls.length,1);
});

test('conditional work and held work never auto-start implicitly, even on changes',async()=>{
  const {s,p,add,replan,item,seat,calls}=fixture();
  const card=add('a',{necessity:'conditional',condition:'缺失证据',auto:true});
  assert.equal(p.dormant('a'),true);assert.equal(item('a').exempt,true);
  add('b',{blockedBy:['a']});assert.equal(p.dormant('a'),false);
  assert.throws(()=>p.check(card,seat('s1')),/激活/);
  await p.pump(signal);assert.equal(calls.length,0);
  await replan('activate','a');await replan('hold','a');await p.pump(signal);
  assert.equal(item('a').state,'held');assert.equal(calls.length,0);
  await replan('authorize','a');await p.pump(signal);assert.equal(calls.length,1);
  const c=add('c',{necessity:'conditional',condition:'待复验',auto:true});
  s.version++;s.stale.add('c');await replan('activate','c');await p.pump(signal);
  assert.equal(calls.length,1);assert.equal(p.available(c,seat('s2')),true);
});

test('group jobs remain under captain control; auto never escapes group',async()=>{
  const {s,p,seat,add,calls}=fixture();
  seat('s2').parent='c1';seat('s3').parent='c1';seat('s2').duty='writer';
  const card=add('a',{seat:'s2',auto:true,workRole:'reader'});
  s.groups.work.set('a',{id:'a',parent:'m'});
  assert.deepEqual(p.candidates(card),[]);
  assert.deepEqual(p.candidates(card,'c1').map(m=>m.id),['s3']);
  assert.throws(()=>p.prepare({workRole:'reader'},seat('s2'),'execute',false),/职责/);
  assert.throws(()=>add('b',{seat:'s2',necessity:'conditional',condition:'待审核'}),/条件/);
  await p.pump(signal);assert.equal(calls.length,0);
});

test('withdrawal needs evidence, leaf and verified exit; no fake completion',async()=>{
  const {s,p,add,start,replan,stops,item}=fixture();
  const a=add('a'),m=start('a','s1');
  const args={unnecessary:true,evidence:'已去掉需求，token=hidden'};
  await assert.rejects(replan('withdraw','a',{unnecessary:true}),/证据/);
  await assert.rejects(replan('withdraw','a',{evidence:'不做'}),/非必要/);
  await replan('withdraw','a',args);assert.deepEqual(stops,['s1']);
  assert.equal(p.retiring('a'),true);assert.equal(p.disposed('a'),false);
  assert.throws(()=>p.retired('a'),/退出/);
  m.active=false;p.ended('a',false);p.retired('a');
  assert.equal(p.disposed('a'),true);assert.equal(item('a').exempt,true);assert.equal(a.status,'pending');
  assert.doesNotMatch(JSON.stringify(p.view()),/hidden/);
  s.stale.add('a');assert.equal(p.disposed('a'),false);
  add('b');add('c',{blockedBy:['b']});await assert.rejects(replan('withdraw','b',args),/依赖/);
});

test('replacement requires verified evidence and remains bound to current revision',async()=>{
  const {s,p,add,start,finish,replan,item}=fixture();
  add('a');const b=add('b'),args={replacement:'b',evidence:'验收依据'};
  b.status='completed';await assert.rejects(replan('replace','a',args),/有效返回/);
  start('b','s1');finish(b,'s1');await replan('replace','a',args);
  assert.equal(p.disposed('a'),true);assert.equal(item('a').replacement,'b');
  s.stale.add('b');assert.equal(p.disposed('a'),false);s.stale.clear();
  b.revision++;assert.equal(p.disposed('a'),false);
  add('review',{mode:'review',blockedBy:['b']});
  await assert.rejects(replan('withdraw','review',{unnecessary:true,evidence:'忽略'}),/复核/);
});

test('a tail produces one suggestion per busy worker, one aggregate decision, no jobs',async()=>{
  const {s,p,add,start,replan,inbox,decisions,calls}=fixture(5);
  for(const id of ['s1','s2']) {add(id);start(id,id);}
  await p.pump(signal);assert.equal(inbox.length,0);
  s.points.set('s1',{});s.points.set('s2',{});p.tail();await p.pump(signal);
  assert.equal(inbox.length,2);assert.equal(decisions.length,1);assert.equal(calls.length,0);
  assert.ok(inbox.every(i=>i.msg.includes('split')));
  await replan('converge');assert.equal(p.view().converging,true);
  assert.throws(()=>add('x',{mode:'explore'}),/收敛/);
  add('necessary',{auto:true});await p.pump(signal);assert.equal(calls.length,1);
});

test('ambiguous dispatch spends authorization without retrying',async()=>{
  const {s,p,add,decisions,item}=fixture();let starts=0;
  add('a',{auto:true});s.batch=async()=>{starts++;throw new Error('token=secret');};
  await Promise.all([p.pump(signal),p.pump(signal)]);await p.pump(signal);
  assert.equal(starts,1);assert.equal(item('a').auto,false);assert.equal(decisions.length,1);
  assert.doesNotMatch(JSON.stringify(p.view()),/secret/);
});

test('an interruption without receipt never grants a withdrawal exemption',async()=>{
  const {s,p,add,start,replan}=fixture();
  add('a');start('a','s1');
  s.requestRetire=async m=>{m.cancelled=true;s.stale.add('a');throw Error('unknown');};
  await assert.rejects(replan('withdraw','a',{unnecessary:true,evidence:'scope reduced'}),/unknown/);
  assert.equal(p.retiring('a'),false);assert.equal(p.disposed('a'),false);
});

test('historical returns and captain turns do not make fresh work a tail',()=>{
  const {s,p,add,start,finish,inbox,decisions}=fixture(5);
  const a=add('old');start('old','s1');finish(a,'s1');
  add('new');start('new','s2');p.tail();
  add('module',{kind:'module'});s.groups.modules.set('module',{id:'module'});
  p.ended('module',true);p.tail();assert.equal(inbox.length,0);
  const b=add('peer');start('peer','s3');finish(b,'s3');p.tail();p.tail();
  assert.equal(inbox.length,0); // short completion bursts must not prolong a native turn
  s.recovery.now=()=>31000;p.tail();p.tail();
  assert.equal(inbox.length,1);assert.equal(decisions.length,1);
});

test('group tail needs a free local peer and does not wake the leader',()=>{
  const {s,p,seat,add,start,inbox,decisions}=fixture(4);
  seat('s1').parent='c1';add('a',{seat:'s1'});start('a','s1');p.tail();
  s.recovery.now=()=>61000;p.tail();assert.equal(inbox.length,0);
  seat('s2').parent='c1';p.tail();p.tail();
  assert.equal(inbox.length,1);assert.equal(decisions.length,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {Hive,hiveGuide,hiveParameters} from '../hive.js';

function setup(meta={}) {
  const members=['A','B','C','D','E','F'].map(id=>({task:id,id:`seat-${id}`,active:true,child:`child-${id}`}));
  const mail=[],notes=[],decisions=[],logs=[];
  const s={run:'r1',version:1,ids:new Set(members.map(m=>m.task)),members:new Map(members.map(m=>[m.id,m])),
    changes:new Map(),stale:new Set(),planner:{meta:id=>meta[id]??{},card:()=>({status:'in_progress'}),unsafe:()=>false,
      records:new Map(members.map(m=>[m.task,{active:true}]))},groups:{work:new Map([['A',{parent:'F'}]]),modules:new Map()},
    host:{inbox:(child,text)=>mail.push({child,text}),notice:text=>notes.push(text)},
    signalDecision:text=>decisions.push(text),log:text=>logs.push(text)};
  const h=new Hive(s);
  return {s,h,mail,notes,decisions,logs,members};
}
const fact={action:'post',summary:'字段已冻结',appliesTo:'接口 V1',evidence:'schema.js:5，测试通过'};
const reply=(replyTo,kind,summary='已核对')=>({action:'reply',replyTo,kind,summary});

test('JSON schema 与成员提示包含行动、限制、反馈方式',()=>{
  assert.equal(hiveParameters.additionalProperties,false);
  for(const param of Object.values(hiveParameters.properties)){
    assert.ok(Object.keys(param).every(k=>['type','description','enum'].includes(k)));
  }
  assert.deepEqual(hiveParameters.required,['action']);
  assert.ok(hiveParameters.properties.kind.enum.includes('idea'));
  assert.match(hiveGuide,/不轮询/);
});

test('尚无贴文时派工可发现互补任务，不披露独立任务或失效任务',()=>{
  const {h,s,members:[a,b]}=setup({A:{needs:'parser'},B:{offers:'Parser'},C:{offers:'parser',mode:'explore'},D:{offers:'parser'}});
  s.stale.add('D');
  assert.match(h.digest(a),/B 可提供/);
  assert.doesNotMatch(h.digest(a),/[CD] 可提供/);
  assert.match(h.digest(b),/A 有需求/);
});

test('供需匹配跨组共享；普通消息不唤醒、持久化之前不投递、失败教训及阶段产物不派工',()=>{
  const {h,s,mail,notes,decisions,members:[a,b,c]}=setup({A:{offers:'编译'},B:{needs:'接口'},C:{needs:'编译'}});
  const board=structuredClone([...s.members]);
  const out=h.act(a,{...fact,kind:'artifact'});
  assert.deepEqual(out.matched,['B','C']);
  assert.equal(out.entry.level,'share');
  assert.equal(h.act(a,{...fact,kind:'artifact'}).duplicate,true);
  assert.equal(mail.length,0);
  h.flush();h.flush();
  assert.deepEqual(mail.map(x=>x.child),[b.child,c.child]);
  assert.match(mail[0].text,/非指令/);
  h.act(a,{...fact,kind:'failure',summary:'编译器版本不符，勿重复尝试'});
  h.flush();
  assert.match(h.digest(c),/failure/);
  assert.match(h.digest(b),/artifact/);
  assert.equal(notes.length+decisions.length,0);
  assert.deepEqual([...s.members],board);
});

test('自动求助和定向反馈：先搜索，再读取证据，答复关闭问题；不再当作循环',()=>{
  const {h,mail,decisions,members:[a,b]}=setup({A:{needs:'cache'},B:{offers:'Cache'}});
  const q=h.act(a,{action:'ask',summary:'怎么复用？'});
  assert.deepEqual(q.matched,['B']);
  assert.equal(q.entry.status,'open');
  h.flush();
  assert.equal(mail[0].child,b.child);
  const ans=h.act(b,{...reply(q.entry.id,'answer','请核对键的作用域'),evidence:'doc.md:2'});
  assert.deepEqual(ans.matched,['A']);
  h.flush();
  assert.equal(mail[1].child,a.child);
  const result=h.act(a,{action:'search',kind:'answer',query:'作'});
  assert.equal(result.total,1);
  assert.ok(!Object.hasOwn(result.entries[0],'evidence'));
  assert.equal(h.act(a,{action:'get',id:result.entries[0].id}).entry.evidence,'doc.md:2');
  assert.equal(h.act(a,{action:'get',id:q.entry.id}).entry.status,'answered');
  h.act(b,{action:'ask',to:'A',summary:'再确认？'});
  h.flush();
  assert.equal(decisions.length,0);
});

test('不允许替他人改写；纠错只通知已采用任务及 Leader，保留旧证据和更正链接，离线采用者下次派工可见',()=>{
  const {h,mail,decisions,members:[a,b,c,d]}=setup();
  const origin=h.act(a,fact).entry;
  h.act(b,reply(origin.id,'adopt'));
  h.act(c,reply(origin.id,'reject','环境不同'));
  h.act(d,reply(origin.id,'adopt'));
  d.active=false;
  h.flush();mail.length=0;
  const fix={...fact,summary:'更正字段类型',replyTo:origin.id,kind:'correction'};
  assert.throws(()=>h.act(c,fix),/仅原任务/);
  const changed=h.act(a,fix);
  assert.deepEqual(new Set(changed.entry.affected),new Set(['B','D']));
  assert.equal(h.act(a,fix).duplicate,true);
  assert.throws(()=>h.act(c,reply(origin.id,'adopt')),/更正/);
  assert.equal(decisions.length,0);
  h.flush();h.flush();
  assert.deepEqual(mail.map(x=>x.child),[b.child]);
  assert.equal(decisions.length,1);
  assert.match(h.digest(d),/更正字段类型/);
  const old=h.act(b,{action:'get',id:origin.id}).entry;
  assert.equal(old.status,'corrected');
  assert.equal(old.correctedBy,changed.entry.id);
  assert.equal(old.evidence,fact.evidence);
});

for(const mode of ['explore','review'])test(`${mode} 不预加载观点，提交自己的有据结论才可主动查询，版本变化重新隔离`,()=>{
  const {s,h,mail,members:[a,b]}=setup({B:{mode,needs:'接口'}});
  const first=h.act(a,fact).entry;
  const condition=h.act(a,{...fact,kind:'condition',summary:'文件 2 KB'}).entry;
  assert.throws(()=>h.act(a,{...fact,to:b.task}),/其他共享任务/);
  assert.throws(()=>h.act(b,{action:'get',id:first.id}),/独立任务/);
  assert.throws(()=>h.act(b,reply(first.id,'adopt')),/独立任务/);
  assert.deepEqual(h.act(b,{action:'search',history:true}).entries.map(x=>x.id),[condition.id]);
  assert.doesNotMatch(h.digest(b),/冻结/);
  h.act(b,{...fact,summary:'自己的结论'});
  assert.equal(h.act(b,{action:'get',id:first.id}).entry.id,first.id);
  h.act(b,reply(first.id,'adopt'));
  h.act(a,{...fact,summary:'新观点'});h.flush();
  assert.equal(mail.filter(x=>x.child===b.child).length,0);
  h.act(a,{...fact,summary:'新判断',kind:'correction',replyTo:first.id});h.flush();
  const hint=mail.find(x=>x.child===b.child).text;
  assert.match(hint,/更正/);assert.doesNotMatch(hint,/新判断/);
  assert.doesNotMatch(h.digest(b),/新观点|新判断/);
  s.version=2;s.changes.set('B',{version:2});
  assert.throws(()=>h.act(b,{action:'get',id:first.id}),/独立任务/);
});

test('循环等待、冲突、阻塞、必要分流交 Leader；自荐普通提醒；可选建议无推送',()=>{
  const {h,mail,notes,decisions,members:[a,b,c]}=setup({B:{needs:'接口'}});
  h.act(a,{...fact,kind:'idea'});h.flush();
  assert.equal(mail.length+notes.length+decisions.length,0);
  assert.equal(h.digest(b),'');
  assert.throws(()=>h.act(a,{action:'post',kind:'offer',summary:'找活'}),/自荐/);
  h.act(a,{action:'post',kind:'offer',to:'B',summary:'可协助接口联调'});h.flush();
  assert.equal(notes.length,1);assert.equal(decisions.length,0);
  for(const [from,to] of [[a,b],[b,c],[c,a]])h.act(from,{action:'ask',to:to.task,summary:'等待结果'});
  for(const kind of ['conflict','blocker','split'])h.act(a,{action:'post',kind,summary:'需判断'});
  h.flush();
  assert.equal(decisions.length,4);
  assert.match(decisions[0],/循环等待/);
  assert.ok(mail.some(x=>x.child==='child-F'&&x.text.includes('split')));
});

test('每条匹配及每位成员的普通提醒均限量；重复不刷屏，摘要按需返回',()=>{
  const {h,mail,members:[a,b]}=setup(Object.fromEntries(['B','C','D','E','F'].map(id=>[id,{needs:'接口'}])));
  for(let i=0;i<12;i++){
    const record={...fact,summary:i+'次确认'+'甲'.repeat(200)};
    assert.equal(h.act(a,record).matched.length,3);
    assert.equal(h.act(a,record).duplicate,true);h.flush();
  }
  assert.equal(mail.length,9);
  assert.ok(h.digest(b).length<500);
  const page=h.act(null,{action:'search',limit:10});
  assert.equal(page.total,12);assert.equal(page.nextOffset,10);
  assert.match(page.entries[0].summary,/…$/);
  assert.equal(h.act(null,{action:'search',offset:10}).nextOffset,null);
});

test('历史只按需检索，重启不重放，跨轮采用旧产物被更正时通知当前任务',()=>{
  const {s,h,mail,members:[a,b]}=setup({B:{needs:'接口'}});
  const old=h.act(a,fact).entry;
  const copy=new Hive(s,JSON.parse(JSON.stringify(h.dump())));copy.flush();
  assert.equal(mail.length,0);
  s.run='r2';
  assert.equal(copy.digest(b),'');
  assert.equal(copy.act(b,{action:'search'}).total,0);
  assert.equal(copy.act(b,{action:'search',history:true}).total,1);
  assert.equal(copy.act(b,{action:'get',id:old.id}).current,false);
  const next=copy.act(b,reply(old.id,'adopt'));
  assert.notEqual(next.entry.id,old.id);
  assert.deepEqual(next.matched,[]);
  copy.act(null,{...fact,replyTo:old.id,kind:'correction'});copy.flush();
  assert.deepEqual(mail.map(m=>m.child),[b.child]);
  assert.deepEqual(new Hive(s,copy.dump()).dump(),copy.dump());
});

test('二次更正沿用采用者，已反馈不适用的任务不再收到通知',()=>{
  const {h,members:[a,b,c]}=setup();
  const {id}=h.act(a,fact).entry;
  h.act(b,reply(id,'adopt'));h.act(c,reply(id,'adopt'));
  assert.equal(h.act(b,reply(id,'adopt','重复提交')).duplicate,true);
  h.act(b,reply(id,'reject'));
  assert.equal(h.act(b,reply(id,'adopt')).duplicate,false);
  const correction=h.act(a,{...fact,kind:'correction',replyTo:id,summary:'版本二'}).entry;
  h.act(c,reply(correction.id,'reject'));
  const latest=h.act(a,{...fact,kind:'correction',replyTo:correction.id,summary:'版本三'}).entry;
  assert.deepEqual(latest.affected,['B']);
});

test('Leader 普通提醒也限量；需求变更后不主动投递过时结论',()=>{
  const {h,s,mail,notes,members:[a,b]}=setup();
  for(let i=0;i<5;i++)h.act(a,{action:'post',kind:'offer',to:'B',summary:'可协助'+i});
  h.flush();assert.equal(notes.length,3);assert.equal(mail.length,3);mail.length=0;
  const {entry}=h.act(a,{...fact,to:b.task});
  s.version=2;s.changes.set(a.task,{version:2});h.flush();
  assert.equal(mail.length,0);
  assert.equal(h.digest(b),'');
  assert.equal(h.act(b,{action:'get',id:entry.id}).current,false);
  assert.throws(()=>h.act(b,reply(entry.id,'adopt')),/失效/);
});

test('畸形参数不写入；摘要脱敏、返回值与存档隔离，损坏记录不接收',()=>{
  const {h,s,members:[a]}=setup();
  for(const bad of [{summary:' '},{summary:'x'.repeat(501)},{appliesTo:''},{evidence:42},{kind:'other'},{to:'missing'},
    {action:'reply',kind:'adopt',replyTo:'missing'},{action:'search',limit:-1},{action:'search',history:1}])assert.throws(()=>h.act(a,{...fact,...bad}));
  assert.equal(h.view().total,0);
  const posted=h.act(a,{...fact,summary:'token=abc123 结论',evidence:'```raw body```'});
  assert.doesNotMatch(JSON.stringify(h.dump()),/abc123|raw body/);
  posted.entry.summary='污染';h.view().entries[0].summary='污染';h.dump().entries[0].summary='污染';
  assert.doesNotMatch(JSON.stringify(h.dump()),/污染/);
  const old=h.dump().entries[0];
  for(const entries of [[old,old],[{...old,matched:[{}]}],[{...old,replyTo:'missing'}],[{...old,kind:'x'}],[{...old,hidden:'data'}]])assert.throws(()=>new Hive(s,{entries}));
});

test('脱敏快照和查询有上限；投递异常不回滚、不重复唤醒',()=>{
  const {h,s,logs,members:[a]}=setup();
  s.host.inbox=()=>{throw Error('gone');};
  h.act(a,{...fact,to:'B'});h.flush();h.flush();
  assert.equal(logs.length,1);
  for(let i=0;i<120;i++)h.act(null,{action:'post',kind:'idea',summary:String(i)});
  assert.equal(h.view().entries.length,120);
  assert.equal(h.view().total,121);
  assert.equal(h.dump().entries.length,121);
});

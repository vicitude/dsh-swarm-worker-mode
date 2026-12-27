import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './host.mjs';
import {observe,diagnose} from '../recovery.js';
import {Swarm} from '../controller.js';
const gateway={code:'SERVER',status:502,providerRetryAfterMs:60000};
test('定时器无人值守：无新回执也按期执行，停止后旧 timer 不得跨轮唤醒',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:1800000000000});
 const {s,dispatch,settle,starts,wakes,signal}=await setup();t.after(()=>s.recovery.cancel());
 const {task}=await dispatch();await settle('s1','error',{error:gateway});
 t.mock.timers.tick(59999);await s.queue;assert.equal(starts.length,1);
 t.mock.timers.tick(1);await s.queue;assert.equal(starts.length,2);assert.equal(s.busy[0].task,task);
 await settle('s1');t.mock.timers.tick(4000);await s.queue;assert.equal(wakes.length,2);
 await dispatch();await settle('s1','max-tokens');
 for(const action of ['stop','start'])await s.serial(()=>s.human({rev:s.rev,action},signal));
 t.mock.timers.tick(900000);await s.queue;assert.equal(wakes.length,3);assert.equal(starts.length,3);assert.equal(s.busy.length,0);
});
for(const pass of [true,false])test(`complete 后截断只读复验：${pass?'通过后验收':'无法确认不允许自动返工'}`,async t=>{
 const {s,dispatch,point,settle,host,tick,cards,starts}=await context(t);const {task}=await dispatch('s1',{paths:['lib']});
 await point();await host.teams.updateTask({id:s.busy[0].child},{action:'complete',taskId:task,expectedRevision:cards.get(task).revision});
 await settle('s1','max-tokens');assert.deepEqual(s.status().auditOnly,[task]);await tick(1500);
 assert.equal(s.busy[0].auditOnly,true);assert.match(starts[1].prompt[0].text,/仅只读复验/);assert.match(starts[1].prompt[0].text,/允许写入：无，只读/);
 await settle('s1','completed',{complete:pass});assert.equal(s.recovery.frozen.has(task),!pass);assert.equal(cards.size,1);assert.ok(!s.auditOnly.size);
});
const call=(m,name,callId)=>observe(m,{type:'tool/call',data:{name,callId}});
const result=(m,toolCallId,text='',isError=false)=>observe(m,{type:'tool/result',data:{message:{toolCallId,content:[{text}],isError}}});
async function context(t){
  const f=await setup(),{s,signal,cards,host}=f;
  let now=1800000000000;host.now=()=>now;
  t.after(()=>s.recovery.cancel());
  const tick=ms=>{now+=ms;return s.serial(()=>s.recovery.tick());};
  const human=(action,args={})=>s.serial(()=>s.human({rev:s.rev,action,...args},signal));
  const control=(action,args={})=>s.serial(()=>s.control({action,...args},signal));
  const point=async (seat='s1',options={},text='文件 A 已写入，待验证；token=private')=>{
    const m=s.members.get(seat),agent={id:m.child},card=cards.get(m.task);
    if(card.ready)await host.teams.updateTask(agent,{action:'claim',taskId:m.task,expectedRevision:card.revision});
    return s.serial(()=>s.progress(m,agent,text,options));
  };
  async function spare(){
    const settings=structuredClone(s.settings),routes=await host.routes();
    const route={provider:'backup',model:'independent'};
    host.routes=async()=>[...routes,{...route,efforts:[]}];
    settings.members[1].route=route;await human('save',{settings});
  }
  return {...f,point,tick,human,control,spare};
}
test('复用阶段 502 不要求旧 activation，健康成员可进展；原轮定时续作且不复制卡',async t=>{
 const {s,starts,sends,dispatch,settle,point,tick,host,cards}=await context(t),run=s.run;
 const {task}=await dispatch();await point('s1',{stage:true});await settle('s1','completed',{complete:false});
 assert.equal(s.busy.length,0);assert.equal(cards.get(task).status,'pending');
 await dispatch('s1',{task,brief:'继续步骤二'});assert.equal(sends[0].childId,starts[0].childId);
 const m=s.members.get('s1');assert.ok(!m.activation);
 await s.serial(()=>s.ended({id:m.child,runId:'run-1',stopReason:'error'}));assert.ok(m.active);
 await dispatch('s2');observe(m,{type:'turn/end',data:{reason:{kind:'error',error:gateway}}});
 await settle('s1','error');await point('s2');await settle('s2');
 assert.equal(s.phase,'running');assert.equal(s.retries.get(task).type,'transient');assert.deepEqual(host.disposals,[]);
 await tick(59999);assert.equal(s.busy.length,0);await tick(1);await tick(0);
 assert.equal(s.busy.length,1);assert.equal(s.busy[0].task,task);assert.notEqual(s.busy[0].child,m.child);
 assert.match(starts.at(-1).prompt[0].text,/继续步骤二/);assert.doesNotMatch(starts.at(-1).prompt[0].text,/private/);
 await settle('s1');assert.equal(cards.size,2);assert.equal(s.run,run);assert.equal(cards.get(task).status,'completed');
});
for(const [taskNo,budget] of [[121,1395],[100,14235],[22,1116],[41,32768]])test(`卡 ${taskNo} 末步输出 ${budget}：压缩成功不代表输出足够，检查点续作`,async t=>{
 const {s,dispatch,settle,point,tick,starts,cards}=await context(t);const {task}=await dispatch();const m=s.busy[0];
 observe(m,{type:'request/header',data:{header:{tools:[{name:'compress'}]}}});
 call(m,'write','a');result(m,'a');call(m,'compress','b');result(m,'b','[Compressed m00100–m00150 → 1 block]');
 await point();observe(m,{type:'assistant/message',data:{usage:{inputTokens:12000,outputTokens:budget}}});
 await settle('s1','max-tokens');const f=s.status().faults[0];assert.equal(f.type,'output');assert.equal(f.folds,1);assert.equal(f.output,budget);assert.equal(f.outputLimit,null);
 await tick(1500);assert.equal(cards.size,1);assert.equal(s.busy[0].task,task);assert.notEqual(s.busy[0].child,m.child);
 const p=starts[1].prompt[0].text;assert.match(p,/文件 A 已写入/);assert.match(p,/写入工具 1 次/);assert.match(p,/不重放/);await settle('s1');
});
test('后台命令未结算不可凭自报清除，隔离路径与依赖不影响独立卡，明确核实才放行',async t=>{
 const {s,dispatch,settle,point,tick,human,cards}=await context(t);const {task}=await dispatch('s1',{paths:['lib']});
 const m=s.busy[0];call(m,'pwsh','x');result(m,'x');observe(m,{type:'job/registered',data:{jobId:'x'}});await point('s1',{settled:true});
 await settle('s1','max-tokens');await tick(10000);assert.equal(s.retries.size,0);assert.ok(s.recovery.frozen.has(task));
 await assert.rejects(dispatch('s2',{paths:['lib/a']}),/重叠/);await assert.rejects(dispatch('s2',{blockedBy:[task]}),/依赖/);
 await dispatch('s3',{paths:['lib2']});await settle('s3');await human('verified',{task});await dispatch('s2',{task});await settle('s2');assert.equal(cards.size,2);
});
test('无压缩工具、命令已明确核结：仅在有新增长回执时提示，异常带短交接',async t=>{
 const {s,dispatch,settle,point,tick}=await context(t);await dispatch();const m=s.busy[0];
 observe(m,{type:'request/header',data:{header:{tools:[]}}});assert.equal(s.status().context[0].available,false);
 assert.doesNotMatch(await point(),/压缩/);call(m,'pwsh','test');result(m,'test','x'.repeat(65000));
 assert.match(await point('s1',{settled:true}),/未确认压缩/);assert.doesNotMatch(await point(),/压缩/);
 await settle('s1','max-tokens');await tick(1500);assert.equal(s.busy.length,1);
});
for(const mode of ['fresh','fold','route','seat'])test('阶段换新：'+mode,async t=>{
 const {s,dispatch,settle,point,spare,human,starts,sends}=await context(t);await spare();const {task}=await dispatch();const m=s.busy[0];
 if(mode==='fold'){for(let i=1;i<=2;i++){call(m,'compress',i);result(m,i,'[Compression FAILED]',true);}}
 const receipt=await point('s1',{stage:true});if(mode==='fold')assert.match(receipt,/连续未确认/);
 await settle('s1','completed',{complete:false});
 if(mode==='route'){const settings=structuredClone(s.settings);settings.members[0].route=settings.members[1].route;await human('save',{settings});}
 await dispatch(mode==='seat'?'s2':'s1',{task,fresh:mode==='fresh'});assert.equal(sends.length,0);assert.notEqual(starts[1].childId,m.child);assert.match(starts[1].prompt[0].text,/文件 A/);
});
test('分类不把配额、认证、超窗、取消、未知当作网关错误',()=>{
 for(const [e,type] of [[{status:429,code:'QUOTA'},'quota'],[{status:403},'auth'],[{code:'CONTEXT_LENGTH'},'context'],[{status:429},'rate'],[{code:'TRANSPORT'},'transient'],[{status:400},'unknown']])assert.equal(diagnose('error',e),type);
 assert.equal(diagnose('aborted',gateway),'aborted');
});
test('持续 502 只补两次，第二次转授权异模型，预算耗尽不再唤醒重试',async t=>{
 const {s,dispatch,settle,spare,starts,tick}=await context(t);await spare();const {task}=await dispatch();
 for(const seat of ['s1','s1','s2']){assert.equal(s.busy[0].id,seat);await settle(seat,'error',{error:gateway});await tick(60000);}
 assert.equal(starts[2].agentOptions.provider,'backup');assert.equal(starts.length,3);assert.ok(s.recovery.frozen.has(task));assert.equal(s.retries.size,0);assert.equal(s.settings.members[0].route,null);
});
test('宿主重试中不另派；重试用尽后选异路由，不能使用未配置候选',async t=>{
 const {s,dispatch,settle,spare,tick}=await context(t);await spare();await dispatch();const m=s.busy[0];
 observe(m,{type:'llm/retry-started',data:{}});await tick(8000);assert.equal(s.busy[0],m);await settle('s1','error',{error:gateway});await tick(60000);assert.equal(s.busy[0].id,'s2');
});
test('宿主已尝试六次或长配额等待，停止本卡自动尝试',async t=>{
 const {s,dispatch,settle,tick}=await context(t);await dispatch();await dispatch('s2');
 for(let i=0;i<5;i++)observe(s.busy[0],{type:'llm/retry-started',data:{}});
 await settle('s1','error',{error:gateway});await settle('s2','error',{error:{code:'QUOTA',status:429,providerRetryAfterMs:8519000}});
 await tick(900000);assert.equal(s.recovery.frozen.size,2);assert.equal(s.busy.length,0);
});
test('Leader 与最后一席同时 502，重试和唤醒均去重，取消不再执行',async t=>{
 const {s,dispatch,settle,wakes,tick}=await context(t);await dispatch();await settle('s1','error',{error:gateway});
 const fail=()=>s.serial(()=>s.recovery.rootFailure({kind:'error',error:gateway}));await fail();await tick(59999);assert.equal(wakes.length,1);
 await tick(1);await tick(0);assert.equal(wakes.length,2);assert.equal(s.busy.length,1);
 await fail();await tick(60000);await fail();await tick(60000);assert.equal(wakes.length,3);assert.ok(s.recovery.rootBlocked);
 s.recovery.rootFailure({kind:'aborted'});assert.equal(s.phase,'paused');assert.equal(s.recovery.timer,null);
});
test('新派工发布容量竞态，无需其他 end 即可原卡续派；关停清定时器',async t=>{
 const {s,host,dispatch,starts,tick,human}=await context(t);const start=host.start;
 host.start=async()=>{throw Object.assign(new Error('capacity'),{code:'ACTIVATION_LIMIT_REACHED'});};const {task}=await dispatch();
 assert.ok(s.recovery.timer);host.start=start;await tick(2000);assert.equal(s.busy[0].task,task);assert.equal(starts.length,1);
 await human('halt');assert.equal(s.recovery.timer,null);await tick(2000);assert.equal(starts.length,1);
});
test('原卡换主或改 revision 时不释放、不派第二份',async t=>{
 const {s,dispatch,settle,point,tick,cards}=await context(t);const {task}=await dispatch();await point();cards.get(task).ownerId='other';
 await settle('s1','error',{error:gateway});assert.equal(cards.get(task).ownerId,'other');assert.ok(s.recovery.frozen.has(task));
 const b=await dispatch('s2');await settle('s2','max-tokens');cards.get(b.task).revision++;await tick(2000);assert.ok(s.recovery.frozen.has(b.task));assert.equal(s.busy.length,0);
});
test('中断后冷读不启动，原生板优先；检查点脱敏，历史不带旧授权会话',async t=>{
 const {s,host,dispatch,point,starts}=await context(t);const {task}=await dispatch();await point();const r=await host.journal.load();
 assert.doesNotMatch(JSON.stringify(r),/private/);assert.deepEqual(r.direct,[]);r.rows[0].status='pending';host.journal.load=async()=>r;
 const cold=new Swarm(s.root,host);await cold.hydrate();assert.equal(cold.phase,'recovery');assert.equal(cold.status().boardSource,'native');assert.equal(cold.tasks()[0].status,'in_progress');assert.ok(cold.points.has(task));assert.equal(starts.length,1);assert.ok(!cold.recovery.timer);
});
test('退避期间保留写入范围，独立卡继续，续作不与自己冲突',async t=>{
 const {s,dispatch,settle,tick}=await context(t);const {task}=await dispatch('s1',{paths:['lib']});
 await settle('s1','error',{error:gateway});await assert.rejects(dispatch('s2',{paths:['lib/a']}),/重叠/);
 await dispatch('s2',{paths:['lib2']});await tick(60000);assert.equal(s.busy.length,2);assert.equal(s.members.get('s1').task,task);
});
test('忙碌备用席位和冷却中的原路由：等待回执后仅接管一次',async t=>{
 const {s,dispatch,settle,spare,tick,starts}=await context(t);await spare();const {task}=await dispatch();await dispatch('s2');
 await settle('s1','error',{error:gateway});await dispatch('s3');await tick(30000);await settle('s3','error',{error:gateway});
 await tick(30000);assert.equal(starts.length,3);await settle('s2');await tick(0);assert.equal(starts.length,4);
 assert.equal(s.busy[0].task,task);assert.equal(s.busy[0].id,'s2');
});
test('相同岗位的已配置备用模型被撤权，仍可回原路由，不越权或误封原卡',async t=>{
 const {s,host,dispatch,settle,spare,tick,starts}=await context(t);const original=host.routes;await spare();await dispatch();
 observe(s.busy[0],{type:'llm/retry-started',data:{}});await settle('s1','error',{error:gateway});host.routes=original;
 await tick(60000);assert.equal(starts.length,2);assert.equal(s.busy[0].id,'s1');assert.equal(starts[1].agentOptions.provider,'fixture');
});
test('调档以授权为前提；手动锁定不受自动档和跨席接管污染',async t=>{
 const {s,human,control,spare,dispatch,starts}=await context(t);const effort=seat=>control('effort',{seat,text:'medium'});
 await assert.rejects(effort('s1'),/未授权/);await spare();await human('save',{settings:{...s.settings,autoEffort:true}});
 await assert.rejects(effort('s2'),/禁止自动调档/);await effort('s1');await dispatch();assert.equal(starts[0].agentOptions.reasoningEffort,'medium');
 await human('save',{settings:{...s.settings,autoEffort:false}});assert.equal(s.autoLevels.size,0);assert.equal(s.busy[0].route.reasoningEffort,'medium');
});
test('已完成正常阶段跨轮不继承会话或摘要',async t=>{
 const {s,point,settle,human,dispatch,starts,sends}=await context(t);await dispatch();await point('s1',{stage:true},'TEST_MARKER_123');
 await settle('s1','completed',{complete:false});assert.equal(s.direct.size,1);await human('stop');await human('start');await dispatch();
 assert.equal(sends.length,0);assert.notEqual(starts[1].childId,starts[0].childId);assert.doesNotMatch(JSON.stringify(starts[1].prompt),/TEST_MARKER_123/);
});
test('复用后持续 502 且无备用：只补派两次，原队原轮原卡保留',async t=>{
 const {s,point,settle,dispatch,tick,starts,sends,cards}=await context(t);
 const {task}=await dispatch(),identity=[s.teamId,s.round,s.run];
 await point('s1',{stage:true});await settle('s1','completed',{complete:false});await dispatch('s1',{task});
 assert.equal(sends.length,1);
 for(let i=0;i<3;i++){await settle('s1','error',{error:gateway});await tick(60000);}
 assert.equal(starts.length,3);assert.equal(cards.size,1);assert.ok(s.recovery.frozen.has(task));
 assert.deepEqual([s.teamId,s.round,s.run],identity);assert.equal(s.phase,'running');
});
test('宿主自行重试成功，不在原轮另派第二份',async t=>{
 const {s,dispatch,settle,tick,starts,cards}=await context(t);const {task}=await dispatch();
 observe(s.busy[0],{type:'llm/retry-started',data:{}});await tick(60000);await settle('s1');await tick(900000);
 assert.equal(starts.length,1);assert.equal(cards.get(task).status,'completed');assert.equal(s.retries.size,0);
});
test('明确输入超窗后保留检查点、换新会话，不按输出截断展示',async t=>{
 const {s,dispatch,settle,point,tick,starts}=await context(t);const {task}=await dispatch();await point();
 await settle('s1','error',{error:{code:'CONTEXT_LENGTH',status:400}});assert.equal(s.retries.get(task).type,'context');
 await tick(1500);assert.notEqual(starts[0].childId,starts[1].childId);assert.match(starts[1].prompt[0].text,/文件 A/);
});
test('有写入调用、无工具结果时不认作成功，禁止自动补写',async t=>{
 const {s,dispatch,settle,tick,starts}=await context(t);const {task}=await dispatch();call(s.busy[0],'apply_patch','missing');
 await settle('s1','max-tokens');await tick(60000);assert.equal(s.status().faults[0].writes,0);
 assert.ok(s.recovery.frozen.has(task));assert.equal(starts.length,1);
});

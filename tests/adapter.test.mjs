import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {apply} from '../index.js';
import {board,setup} from './host.mjs';

const noop=()=>{};
function scope(){
 const events={},tools=new Map();
 return {events,on:(name,fn)=>{events[name]=fn;return noop},effect:f=>f(),systemPrompt:{section:()=>noop},
  tools:{register(t){tools.set(t.name,t);return ()=>tools.delete(t.name)},restrict:()=>noop,get:n=>tools.get(n)}};
}
async function integration(t){
 t.mock.timers.enable({apis:['Date','setTimeout'],now:1800000000000});
 const root={id:'root',ctx:scope(),status:'idle',model:{current:()=>({provider:'test',model:'offline'})},
  session:{id:'root',header:{}},inbox:{nextStep:[],nextTurn:[]},steer:noop,followup:noop,inject:noop};
 const agents=new Map([[root.id,root]]),cards=new Map(),children=new Map(),started=[];
 const tables=new Map(),signal=new AbortController().signal;
 let cmd,guard;
 const ctx={...scope(),agents,agentTeams:board(root,cards,children),workingDirectory:{get:()=>'/mem'},get:noop,
  logger:{warn:assert.fail},commands:{register(x){cmd=x;return noop}},llm:{resolveModelInfo:async()=>({})},
  storageDomain:{async open({name}){return {close:noop,table(id){const k=name+id;
    if(!tables.has(k))tables.set(k,Object.assign(new Map(),{put(k,v){this.set(k,v)}}));return tables.get(k)}}}},
  subagents:{rootOf:()=>root,getProvider:()=>({continuable:true,capabilities:{agentOptions:true}}),resolveMaxDepth:()=>1,
    capacityOf:()=>({running:agents.size-1,limit:8}),listDescendants:async()=>[...children.values()],
    async startActivation({childId:id,name}){
      const agent={id,ctx:scope(),session:{id,header:{parentSession:'root',delegationDepth:1},firstLiveSeq:2,isOwnSeq:n=>n>=2}};
      const info={id,name,parentSessionId:'root',runId:`r${started.length}`,provider:'spawn',local:true};
      agents.set(id,agent);children.set(id,{id,name,parentId:'root',kind:'child',activity:'running'});
      ctx.events['agent/created']({agent});ctx.events['subagent/start'](info);
      let seq=2;
      const emit=(type,data,n=seq++)=>agent.ctx.events['session/event'](agent.session,{seq:n,type,data});
      started.push({agent,emit,end(reason,missing=false){
        if(!missing)emit('turn/end',{reason});children.get(id).activity='inactive';agents.delete(id);
        ctx.events['agent/disposed']({agent});ctx.events['subagent/end']({...info,stopReason:reason.kind});
      }});return {childId:id,dispose:noop};
    }}};
 ctx.tools.guard=fn=>{guard=fn;return noop};apply(ctx);ctx.events['agent/created']({agent:root});
 t.after(()=>ctx.events['agent/disposed']({agent:root}));
 for(const rawInput of ['free 3','start test']){const r=await cmd.handler({agent:root,rawInput,signal});assert.equal(r.kind,'success',r.text)}
 const run=async args=>JSON.parse(await root.ctx.tools.get('swarm_control').execute(args,{agent:root,signal}));
 const [{task}]=await run({action:'dispatch',jobs:[{seat:'s1',subject:'fixture',brief:'check',paths:['src']}]});
 const status=()=>run({action:'status'});
  return {started,task,status,guard,root,async tick(n){t.mock.timers.tick(n);return status()}};
}
for(const queue of ['notice','user','followup'])test(`插件入口：末席退出时区分静默通知和已在排队的唤醒 ${queue}`,async t=>{
  const {started,root,status,tick}=await integration(t),wakes=[];
  root.followup=m=>wakes.push(m);
  root.inbox[queue==='followup'?'nextTurn':'nextStep'].push({source:{kind:queue==='user'?'user':'local-swarm-mode'}});
  started[0].end({kind:'completed'});await status();await tick(3999);assert.equal(wakes.length,0);
  await tick(1);await tick(20000);assert.equal(wakes.length,queue==='notice'?1:0);
});
test('插件入口：子会话结束原因与宿主不一致时隔离',async t=>{
  const {started,status,tick}=await integration(t),c=started[0];
  c.emit('turn/end',{reason:{kind:'completed'}});c.end({kind:'max-tokens'},true);
  assert.equal((await status()).frozen.length,1);await tick(60000);assert.equal(started.length,1);
});
test('插件入口：已回执命令+502 → 原卡只读核验；拦截写入、命令、越卡及文件导出',async t=>{
 const {started,status,guard,tick,task}=await integration(t),c=started[0];
 c.emit('tool/call',{name:'write',callId:'old'},1);
 c.emit('tool/call',{name:'pwsh',callId:'x'});c.emit('tool/result',{message:{toolCallId:'x',isError:false,content:[]}});
 c.end({kind:'error',error:{code:'SERVER',status:502,providerRetryAfterMs:60000}});
 const a=await status();assert.equal(a.queue[0].type,'transient');assert.deepEqual(a.auditOnly,[task]);
 await tick(59999);assert.equal(started.length,1);await tick(1);assert.equal(started.length,2);
 const testGuard=(name,args={})=>guard({name,arguments:args,agent:started[1].agent});
 for(const name of ['write','pwsh','edit','apply_patch','custom','ask_user_question'])assert.ok(testGuard(name));
 assert.ok(testGuard('decompress',{toFile:'test'}));assert.ok(testGuard('team_task_update',{task_id:'other',action:'claim'}));
 assert.equal(testGuard('team_task_update',{task_id:task,action:'claim'}),undefined);assert.equal(testGuard('read'),undefined);
});
for(const missing of [true,false])test(`插件入口：缺少${missing?'结束事件':'操作回执'}时不可重放`,async t=>{
 const {started,status,tick}=await integration(t),c=started[0];if(!missing)c.emit('tool/call',{name:'pwsh',callId:'x'});
 c.end({kind:'max-tokens'},missing);assert.equal((await status()).frozen.length,1);await tick(90000);assert.equal(started.length,1);
});
test('前端内存渲染：两种语言显示原生板、隔离、只读核验、排队和压缩，兼容旧版字段缺省',async t=>{
 const {s,signal}=await setup();t.after(()=>s.recovery.cancel());const view=await s.view(signal);
 const code=fs.readFileSync(new URL('../client.js',import.meta.url),'utf8');
 let render;const window={__ModuleLoader__:{load(mod){render=mod.factory(()=>({createElement:(name,props,...items)=>typeof name==='function'?name(props):items}))}}};
 vm.runInNewContext(code.replace('function Progress({ view, t, send }) {','return {Progress,dictionary};function Progress({ view, t, send }) {'),{window});
 for(const lang of [0,1]){
  const dict=render.dictionary(lang),translate=k=>{assert.ok(dict[k],k);return dict[k]};
  const draw=data=>render.Progress({view:data,t:translate}).flat(Infinity).join(' ');
  draw({phase:'standby',settings:view.settings});
  const text=draw({...view,queue:[{task:'a',type:'transient',count:1,due:1234,deadline:4567}],frozen:[{task:'b',why:'check'}],
    tasks:[{id:'a'},{id:'b'}],auditOnly:['a'],faults:[{task:'a',seat:'s1',target:'s2',status:502}],context:[{seat:'s1',calls:4,confirmed:3}]});
  for(const k of ['incidentTitle','isolatedCard','auditCard','nativeBoard','ctxTitle','jobDue'])assert.ok(text.includes(dict[k]),k);
  assert.match(text,/s1 → s2/);assert.match(text,/3 \/ 4/);
 }
});

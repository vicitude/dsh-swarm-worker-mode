import {overlap} from './policy.js';
import {summary} from './continuity.js';
import {effectiveRoute} from './routing.js';

const key = route=>JSON.stringify([route?.provider,route?.model]);
const limit=2, horizon=15*60_000;
export function diagnose(stop,error={}) {
  if(stop==='max-tokens') return 'output';
  if(stop!=='error') return stop;
  const {code,status}=error??{};
  if(code==='QUOTA'||status===402) return 'quota';
  if([401,403].includes(status)||/^(AUTH|PERMISSION)/.test(code)) return 'auth';
  if(/CONTEXT|INPUT_TOO_LONG/.test(code)) return 'context';
  if(status===429||code==='RATE_LIMIT') return 'rate';
  if([408,500,502,503,504].includes(status)||['TRANSPORT','TIMEOUT','SERVER'].includes(code)) return 'transient';
  return 'unknown';
}
const retryable = type=>['output','context','rate','transient'].includes(type);
function delay(type,error,n) {
  const ms=error?.providerRetryAfterMs;
  return Math.max(Number.isFinite(ms)?ms:0, type==='output'||type==='context'?1500:(type==='rate'?30000:5000)*2**n);
}
// Only the current local activation contributes telemetry. Never save tool arguments,
// model text, error bodies or historical transcripts. A call is not proof of a write.
export function observe(m,event) {
  const d=event.data;
  if(event.type==='job/registered') (m.jobs??=new Set()).add(d.jobId);
  if(event.type==='job/settled') m.jobs?.delete(d.jobId);
  if(event.type==='request/header'&&Array.isArray(d.header?.tools)) m.hasCompress=d.header.tools.some(x=>x.name==='compress');
  if(event.type==='assistant/message'&&d.usage){
    m.input=d.usage.inputTokens;m.output=d.usage.outputTokens;
  }
  if(event.type==='turn/end') {
    m.observedEnd=d.reason.kind;
    const e=d.reason.error;
    m.error=d.reason.kind==='error'&&e?{code:e.code,status:e.status,providerRetryAfterMs:e.providerRetryAfterMs}:undefined;
  }
  if(event.type==='llm/retry-started') m.hostRetries=(m.hostRetries??0)+1;
  if(event.type==='tool/call') {
    if(d.name==='compress'){
      (m.folds??=new Set()).add(d.callId);m.foldCalls=(m.foldCalls??0)+1;
    }
    if(d.name==='decompress'){
      try { const a=JSON.parse(d.arguments);if(!a.toFile&&(!a.imageRef||a.imageRef==='list'))return; }catch{}
    }
    if(['edit','write','apply_patch'].includes(d.name)) (m.files??=new Map()).set(d.callId,d.name);
    else if(!['read','read_image','glob','grep','team_task_get','team_task_list','team_task_update','swarm_progress','swarm_group','swarm_hive','skill','compress','acp_status','acp_cache','search_context','web_search','web_fetch','list_agents','list_subagent_models','acp_read_original_image','cordis_inspect','job_list','job_output'].includes(d.name)) {
      m.external=true;
      (m.pendingOps??=new Set()).add(d.callId);
    }
  }
  if(event.type==='tool/result') {
    const id=d.message.toolCallId;
    if(m.folds?.delete(id)){
      if(!d.message.isError&&d.message.content?.some(x=>x.text?.startsWith('[Compressed m'))){
        m.foldOk=(m.foldOk??0)+1;m.badFolds=0;m.toolChars=0;m.hinted=false;
      }else m.badFolds=(m.badFolds??0)+1;
    }else for(const b of d.message.content??[])m.toolChars=(m.toolChars??0)+(b.text?.length??0);
    m.pendingOps?.delete(id);
    if(m.files?.delete(id)){
      if(d.message.isError===false)m.writes=(m.writes??0)+1;
      else m.external=true;
    }
  }
}
export function contextFacts(m){
  return {seat:m.id,task:m.task,available:m.hasCompress??null,calls:m.foldCalls??0,confirmed:m.foldOk??0,
    unconfirmed:m.badFolds??0,input:m.input,output:m.output,outputLimit:null};
}
// Accumulated text is only a reason to suggest a check, not a window estimate.
export function hint(m){
  if(m.badFolds>=2)return '连续未确认压缩成功，不要反复提交。保留检查点，分段交付；阶段结束后换新会话。';
  if(m.toolChars>=64000&&!m.hinted){
    m.hinted=true;
    return m.hasCompress?'工具回执较长。若宿主提示可整理，按增量收益处理已消化部分，不压当前工作；输出限额未知，长内容分段写。':'有较多工具回执。未确认压缩能力，用短检查点交接，长内容分段写。';
  }
  return '';
}
export class Recovery {
  constructor(s) {
    this.s=s;
    this.failures=new Map(); this.cool=new Map(); this.frozen=new Map();
    this.rootAttempts=0; this.used=0; this.backoff=2000;
  }
  now(){return this.s.host.now?.()??Date.now();}
  live(){const s=this.s;return !s.closed&&!s.locked&&!s.halted&&!s.barriers&&s.phase==='running'&&s.recovery===this;}
  cancel(){clearTimeout(this.timer);this.timer=null;}
  scopes(){return [...this.frozen.values()].map(f=>f.paths);}
  reserved(except){return [...this.s.retries.values()].filter(j=>j.task!==except).map(j=>j.paths??[]);}
  block(m,why,uncertain=false){
    const s=this.s;
    // An unverified exit invalidates a pending retirement. After manual
    // verification the original card must be available for retesting.
    const record=s.planner.records.get(m.task);
    if(record){record.retiring=null;record.permission=null;}
    s.retries.delete(m.task);s.direct.delete(m.id);s.stale.add(m.task);
    s.auditOnly.delete(m.task);
    this.frozen.set(m.task,{seat:m.id,child:m.child,name:m.name,task:m.task,paths:m.paths,why:summary(why,160),uncertain});
    if(uncertain&&!s.unresolved.some(u=>u.child===m.child)) s.unresolved.push({seat:m.id,child:m.child,name:m.name,task:m.task});
    const mod=s.groups.modules.get(s.groups.work.get(m.task)?.parent??m.task);
    if(mod){mod.stage='blocked';mod.report=`${m.task} 待核实`;s.groups.consults.delete(mod.seat);}
    s.rev++;s.log(`${m.task} 隔离：${why}`);this.fallbackAt=this.now()+3500;
  }
  async verify(m){
    const rows=await this.s.host.descendants();
    return rows.some(x=>x.id===m.child&&x.parentId===this.s.root.id&&x.name===m.name&&x.kind==='child'&&x.activity==='inactive');
  }
  async unlock(id){
    const s=this.s,f=this.frozen.get(id);
    if(!f||!s.team||s.busy.some(m=>m.child===f.child)||!await this.verify(f)) throw Error('尚未确认原成员已退出');
    const t=s.host.teams.getTask(s.root,id);
    if(t.ownerId&&t.ownerId!==f.child) throw Error('原卡归属已变化，先核实任务板');
    if(t.ownerId===f.child&&['in_progress','completed'].includes(t.status))
      await s.host.teams.updateTask(s.root,{taskId:id,action:t.status==='completed'?'reopen':'release',expectedRevision:t.revision});
    if(s.host.teams.getTask(s.root,id).status!=='pending') throw Error('原卡未归还');
    this.frozen.delete(id);s.unresolved=s.unresolved.filter(u=>u.child!==f.child);
    this.failures.delete(id);s.note=`${id} 用户核实完毕，待原卡复派`;s.log(s.note);
    if(s.phase==='running') this.fallbackAt=this.now()+1500;
  }
  capacity(job){
    const now=this.now();this.s.retries.set(job.task,{...job,type:'capacity',due:now+2000,deadline:now+horizon});
  }
  failed(m,stop){
    const s=this.s,id=m.task,now=this.now(),type=diagnose(stop,m.error),old=this.failures.get(id);
    const count=(old?.count??0)+1,deadline=old?.deadline??now+horizon;
    const item={task:id,seat:m.id,type,count,deadline,status:m.error?.status,hostRetries:m.hostRetries??0,writes:m.writes??0,
      output:m.output,outputLimit:null,folds:m.foldOk??0,attempts:(old?.attempts??0)+(m.hostRetries??0)+1};
    this.failures.set(id,item);
    const due=now+delay(type,m.error,count-1);
    if(['rate','transient','quota','auth'].includes(type)) this.cool.set(key(m.route),Math.max(this.cool.get(key(m.route))??0,['quota','auth'].includes(type)?Math.max(deadline,due):due));
    if(m.files?.size||m.pendingOps?.size||m.jobs?.size||m.unobserved||m.external&&m.captain) return this.block(m,'外部操作、事件或写入结果待核实，禁止重放');
    if(!retryable(type)||count>limit||item.attempts>=6||due>deadline||this.used>=s.settings.rounds) return this.block(m,`${type} · 停止自动尝试，请核实后解锁`);
    const card=s.host.teams.getTask(s.root,id);
    if(card.status!=='pending'||card.ownerId) return this.block(m,'原卡尚未归还',true);
    // A tool result proves return, not that repeating the operation is safe.
    if(m.external)s.auditOnly.add(id);
    const job={...item,due,revision:card.revision,route:m.route,brief:m.supplement,child:m.child,name:m.name,paths:m.paths,auditOnly:s.auditOnly.has(id)};
    s.retries.set(id,job);s.log(`${id} ${type} · 等待第 ${count} 次续作`);
    this.backoff=2000;
  }
  pick(job,routes){
    const s=this.s,origin=s.settings.members.find(x=>x.id===job.seat);
    if(!origin) return;
    const rank=[];
    for(const slot of s.settings.members){
      if(slot!==origin&&(job.type==='capacity'||origin.role!=='staff'||slot.role!=='staff'||slot.parent!==origin.parent||slot.duty!==origin.duty||!slot.route||slot.id===job.seat)) continue;
      if(s.members.get(slot.id)?.active||[...this.frozen.values()].some(f=>f.uncertain&&f.seat===slot.id)) continue;
      if(slot!==origin&&[...s.retries.values()].some(j=>j.seat===slot.id)) continue;
      const route=effectiveRoute(slot,s.root.model.current(),s.autoLevels.get(slot.id));
      if(!route||(this.cool.get(key(route))??0)>this.now()) continue;
      if(routes){try{s.resolveRoute(slot,routes);}catch{continue;}}
      const preferOther=(job.count>1||job.hostRetries>0)&&['transient','rate'].includes(job.type);
      const priority=preferOther?(route.provider!==job.route?.provider?0:key(route)!==key(job.route)?1:slot===origin?2:3):slot===origin?0:1;
      rank.push({slot,priority});
    }
    return rank.sort((a,b)=>a.priority-b.priority)[0]?.slot;
  }
  async pump(signal){
    const s=this.s;
    for(const [id,job] of s.retries){
      if(!this.live()||signal.aborted) break;
      const now=this.now();
      if(s.isHeld(id)||job.due>now&&job.deadline>now) continue;
      const retry=job.type!=='capacity';
      if(job.deadline<=now||retry&&this.used>=s.settings.rounds){
        if(retry) this.block({...job,id:job.seat},'已达到自动恢复预算或期限');
        else {s.retries.delete(id);s.log(`${id} 容量等待到期，需手动复派`);this.fallbackAt=now+2000;}
        continue;
      }
      const cap=s.host.capacity();
      if(s.busy.length>=s.settings.parallel||cap.running>=cap.limit||!this.pick(job)) continue;
      const w=s.groups.work.get(id),mod=s.groups.modules.get(id);
      try {
        const card=s.host.teams.getTask(s.root,id);
        if(card.status!=='pending'||card.ownerId||card.revision!==job.revision) throw Error('原卡版本或归属已变化');
        if(!card.ready||card.blockedBy.some(d=>!s.ids.has(d)||s.stale.has(d)||s.isHeld(d)||s.busy.some(m=>m.task===d)||w&&!s.groups.done(s.groups.work.get(d)))) continue;
        if([...this.scopes(),...this.reserved(id),...s.busy.map(m=>m.paths),...s.host.teams.listTasks(s.root).filter(t=>t.status==='in_progress').map(t=>t.writeScopes)].some(paths=>overlap(paths,card.writeScopes))) continue;
        if(w&&s.groups.modules.get(w.parent)?.stage!=='waiting') throw Error('上级模块已变更');
        s.host.preflight();const routes=await s.host.routes(signal),slot=this.pick(job,routes);
        if(!slot)throw Error('没有可用的已授权路由');
        const route=s.resolveRoute(slot,routes);
        if(!this.live()||signal.aborted) break;
        if(retry&&!await this.verify(job)) {this.block({...job,id:job.seat},'未能再次确认退出',true);continue;}
        if(!this.live()||signal.aborted) break;
        s.retries.delete(id);
        if(w){if(!s.groups.staff(s.groups.modules.get(w.parent),slot.id))throw Error('组内席位已变更');w.seat=slot.id;w.stage='retry';}
        if(retry) this.used++;
        const out=await s.launch({slot,route,card,supplement:job.brief,automatic:!!mod&&retry,retry:retry?job:null,fresh:retry||job.fresh},signal);
        if(out.capacity){if(retry)this.used--;s.retries.set(id,job);if(mod)mod.stage='queued';continue;}
        if(!out.started) throw Error(out.error);
        this.backoff=2000;
        if(w) w.stage=undefined;
        if(retry){const f=this.failures.get(id);f.target=slot.id;s.log(`${id} 原卡续作 ${job.seat} → ${slot.id} · ${job.type}`);}
      }catch(e){
        if(signal.aborted) break;
        s.retries.delete(id);
        if(retry&&!this.frozen.has(id)&&!s.busy.some(m=>m.task===id)) this.block({...job,id:job.seat},String(e.message));
        else {s.log(`${id} 启动未确认`);this.fallbackAt=now+2000;}
      }
    }
  }
  rootFailure(reason){
    const s=this.s,type=diagnose(reason.kind,reason.error);
    if(reason.kind==='aborted'){s.pause('主会话已中断，停止自动续推');return;}
    const ms=delay(type,reason.error,this.rootAttempts);
    if(!retryable(type)||ms>horizon||this.rootAttempts>=limit||s.rounds>=s.settings.rounds){
      this.rootDue=null;this.rootBlocked=true;
      s.note=`Leader ${type}：已停止自动唤醒。独立成员可收尾，需用户检查后继续。`;s.log(s.note);return;
    }
    this.rootDue=this.now()+ms;s.log(`Leader ${type}，等待有限续推`);
  }
  rootEntered(){this.rootDue=null;this.fallbackAt=null;this.rootBlocked=false;}
  schedule(){
    this.cancel();if(!this.live()) return;
    const now=this.now(),s=this.s;
    const times=[];
    if(!this.rootBlocked){
      if(this.rootDue)times.push(this.rootDue);
      else if(this.fallbackAt&&!s.busy.length&&!s.retries.size&&!s.held.size)times.push(this.fallbackAt);
    }
    for(const job of s.retries.values()) if(!s.isHeld(job.task)) times.push(Math.min(job.deadline,job.due>now?job.due:now+this.backoff));
    if(s.groups.waitingCapacity&&!s.busy.length){
      this.capacityEnd??=now+horizon;
      times.push(Math.min(now+this.backoff,this.capacityEnd));
      // A capacity wait already owns the timer; don't spin on a stale fallback.
      if(!this.rootDue&&this.fallbackAt&&this.fallbackAt<=now)this.fallbackAt=null;
    }else this.capacityEnd=null;
    if(s.busy.length)times.push(...s.busy.map(m=>m.checkAt??now+60000));
    if(!times.length)return;
    const timer=this.timer=setTimeout(()=>{
      if(this.timer!==timer||!this.live()) return;
      s.serial(async()=>{if(this.live()&&this.timer===timer) await this.tick();}).catch(e=>{if(this.live())s.pause(`恢复调度失败：${summary(e.message,150)}`);});
    },Math.max(100,Math.min(...times)-now));timer.unref?.();
  }
  async tick(){
    const s=this.s,now=this.now();if(!this.live()) return;
    this.backoff=Math.min(30000,this.backoff*2);
    const check=s.busy.filter(m=>m.checkAt<=now);
    if(check.length){
      const rows=await Promise.resolve().then(()=>s.host.descendants()).catch(()=>[]);
      for(const m of check){
        m.checkAt=now+60000;
        if(rows.some(x=>x.id===m.child&&x.parentId===s.root.id&&x.activity==='running')){m.misses=0;continue;}
        m.misses=(m.misses??0)+1;
        if(m.misses>=2){m.active=false;m.cancelled=true;this.block(m,'连续两次未确认在途状态，缺退出回执',true);}
      }
    }
    await s.pump();
    if(s.groups.waitingCapacity&&!s.busy.length&&this.capacityEnd&&now>=this.capacityEnd){
      s.groups.waitingCapacity=false;this.capacityEnd=null;
      for(const mod of s.groups.modules.values())if(['waiting','review'].includes(mod.stage)&&!s.groups.held(mod)){
        s.groups.consults.delete(mod.seat);s.groups.block(mod.id,'等待组内名额到期，需核实后重派',false);
      }
      this.fallbackAt=now+2000;
    }
    if(!this.live()||this.rootBlocked)return;
    const root=!!this.rootDue;
    if(root?this.rootDue>now:!this.fallbackAt||this.fallbackAt>now||s.busy.length||s.retries.size||s.groups.waitingCapacity||s.held.size) return;
    this.fallbackAt=this.rootDue=null;
    if(s.rounds>=s.settings.rounds||root&&this.rootAttempts>=limit){s.note='续推预算已用完，等待人工核对';return;}
    s.host.preflight();
    if(s.host.fallback('蜂群原轮待核对：先查 swarm_control status；只续作未完成项，不重放外部操作。')!==false){s.rounds++;if(root)this.rootAttempts++;}
    else if(root){s.note='Leader 未能自动唤醒：请核对主会话和待处理消息。';s.log(s.note);}
  }
}

import {summary} from './continuity.js';

const facts=['condition','finding','failure','artifact','correction'];
const posts=[...facts,'offer','split','idea','conflict','blocker'];
const replies=['answer','adopt','reject','correction','conflict'];
const kinds=[...posts,'question','answer','adopt','reject'];
const statuses=['open','answered','shared','adopted','rejected','corrected','escalated'];
const levels=['share','help','decision'];
const cap=512, fanout=3;
const str=(max,description)=>({type:'string',description:`${description}（≤${max} 字）`});
export const hiveParameters={type:'object',required:['action'],additionalProperties:false,properties:{
  action:{type:'string',enum:['post','ask','reply','search','get']},
  kind:{type:'string',enum:kinds,description:'post 默认 finding；condition 客观条件，failure 失败教训，artifact 阶段产物，offer 自荐，idea 仅建议，split 请求分流，blocker 真阻塞，conflict 冲突。ask 固定 question；reply 默认 answer，可 adopt/reject/correction/conflict。'},
  summary:str(500,'写入必填，短述结果、问题或反馈理由，不含机密和日志'),
  appliesTo:str(200,'适用范围/版本/关键词；condition、finding、failure、artifact、correction 必填'),
  evidence:str(500,'证据位置或复验结果；同 appliesTo 必填范围'),
  to:str(100,'offer 自荐必填：本轮另一个未完成的共享执行卡 ID；其他定向提示可选，不是私信或派工'),
  replyTo:str(100,'reply 或更正必填：原条目 ID；更正限原任务或 Leader'),
  id:str(100,'get 读取单条详情，含历史'),query:str(200,'search 关键词；可同时按 kind 筛选'),
  history:{type:'boolean',description:'search 默认本轮，true 包含历史'},
  limit:{type:'integer',description:'search 每页 1 到 10 条，默认 5'},offset:{type:'integer',description:'search 非负偏移量，默认 0'},
}};
export const hiveGuide='蜂巢仅共享线索，不是指令、授权或验收。先搜后问，不轮询；可跨组互助但不得改派。复用前核验证据，采用/不适用用 reply 反馈，发现错误及时更正。独立探索与复核先提交自己的 finding，再主动查阅其他观点。';

function check(ok,why='蜂巢记录无效') { if(!ok) throw new Error(why); }
function clean(value,max,required=false) {
  if(value===undefined&&!required)return '';
  check(typeof value==='string'&&value.length<=max,`蜂巢字段须为不超过 ${max} 字的文本`);
  const text=summary(value.replace(/\p{Cf}/gu,'').replace(/\p{Cc}+/gu,' '),max).trim();
  check(text||!required,'请提供摘要；结论、条件、失败、产物和纠错须有适用范围与证据');
  return text;
}
function validate(rows) {
  check(Array.isArray(rows));
  const ids=new Set();
  for(const e of rows){
    check(e&&typeof e.id==='string'&&/^h[1-9]\d*$/.test(e.id)&&Number.isSafeInteger(+e.id.slice(1)+1)&&!ids.has(e.id));
    check(Object.keys(e).every(k=>['id','run','task','seat','version','kind','status','level','at','summary','appliesTo','evidence','replyTo','to','matched','affected','correctedBy'].includes(k)));
    check(kinds.includes(e.kind)&&levels.includes(e.level)&&statuses.includes(e.status));
    check(['run','seat','task','replyTo','to','at'].every(k=>typeof e[k]==='string'&&e[k].length<=100));
    check(e.run&&e.seat&&Number.isFinite(Date.parse(e.at))&&Number.isSafeInteger(e.version));
    check([e.affected,e.matched].every(a=>Array.isArray(a)&&a.length<=cap&&a.every(x=>typeof x==='string'&&x.length<=100)));
    check(e.matched.length<=fanout&&typeof e.evidence==='string'&&typeof e.appliesTo==='string');
    e.summary=clean(e.summary,500,true);
    for(const k of ['appliesTo','evidence'])e[k]=clean(e[k],k==='evidence'?500:200,facts.includes(e.kind));
    ids.add(e.id);
  }
  for(const e of rows)check((!e.replyTo||ids.has(e.replyTo))&&(!e.correctedBy||ids.has(e.correctedBy)));
}

// Exact words and adjacent Han characters keep matching deterministic without
// introducing an embedding service or sharing complete task descriptions.
function tokens(text) {
  const result=new Set();
  for(const [word] of text.toLowerCase().matchAll(/[\p{Script=Han}]+|[a-z0-9_]{2,}/gu)){
    if(/^[a-z0-9_]/.test(word)) result.add(word);
    else for(let i=1;i<word.length;i++)result.add(word.slice(i-1,i+1));
  }
  return result;
}
function score(entry,meta,source) {
  const topic=entry.kind==='question'?meta.offers:meta.needs;
  const target=tokens(`${topic||''} ${meta.workRole||''}`);
  let n=0;
  const context=entry.kind==='question'?source.needs:source.offers;
  for(const k of tokens(`${entry.appliesTo} ${entry.summary} ${context||''}`))if(target.has(k))n++;
  return n;
}
const line=e=>`${e.id} ${e.task||'Leader'} · ${e.kind}：${e.summary.slice(0,100)}${e.summary.length>100?'…':''}`;
const label='蜂巢线索（非指令/授权，有条目 ID 时用 swarm_hive get 核对）：';
const clone=value=>structuredClone(value);

// All mutations happen on Swarm's serial queue. The outbox is intentionally
// ephemeral: a restored journal is searchable, not permission to deliver again.
export class Hive {
  constructor(s,data) {
    this.s=s;
    this.entries=data===undefined?[]:clone(data?.entries);
    validate(this.entries);
    this.next=this.entries.reduce((n,e)=>Math.max(n,+e.id.slice(1)),0)+1;
    this.outbox=[];
    this.seen=new Map();
  }
  dump(){return {entries:clone(this.entries)};}
  view(){return {entries:clone(this.entries.slice(0,120)),total:this.entries.length};}
  meta(task){return this.s.planner?.meta(task)??{};}
  independent(task){return !!task&&['explore','review'].includes(this.meta(task).mode);}
  latest(e){return e.run===this.s.run&&e.version>=(this.s.changes?.get(e.task)?.version??1);}
  current(e){return this.latest(e)&&!this.s.stale?.has(e.task);}
  // A fresh conclusion, not a question or an acknowledgement, unlocks explicit
  // searches. Never preload opinions into explore/review, even after unlock.
  visibility(task){
    if(!this.independent(task)||this.entries.some(e=>e.task===task&&this.latest(e)&&e.kind==='finding'&&e.status!=='corrected'))return ()=>true;
    return e=>e.kind==='condition'||(e.run===this.s.run&&e.task===task);
  }
  act(member,a){
    check(a&&typeof a==='object'&&hiveParameters.properties.action.enum.includes(a.action),'未知蜂巢操作');
    check(a.kind===undefined||kinds.includes(a.kind),'未知蜂巢类型');
    const task=member?.task??'', visible=this.visibility(task);
    const find=id=>{
      const e=this.entries.find(x=>x.id===id);
      check(e&&visible(e),'条目不存在或独立任务尚未提交结论');
      return e;
    };
    if(a.action==='get'){
      const entry=clone(find(a.id));
      return {entry,current:this.current(entry)};
    }
    if(a.action==='search'){
      const {limit=5,offset=0,history=false}=a, query=clean(a.query,200).toLowerCase();
      check(Number.isInteger(limit)&&limit>=1&&limit<=10&&Number.isSafeInteger(offset)&&offset>=0&&typeof history==='boolean','查询参数无效');
      const rows=this.entries.filter(e=>(history||e.run===this.s.run)&&visible(e)&&(!a.kind||e.kind===a.kind)&&
        (!query||[e.task,e.seat,e.summary,e.appliesTo,e.evidence].some(v=>v.toLowerCase().includes(query))));
      const entries=rows.slice(offset,offset+limit).map(e=>{
        const {id,task,seat,run,kind,status,summary,appliesTo,replyTo,at}=e;
        return {id,task,seat,run,kind,status,current:this.current(e),summary:summary.length>140?summary.slice(0,140)+'…':summary,appliesTo,replyTo,at};
      });
      return {entries,total:rows.length,nextOffset:offset+limit<rows.length?offset+limit:null,detail:'用 get + id 核验证据、适用范围及更正'};
    }
    const s=this.s,run=s.run,seat=member?.id??'lead',version=s.version??1;
    check(run,'尚无执行轮次');
    const ask=a.action==='ask',reply=a.action==='reply';
    const kind=a.kind??(ask?'question':reply?'answer':'finding');
    check(ask?kind==='question':(reply?replies:posts).includes(kind),'操作与条目类型不匹配');
    const linked=reply||kind==='correction';
    check(linked||!a.replyTo,'请用 reply 关联原条目');
    const parent=linked?find(a.replyTo):null,replyTo=parent?.id??'';
    const to=clean(a.to,100);
    if(to)check(!linked&&!['idea','split','blocker','conflict'].includes(kind)&&s.ids.has(to)&&task!==to&&!this.independent(to),'目标须为本轮其他共享任务；反馈无需指定目标');
    if(kind==='offer'){
      check(member && to && !s.groups.modules.has(to),'自荐须指定本轮其他共享执行卡 to');
      const card=s.planner.card(to), target=s.planner.records.get(to);
      check(target?.active && !target.disposition && !target.retiring && !target.held &&
        !s.planner.unsafe(to) && ['pending','in_progress'].includes(card.status),'自荐目标已结束、未激活或不可调度');
    }
    const evidenceRequired=facts.includes(kind);
    const draft={run,task,seat,version,kind,summary:clean(a.summary,500,true),appliesTo:clean(a.appliesTo,200,evidenceRequired),
      evidence:clean(a.evidence,500,evidenceRequired),replyTo,to};
    const recent=this.entries.filter(e=>e.run===run);
    const feedback=['adopt','reject'].includes(kind);
    // A deliberate re-adoption after rejection is not a retry of the old vote.
    const duplicate=feedback?recent.find(e=>e.task===task&&e.replyTo===replyTo&&['adopt','reject'].includes(e.kind)):
      recent.find(e=>Object.keys(draft).every(k=>draft[k]===e[k]));
    const result=(e,duplicate)=>clone({entry:e,matched:e.matched,duplicate,escalated:e.level==='decision'});
    if(duplicate&&duplicate.kind===kind)return result(duplicate,true);
    check(recent.length<cap,'本轮蜂巢条目已满，请向上级简报');
    if(kind==='answer')check(parent.kind==='question'&&parent.run===run&&parent.task!==task,'只能答复本轮其他任务的问题');
    if(kind==='correction')check((!member||(parent.run===run&&parent.task===task))&&[...facts,'answer'].includes(parent.kind),'仅原任务或 Leader 可更正结论或答复；异议请报 conflict');
    if(feedback)check([...facts,'answer','offer'].includes(parent.kind),'仅能反馈经验、答复或自荐');
    check(!parent||parent.status!=='corrected'||kind==='conflict','原条目已更正，请先获取新版');
    // Re-corrections must reach adopters of earlier revisions too. A later
    // explicit rejection by the task supersedes its adoption.
    const affected=kind==='correction'?this.adopters(parent,recent):[];
    if(kind==='adopt'&&parent.run===run)check(this.current(parent),'原任务已失效，须先重新核实');
    const matched=this.match(draft,parent);
    const cycle=ask&&matched.length===1&&this.cycle(task,matched[0],recent);
    const decision=cycle||['blocker','conflict','split'].includes(kind)||(kind==='correction'&&affected.length>0);
    const level=decision?'decision':(ask||reply||kind==='offer')?'help':'share';
    const status=decision?'escalated':ask?'open':kind==='adopt'?'adopted':kind==='reject'?'rejected':'shared';
    const entry={...draft,id:`h${this.next++}`,at:new Date().toISOString(),level,status,matched,affected};
    if(kind==='correction')Object.assign(parent,{status:'corrected',correctedBy:entry.id});
    if(kind==='answer')parent.status='answered';
    this.entries.unshift(entry);
    if(kind!=='idea')this.outbox.push({entry,cycle,leader:member&&(kind==='offer'||parent?.seat==='lead')});
    return result(entry,false);
  }
  adopters(parent,recent){
    const tasks=new Set(parent.run===this.s.run?parent.affected:[]);
    for(const e of [...recent].reverse())if(e.replyTo===parent.id&&e.task){
      if(e.kind==='adopt')tasks.add(e.task);
      if(e.kind==='reject')tasks.delete(e.task);
    }
    return [...tasks];
  }
  cycle(task,to,rows){
    const pending=[to],seen=new Set();
    while(pending.length){
      const id=pending.pop();
      if(id===task)return true;
      if(seen.has(id))continue;
      seen.add(id);
      for(const e of rows)if(e.status==='open'&&e.matched.length===1&&e.task===id&&this.current(e))pending.push(e.matched[0]);
    }
    return false;
  }
  match(e,parent){
    if(e.to)return [e.to];
    if(parent)return parent.task&&parent.task!==e.task&&parent.run===e.run?[parent.task]:[];
    if(e.kind==='split'){
      const module=this.s.groups?.work.get(e.task)?.parent;
      return module?[module]:[];
    }
    if(['idea','conflict','blocker'].includes(e.kind))return [];
    const source=this.meta(e.task);
    return this.peers(e.task)
      .map(id=>({id,n:score(e,this.meta(id),source)})).filter(x=>x.n>0)
      .sort((a,b)=>b.n-a.n).slice(0,fanout).map(x=>x.id);
  }
  peers(task){
    return [...this.s.ids].filter(id=>id!==task&&!this.independent(id)&&!this.s.stale?.has(id)&&!this.s.planner?.disposed?.(id));
  }
  digest(member){
    const {task}=member,meta=this.meta(task);
    if(this.independent(task)){
      const corrections=this.entries.filter(e=>e.run===this.s.run&&e.affected.includes(task)&&e.status!=='corrected');
      return '独立探索/复核：先给出自己的有据结论（post finding），再主动查阅他人观点。'+
        corrections.slice(0,fanout).map(e=>`已采用条目有更正，请核对 ${e.id}。`).join('');
    }
    const rows=this.entries.filter(e=>this.current(e)&&e.task!==task&&!['corrected','answered'].includes(e.status)&&e.kind!=='idea'&&
      (e.affected.includes(task)||e.matched.includes(task)||(!e.to&&!e.replyTo&&[...facts,'offer','question'].includes(e.kind)&&score(e,meta,this.meta(e.task))>0)));
    const priority=e=>e.affected.includes(task)?2:e.replyTo||e.to||e.kind==='split'?1:0;
    const top=rows.sort((a,b)=>priority(b)-priority(a)).slice(0,fanout);
    const lines=top.map(line);
    if(lines.length<fanout&&(meta.needs||meta.offers)){
      const needs=tokens(meta.needs||''),offers=tokens(meta.offers||'');
      for(const id of this.peers(task)){
        if(top.some(e=>e.task===id))continue;
        const peer=this.meta(id);
        const provides=[...tokens(peer.offers||'')].some(k=>needs.has(k));
        const requests=[...tokens(peer.needs||'')].some(k=>offers.has(k));
        if(!provides&&!requests)continue;
        lines.push(`${id} ${provides?'可提供':'有需求'}：${summary(provides?peer.offers:peer.needs,70).replace(/\s+/gu,' ')}（按需互助，不等待）`);
        if(lines.length>=fanout)break;
      }
    }
    return lines.length?label+'\n'+lines.join('\n'):'';
  }
  flush(){
    const s=this.s;
    for(const {entry:e,cycle,leader} of this.outbox.splice(0)){
      if(e.run!==s.run||['corrected','answered'].includes(e.status))continue;
      const text=label+line(e);
      try{
        if(e.level==='decision')s.signalDecision(`${cycle?'互助循环等待：':''}${line(e)}${e.affected.length?' · 需复验 '+e.affected.join('、'):''}`);
        else if(leader){
          const key=`leader:${e.run}`,count=this.seen.get(key)??0;
          if(count<fanout){s.host.notice(text);this.seen.set(key,count+1);}
        }
      }catch{s.log?.(`蜂巢 ${e.id} 提醒 Leader 失败，请查阅原条目`);}
      for(const m of s.members.values()){
        const affected=e.affected.includes(m.task);
        if(!m.active||m.cancelled||m.consult||!m.child||(!affected&&!e.matched.includes(m.task)))continue;
        try{
          if(!affected&&(this.independent(m.task)||!this.current(e)||s.stale?.has(m.task)||s.isHeld?.(m.task)))continue;
          const count=this.seen.get(m.child)??0;
          if(!affected&&count>=fanout)continue;
          const note=affected?`蜂巢 ${e.replyTo} 已更正，请复核已采用内容（get ${e.id}）。`:text;
          if(s.host.inbox(m.child,note)!==false&&!affected)this.seen.set(m.child,count+1);
        }catch{s.log?.(`蜂巢 ${e.id} 未送达 ${m.task}，请查阅原条目`);}
      }
    }
  }
}

import {createHash} from 'node:crypto';
import {normalize} from './policy.js';

const hash = value=>createHash('sha256').update(value).digest('hex');
const inert = new Set(['off','done','standby','align']);
const phases = new Set([...inert,'running','paused','releasing','recovery']);
const check = ok=>{if (!ok) throw new Error('记录版本、归属或结构不匹配');};
// This is a handoff index, not a copy of the transcript or the task board.
export const summary = (text,max=1200)=>String(text??'')
  .replace(/```[\s\S]*?(?:```|$)/gu,'[代码略]')
  .replace(/(?:bearer\s+|(?:api[_-]?key|token|password|secret|密码|密钥)\s*[:=：]\s*)[^\s,;]+/giu,'[敏感字段略]')
  .replace(/\b(?:sk-|ghp_|github_pat_)[\w-]{10,}/gu,'[已隐藏]').slice(0,max);

// A separate versioned domain keeps old defaults readable on rollback. Quarantine
// individual malformed records on lookup rather than disabling unrelated teams.
export function archive(ctx) {
  let opening;
  const open = ()=>opening ??= ctx.storageDomain.open({name:'local_swarm_history',version:1,layout:'per-record',
    tables:{teams:{valueSchema:{parse:v=>v}}}}).catch(e=>{opening=undefined;throw e;});
  const pathOf = root=>{
    const cwd=ctx.workingDirectory.get(root.session);
    if (!cwd) throw new Error('当前会话没有工作目录');
    return hash(process.platform==='win32'?cwd.toLowerCase():cwd);
  };
  return {
    bind(root) {
      const key='s'+hash(root.id);
      let bound;
      const verify=()=>{
        const path=pathOf(root);
        if (bound && bound!==path) throw new Error('工作目录已改变，禁止沿用原授权');
        return bound=path;
      };
      return {verify,async load(){
        const r=(await open()).table('teams').get(key);
        if (r===undefined) return;
        check(r && r.schema===1 && r.session===root.id && r.project===verify());
        const {checksum,...body}=r;
        check(checksum===hash(JSON.stringify(body)));
        return structuredClone(body);
      },async put(data){
        const table=(await open()).table('teams');
        const body=JSON.parse(JSON.stringify({...data,schema:1,session:root.id,project:verify()}));
        await table.put(key,{...body,checksum:hash(JSON.stringify(body))});
      }};
    },async close(){if(opening) await (await opening).close();},
  };
}

export function snapshot(s) {
  const rows=s.tasks().map(({id,subject,status,ready,kind,group,seat,module,stage})=>
    ({id,subject:summary(subject,100),status,ready,kind,group,seat,module,stage}));
  const owners=s.busy.map(({id,task,child,runId,name})=>({seat:id,task,child,runId,name}));
  const retired=['off','done'].includes(s.phase);
  return {phase:s.phase,teamId:s.teamId,round:s.round,run:s.run,rev:s.rev,version:s.version,
    settings:retired?null:s.settings,base:retired?null:s.base,changedTeam:s.changedTeam,
    // Preserve only explicit follow locks for the upcoming round. No AI
    // override, agreement or per-item evidence survives into the next one.
    following:['standby','align'].includes(s.phase)?[...s.following]:[],
    goal:summary(s.goal,2000),note:summary(s.note,6000),history:s.history,formationReason:summary(s.formationReason,500),
    snapshots:retired?[]:[...s.snapshots.values()].map(x=>({...x,text:summary(x.text)})),
    direct:[],owners:[...s.unresolved,...owners.filter(o=>!s.unresolved.some(u=>u.child===o.child))],
    points:retired?[]:[...s.points.values()],failures:retired?[]:[...s.recovery.failures.values()],
    waiting:retired?[]:[...s.retries.keys()],isolated:retired?[]:[...s.recovery.frozen.keys()],
    rows,stale:[...s.stale],grants:retired?[]:s.grants,transfers:s.transfers,
    hive:s.hive.dump(),plannerLog:s.plannerLog??s.planner.view(),outcome:s.outcome,afterRelease:s.afterRelease};
}

export function restore(s,r) {
  check(phases.has(r.phase) && typeof r.teamId==='string' && Number.isSafeInteger(r.rev) &&
    Number.isSafeInteger(r.round) && typeof r.run==='string' && Array.isArray(r.history) &&
    Array.isArray(r.rows) && Array.isArray(r.owners) && Array.isArray(r.direct) && Array.isArray(r.snapshots));
  const retired=r.phase==='off'||r.phase==='done';
  check(r.teamId.length>0 && r.rev>=0 && r.round>=0 && typeof r.changedTeam==='boolean' &&
    Array.isArray(r.stale) && Array.isArray(r.transfers) && Array.isArray(r.grants) &&
    [null,'standby','done','off'].includes(r.afterRelease) &&
    (retired ? !r.grants.length && !r.direct.length && !r.settings : r.grants.length>0));
  const settings=retired?null:normalize(r.settings),base=r.base?normalize(r.base):null;
  const following=r.following??[];
  check(Array.isArray(following) && following.every(id=>['standby','align'].includes(r.phase) && settings.members.some(m=>m.id===id && !m.route)));
  const history=r.history.map(h=>{check(h && typeof h.run==='string' && typeof h.note==='string');return h;});
  const direct=new Map(r.direct), snaps=new Map(r.snapshots.map(v=>[v.seat,v]));
  for(const [seat,m] of direct) check(seat===m.id && typeof m.child==='string' && typeof m.name==='string');
  for(const row of r.rows) check(typeof row.id==='string' && typeof row.status==='string');
  for(const owner of r.owners) check(typeof owner.child==='string' && owner.child && typeof owner.task==='string' &&
    settings?.members.some(m=>m.id===owner.seat) && r.rows.some(t=>t.id===owner.task));
  check(!inert.has(r.phase) || (!r.owners.length && !r.changedTeam));
  Object.assign(s,{settings,base,history,following:new Set(following),rev:r.rev+1,round:r.round,teamId:r.teamId,run:r.run,version:r.version,
    formationReason:r.formationReason,goal:r.goal,note:r.note,grants:r.grants,transfers:r.transfers,
    lastTasks:r.rows,phase:r.phase,changedTeam:r.changedTeam,unresolved:r.owners,afterRelease:r.afterRelease,
    outcome:r.outcome,direct,snapshots:snaps,stale:new Set(r.stale),ids:new Set(r.rows.map(row=>row.id))});
  s.restoreHive(r.hive);
  // A restored schedule is an audit snapshot, never a grant to resume.
  if(Array.isArray(r.plannerLog?.items)&&Array.isArray(r.plannerLog?.events))s.plannerLog=r.plannerLog;
  if (!inert.has(s.phase)) {
    for(const point of r.points??[])if(s.ids.has(point.task))s.points.set(point.task,{...point,text:summary(point.text,500)});
    for(const id of [...r.waiting??[],...r.isolated??[]])if(s.ids.has(id))s.stale.add(id);
    s.phase='recovery';
    for(const owner of r.owners) s.stale.add(owner.task);
    s.note='上轮未确认释放。请核对任务板、改动和外部命令；恢复只归档现场，不会重做。'+(r.note?'\n'+r.note:'');
    s.direct.clear();
  }
}

export function recordRound(s) {
  if (!s.run || s.history.some(h=>h.run===s.run)) return;
  const {rows,stale,transfers,plannerLog}=snapshot(s);
  const exempt=new Set(plannerLog.items.filter(item=>item.exempt===true).map(item=>item.task));
  const record={teamId:s.teamId,round:s.round,run:s.run,version:s.version,goal:summary(s.goal,2000),
    note:summary(s.note,6000),outcome:s.outcome??'interrupted',at:new Date().toISOString(),total:rows.filter(t=>!exempt.has(t.id)).length,
    completed:rows.filter(t=>t.status==='completed'&&!exempt.has(t.id)&&!stale.includes(t.id)).length,rows,stale,transfers,plannerLog,points:[...s.points.values()]};
  s.plannerLog=plannerLog;
  s.history=[record,...s.history];
}

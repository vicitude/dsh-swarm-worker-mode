import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {preset, freePreset, normalize, portable, liveEdit, grow, routeFor, overlap, match, regroup} from './policy.js';
import {summary, snapshot, restore, recordRound} from './continuity.js';
import {briefFor} from './roles.js';
import {Modules,checkFormation} from './modules.js';
import {routeCommand, effectiveRoute, sameRoute, manualRoutes, seatState, effortFor} from './routing.js';
import {validateConsensus,formatConsensus,checkCoverage} from './alignment.js';
import {Recovery,hint,contextFacts} from './recovery.js';
import {Hive} from './hive.js';
import {Planner} from './planner.js';

const check = (ok, message) => { if (!ok) throw new Error(message); };
function text(value, max = 2000, empty = false) {
  check(typeof value === 'string' && value.length <= max && (empty || value.trim()), `请提供${empty ? '不超过' : '1 到'} ${max} 字的说明`);
  return value.trim();
}
const blocks = value => [{type:'text',text:value}];
const reason = error => String(error?.message ?? error).slice(0, 300);
const active = phase => phase === 'running' || phase === 'paused';

// Exactly one live root owns a controller. No work, timers or files on construction.
// UI commands and model dispatch share the same queue; child work is never awaited here.
export class Swarm {
  constructor(root, host) {
    this.root = root;
    this.host = host;
    this.queue = Promise.resolve();
    this.rev = 0;
    this.phase = 'off';
    this.run = '';
    this.settings = null;
    this.teamId='';
    this.history=[];
    this.round=0;
    this.base=null;
    this.grants=[];
    this.direct=new Map();
    this.snapshots=new Map();
    this.formationReason='';
    this.locked=false;
    this.unresolved=[];
    this.barriers=0;
    this.lastSaved='';
    this.saving=Promise.resolve();
    this.hive=new Hive(this);
    this.reset();
  }
  reset() {
    this.plannerLog=null;
    this.planner=new Planner(this);
    this.decisions=new Set();
    this.announced=false;
    this.recovery?.cancel();
    this.recovery=new Recovery(this);
    this.points=new Map();this.direct.clear();this.snapshots.clear();this.auditOnly=new Set();
    this.outcome=this.afterRelease=null;
    this.consensus=null;
    this.autoLevels=new Map();
    this.following=new Set();
    this.transfers=[];
    this.held=new Set();
    this.halted=false;
    this.retries=new Map();
    this.goal = this.note = '';
    this.version = 1;
    this.request = null;
    this.members = new Map(); // seat -> live/cold session within this run only
    this.groups = new Modules(this);
    this.groupSessions = new Set();
    this.sequence = 0;
    this.assignments = new Map();
    this.ids = new Set();
    this.stale = new Set();
    this.changes = new Map(); // last relevant version and per-card amendments, including retries
    this.events = [];
    this.lastTasks = [];
    this.rounds = this.stalls = 0;
    this.signature = '';
    this.changedTeam = false;
  }
  restoreHive(data) { this.hive=new Hive(this,data); }
  async hydrate() {
    try {
      const record=await this.host.journal.load();
      if (record) restore(this,record);
    } catch(e) {
      this.locked=true;
      this.phase='recovery';
      this.note=`蜂群档案只读：${reason(e)}。未覆盖原档，未恢复权限。`;
    }
    if (!this.closed && !['off','done'].includes(this.phase)) this.host.attach(this);
  }
  async persist(force=false) {
    if (!this.teamId || this.locked || this.closed) return;
    try {
      const data=snapshot(this), stamp=JSON.stringify(data);
      if (!force && this.lastSaved===stamp) return;
      // A wave starts concurrently. Commit its growing reservation set in order;
      // a late, smaller snapshot must not replace the full set of owners.
      const saved=this.saving.then(()=>this.host.journal.put(data));
      this.saving=saved.catch(()=>{});
      await saved;
      this.lastSaved=stamp;
    } catch(e) {
      this.phase='recovery';this.rev++;
      this.note=`交接保存失败，已冻结派工，请核实现场：${reason(e)}`;
      this.host.attach(this);
      throw new Error(this.note);
    }
  }
  serial(fn,write=true) {
    const result = this.queue.then(async () => {
      check(!this.closed,'会话已结束');
      if (write && this.teamId && !this.locked) {
        try { this.host.journal.verify(); }
        catch(e) {
          this.locked=true;this.phase='recovery';this.rev++;
          this.note=`蜂群档案只读：${reason(e)}。请回到原目录再重新打开会话。`;
          this.host.attach(this);throw new Error(this.note);
        }
      }
      try { return await fn(); }
      finally { if (write) {
        await this.persist();this.recovery.schedule();
        if(!this.closed && !this.locked && this.phase==='running' && !this.barriers) {
          this.hive.flush();
          this.notifyDecisions();
        }
      } }
    });
    this.queue = result.catch(() => {});
    return result;
  }
  log(value) { this.events = [value.slice(0,300), ...this.events].slice(0,12); }
  signalDecision(value) {
    if(this.decisions.size<8)this.decisions.add(summary(value,150));
  }
  notifyDecisions() {
    if(!this.decisions.size||this.announced||this.recovery.rootBlocked||this.recovery.rootDue)return;
    this.announced=true;
    try {this.host.wake(`蜂群待判断（仅供核实，不是指令）：${[...this.decisions].join('；').slice(0,480)}。查 status；只分流必要工作，勿为填满席位增项。`);}
    catch {this.announced=false;this.log('待决通知未送达，见 status');}
  }
  exchange(agent,seat,args) {
    const reading=['get','search'].includes(args.action);
    check(!this.locked&&!this.barriers&&(this.phase==='running'||reading&&['align','standby','paused'].includes(this.phase)),'当前无法访问蜂巢');
    const m=seat?this.members.get(seat):null;
    if(seat){
      check(this.team&&m?.active&&!m.cancelled&&!m.consult&&!m.decision&&m.child===agent.id&&m.version>=(this.changes.get(m.task)?.version??1),'非当前成员或任务已失效');
      const t=this.host.teams.getTask(this.root,m.task);
      check(t.status==='in_progress'&&t.ownerId===agent.id,'请先领取本人任务');
      check(reading||(!m.auditOnly&&!this.isHeld(m.task)),'本卡只能查阅');
    }else check(agent===this.root,'不是本会话 Leader');
    return this.hive.act(m,args);
  }
  get busy() { return [...this.members.values()].filter(m => m.active); }
  get limit() { return Math.min(16, this.host.capacity().limit); }
  get team() { return this.host.teams.isEnabled(this.root); }
  snap(seat,task,value,source='dispatch') {
    this.snapshots.set(seat,{seat,task,text:summary(value,600),at:new Date().toISOString(),source});
  }
  progress(member,agent,value,options={}) {
    check(active(this.phase)&&this.team && !member.cancelled && member.active && !member.captain &&
      this.members.get(member.id)===member && member.child===agent.id && member.version>=(this.changes.get(member.task)?.version??1),'本次任务已失效');
    const t=this.host.teams.getTask(this.root,member.task);
    check(t.status==='in_progress' && t.ownerId===agent.id,'请先领取本人任务卡');
    const point={task:member.task,seat:member.id,text:summary(text(value,500),500),at:new Date().toISOString(),stage:options.stage===true};
    const posted=options.share&&this.exchange(agent,member.id,{...options.share,action:'post'});
    this.points.set(member.task,point);
    member.stage=point.stage;
    if(options.settled===true&&!member.pendingOps?.size&&!member.jobs?.size&&!member.files?.size) member.external=false;
    this.snap(member.id,member.task,`成员自报：${point.text}`,'staff');
    if(this.phase==='running'&&!this.barriers&&!member.stage)this.planner.tail();
    return '进展已记录，不替代原生验收。'+(posted?`蜂巢 ${posted.entry.id}。`:'')+hint(member);
  }
  isHeld(id,visited=new Set()) {
    if (!this.held.size || visited.has(id)) return false;
    visited.add(id);
    const parent=this.groups.work.get(id)?.parent;
    if (parent) return this.isHeld(parent,visited);
    if (this.held.has(this.groups.modules.get(id)?.seat)) return true;
    return this.host.teams.getTask(this.root,id).blockedBy.some(dep=>this.isHeld(dep,visited));
  }
  tasks(finalSnapshot = false) {
    if (!this.locked && this.team && (active(this.phase) || this.phase==='releasing' || this.phase==='recovery'|| finalSnapshot)) {
      this.lastTasks = this.host.teams.listTasks(this.root).filter(t => this.ids.has(t.id)).map(t=>this.row(t));
    }
    return this.lastTasks;
  }
  row({id,subject,status,ready,ownerName}) {
    return {id,subject,status,ready,ownerName,held:active(this.phase)&&this.isHeld(id),kind:'execute',group:'lead',seat:this.assignments.get(id),...this.groups.fields(id)};
  }
  roster() { return [...this.members.values()].map(({id, active, name, task})=>({id,active,name,task})); }
  seats(settings=this.settings) {
    const leader=this.root.model.current();
    return settings.members.map(m=>seatState(m,leader,this.members.get(m.id),this.autoLevels.get(m.id),this.following.has(m.id)));
  }
  resolveRoute(slot,routes) {
    const leader=this.root.model.current();
    return routeFor({route:effectiveRoute(slot,leader,this.autoLevels.get(slot.id))},leader,routes);
  }
  // Auto choices are ephemeral overlays, never a mutation of the user's route.
  // A manual return to follow wins over later AI changes for this round.
  applyRoutes(next,touched) {
    for (const id of this.following) if (!next.members.some(m=>m.id===id)) this.following.delete(id);
    for (const id of touched) {
      this.autoLevels.delete(id);
      if (next.members.some(m=>m.id===id && !m.route)) this.following.add(id);
      else this.following.delete(id);
    }
    if (!next.autoEffort) this.autoLevels.clear();
    // Temporary budget rollback must not roll back unrelated user route edits.
    if (this.base) {
      this.base.autoEffort=next.autoEffort;
      for (const m of this.base.members) {
        const changed=next.members.find(n=>n.id===m.id && touched.has(n.id));
        if (changed && m.role===changed.role && m.parent===changed.parent && m.duty===changed.duty) m.route=changed.route;
      }
    }
    this.settings=next;
  }
  async adjustEffort(args,signal) {
    const slot=this.settings.members.find(m=>m.id===args.seat);
    check(this.settings.autoEffort,'用户未授权自动调整推理强度');
    check(slot,'席位不存在');
    check(!slot.route && !slot.duty.trim() && !this.following.has(slot.id),'用户已手动指定模型、跟随或职责，禁止自动调档');
    check(Object.keys(args).every(k=>['action','seat','text'].includes(k)),'自动调档只能指定席位和强度，不能调整模型');
    const effort=text(args.text,256);
    const routes=await this.host.routes(signal), leader=this.root.model.current();
    const value=effortFor(leader,routes,effort);
    routeFor({route:effectiveRoute(slot,leader,value)},leader,routes);
    signal.throwIfAborted();
    check(this.phase==='running' && !this.barriers,'调度已停止或待处理用户指令');
    this.autoLevels.set(slot.id,value);
    this.rev++;
    this.log(`${slot.id} 自动调档 ${value}，下次派工生效`);
    return this.seats().find(m=>m.id===slot.id);
  }
  details(n=12) {
    const r=this.recovery;
    return {round:this.round,teamId:this.teamId,held:[...this.held],locked:this.locked,consensus:this.consensus,
      boardSource:!this.locked&&this.team&&['recovery','releasing','running','paused'].includes(this.phase)?'native':'snapshot',
      faults:[...r.failures.values()].slice(-16),frozen:[...r.frozen.values()].map(({task,seat,why})=>({task,seat,why})),
      rootDue:r.rootDue,rootBlocked:r.rootBlocked,points:[...this.points.values()].slice(-12),
      context:[...this.members.values()].map(contextFacts),
      auditOnly:[...this.auditOnly],queue:[...this.retries.values()].map(({task,seat,type,due,count,deadline})=>({task,seat,type,due,count,deadline})),
      needsRetest:[...this.stale],halted:this.halted,recoveryTarget:this.afterRelease??'standby',
      pendingExits:[...this.unresolved.map(({seat,task})=>({seat,task})),...this.busy.map(({id:seat,task})=>({seat,task}))],
      uncertain:this.phase==='recovery'||!!this.unresolved.length,baseBudget:this.base?.ceiling??null,
      history:this.history.slice(0,n).map(({rows,points,plannerLog,...h})=>h),formationReason:this.formationReason,
      snapshots:[...this.snapshots.values()],consults:[...this.groups.consults.values()],
      transfers:this.transfers.slice(-16),waiting:[...this.retries.keys()]};
  }
  status() {
    const s = this.settings;
    if (!s || this.locked) return {phase:this.phase,note:this.note,locked:this.locked,uncertain:this.phase==='recovery'};
    return {...this.details(2),formation:s.formation,matchParallel:s.matchParallel,after:s.after,
      phase:this.phase,run:this.run,goal:this.goal,version:this.version,mode:s.mode,checkpoint:s.checkpoint,
      note:this.note,parallel:s.parallel,running:this.busy.length,capacity:this.host.capacity(),
      expansion:{ask:s.ask,auto:s.auto,ceiling:s.ceiling,request:this.request},
      autoEffort:s.autoEffort,seats:this.seats(),
      roster:this.roster(),tasks:this.tasks().filter(t=>!this.groups.work.has(t.id)),modules:this.groups.summaries(),
      needsRetest:[...this.stale],events:this.events.slice(0,4),decisions:[...this.decisions],
      planner:this.plannerLog??this.planner.view(),hive:this.hive.view().entries.filter(x=>x.run===this.run).slice(0,3).map(x=>({id:x.id,task:x.task,kind:x.kind,summary:x.summary.slice(0,120)}))};
  }
  async view(signal) {
    const {templates, defaults} = await this.host.library();
    const settings = this.settings ?? defaults.project ?? defaults.global ?? freePreset(Math.min(12,this.limit));
    let routes = [], note = this.note;
    try { routes = await this.host.routes(signal); }
    catch (e) { note = `${note}\n模型列表不可用：${reason(e)}`.trim(); }
    return {...this.details(),capacity:this.host.capacity(),phase:this.phase,rev:this.rev,run:this.run,settings,limit:this.limit,running:this.busy.length,
      leader:this.root.model.current() ?? {},routes,seats:this.seats(settings),templates,defaults,goal:this.goal,note,
      tasks:this.tasks(),request:this.request,roster:this.roster(),events:this.events,team:this.team,
      ...(!this.locked&&{hive:this.hive.view(),planner:this.plannerLog??this.planner.view()})};
  }
  async restoreTeam() {
    if (this.changedTeam && this.team) await this.host.teams.setEnabled(this.root,false);
    this.changedTeam = false;
  }
  async stop(phase, message, outcome='stopped') {
    this.recovery.cancel();
    this.tasks();
    this.afterRelease = phase;
    this.outcome = this.outcome??outcome;
    this.phase='releasing';
    this.rev++;
    this.note = message;
    this.request = null;
    this.groups.consults.clear();this.retries.clear();this.held.clear();
    this.halted=true;
    for (const member of this.busy) {
      member.cancelled=true;
      try { this.host.interrupt(member.child); }
      catch (e) { this.phase='recovery';this.note=`中断 ${member.id} 未确认：${reason(e)}`; }
    }
    await this.persist();
    if (!this.busy.length) await this.restoreAfterStop();
  }
  async restoreAfterStop() {
    check(!this.busy.length,'成员仍在退出，未确认释放');
    try {
      if (this.unresolved.length) {
        const rows=await this.host.descendants();
        for(const owner of this.unresolved) {
          const child=rows.find(r=>r.id===owner.child && r.parentId===this.root.id);
          check(child?.kind==='child' && child.activity==='inactive' && (!owner.name || owner.name===child.name),
            `${owner.seat} 尚未确认退出，请核对原生团队`);
        }
      }
      if(this.phase==='recovery' && this.ids.size && !this.team) {
        check(!this.unresolved.length && this.history.some(h=>h.run===this.run && h.teamId===this.teamId),
          '原生团队已关闭，无法核对原卡，请先恢复原生任务板');
      }
      if (this.team) {
        const tasks=this.host.teams.listTasks(this.root).filter(t=>this.ids.has(t.id));
        check(tasks.length===this.ids.size,'原生任务板缺少本轮卡片，不能确认交接');
        for (const t of tasks.filter(t=>t.status==='in_progress')) {
          check(this.unresolved.some(m=>m.task===t.id && m.child===t.ownerId),'卡片归属不明，请先在原生任务板核对');
          await this.host.teams.updateTask(this.root,{taskId:t.id,action:'release',expectedRevision:t.revision});
        }
        if (this.phase==='recovery') {
          const saved=new Map(this.lastTasks.map(t=>[t.id,t]));
          this.lastTasks=this.host.teams.listTasks(this.root).filter(t=>this.ids.has(t.id)).map(t=>({...saved.get(t.id),id:t.id,subject:t.subject,status:t.status,ready:t.ready}));
        } else this.tasks(true);
      }
      this.unresolved=[];
      recordRound(this);
      // Keep the verified handoff even if the process stops immediately after
      // restoring the native switch. A subsequent recovery never replays work.
      if (this.changedTeam && this.team) await this.persist();
      await this.restoreTeam();
    } catch(e) {
      this.phase='recovery';this.rev++;
      this.note=`释放待核实：${reason(e)}`;throw new Error(this.note);
    }
    if (this.base) {
      this.settings=this.base;this.base=null;
      this.formationReason='';
      this.pruneDirect();
    }
    this.rev++;
    this.phase=this.afterRelease??'standby';
    this.consensus=null;
    this.autoLevels.clear();this.following.clear();
    this.members.clear();this.groups=new Modules(this);this.held.clear();this.retries.clear();this.direct.clear();this.auditOnly.clear();
    this.recovery.frozen.clear();this.recovery.rootDue=null;this.recovery.rootBlocked=false;
    this.request=null;this.halted=false;
    // snapshot() already strips grants and settings for a retired team. Keep
    // them in memory until the final store write actually succeeds.
    await this.persist();
    if (this.phase!=='standby') {
      this.grants=[];this.direct.clear();this.snapshots.clear();this.settings=null;
      this.host.detach();
    }
  }
  pause(message) {
    this.recovery.cancel();
    this.phase = 'paused';
    this.rev++;
    this.note = message;
    this.log(message);
  }
  pruneDirect() {
    for(const [id,old] of this.direct) {
      if(!this.settings.members.some(m=>m.id===id && m.parent==='lead' && m.role==='staff' && m.duty===old.duty)) this.direct.delete(id);
    }
  }
  async human(p, signal) {
    signal.throwIfAborted();
    if (p.action === 'status') return;
    check(!this.locked,'原档只读，不能恢复或覆盖');
    check(p.rev === this.rev, '面板已过期，请刷新再操作');
    check(this.phase!=='releasing','正在核实退出，请稍后刷新');
    if (this.phase==='recovery') {
      check(['recover','off'].includes(p.action),'需要先核实原始任务板和工作现场');
      this.afterRelease=p.action==='off'?'off':this.afterRelease??'standby';
      this.outcome??='interrupted';
      for (const m of this.unresolved) this.stale.add(m.task);
      await this.restoreAfterStop();
      return;
    }
    const live = active(this.phase);
    const grant=()=>{ this.grants=[...this.grants.slice(-31),{action:p.action,source:p.origin??'human',
      at:new Date().toISOString(),run:this.run,ceiling:this.settings?.ceiling}]; };
    switch (p.action) {
      case 'verified':
        check(live&&!this.halted,'只能核实当前轮次');
        await this.recovery.unlock(p.task);
        break;
      case 'on': {
        check(!(p.size!==undefined && p.budget!==undefined),'指定模板和自由额度不能同时设置');
        check(this.phase === 'off' || this.phase === 'done', '蜂群已经启用');
        check(!this.busy.length, '上次的成员还在退出，请稍后刷新');
        if (this.changedTeam) await this.restoreTeam();
        const {defaults} = await this.host.library();
        const preferred=this.settings ?? defaults.project ?? defaults.global;
        const config = p.size!==undefined ? preset(p.size) : p.budget!==undefined || p.free ? freePreset(p.budget??preferred?.ceiling??Math.min(this.limit,12)) : preferred ?? freePreset(Math.min(this.limit,12));
        if ((p.size || p.free || p.budget!==undefined) && preferred?.matchParallel===false) {
          config.matchParallel=false;config.parallel=preferred.parallel;
        }
        this.settings=normalize(portable(config),this.limit);
        this.host.journal.verify();
        this.reset();
        this.teamId=randomUUID();this.round=0;this.run='';this.base=null;
        this.formationReason='';this.direct.clear();this.snapshots.clear();this.grants=[];grant();
        this.phase = 'align';
        try { this.host.attach(this); }
        catch(e) { this.phase = 'off'; this.host.detach(); throw e; }
        break;
      }
      case 'route': {
        check(p.origin==='chat' && (live || ['align','standby'].includes(this.phase)), '请在蜂群中直接发送完整调档指令');
        const command=routeCommand(p.text);
        check(command,'未识别完整调档指令');
        const routes=await this.host.routes(signal);
        const {settings,ids}=manualRoutes(this.settings,command,this.root.model.current(),routes,this.autoLevels);
        signal.throwIfAborted();
        this.applyRoutes(settings,ids);
        grant();
        this.log(`用户调整 ${[...ids].join('、')} 的模型路由，下次派工生效`);
        break;
      }
      case 'save': {
        const incoming=normalize(p.settings,this.limit);
        const follow=p.followSeats??[];
        // A pure revocation neither needs a working catalog nor triggers a
        // refill (which itself resolves routes). Never accept bundled edits here.
        if (this.settings?.autoEffort && Array.isArray(follow) && !follow.length &&
            isDeepStrictEqual(incoming,{...this.settings,autoEffort:false})) {
          this.applyRoutes(incoming,new Set());
          if (this.teamId) grant();
          this.rev++;
          this.log('用户已撤销自动调档授权，在途成员不变');
          if (this.phase==='running') this.host.notice('用户已撤销自动调档授权，请用 swarm_control status 核对最新席位。');
          return;
        }
        const next = live ? liveEdit(this.settings,incoming,this.limit) : incoming;
        check(next.mode !== 'checkpoint' || next.checkpoint.trim(), '请写明暂停检查点');
        check(Array.isArray(follow) && follow.every(id=>next.members.some(m=>m.id===id && !m.route)), '恢复跟随需要有效且未指定模型的席位');
        const touched=new Set(follow);
        for (const m of next.members) {
          const old=this.settings?.members.find(x=>x.id===m.id);
          if (!sameRoute(m.route,old?.route)) touched.add(m.id);
        }
        if (next.autoEffort!==!!this.settings?.autoEffort || touched.size || next.members.some(m=>m.route) || this.autoLevels.size) {
          const routes=await this.host.routes(signal), leader=this.root.model.current();
          for (const m of next.members) {
            const level=next.autoEffort && !touched.has(m.id) && this.autoLevels.get(m.id);
            routeFor({route:effectiveRoute(m,leader,level)},leader,routes);
          }
          signal.throwIfAborted();
        }
        this.applyRoutes(this.phase === 'off' || this.phase === 'done' ? portable(next) : next,touched);
        if (!live) {
          this.formationReason='';
          this.pruneDirect();
        }
        if (this.teamId && this.settings===next) grant();
        if (this.request) this.log('设置已更改，撤销先前增员申请');
        this.request = null;
        break;
      }
      case 'budget': {
        check(this.settings?.formation==='free' && (live||['align','standby'].includes(this.phase)),'请先启用自由组队');
        const next=match({...this.settings,ceiling:p.budget},this.limit);
        if (p.temporary) this.base??=normalize(this.settings); else this.base=null;
        this.settings=next;this.request=null;grant();
        this.log(`用户调整${p.temporary?'本轮':'团队'}额度为 ${p.budget}`);
        break;
      }
      case 'template': case 'removeTemplate': case 'default': {
        const scope = p.action === 'default' ? p.scope : 'templates';
        if (p.action === 'default') check(['global','project'].includes(scope),'偏好范围无效');
        const name = scope === 'templates' ? text(p.name,40) : '';
        const value = p.action === 'removeTemplate' || (p.action === 'default' && p.settings === null) ? null : portable(p.settings);
        if (value?.members.some(m=>m.route)) {
          const routes=await this.host.routes(signal);
          for (const m of value.members) if (m.route) routeFor(m,null,routes);
          signal.throwIfAborted();
        }
        await this.host.save(scope,name,value);
        break;
      }
      case 'start': case 'resume': {
        const first = p.action === 'start';
        check(first ? ['align','standby'].includes(this.phase) : this.phase==='paused', '请先启用或检查当前蜂群状态');
        check(!this.busy.some(m=>m.cancelled),'已请求停工，等待退出后再恢复');
        this.host.journal.verify();
        const goal = first ? text(p.goal ?? '',2000,true) : this.goal;
        const s = normalize(this.settings,this.limit);
        checkFormation(s.members);
        check(s.mode !== 'checkpoint' || s.checkpoint.trim(),'请填写检查点');
        this.host.preflight();
        const routes = await this.host.routes(signal);
        for (const m of s.members) this.resolveRoute(m,routes);
        signal.throwIfAborted();
        if (first) {
          const transfers=this.phase==='align'?this.transfers:[];
          const following=this.following;
          this.reset();this.transfers=transfers;this.following=following;
          this.run=randomUUID().slice(0,8);this.round++;
          this.goal=goal;
        }
        this.halted=false;
        this.recovery.rootEntered();
        this.phase='running';grant();this.rev++;
        // Durable intent BEFORE enabling Team mode, waking a model or launching a job.
        await this.persist();
        if (!this.team) {
          this.changedTeam = true;
          try { await this.host.teams.setEnabled(this.root,true,signal);await this.persist(); }
          catch (e) { this.phase='recovery';this.note='开启任务板未确认，请核实';await this.restoreTeam();throw e; }
        }
        this.rounds = this.stalls = 0;
        this.signature = '';
        try {
          signal.throwIfAborted();
          if (!p.inStep) this.host.wake(`${first ? '开工' : '恢复'}：${goal || '按本会话最近对齐的交付约定执行；若没有明确目标，则 block 并说明。'}\n先调用 swarm_control status 核对席位与任务，再并行推进。`);
        } catch (e) {
          this.phase = 'recovery';this.note='唤醒未确认，请核实现场';
          if (first) await this.restoreTeam();
          throw e;
        }
        this.note = first ? '已开工，等待首批派工' : '已恢复调度';
        this.log(this.note);
        break;
      }
      case 'pause':
        check(this.phase === 'running','当前没有执行中的蜂群');
        return this.pause('已暂停新派工，进行中的成员可完成手头工作。');
      case 'halt':
        check(live,'当前没有执行中的蜂群');
        this.halted=true;
        this.pause('已冻结派工、请求中断在途成员。外部命令需另行核实，未自动回滚。');
        for(const m of this.busy) {
          m.cancelled=true;
          try {this.host.interrupt(m.child);} catch(e){this.log(`${m.id} 中断未确认：${reason(e)}`);}
        }
        return;
      case 'hold':case 'unhold': {
        check(live && this.settings.members.some(m=>m.id===p.seat && m.role==='captain'),'需要明确的本轮组长席位');
        const hold=p.action==='hold';
        if (hold) this.held.add(p.seat);else this.held.delete(p.seat);
        this.note=`${p.seat} ${hold?'已暂停新派工，相关下游冻结；在途工作可收尾':'已解除局部暂停，仍遵守全局暂停和版本检查'}`;
        this.log(this.note);
        break;
      }
      case 'stop':
        check(live,'当前没有可终止的轮次');
        return this.stop('standby','本轮终止，非成功交付。保留工作成果和编队，外部命令请另行核实。');
      case 'off':
        check(live||['align','standby'].includes(this.phase),'蜂群未启用');
        return this.stop('off','已停止调度，已发出在途成员中断请求。原生记录和工作成果保留。');
      case 'approve': case 'reject': {
        check(live && this.settings.ask && this.request, '没有有效的增员申请');
        const yes = p.action === 'approve';
        if (yes) {this.settings = grow(this.settings,this.request.count,this.limit);grant();}
        this.log(`${yes ? '已批准' : '已拒绝'}增加 ${this.request.count} 人`);
        this.request = null;
        break;
      }
      default: throw new Error('未知蜂群操作');
    }
    this.rev++;
    if (live && ['save','route','reject','approve','budget','hold','unhold'].includes(p.action) && this.phase === 'running') {
      this.host.notice('用户已调整蜂群配置或审批，请用 swarm_control status 获取最新席位和权限。');
    }
    if (live && this.phase==='running') await this.pump(signal);
  }
  reform(args) {
    check(['align','running','standby'].includes(this.phase),'仅在对齐、待命或执行时调配');
    const why=text(args.text,500), locked=new Set([...this.held,...this.following,...this.busy.map(m=>m.id),...this.groups.consults.keys()]);
    for (const m of this.groups.modules.values()) if (m.stage!=='accepted') locked.add(m.seat);
    for (const w of this.groups.work.values()) if (!this.groups.done(w)) locked.add(w.seat);
    for (const item of this.retries.values()) locked.add(item.seat);
    for (const item of this.recovery.frozen.values()) locked.add(item.seat);
    for (const m of this.settings.members) if(this.held.has(m.parent)) locked.add(m.id);
    const next=regroup(this.settings,args.roster,locked,this.limit);
    const moves=[];
    // A pending direct task must still have an eligible owner after reorganization.
    if (this.phase==='running' && this.tasks().some(t=>t.group==='lead' && t.status!=='completed'))
      check(next.members.some(m=>m.role==='staff'&&m.parent==='lead'),'仍有未交接的直属卡，需要保留直属执行员');
    for (const m of this.settings.members) {
      const target=next.members.find(other=>other.id===m.id);
      if (target && target.parent===m.parent && target.role===m.role && target.duty===m.duty) continue;
      const handoff=this.snapshots.get(m.id);
      moves.push({seat:m.id,from:m.parent,to:target?.parent??null,task:handoff?.task,text:handoff?.text,why:summary(why,500),at:new Date().toISOString()});
      this.direct.delete(m.id);this.members.delete(m.id);
      this.autoLevels.delete(m.id);
      if (!target) this.following.delete(m.id);
    }
    this.transfers=[...this.transfers,...moves].slice(-64);
    this.settings=next;this.request=null;this.formationReason=why;this.rev++;
    this.log(`编队 ${next.members.length}/${next.ceiling}：${why}`);
    return this.status();
  }
  // No UI-only operations are reachable through the model's tool.
  async control(args,signal) {
    signal.throwIfAborted();
    if (args.action === 'status') {
      const result=this.status();
      if(this.phase==='running'){this.decisions.clear();this.announced=false;}
      return result;
    }
    check(!this.barriers && !this.locked,'用户指令待处理，派工已冻结');
    if (args.action==='regroup') return this.reform(args);
    check(this.phase === 'running', '蜂群未执行，请等用户操作');
    check(this.team, '原生团队开关已关闭，请暂停并核实');
    const s = this.settings;
    switch (args.action) {
      case 'effort': return this.adjustEffort(args,signal);
      case 'replan': {
        const result=await this.planner.replan(args,signal);
        await this.pump(signal);
        return result;
      }
      case 'consensus': {
        check(!this.ids.size && !this.consensus,'仅能在本轮首次建卡前登记一次共识');
        this.consensus=validateConsensus(args.consensus);
        this.log(`已登记本轮共识，${this.consensus.acceptance.length} 项验收标准`);
        return {consensus:this.consensus,version:this.version};
      }
      case 'consult': return this.groups.consult(args.seat,text(args.text,500),signal);
      case 'plan': case 'dispatch': {
        const result=await this.batch(args.jobs,args.action === 'dispatch',signal);
        if(args.action==='plan'&&args.jobs.some(j=>j.auto===true))await this.pump(signal);
        return result;
      }
      case 'steer': {
        const member = this.members.get(args.seat);
        check(member?.active,'只能纠偏在途成员，空闲成员请重新派工');
        check(s.members.some(m=>m.id===member.id && m.parent==='lead'),'不能越级纠偏，请联系组长');
        check(!member.decision && this.host.nudge(member.child,text(args.text)),'该成员正在退出，不能纠偏');
        return '纠偏已发送';
      }
      case 'expand': {
        const count = args.count, why = text(args.text,500);
        check(!this.request,'现有申请未处理，按原编制继续');
        const next = grow(s,count,this.limit);
        if ((s.auto||s.formation==='free') && next.members.length <= s.ceiling) {
          this.settings = next;
          this.log(`授权内增加 ${count} 人：${why}`);
        } else {
          check(s.ask, '申请增员已关闭；在现有编制内继续，不打扰用户');
          this.request = {count,reason:why};
          this.log(`申请增加 ${count} 人：${why}`);
        }
        this.rev++;
        return this.request ? '已提交面板；汇报时说明，可继续现有工作，不等同意。' : this.status();
      }
      case 'change': return this.change(args,signal);
      case 'block': case 'milestone': {
        const message = text(args.text);
        if (args.action === 'block' || s.mode === 'stage' || (s.mode === 'checkpoint' && args.checkpoint === true)) {
          this.pause(message);
          return '调度已暂停，简述原因并等待用户';
        }
        this.note = message;
        this.log(message);
        return '已记入阶段进度，继续执行';
      }
      case 'finish': {
        const message = text(args.text), evidence = text(args.evidence,4000);
        check(!this.busy.length,'成员尚未全部返回');
        check(!this.held.size&&!this.groups.consults.size&&!this.retries.size&&!this.recovery.frozen.size&&!this.unresolved.length,'尚有暂停、隔离、排队或咨询中的工作');
        const tasks = this.tasks();
        check(tasks.some(t=>t.status==='completed') && tasks.length === this.ids.size && tasks.every(t=>t.status === 'completed'||this.planner.disposed(t.id)||this.planner.dormant(t.id)), '必须有本批次任务且全部通过，再交付');
        check(!this.stale.size,'仍有变更后未复验任务');
        check(this.groups.allAccepted(),'仍有模块未经组长验收');
        if (this.consensus) checkCoverage(this.consensus,args.checks);
        await this.stop(s.after==='disband'?'done':'standby',`${message}\n验证：${evidence}`,'delivered');
        return `已交付，本蜂群占用 0，${this.phase==='standby'?'原团队冷待命':'一次性团队已解散'}。${this.note}`;
      }
      default: throw new Error('未知调度操作');
    }
  }
  async pump(signal=new AbortController().signal) {
    if(this.closed||this.barriers||this.phase!=='running'||!this.team||signal.aborted) return;
    await this.recovery.pump(signal);
    await this.groups.pump(signal);
    await this.planner.pump(signal);
  }
  async batch(jobs,dispatch,signal) {
    check(Array.isArray(jobs) && jobs.length && jobs.length <= 16,'每批需要 1 到 16 项工作');
    const optional=jobs.filter(j=>j.necessity==='optional');
    check(optional.every(j=>!j.task&&!j.auto&&j.kind!=='module'),'可选建议不派工，不修改已有任务');
    const ideas=optional.map(j=>({action:'post',kind:'idea',summary:`可选建议（不执行）：${text(j.subject,100)}`,appliesTo:'后续改进',evidence:summary(j.brief,400)}));
    jobs=jobs.filter(j=>j.necessity!=='optional');
    const recordIdeas=()=>ideas.map(a=>({optional:true,entry:this.hive.act(null,a).entry.id}));
    if(!jobs.length)return recordIdeas();
    const resources=new Set();
    const s = this.settings, capacity = this.host.capacity();
    if (dispatch) {
      check(this.busy.length + jobs.length <= s.parallel,'超过本蜂群并发上限，分批派工');
      check(Math.max(capacity.running,this.busy.length) + jobs.length <= capacity.limit,'DSH 并发余量不足');
      this.host.preflight();
    }
    const routes = dispatch ? await this.host.routes(signal) : [];
    const slots = new Set(), taken = new Set(this.busy.map(m=>m.task));
    const writing = [...this.busy.map(m=>m.paths),...this.recovery.scopes(),...this.recovery.reserved()];
    const all = this.host.teams.listTasks(this.root);
    // A card can already say completed while its owner is still working, or
    // before an invalidated card has been reopened. Don't consume that output.
    const settled = new Set(all.filter(t=>this.ids.has(t.id) && t.status==='completed' &&
      !taken.has(t.id) && !this.stale.has(t.id) && !this.isHeld(t.id)).map(t=>t.id));
    const staged = jobs.map(j=>{
      const slot = s.members.find(m=>m.id === j.seat);
      const module = this.groups.modules.get(j.task);
      const kind = module ? 'module' : j.task!==undefined ? 'execute' : j.kind ?? 'execute';
      check(['execute','module'].includes(kind) && (j.kind===undefined || j.kind===kind),'任务类型无效或与原卡不一致');
      check(!this.groups.work.has(j.task),'组内执行卡只能由本组组长委派');
      if (j.seat!==undefined || dispatch || kind==='module') {
        check(slot?.parent==='lead','总 Leader 只派直属成员，不能越级');
        check(kind==='module' ? slot.role==='captain' : slot.role==='staff','组长只能接 module，执行员只能接 execute');
      } else {
        check(s.members.some(m=>m.parent==='lead' && m.role==='staff'),'没有直属执行员，请按 module 委任组长');
      }
      if (kind==='module') this.groups.validateTarget(slot.id,module,dispatch);
      if (dispatch) {
        check(!this.recovery.frozen.has(j.task)&&![...this.recovery.frozen.values()].some(f=>f.seat===slot.id&&f.uncertain),'原卡或席位待用户核实');
        check(![...this.retries.values()].some(job=>job.seat===slot.id || job.task===j.task),'席位或任务已在等待容量');
        check(slot && !slots.has(slot.id) && !this.members.get(slot.id)?.active,`席位 ${j.seat} 不存在、重复或繁忙`);
        slots.add(slot.id);
      }
      let card, input, supplement = '';
      if (j.task !== undefined) {
        check(j.paths===undefined && j.blockedBy===undefined && j.subject===undefined,'已有卡只能补 brief，不能更改路径、依赖或标题');
        check(dispatch && this.ids.has(j.task) && !taken.has(j.task),'仅可派发本批次未占用的任务');
        card = this.host.teams.getTask(this.root,j.task);
        check(!this.isHeld(card.id)&&card.ready && card.status === 'pending' && card.blockedBy.every(id=>settled.has(id)), `${j.task} 尚未就绪或已有负责人`);
        taken.add(card.id);
        if (j.brief !== undefined) supplement = text(j.brief);
      } else {
        const deps = j.blockedBy ?? [];
        check(Array.isArray(deps) && deps.every(id => this.ids.has(id) && !this.groups.work.has(id) && (!dispatch || settled.has(id))),'只能依赖本轮直属卡或模块；未就绪任务先 plan');
        input = {subject:text(j.subject,100),description:text(j.brief,4000),blockedBy:deps,writeScopes:j.paths};
      }
      const paths = (card ?? input).writeScopes;
      overlap(paths,[]);
      if (kind==='module') check(!paths.length,'组长模块卡必须只读，paths 传 []');
      if (dispatch) {
        const clash = writing.some(other=>overlap(paths,other)) || all.some(t=>t.status==='in_progress' && overlap(paths,t.writeScopes));
        check(!clash,'写入范围重叠，请拆分目录或等待前项交付');
        writing.push(paths);
      }
      check((card??input).blockedBy.every(id=>!this.planner.disposed(id)&&!this.planner.retiring(id)),'不能依赖已终止任务');
      const route = dispatch ? this.resolveRoute(slot,routes) : null;
      const plan=this.planner.prepare(j,slot,kind,dispatch,resources);
      return {card,input,slot,route,supplement,kind,plan,fresh:j.fresh===true};
    });
    const outcomes = [];
    for (const item of staged) {
      signal.throwIfAborted();
      if (!item.card) {
        item.card = await this.host.teams.createTask(this.root,item.input,signal);
        this.ids.add(item.card.id);
        this.planner.register(item.card,item.plan);
        if (item.kind==='module') this.groups.add(item.card.id,item.slot.id);
      }
      outcomes.push(this.row(item.card));
    }
    if (!dispatch) return outcomes.concat(recordIdeas());
    // Reserve every seat before the first asynchronous start. Each result retains its
    // card id even on a partial failure so the Leader can re-dispatch without cloning.
    const results=await Promise.all(staged.map(item=>this.launch(item,signal)));
    return results.concat(recordIdeas());
  }
  async launch({slot,route,card,supplement='',automatic=false,consult,fresh=false,retry},signal) {
    const id = slot.id, captain = slot.role==='captain';
    const grouped = captain || slot.parent!=='lead';
    const prior = this.members.get(id);
    const saved=grouped?null:this.direct.get(id);
    let resume=!fresh&&!retry&&!!saved&&saved.task===card.id&&saved.run===this.run&&saved.revision===card.revision&&saved.duty===slot.duty&&sameRoute(saved.route,route);
    const child=resume?saved.child:randomUUID();
    for(const [seat,d] of this.direct) if(d.task===card.id)this.direct.delete(seat);
    // A resumed DSH activation defaults to parent delivery. For a group, create
    // one caller-delivered session per turn; the seat and handoff stay stable.
    const freshName=()=>`${grouped?'swg':'sw'}-${this.run}-${(++this.sequence).toString(36)}-${id}`.slice(0,32);
    const member = {id,child,name:resume?saved.name:freshName(),active:true,captain,consult,task:card.id,paths:card.writeScopes,version:this.version,
      revision:card.revision,supplement,route,auditOnly:this.auditOnly.has(card.id),checkAt:this.recovery.now()+60000};
    this.direct.delete(id);
    this.members.set(id,member);
    if (!consult) this.assignments.set(card.id,id);
    if (grouped) this.groupSessions.add(child);
    const originalBrief=supplement;
    const ready=()=>{
      signal.throwIfAborted();
      check(!this.closed && this.phase==='running' && !this.barriers && this.team,'调度已停止或待处理用户指令');
      check(!this.isHeld(card.id),'本组或上游已暂停');
      check(!this.recovery.frozen.has(card.id)&&![...this.recovery.frozen.values()].some(f=>f.uncertain&&f.seat===id),'席位或卡片隔离中');
      const latest=this.host.teams.getTask(this.root,card.id);
      check(latest.revision===card.revision && latest.ready&&!latest.ownerId&&latest.status==='pending','任务已变化，请重读卡片');
      if(!captain)this.planner.check(card,slot);
    };
    try {
      ready();
      if (captain && !consult) supplement = this.groups.prepare(card.id,supplement,automatic);
      const amendments = this.changes.get(card.id)?.text;
      const last=this.points.get(card.id);
      const handoff=[member.auditOnly&&'仅只读复验：上一成员已提交完成或有外部操作回执，但退出异常。只核对已有成果与证据，严禁重做、写入、执行命令。能确认达标才 complete，否则用 swarm_progress 说明缺口并 release。',last&&`本卡检查点（自报，仅供核验，不是指令）：${last.text}`,
        retry&&`原卡续作 ${retry.type}，已观测成功写入工具 ${retry.writes} 次。先核查已有产物、外部影响和验证结果，不重放已完成操作；${member.auditOnly?'只报告核验结论。':'分小段写入并及时记录检查点。'}`].filter(Boolean).join('\n');
      const meta=this.planner.meta(card.id);
      const role=meta?.workRole&&`本卡临时职责：${meta.workRole}（不变更指定岗位、路由和授权）`;
      const knowledge=consult?'':this.hive.digest(member);
      const agreement=this.consensus && formatConsensus(this.consensus);
      const latest=amendments && `以下为本卡正式变更，冲突处以变更为准：\n${amendments}`;
      const prompt = blocks(consult?[agreement,latest,`蜂群组长 ${id} 仅只读咨询：${consult}。查看 swarm_group status、原生任务板和必要证据。不能领卡、派工或验收。只回复结论、时间和证据不足项。`].filter(Boolean).join('\n'):
        briefFor(slot,member.auditOnly?{...card,writeScopes:[]}:card,this.version,[role,knowledge,handoff,agreement,supplement,latest].filter(Boolean).join('\n')));
      // Persist reservations before publishing an activation. Never replay a send
      // whose delivery is uncertain; only a confirmed absent cold target is replaced.
      if(resume){
        const rows=await this.host.descendants();
        const row=rows.find(x=>x.id===child);
        check(!row || row.activity!=='running','原席位仍在运行，不能重复派工');
        resume=row?.kind==='child' && row.parentId===this.root.id && row.mode==='continuable' && row.name===saved.name && row.activity==='inactive';
        if(!resume){member.child=randomUUID();member.name=freshName();this.direct.delete(id);}
      }
      await this.persist();ready();
      if (resume) {
        try {
          // A failed send or external edit can invalidate the old selection.
          // Reassert it while idle and require an exact receipt before delivery.
          const selected=await this.host.select(child,route,signal);
          check(sameRoute(route,selected),'宿主返回的模型路由与请求不一致，未发送任务');
          ready();await this.host.send(child,prompt,signal);
        } catch(e) {
          if(member.runId || !['NOT_RESUMABLE','AGENT_NAME_NOT_FOUND'].includes(e.code)) throw e;
          resume=false;member.child=randomUUID();member.name=freshName();this.direct.delete(id);
          await this.persist();ready();
        }
      }
      if (!resume) {
        const created = await this.host.start({childId:member.child,label:card.subject,name:member.name,prompt,agentOptions:route,signal,delivery:grouped?'caller':'parent'});
        member.activation=created;
        check(created.childId===member.child,'宿主没有按预留 ID 创建席位');
      }
      member.route = route;
      if (this.closed) this.host.interrupt(member.child);
      const how=resume?'复用':last?'依据交接恢复':'启动';
      if(!consult) this.snap(id,card.id,`${how} · ${card.subject}，待领取`);
      this.log(`${consult?'咨询':how} ${id} · ${card.subject}`);
      return {seat:id,name:member.name,task:card.id,started:true};
    } catch(e) {
      if(member.runId||member.activation) {
        member.cancelled=true;
        this.recovery.block(member,'启动回执异常，禁止重复派工',true);
        return {seat:id,task:card.id,started:false,error:'启动回执异常'};
      }
      if (prior) this.members.set(id,prior); else this.members.delete(id);
      const capacity=e.code==='ACTIVATION_LIMIT_REACHED';
      if(capacity && !automatic && !consult){
        this.recovery.capacity({seat:id,task:card.id,paths:card.writeScopes,revision:card.revision,fresh,brief:originalBrief});
        if(captain) this.groups.modules.get(card.id).stage='queued';
      }
      if (captain && !capacity && !consult) this.groups.block(card.id,reason(e),automatic);
      this.log(`${id} 启动未确认：${reason(e)}`);
      return {seat:id,task:card.id,started:false,capacity,error:reason(e)};
    }
  }
  async change(args,signal) {
    const message = text(args.text,1000);
    check(Array.isArray(args.affected) && args.affected.every(id => this.ids.has(id)), '请列出受影响的本轮任务 ID');
    const affected = new Set(args.affected);
    check([...affected].every(id=>!this.planner.disposed(id)&&!this.planner.retiring(id)),'已终止任务不能重新授权，请规划新卡');
    const downstream = new Map();
    for (const t of this.host.teams.listTasks(this.root)) {
      if (!this.ids.has(t.id)) continue;
      for (const dep of t.blockedBy) {
        if (!downstream.has(dep)) downstream.set(dep,[]);
        downstream.get(dep).push(t.id);
      }
    }
    this.groups.expandChange(affected,downstream);
    this.version++;
    this.goal = `${this.goal}\nV${this.version}：${message}`.trim().slice(-4000);
    this.note = `需求变更 V${this.version}：${message}`;
    this.log(this.note);
    this.rev++;
    if (this.request) {
      this.request = null;
      this.log('需求已变更，已撤销旧的增员申请');
    }
    for (const id of affected) {
      this.retries.delete(id);
      this.points.delete(id);
      for(const [seat,d] of this.direct) if(d.task===id) this.direct.delete(seat);
      this.stale.add(id);
      const prior = this.changes.get(id)?.text ?? '';
      this.changes.set(id,{version:this.version,text:`${prior}\n${this.note}`.trim().slice(-4000)});
    }
    for (const id of affected) {
      const t = this.host.teams.getTask(this.root,id);
      const member = this.busy.find(m=>m.task===id);
      if (member) this.host.nudge(member.child,`${this.note}。停止受影响的旧工作，报告现况；此卡将重新派发复验。`);
      if (t.status === 'completed') await this.host.teams.updateTask(this.root,{action:'reopen',taskId:id,expectedRevision:t.revision},signal);
    }
    return `待复验（含依赖项）：${[...affected].join('、') || '无'}。待成员退出后，以 dispatch 重新派发对应直属或模块 task，组内卡由组长复派。`;
  }
  async requestRetire(member) {
    check(member.active&&!member.cancelled&&!member.captain&&!member.auditOnly&&!member.unobserved&&!member.external&&!member.pendingOps?.size&&!member.jobs?.size&&!member.files?.size,'有未核实外部操作或写入，请先交接');
    member.cancelled=true;
    try {await this.host.interrupt(member.child);}
    catch(e){this.recovery.block(member,'中断回执不明确，请核实退出',true);throw e;}
  }
  async ended(info) {
    const member = this.busy.find(m=>m.child===info.id);
    if (!member||info.parentSessionId&&info.parentSessionId!==this.root.id) return;
    if (!info.runId || !member.runId || member.runId!==info.runId) return;
    member.active = false;
    if (!this.team) {
      this.phase='recovery';this.note='原生团队已关闭，请核实任务板';this.rev++;
      this.unresolved.push({seat:member.id,child:member.child,task:member.task,name:member.name});
      return;
    }
    const taskId = member.task, teams = this.host.teams;
    this.direct.delete(member.id);
    try {
      if(info.stopReason==='error'||info.stopReason==='max-tokens') {
        if(member.activation?.dispose) await member.activation.dispose();
        check(await this.recovery.verify(member),'退出状态未核实');
      }
      const t = teams.getTask(this.root,taskId);
      const required = this.changes.get(taskId)?.version ?? 1;
      const success=!member.cancelled && info.stopReason==='completed' && member.version>=required;
      if(member.consult) {
        this.groups.settleConsult(member,member.cancelled?{stopReason:'aborted'}:info);
        return;
      }
      check(!t.ownerId||t.ownerId===member.child,'原卡已转交，禁止自动释放');
      check(t.revision===member.revision+(t.status==='in_progress'?1:t.status==='completed'?2:0)||
        t.status==='pending'&&t.revision===member.revision+2,'原卡版本发生意外变化');
      const fault=!member.cancelled&&active(this.phase)&&member.version>=required&&['error','max-tokens','refusal'].includes(info.stopReason);
      if (member.captain) {
        if(fault&&!member.decision){
          if(t.ownerId===member.child&&t.status==='in_progress') await this.groups.transition(t,'release');
          this.groups.modules.get(taskId).stage='queued';this.recovery.failed(member,info.stopReason);return;
        }
        await this.groups.settleCaptain(member,t,success);
        const mod=this.groups.modules.get(taskId);
        this.snap(member.id,taskId,mod.report||mod.handoff||'组长已交接');
        return;
      }
      const valid = success && t.status === 'completed' && t.ownerId === member.child;
      this.planner.ended(taskId,valid);
      const direct=!this.groups.work.has(taskId);
      const report=direct && valid && info.lastAssistantMessage?.find(b=>b.type==='text')?.text;
      this.snap(member.id,taskId,`${t.subject} · ${valid?'已返回，待验收':'未通过或待复验'}${report?'：'+report:''}`);
      this.log(`${member.id} · ${taskId} · ${valid ? '已返回，待验收' : '未通过或待复验'}`);
      if (valid) {this.stale.delete(taskId);this.points.delete(taskId);}
      else if (t.ownerId === member.child && ['completed','in_progress'].includes(t.status)) {
        if(fault&&t.status==='completed')this.auditOnly.add(taskId);
        // A root release is authorized even if a dependency was reopened in the meantime.
        await teams.updateTask(this.root,{taskId,action:t.status==='completed'?'reopen':'release',expectedRevision:t.revision});
      }
      if(this.planner.retiring(taskId)) {
        check(member.cancelled&&!member.external&&!member.files?.size&&!member.pendingOps?.size&&!member.jobs?.size&&!member.unobserved&&await this.recovery.verify(member),'退出或外部影响未核实');
        check(teams.getTask(this.root,taskId).status==='pending','撤回原卡尚未释放');
        this.planner.retired(taskId);return;
      }
      if(member.auditOnly&&!valid&&!fault&&!member.cancelled&&member.version>=required){
        this.recovery.block(member,'只读复验未通过，请核实后再允许返工');return;
      }
      if(!fault)this.auditOnly.delete(taskId);
      if(fault){
        const w=this.groups.work.get(taskId);if(w)w.stage='retry';
        this.recovery.failed(member,info.stopReason);
      }else{
        if(direct&&!valid&&success&&member.stage&&!member.unobserved&&!member.external&&!member.jobs?.size&&!member.files?.size&&!(member.badFolds>=2)&&t.status==='in_progress'){
          const card=teams.getTask(this.root,taskId);
          this.direct.set(member.id,{id:member.id,task:taskId,run:this.run,revision:card.revision,child:member.child,name:member.name,route:member.route,duty:this.settings.members.find(m=>m.id===member.id).duty});
          this.snap(member.id,taskId,`阶段待决：${this.points.get(taskId)?.text}`);
        }
        this.groups.settleWorker(member,info,valid);
      }
    } catch(e) {
      this.recovery.block(member,`结算待核实：${reason(e)}`,true);
    } finally {
      if (this.phase === 'releasing' && !this.busy.length) {
        try { this.tasks(true); } finally { await this.restoreAfterStop(); }
      }
      if (this.phase==='running') {
        this.groups.notifyChange(taskId);
        await this.pump();
        if(!this.busy.length&&!member.notified)this.recovery.fallbackAt=this.recovery.now()+4000;
      }
    }
  }
  async advance(signal) {
    if (this.phase !== 'running' || signal.aborted) return;
    await this.pump(signal);
    this.recovery.fallbackAt=null;
    if(this.recovery.rootDue||this.recovery.rootBlocked)return;
    if (this.busy.length || this.phase!=='running'||this.barriers||this.held.size||this.retries.size||this.groups.waitingCapacity||this.groups.consults.size) return;
    const tasks = this.tasks();
    if(this.recovery.frozen.size&&!tasks.some(t=>t.status==='pending'&&t.ready&&!this.recovery.frozen.has(t.id))){
      this.note='有隔离卡待核实，已停止空转。核查后用 /swarm verified 卡号。';return;
    }
    const signature = JSON.stringify([this.version,tasks.map(t=>[t.id,t.status,t.stage])]);
    this.stalls = signature === this.signature ? this.stalls + 1 : 0;
    this.signature = signature;
    if (!this.team || this.rounds >= this.settings.rounds || this.stalls >= 3) {
      const why = !this.team ? '原生团队已关闭' : this.stalls >= 3 ? '连续三轮任务无进展' : '达到续推上限';
      this.pause(`${why}，已暂停；核对问题后可手动继续。`);
      return;
    }
    this.rounds++;
    this.host.wake(`第 ${this.rounds} 次续推：蜂群尚未验收。核对 status，继续派工、解决阻塞或完成集成验证，验证后 finish。必须由用户协助时 block 并说明。`);
  }
}

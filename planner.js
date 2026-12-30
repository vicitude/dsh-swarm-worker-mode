import {overlap} from './policy.js';
import {summary} from './continuity.js';

const requireThat = (ok, why) => { if (!ok) throw new Error(why); };
const key = value => value.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
const fields = ['necessity','auto','condition','mode','workRole','needs','offers','resources','reviewOf'];
const defaults = {necessity:'required',auto:false,condition:'',mode:'shared',workRole:'',needs:'',offers:'',resources:[],reviewOf:[]};
function text(value, name, max=500) {
  requireThat(typeof value==='string' && value.trim() && value.length<=max && !value.includes('\0'),`${name} 需要 1 到 ${max} 字符`);
  return value.trim();
}
function list(values,name,max=16) {
  requireThat(Array.isArray(values) && values.length<=max,`${name} 需要不超过 ${max} 项的数组`);
  return [...new Set(Array.from(values,v=>text(v,name,100)))];
}
function live(s) {
  return !s.closed && !s.locked && !s.barriers && !s.halted && s.phase==='running' && s.team;
}
function room(s) {
  const {limit,running}=s.host.capacity(), busy=s.busy.length;
  return Math.min(s.settings.parallel-busy,limit-Math.max(busy,running),16);
}

// Run-local permissions, not another board. Native pending, claim, complete,
// revision and release are always owned by Swarm/Agent Teams. view() is inert:
// it is also stored as a handoff, never deserialized as dispatch authority.
export class Planner {
  constructor(s) {
    this.s=s;
    this.records=new Map();
    this.events=[];
    this.converging=false;
    this.pumping=false;
    this.settlements=0;
    this.hinted=new Set();
    this.seen=new WeakMap();
  }
  note(message) {
    message=summary(message,300);
    this.events.unshift(message.slice(0,300));
    this.events.length=Math.min(this.events.length,16);
    this.s.log(message);
  }
  meta(id) {
    const m=this.records.get(id)?.meta??defaults;
    return {...m,resources:[...m.resources],reviewOf:[...m.reviewOf]};
  }
  card(id) { return this.s.host.teams.getTask(this.s.root,id); }
  board() { return this.s.host.teams.listTasks(this.s.root); }
  prepare(j,slot,kind,dispatch,wave=new Set()) {
    if(j.task!==undefined) {
      requireThat(fields.every(name=>j[name]===undefined),'已有任务不能改写调度元数据');
      const card=this.card(j.task), rec=this.records.get(j.task);
      if(dispatch) this.check(card,slot,wave);
      else if(rec && kind!=='module' && !rec.meta.auto) this.compatible(rec.meta,slot,false);
      return rec?.meta;
    }
    const group=!!slot && slot.parent!=='lead';
    const meta={...defaults};
    for(const name of ['workRole','needs','offers','condition']) {
      if(j[name]!==undefined) meta[name]=text(j[name],name,name==='workRole'?120:500);
    }
    for(const name of ['auto','necessity','mode']) if(j[name]!==undefined) meta[name]=j[name];
    requireThat(typeof meta.auto==='boolean' && (!meta.auto || !dispatch && kind==='execute'),'自动授权只用于规划执行卡');
    requireThat(['shared','explore','review'].includes(meta.mode),'未知协作模式');
    requireThat(!(this.converging && meta.mode==='explore'),'已进入收敛，不再新增探索');
    requireThat(['required','conditional'].includes(meta.necessity),'可选工作只记建议，不建卡');
    if(meta.necessity==='conditional') requireThat(meta.condition && !group && !dispatch && kind==='execute','条件卡仅限直属 plan，须提供 condition');
    else requireThat(!meta.condition,'非条件卡不能附加 condition');
    if(j.resources!==undefined) {
      const names=list(j.resources,'resources');
      requireThat(names.every(v=>!/[\r\n]/u.test(v)),'资源名必须单行');
      meta.resources=[...new Set(names.map(key))];
    }
    if(slot && !group && !dispatch) meta.seat=slot.id;
    if(group) meta.group=slot.parent;
    if(meta.mode==='review') {
      requireThat(kind==='execute' && Array.isArray(j.paths) && !j.paths.length,'独立复核必须是只读执行卡');
      meta.reviewOf=list(j.reviewOf===undefined?j.blockedBy:j.reviewOf,'reviewOf',128);
      requireThat(meta.reviewOf.length && meta.reviewOf.every(id=>j.blockedBy?.includes(id) && this.s.ids.has(id)),'独立复核对象必须是本轮非空依赖子集');
    } else requireThat(j.reviewOf===undefined,'仅独立复核指定 reviewOf');
    if(kind==='module') requireThat(!meta.resources.length && meta.mode==='shared','模块只做管理，资源与协作模式请设置在执行卡');
    if(slot && kind==='execute' && !(group && meta.auto)) this.compatible(meta,slot,meta.auto);
    if(dispatch) this.reserve(meta,undefined,wave);
    return meta;
  }
  register(card,meta) {
    const rec={meta,initial:card.revision,active:meta.necessity!=='conditional',authors:new Set()};
    this.records.set(card.id,rec);
    if(meta.auto && !meta.group) this.authorize(rec,card);
  }
  authorize(rec,card) {
    rec.permission={revision:card.revision,version:this.s.version};
    rec.held=false;
    rec.error='';
  }
  ended(id,valid) {
    const rec=this.records.get(id);
    if(!rec || this.s.groups.modules.has(id)) return;
    rec.permission=null;
    rec.verified=valid?this.card(id).revision:undefined;
    const seat=this.s.assignments.get(id);
    if(seat) rec.authors.add(seat);
    // Even a manually dispatched sibling that has not yet emitted progress
    // was already alive at this settlement. A replacement starts a new epoch.
    for(const member of this.s.busy) this.observe(member);
    this.settlements++;
  }
  authored(id,seat) {
    const s=this.s;
    if(this.records.get(id)?.authors.has(seat) || s.assignments.get(id)===seat) return true;
    // A module's contributors are its workers, not just its captain.
    return s.groups.modules.has(id) && [...s.groups.work.values()].some(w=>w.parent===id && this.authored(w.id,seat));
  }
  compatible(meta,slot,automatic) {
    requireThat(slot?.role==='staff','执行卡只派执行员');
    if(slot.duty.trim() && (automatic || meta.workRole)) {
      requireThat(key(slot.duty)===key(meta.workRole),'工作角色与指定职责冲突');
    }
    requireThat(!meta.reviewOf.some(id=>this.authored(id,slot.id)),'独立复核不能由原作者执行');
  }
  reserve(meta,id,wave) {
    if(!meta.resources.length) return;
    const s=this.s, used=new Set(wave);
    for(const m of [...s.busy,...s.retries.values(),...s.recovery.frozen.values()]) {
      if(m.task===id) continue;
      for(const name of this.records.get(m.task)?.meta.resources??[]) used.add(name);
    }
    requireThat(!meta.resources.some(r=>used.has(r)),'独占资源已占用，请等待交接');
    for(const name of meta.resources) wave.add(name);
  }
  check(card,slot,wave=new Set()) {
    const rec=this.records.get(card.id);
    if(!rec || this.s.groups.modules.has(card.id)) return;
    requireThat(rec.active && !rec.held && !rec.retiring && !rec.disposition,'任务未激活、已冻结或已处置');
    if(rec.launching) requireThat(this.current(rec,card),'预授权版本已失效');
    this.compatible(rec.meta,slot,!!rec.launching);
    if(rec.meta.mode==='review') {
      requireThat(!card.writeScopes.length && rec.meta.reviewOf.every(id=>card.blockedBy.includes(id)),'复核路径或依赖已改变');
    }
    this.reserve(rec.meta,card.id,wave);
  }
  available(card,slot) {
    try { this.check(card,slot); return true; } catch { return false; }
  }
  free(slot) {
    const s=this.s;
    return slot.role==='staff' && !s.members.get(slot.id)?.active && !s.held.has(slot.parent) &&
      ![...s.retries.values()].some(j=>j.seat===slot.id) &&
      ![...s.recovery.frozen.values()].some(f=>f.uncertain && f.seat===slot.id);
  }
  candidates(card,parent='lead') {
    const s=this.s, rec=this.records.get(card.id);
    if(!rec || (rec.meta.group??'lead')!==parent || s.recovery.frozen.has(card.id) || s.retries.has(card.id) || s.isHeld(card.id)) return [];
    const score=slot=>Number(!!slot.duty.trim())+2*Number(s.assignments.get(card.id)===slot.id);
    return s.settings.members.filter(slot=>slot.parent===parent && this.free(slot) &&
      (parent!=='lead'||!rec.meta.seat||slot.id===rec.meta.seat) &&
      (!slot.duty.trim() || key(slot.duty)===key(rec.meta.workRole)) && this.available(card,slot))
      .sort((a,b)=>score(b)-score(a));
  }
  current(rec,card) {
    return !!rec.permission && rec.permission.revision===card.revision && rec.permission.version===this.s.version;
  }
  unsafe(id,allowStale=false) {
    const s=this.s;
    return (!allowStale && s.stale.has(id)) || s.auditOnly.has(id) || s.retries.has(id) || s.recovery.frozen.has(id) ||
      s.unresolved.some(u=>u.task===id) || s.isHeld(id);
  }
  // No deleted/completed fakes. An exception is usable only while the native
  // card stays unowned and unchanged and no one depends on it.
  idleLeaf(id,revision,rows) {
    if(!this.s.ids.has(id) || this.unsafe(id) || this.s.busy.some(m=>m.task===id)) return false;
    const card=rows.find(t=>t.id===id);
    return card?.status==='pending' && !card.ownerId && card.revision===revision && !rows.some(t=>t.blockedBy.includes(id));
  }
  dormant(id,rows) {
    const rec=this.records.get(id);
    return !!rec && !rec.active && !rec.disposition && !rec.retiring && this.idleLeaf(id,rec.initial,rows??this.board());
  }
  verified(id,revision,rows) {
    const rec=this.records.get(id), card=rows.find(t=>t.id===id);
    return !!revision && rec?.verified===revision && card?.status==='completed' && card.revision===revision &&
      !this.unsafe(id) && !this.s.busy.some(m=>m.task===id);
  }
  disposed(id,rows) {
    const d=this.records.get(id)?.disposition;
    if(!d) return false;
    rows??=this.board();
    return this.idleLeaf(id,d.revision,rows) && (!d.replacement || this.verified(d.replacement,d.verified,rows));
  }
  retiring(id) { return !!this.records.get(id)?.retiring; }
  retired(id) {
    const rec=this.records.get(id), card=this.card(id);
    requireThat(rec?.retiring && this.idleLeaf(id,card.revision,this.board()),'尚未安全退出并释放原卡');
    rec.disposition={...rec.retiring,revision:card.revision};
    rec.retiring=null;
    this.note(`${id} 已确认退出，原卡未标完成`);
  }
  async replan(args,signal) {
    signal.throwIfAborted();
    const s=this.s, {op,task:id,replacement}=args;
    requireThat(live(s),'调度已停止');
    const why=summary(text(args.text,'重排理由',1000),500);
    if(op==='converge') {
      this.converging=true;
      this.note(`收敛：${why}`);
      return '停止提出新分流和探索；必要工作与验收仍须完成';
    }
    const rec=this.records.get(id);
    requireThat(rec && s.ids.has(id) && !s.groups.modules.has(id) && !s.groups.work.has(id),'只可重排本轮直属执行卡');
    const release=op==='activate'||op==='authorize' && rec.held;
    requireThat(!this.unsafe(id,release) && !rec.retiring && !this.disposed(id),'任务待复验、隔离、排队或已处置');
    const card=this.card(id), member=s.busy.find(m=>m.task===id);
    const pending=card.status==='pending' && !card.ownerId;
    requireThat(pending || member && card.status==='in_progress' && card.ownerId===member.child,'任务已交付或归属不符');
    if(op==='withdraw' || op==='replace') {
      const rows=this.board(), evidence=summary(text(args.evidence,'处置证据',2000),600);
      requireThat(!rows.some(t=>t.blockedBy.includes(id)),'仍有任务依赖此卡');
      const d={reason:why,evidence};
      if(op==='withdraw') {
        requireThat(args.unnecessary===true && rec.meta.mode!=='review' && !rec.disposition,'仅可撤回明确非必要的非复核工作');
      } else {
        const target=this.records.get(replacement);
        requireThat(replacement!==id && s.ids.has(replacement) && !s.groups.work.has(replacement) &&
          this.verified(replacement,target?.verified,rows),'替代卡必须是已有效返回的本轮直属执行卡');
        requireThat(rec.meta.reviewOf.every(dep=>target.meta.reviewOf.includes(dep)),'替代卡未覆盖原独立复核范围');
        Object.assign(d,{replacement,verified:target.verified});
      }
      if(member) {
        requireThat(card.revision===member.revision+(pending?0:1),'在途任务版本已变化');
        rec.retiring=d;
        try { await s.requestRetire(member); }
        // An unconfirmed interruption is a quarantine, not an exemption. The
        // existing recovery flow must still be able to verify and retest it.
        catch(e) { rec.retiring=null; rec.permission=null; throw e; }
      } else rec.disposition={...d,revision:card.revision};
      rec.permission=null;
    } else {
      requireThat(!member && !rec.disposition,'不可修改在途或处置中的任务');
      if(op==='activate') {
        requireThat(!rec.active && card.revision===rec.initial,'条件卡已变化或激活');
        rec.active=true;
      } else if(op==='authorize') {
        requireThat(rec.active,'请先激活条件卡');
        if(s.stale.has(id)) rec.held=false;
        else this.authorize(rec,card);
      } else if(op==='hold') {
        requireThat(rec.active,'未激活条件卡无需冻结');
        rec.held=true;
        rec.permission=null;
      } else throw new Error('未知重排操作');
    }
    this.note(`${id} ${op}${op==='replace'?` → ${replacement}`:''}：${why}`);
    return this.view().items.find(row=>row.task===id);
  }
  explain(card,rec,rows,online) {
    const s=this.s, id=card.id, d=rec.disposition;
    if(rec.retiring) return ['retiring','已请求退出，待确认安全释放'];
    if(d) return [d.replacement?'replaced':'withdrawn',d.reason];
    if(rec.held) return ['held','已冻结，需重新授权'];
    if(!rec.active) return ['conditional',rec.meta.condition];
    if(online && this.unsafe(id)) return ['blocked','暂停、排队、隔离或待复验'];
    if(s.busy.some(m=>m.task===id) || card.status==='in_progress') return ['running','成员正在处理'];
    if(card.status==='completed') return ['returned','已返回，按验收标准核对'];
    if(!online) return ['blocked','调度未启用'];
    if(rec.permission && !this.current(rec,card)) return ['expired','卡片或需求版本已变化，请重新核对授权'];
    if(!card.ready || card.ownerId || card.status!=='pending' || card.blockedBy.some(dep=>
      !s.ids.has(dep) || !rows.some(t=>t.id===dep && t.status==='completed') || this.unsafe(dep) || s.busy.some(m=>m.task===dep))) {
      return ['blocked','原卡或前置工作尚未就绪'];
    }
    if(s.groups.work.has(id) || s.groups.modules.has(id)) return ['manual','由所属模块调度'];
    if(!rec.permission) return ['manual',rec.error||'等待明确派工或授权'];
    if(!live(s)) return ['blocked','调度已暂停'];
    const paths=[...s.busy.map(m=>m.paths),...s.recovery.scopes(),...s.recovery.reserved(),
      ...rows.filter(t=>t.status==='in_progress').map(t=>t.writeScopes)];
    if(paths.some(used=>overlap(card.writeScopes,used))) return ['blocked','写入范围被占用'];
    if(!this.candidates(card).length) return ['blocked','无匹配的空闲执行员或资源被占用'];
    if(room(s)<1) return ['blocked','等待并发余量'];
    return ['ready','已授权，等待调度'];
  }
  view() {
    const s=this.s, items=[], online=!!s.settings && !s.closed && !s.locked && !!s.team;
    const rows=online?this.board():s.lastTasks??[];
    for(const [task,rec] of this.records) {
      const card=rows.find(t=>t.id===task);
      const [state,reason]=card?this.explain(card,rec,rows,online):['blocked','等待核实原卡'];
      const d=rec.disposition??rec.retiring;
      const exempt=online && (this.dormant(task,rows)||this.disposed(task,rows));
      const meta=this.meta(task);
      for(const k of ['needs','offers','condition','workRole']) meta[k]=summary(meta[k],500);
      meta.resources=meta.resources.map(r=>summary(r,100));
      items.push({task,...meta,state,reason:summary(reason,500),exempt,
        auto:!!rec.permission && online && !s.halted && !!card && this.current(rec,card),
        ...(d&&{evidence:d.evidence,replacement:d.replacement})});
    }
    return {converging:this.converging,events:[...this.events],items};
  }
  observe(m) {
    if(!this.seen.has(m)) this.seen.set(m,{since:this.s.recovery.now(),epoch:this.settlements});
    return this.seen.get(m);
  }
  // One suggestion per long-running card, never an activation for an idle
  // worker. Called on progress/settlement; no polling, synthetic jobs or timers.
  tail() {
    const s=this.s;
    if(!live(s) || this.converging || !s.busy.length) return;
    for(const m of s.busy) this.observe(m);
    if(room(s)<2) return;
    const idle=s.settings.members.filter(slot=>this.free(slot));
    if(idle.length<Math.max(2,s.busy.length)) return;
    const now=s.recovery.now(), notified=[];
    for(const m of s.busy) {
      if(m.captain || m.cancelled || m.stage || m.auditOnly || m.consult || this.hinted.has(m.task) ||
        this.unsafe(m.task) || this.meta(m.task).mode==='review') continue;
      const {epoch,since}=this.observe(m);
      // A burst of short completions isn't a long tail. Injecting into a
      // finishing DSH turn can otherwise create an extra model request.
      const elapsed=now-since;
      if(!s.points.has(m.task) && elapsed<(epoch===this.settlements?60000:30000)) continue;
      if(this.board().find(t=>t.id===m.task)?.status==='completed') continue;
      const parent=s.settings.members.find(slot=>slot.id===m.id)?.parent;
      if(!parent || !idle.some(slot=>slot.parent===parent)) continue;
      this.hinted.add(m.task);
      try {
        const sent=s.host.inbox(m.child,'尚有空闲席位。如当前任务确有必要且可独立切分的部分，用 swarm_hive post，kind=split，summary 写子项、写入边界、证据与所需协助。不要重复派工或为了填满名额制造工作；不可分则照常完成。');
        // Only a real split proposal crosses a captain's reporting boundary.
        if(sent!==false && parent==='lead') notified.push(m.task);
      } catch { this.note(`${m.task} 分流提示未送达，不重发`); }
    }
    if(notified.length) {
      const message=`长尾 ${notified.join('、')}；尚有 ${idle.filter(slot=>slot.parent==='lead').length} 个直属空闲执行席。仅分流必要且相互独立的工作，否则继续收敛。`;
      this.note(message);
      s.signalDecision(message);
    }
  }
  wave(rows,limit) {
    const choices=[], seats=new Map(), paths=[], resources=new Set();
    for(const card of rows) {
      const rec=this.records.get(card.id);
      if(!rec?.permission || !this.s.ids.has(card.id) || this.explain(card,rec,rows,true)[0]!=='ready') continue;
      choices.push({card,rec,slots:this.candidates(card)});
    }
    // Fit constrained cards first. Move an earlier assignment only when that
    // frees a seat for another necessary task; keep all reservations local.
    function fit(entry,seen) {
      for(const slot of entry.slots) {
        if(seen.has(slot.id)) continue;
        seen.add(slot.id);
        if(!seats.has(slot.id) || fit(seats.get(slot.id),seen)) {
          seats.set(slot.id,entry);
          return true;
        }
      }
      return false;
    }
    for(const entry of choices.sort((a,b)=>a.slots.length-b.slots.length)) {
      if(seats.size>=limit) break;
      const {card,rec}=entry;
      if(rec.meta.resources.some(r=>resources.has(r)) || paths.some(p=>overlap(p,card.writeScopes))) continue;
      if(!fit(entry,new Set())) continue;
      paths.push(card.writeScopes);
      for(const r of rec.meta.resources) resources.add(r);
    }
    return [...seats].map(([seat,{card}])=>({seat,task:card.id}));
  }
  async pump(signal) {
    const s=this.s;
    if(this.pumping || !live(s) || signal.aborted) return;
    this.pumping=true;
    try {
      const limit=room(s);
      const jobs=limit>0 && [...this.records.values()].some(rec=>rec.permission)?this.wave(this.board(),limit):[];
      if(jobs.length) {
        for(const j of jobs) this.records.get(j.task).launching=true;
        try {
          const outcomes=await s.batch(jobs,true,signal);
          for(const {task,seat} of jobs) {
            const result=outcomes.find(out=>out.task===task);
            if(result?.started) this.note(`自动派工 ${task} → ${seat}`);
            else if(!s.retries.has(task)) {
              this.records.get(task).error='未确认启动，待核实再派';
              s.signalDecision(`${task} 启动未确认，未自动重派`);
            }
          }
        } catch(e) {
          if(signal.aborted || !live(s)) throw e;
          this.note(`自动派工未确认：${String(e?.message??e)}`);
          s.signalDecision(`核实 ${jobs.map(j=>j.task).join('、')} 原卡与启动回执，未自动重派`);
        } finally {
          // Even an ambiguous start spends the permission. Only the existing
          // Recovery queue may retry according to its own bounded contract.
          for(const {task} of jobs) {
            const rec=this.records.get(task);
            rec.launching=false;
            rec.permission=null;
          }
        }
      }
      if(!signal.aborted) this.tail();
    } finally { this.pumping=false; }
  }
}

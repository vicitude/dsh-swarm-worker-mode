import {createHash,randomUUID} from 'node:crypto';
import {Swarm} from './controller.js';
import {observe} from './recovery.js';
import {portable} from './policy.js';
import {leaderGuide,controlTool,groupTool,progressTool,hiveTool} from './roles.js';
import {archive} from './continuity.js';
import {freshInput,userInput,interpret} from './intent.js';

export const name = 'local-swarm-mode';
export const inject = ['commands','subagents','agentTeams','tools','storageDomain','llm','workingDirectory','agents'];
const digest = key => createHash('sha256').update(key).digest('hex');
const phases = {off:'未启用',align:'需求对齐',running:'执行中',paused:'暂停',done:'已交付 · 已解散',standby:'冷待命',releasing:'释放中',recovery:'待恢复'};
const disabled = ['subagent','subagent_fork','workflow','send_message','create_goal','update_goal','team_task_create'];
const readOnly = new Set(['read','read_image','glob','grep','list_agents','list_subagent_models','skill','web_search','web_fetch','cordis_inspect','hindsight_list_pages','hindsight_read_page','hindsight_search_pages','team_task_get','team_task_list','swarm_control','ask_user_question']);
// Host context maintenance is not project work. Never grant a whole tool prefix.
const contextTools = new Set(['compress','acp_status','acp_cache','search_context','acp_read_original_image']);
const inlineRestoreKeys = new Set(['blockId','full','startId','endId','imageRef']);
function readOnlyDenial(tool,args,manager=false) {
  if (readOnly.has(tool) || contextTools.has(tool)) return;
  if (tool === 'decompress') {
    // toFile exports text; a concrete imageRef may materialize files even without toFile.
    if (args && typeof args === 'object' && !Array.isArray(args)
      && Object.keys(args).every(key=>inlineRestoreKeys.has(key))
      && (args.imageRef == null || args.imageRef === 'list')) return;
    return '管理层只能内联恢复文本或列出图片，禁止写入文件。请省略 toFile，查看原图用 acp_read_original_image。';
  }
  return manager ? '管理层只读，命令、写入及实测请委派给执行员。' : '当前只对齐或暂停，请等用户开工或继续';
}

// Also hide common execution tools. The deny-by-default guard covers dynamic tools.
const managerMask = [...disabled,'write','edit','apply_patch','pwsh','bash','job_kill','schedule_create','schedule_edit'];

function message(text) {
  const source = Object.freeze({kind:name,form:'notice',summary:text.slice(0,100).replace(/[\r\n]/g,' ')});
  return Object.freeze({id:randomUUID(),role:'user',source,content:Object.freeze([Object.freeze({type:'text',text})])});
}

// Storage is for reusable records, never live tasks, tool outputs, or session grants.
function library(ctx) {
  let opening;
  const open = () => opening ??= ctx.storageDomain.open({name:'local_swarm',version:1,tables:{
    defaults:{valueSchema:{parse:portable}},templates:{valueSchema:{parse(value) {
      if (!value || typeof value.name !== 'string' || !value.name.trim() || value.name.length > 40) throw new Error('无法读取蜂群模板');
      return {name:value.name,settings:portable(value.settings)};
    }}},
  }}).catch(error=>{opening=undefined;throw error;});
  const project = agent => {
    const path = ctx.workingDirectory.get(agent.session);
    if (!path) throw new Error('当前会话未关联工作目录');
    return 'p'+digest(process.platform === 'win32' ? path.toLowerCase() : path);
  };
  return {
    async read(agent) {
      const db = await open(), table = db.table('defaults');
      return {defaults:{global:table.get('global')??null,project:table.get(project(agent))??null},
        templates:[...db.table('templates').entries()].map(([,v])=>v)};
    },
    async write(agent,scope,key,value) {
      const db = await open();
      const template = scope === 'templates';
      const table = db.table(template ? 'templates':'defaults');
      const id = template ? 't'+digest(key) : scope === 'global' ? 'global' : project(agent);
      if (!value) return table.delete(id);
      if (template && !table.get(id) && table.size >= 32) throw new Error('已存 32 个模板，请先移除不用的模板');
      await table.put(id,template ? {name:key,settings:value} : value);
    },
    async close() { if (opening) await (await opening).close(); },
  };
}

async function models(ctx,root,signal) {
  const selected = root.model.current();
  const allowed = ctx.get('subagentModelSelection')?.allowedRoutes() ?? (selected ? [selected] : []);
  const results = await Promise.all(allowed.map(async ({provider,model})=>{
    try {
      const info = await ctx.llm.resolveModelInfo(provider,model,signal);
      // Never accept adapter metadata for a different id. Catalog membership
      // itself is advisory in DSH (local adapters may have no listing).
      if ((info.provider!==undefined && info.provider!==provider) || (info.id!==undefined && info.id!==model)) return null;
      return {provider,model,efforts:info.reasoning?.efforts.map(e=>e.id) ?? []};
    } catch { return null; }
  }));
  signal.throwIfAborted();
  return results.filter(Boolean);
}

function adapter(ctx, root, store, history) {
  const sub = ctx.subagents;
  const authority = {kind:'ancestor',agent:root};
  const bindings = [];
  return {
    journal:history.bind(root),
    descendants:()=>sub.listDescendants(root.id),
    teams:ctx.agentTeams,
    capacity:()=>sub.capacityOf(root),
    routes:signal=>models(ctx,root,signal),
    library:()=>store.read(root),
    save:(...args)=>store.write(root,...args),
    wake:text=>root.steer(message(text)),
    fallback(text){
      // inject() leaves non-waking notices in the inbox; those must not suppress the final wake.
      if(ctx.agents.get(root.id)!==root||root.status!=='idle'||root.inbox.nextTurn.length||root.inbox.nextStep.some(m=>m.source?.kind!==name))return false;
      root.followup(message(text));return true;
    },
    notice:text=>root.inject(message(text)),
    inbox(child,text) {
      const agent=ctx.agents.get(child);
      if(!agent||sub.rootOf(agent)!==root)return false;
      agent.inject(message(text));return true;
    },
    preflight() {
      const provider = sub.getProvider('spawn');
      if (!provider?.continuable || !provider.capabilities.agentOptions) throw new Error('需要本地可续用的 spawn 子代理');
      if (sub.resolveMaxDepth() === 0) throw new Error('DSH 当前禁止子代理委派');
      const goal = ctx.get('goals')?.get(root);
      if (goal?.phase === 'active' && goal.activation === 'armed') throw new Error('已有自动目标运行，请先结束原目标，避免两套续推同时工作');
    },
    start:spec=>sub.startActivation({...spec,provider:'spawn',parent:root,maxDepth:sub.resolveMaxDepth()}),
    nudge(child,text) {
      // Never cold-resume a caller-delivered activation just to send a correction.
      const agent = ctx.agents.get(child);
      if (!agent || sub.rootOf(agent)!==root) return false;
      agent.steer(message(text));
      return true;
    },
    send:(child,content,signal)=>sub.sendMessage(root,child,content,{signal}),
    select:(child,route,signal)=>sub.selectModel(child,route,authority,signal),
    interrupt:child=>sub.interrupt(child,authority),
    attach(state) {
      if (bindings.length || state.closed) return;
      const scope = root.ctx;
      bindings.push(scope.systemPrompt.section({name:'local-swarm:leader',order:9800,interpolate:false,
        text:()=>leaderGuide(state),retirement:'本次蜂群调度已结束。不得根据此前调度提示再次开工。'}));
      bindings.push(scope.tools.restrict({deny:managerMask}));
      bindings.push(scope.tools.register(hiveTool(state,root)));
      bindings.push(scope.tools.register(controlTool(async (args,exec)=>{
        if (exec.agent !== root) throw new Error('仅当前蜂群总 Leader 可调度');
        return state.serial(async ()=>JSON.stringify(await state.control(args,exec.signal)),args.action!=='status');
      })));
    },
    detach() { for (const dispose of bindings.splice(0).reverse()) dispose(); },
  };
}

const usage='on | free 12 | 3 | 5 | 10 | start [目标] | status | pause | halt | resume | stop | off | recover | verified task-ID';
function command(input,rev) {
  const raw = input.trim();
  if(/^verified\s+\S+$/.test(raw))return {p:{action:'verified',task:raw.split(/\s+/)[1],rev}};
  if (raw.startsWith('ui ')) return {ui:true,p:JSON.parse(raw.slice(3))};
  if (['3','5','10'].includes(raw)) return {p:{action:'on',size:Number(raw),rev}};
  if (/^free\s+[1-9]\d?$/u.test(raw)) return {p:{action:'on',budget:Number(raw.split(/\s+/u)[1]),rev}};
  const [arg] = raw.split(/\s+/u);
  if (!['','on','off','status','resume','pause','halt','stop','recover'].includes(raw) && arg!=='start') throw new Error('用法：/swarm '+usage);
  return {p:{action:arg||'status',rev,goal:raw.slice(arg.length).trim()}};
}

export function apply(ctx) {
  const store = library(ctx);
  const history = archive(ctx);
  const sessions = new Map();
  const memberBindings = new Map();
  const find = agent => {
    if (!agent) return;
    const state = sessions.get(agent.id);
    return state?.root === agent ? state : undefined;
  };
  const ordinary = agent => agent?.id===agent?.session?.id && !agent.session.header?.origin && !agent.session.header?.delegationDepth;
  const bind = agent => {
    let state = find(agent);
    if (!state) {
      state = new Swarm(agent,adapter(ctx,agent,store,history));
      sessions.set(agent.id,state);
      state.inbox=new Map();state.seen=new Set();state.previous='';
      state.ready=state.serial(()=>state.hydrate(),false);
      state.ready.catch(warn);
    }
    return state;
  };
  const get = agent => {
    if (!ordinary(agent)||ctx.subagents.rootOf(agent)!==agent) throw new Error('请在主会话管理蜂群');
    return bind(agent);
  };
  const warn = e => ctx.logger.warn(`蜂群：${String(e?.message || e)}`);
  const stopActions=new Set(['pause','halt','hold','stop','off']);
  // Freeze refills synchronously, including between two awaited reservation writes.
  const human = (state,p,signal,fn) => {
    const freeze=stopActions.has(p.action);
    if(freeze) state.barriers++;
    return state.serial(async()=>{
      if(freeze) state.barriers--;
      await state.human(p,signal);
      return fn?.();
    },p.action!=='status');
  };
  ctx.effect(()=>ctx.commands.register({
    name:'swarm',description:'蜂群模式 · 自由组队、多轮交付与冷待命 / Swarm teams',
    input:{hint:usage},recordInput:false,
    async handler({agent,rawInput,signal}) {
      try {
        const state = get(agent);
        await state.ready;
        const {ui,p} = command(rawInput,state.rev);
        if(p.action!=='status') state.previous='';
        const output = await human(state,{...p,inStep:false,origin:ui?'panel':'slash'},signal,async ()=>{
          if (ui) return JSON.stringify(await state.view(signal));
          const phase = phases[state.phase], tasks = state.tasks();
          const tip = state.phase === 'align' ? '聊天对齐后说「直接开工」，或 /swarm start。' : state.phase === 'off' ? '输入 /swarm on 或点击输入区蜂群。' : state.note;
          const counts=state.phase==='recovery'?'释放待核实':`在途 ${state.busy.length}`;
          const budget=state.settings?` · 编制 ${state.settings.members.length}/${state.settings.ceiling} · 并发 ${state.settings.parallel}`:'';
          const extra=[...state.retries.values()].map(j=>`${j.task} ${j.type} 最早 ${new Date(j.due).toISOString()}`).concat([...state.recovery.frozen.values()].map(f=>`${f.task} 隔离：${f.why}`));
          const waived=new Set((state.plannerLog??state.planner.view()).items.filter(r=>r.exempt).map(r=>r.task));
          const required=tasks.filter(t=>!waived.has(t.id));
          return [`${phase}${budget} · ${counts} · ${state.details().boardSource==='native'?'原生':'快照'}卡片完成 ${required.filter(t=>t.status==='completed'&&!state.stale.has(t.id)).length}/${required.length}${waived.size?`（另 ${waived.size} 项免验）`:''}`,tip,...extra].join('\n');
        });
        return {kind:'success',text:output};
      } catch(e) { return {kind:'error',text:String(e?.message||e).slice(0,500)}; }
    },
  }));

  // DSH publishes agent/created before subagents.rootOf is available. Match the
  // exact pre-reserved session id, never a caller-provided seat or display name.
  ctx.on('agent/created',({agent})=>{
    if (ordinary(agent)) {bind(agent);return;}
    const state = sessions.get(agent.session.header.parentSession);
    const member = state?.busy.find(m=>m.child===agent.id);
    if (!member || state.closed) return;
    const dispose = agent.ctx.effect(()=>{
      const unbindHive=agent.ctx.tools.register(hiveTool(state,agent,member.id));
      if(!member.captain){
        const unregister=agent.ctx.tools.register(progressTool(async(args,exec)=>{
          if(exec.agent!==agent || ctx.subagents.rootOf(agent)!==state.root) throw new Error('仅本轮执行员可自报');
          // Resolve the current stage reservation inside the queue.
          const result=await state.serial(()=>{
            const current=state.members.get(member.id);
            if (!current || current.child!==agent.id) throw new Error('本次任务已失效');
            return state.progress(current,agent,args.text,args);
          });
          if(args.stage===true)exec.concludeTurn();
          return result;
        }));
        return ()=>{unregister();unbindHive();memberBindings.delete(agent);};
      }
      const unmask = agent.ctx.tools.restrict({deny:[...managerMask,'ask_user_question','swarm_control']});
      const unregister = agent.ctx.tools.register(groupTool(async (args,exec)=>{
        if (exec.agent!==agent || ctx.subagents.rootOf(agent)!==state.root) throw new Error('仅本轮组长可使用');
        const result = await state.serial(()=>state.groups.control(member,agent,args,exec.signal));
        if (args.action!=='status') exec.concludeTurn();
        return JSON.stringify(result);
      }));
      return ()=>{unregister();unbindHive();unmask();memberBindings.delete(agent);};
    });
    memberBindings.set(agent,dispose);
  });
  ctx.effect(()=>ctx.tools.guard(({agent,name:tool,arguments:args})=>{
    if (!sessions.size || !agent) return;
    let root;
    try { root = ctx.subagents.rootOf(agent); } catch {
      if (memberBindings.has(agent)) return '成员会话尚未就绪';
      return;
    }
    const state = find(root);
    if (!state || state.phase==='done') return;
    if (state.phase==='off') {
      if (state.busy.some(m=>m.child===agent.id)) return '本次蜂群已关闭，请停止工作';
      return;
    }
    if (disabled.includes(tool)) return '当前蜂群禁止直接招募、建卡、自动目标或唤醒成员，由总 Leader 使用 swarm_control 调度';
    if(tool==='swarm_hive') {
      if(agent!==root&&!memberBindings.has(agent))return '不是本次蜂群成员';
      if(state.locked || state.barriers || (state.phase!=='running'&&!['search','get'].includes(args?.action)))return '当前蜂巢不可写入';
      return;
    }
    if (agent === root) {
      if (state.phase!=='running'||state.barriers) return readOnlyDenial(tool,args);
      if (tool === 'team_task_update') {
        if(state.planner.disposed(args?.task_id)||state.planner.retiring(args?.task_id))return '已处置或正在退出的卡不可修改';
        if(state.retries.has(args?.task_id)||state.recovery.frozen.has(args?.task_id))return '原卡等待恢复或核实，不可修改';
        if (!state.ids.has(args?.task_id) || !['edit','set_dependencies','release','reopen'].includes(args.action)) return '只能协调本轮卡片；由成员领取、完成';
        if (state.groups.has(args.task_id)) return '模块与组内卡由组长管理；正式变更请用 change';
        if (args.action==='set_dependencies' && (!Array.isArray(args.blocked_by) || !args.blocked_by.every(id=>state.ids.has(id) && !state.groups.work.has(id)&&!state.planner.disposed(id)&&!state.planner.retiring(id)))) return '只能依赖本轮有效直属卡或模块';
        if (state.busy.some(m=>m.task===args.task_id)) return '成员在途，请用 steer 或 change 纠偏';
        return;
      }
      return readOnlyDenial(tool,args,true);
    }
    if (tool === 'swarm_control') return '成员不能自行调度';
    const member = [...state.members.values()].find(m=>m.child===agent.id);
    if (member?.cancelled || (member && ['releasing','recovery'].includes(state.phase))) return '停止工作，等待核实释放';
    if (member?.auditOnly && !['team_task_update','swarm_progress'].includes(tool)) {
      if(tool==='ask_user_question'||readOnlyDenial(tool,args,true))return '本次只读复验，不得执行命令、写入或请求用户操作。';
    }
    if (member?.consult && ((tool==='swarm_group' && args?.action!=='status')||tool==='team_task_update')) return '咨询只读，不能领卡或调度';
    if (state.groupSessions.has(agent.id) && !member?.active) return '该组内轮次已结束';
    if (member && tool==='ask_user_question') return '只由总 Leader 与用户对齐。组长用 swarm_group block，执行员在回报中说明。';
    if (tool==='swarm_group') {
      if (!member?.active || !member.captain || (state.phase!=='running' && args?.action!=='status')) return '仅执行中的本组组长可以调度';
      return;
    }
    if (tool === 'team_task_update') {
      if (!member && !state.ids.has(args?.task_id) && ['release','complete'].includes(args?.action)) return;
      if (!member?.active || args?.task_id!==member.task || !['claim','release','complete'].includes(args.action)) return '只允许领取、释放和完成本人本次获派的任务';
      if (member.captain && (args.action!=='claim' || member.decision)) return '组长只领取模块；由 swarm_group 提交分工或验收';
      return;
    }
    if (member?.captain) return readOnlyDenial(tool,args,true);
    if (member && state.planner.meta(member.task).mode==='review' && tool!=='swarm_progress' && readOnlyDenial(tool,args,true))return '独立复核仅可只读核对，实测另派执行卡。';
  }));
  // The same direct staff session can return for another stage. Bind its new
  // residency synchronously: the previous end may still be in the serial queue.
  ctx.on('subagent/start',info=>{
    const member = sessions.get(info.parentSessionId)?.busy.find(m=>m.child===info.id);
    if (member && !member.runId) {
      member.runId=info.runId;
      const child=ctx.agents.get(info.id);
      member.unobserved=!child;
      child?.ctx.on('session/event',(session,event)=>{
        if(session!==child.session||!member.active||member.runId!==info.runId)return;
        try {
          if(event.seq>=session.firstLiveSeq&&session.isOwnSeq(event.seq))observe(member,event);
        } catch { member.unobserved=true; }
      });
    }
  });
  ctx.on('subagent/end',info=>{
    const state = sessions.get(info.parentSessionId);
    const m=state?.busy.find(x=>x.child===info.id&&x.runId===info.runId);
    if(m&&m.observedEnd!==info.stopReason)m.unobserved=true;
    if (state && (state.busy.length || state.groups.pending || state.retries.size)) state.serial(()=>state.ended(info)).catch(e=>{
      if (state.phase==='running') state.pause(`成员结算异常，已暂停：${String(e.message).slice(0,200)}`);
      warn(e);
    });
  });
  ctx.on('agent/turn-stopping',async ({agent,signal})=>{
    const state = find(agent);
    if (state?.phase==='running') await state.serial(()=>state.advance(signal)).catch(warn);
  });
  const parseMessage=m=>userInput({type:'user/message',surfaceOp:'append',data:m});
  const remember=(state,m)=>{
    if(m?.role!=='user'||m.source?.kind!=='user') return;
    const keys=[`m:${m.id}`,`r:${m.source.rpcId}`];
    const known=keys.some(k=>state.seen.has(k));
    for(const k of keys) state.seen.add(k);
    return !known;
  };
  const noticeFailure=(state,e)=>{
    if(!state.closed) state.host.notice(`蜂群指令未完成：${String(e.message||e).slice(0,250)}。请以面板或 /swarm status 为准，不要自行补做。`);
  };
  ctx.on('session/event',(session,event)=>{
    const state=sessions.get(session.id);
    if(state?.root.session!==session || state.closed) return;
    if(!Number.isSafeInteger(event.seq)||event.seq<session.firstLiveSeq||!session.isOwnSeq(event.seq)) return;
    if(event.type==='turn/start')state.recovery.rootEntered();
    if(event.type==='turn/end' && event.data.reason.kind!=='completed') {
      state.previous='';
      if(state.phase==='running') {
        state.recovery.rootFailure(event.data.reason);
        state.serial(()=>{}).catch(warn);
      }
      return;
    }
    if(event.type==='assistant/message') {
      const content=event.data?.message?.content;
      const text=Array.isArray(content)?content.filter(b=>b.type!=='reasoning'):[];
      state.previous=event.surfaceOp==='append' && !event.data.interrupted && text.length===1 && text[0].type==='text'?text[0].text:'';
      return;
    }
    if(event.type==='user/message') {
      remember(state,event.data);state.inbox.delete(event.data.id);state.previous='';return;
    }
    if(event.type!=='agent/inbox/spliced') return;
    const input=freshInput(event), inserted=event.data.inserted??[];
    for(const m of inserted)if(m.source?.kind==='subagent-settled'){
      const child=state.busy.find(x=>x.child===m.source.senderSessionId);
      if(child?.runId)child.notified=true;
    }
    if(!inserted.some(m=>m.source?.kind==='user')) return;
    const previous=state.previous;state.previous='';
    // No permission is transferred via a moved, edited or restored queue entry.
    state.inbox.clear();
    if(!input) {for(const m of inserted) remember(state,m);return;}
    const m=inserted[0];
    if(!remember(state,m)) return;
    const turn={...input,previous,seq:event.seq,run:state.run,team:state.teamId,phase:state.phase};
    state.inbox.set(m.id,turn);
    const urgent=interpret(input.text,state.phase)[0];
    const freeze=urgent && stopActions.has(urgent.action);
    if(freeze) state.barriers++;
    // Read the old prefix once, lazily. Record identities only, never old instructions.
    turn.checked=state.serial(async()=>{
      try {
        if(!state.prefix) {
          const ids=new Set();
          if(event.seq) for(const old of await session.readEvents(0,event.seq)) {
            const msgs=old.type==='user/message'?[old.data]:old.type==='agent/inbox/spliced'?old.data.inserted:[];
            for(const msg of msgs??[]) if(msg.source?.kind==='user') { ids.add(`m:${msg.id}`);ids.add(`r:${msg.source.rpcId}`); }
          }
          state.prefix=ids;
        }
        if(state.prefix.has(`m:${m.id}`)||state.prefix.has(`r:${input.id}`)) return;
        if(freeze) {
          if(turn.run===state.run && turn.team===state.teamId)
            await state.human({...urgent,rev:state.rev,origin:'chat',inStep:true},new AbortController().signal);
          return;
        }
        turn.rev=state.rev;
        turn.valid=true;
      } finally { if(freeze) state.barriers--; }
    },!!freeze).catch(e=>noticeFailure(state,e));
  });
  ctx.on('agent/pre-step',async({agent,messages,signal},next)=>{
    if(!ordinary(agent)||ctx.subagents.rootOf(agent)!==agent) return next();
    const state=bind(agent);
    await state.ready;
    const result=await next();
    if(result.kind!=='enter'||signal.aborted||state.closed) return result;
    const originals=messages.filter(m=>m.source?.kind==='user');
    if(originals.length!==1) return result;
    const [m]=originals, turn=state.inbox.get(m.id);
    if(!turn) return result;
    await turn.checked;
    if(state.inbox.get(m.id)!==turn) return result;
    state.inbox.delete(m.id);
    const matches=msg=>{const p=parseMessage(msg);return msg.id===m.id && p?.id===turn.id && p.text===turn.text;};
    if(!turn.valid || !matches(m) || !result.messages.some(matches) || signal.aborted) return result;
    const actions=interpret(turn.text,state.phase,turn.previous);
    if(!actions.length) return result;
    await state.serial(async()=>{
      if(state.rev!==turn.rev || state.barriers || state.closed || signal.aborted) return;
      for(const p of actions) await state.human({...p,rev:state.rev,inStep:true,origin:'chat'},signal);
    }).catch(e=>noticeFailure(state,e));
    return result;
  });
  ctx.on('agent/disposed',({agent})=>{
    memberBindings.get(agent)?.();
    const state = find(agent);
    if (!state) return;
    sessions.delete(agent.id);
    state.recovery.cancel();
    state.closed = true;
    state.host.detach();
  });
  ctx.effect(()=>async ()=>{
    for (const dispose of [...memberBindings.values()]) dispose();
    for (const state of sessions.values()) {
      state.recovery.cancel();
      state.closed = true;
      state.host.detach();
      for (const m of state.busy) if (m.child) {
        try { state.host.interrupt(m.child); } catch(e) { warn(e); }
      }
      await state.queue;
      if (!state.busy.length && state.phase!=='recovery') await state.restoreTeam().catch(warn);
    }
    sessions.clear();
    await store.close();
    await history.close();
  });
}

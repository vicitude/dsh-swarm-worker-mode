import {alignmentGuide} from './alignment.js';
import {hiveParameters,hiveGuide} from './hive.js';

const strategy=`额度是上限，不给闲人造活。workRole 随卡变化，模型锁不是职业锁。独立必要工作并行，测试按影响面；仅按约定、项目要求或真实风险扩大回归。已有授权任务优先；仅当分流节省关键路径时间超过交接、上下文和集成成本才拆。先让原卡交接、收窄未做范围，再派独立部分；不重复劳动。轻量互助不扩大授权，新工作交管理者。`;

// Only a root with an explicitly enabled swarm receives these instructions.
export function leaderGuide(state) {
  const guide = phaseGuide(state);
  const schedule=state.phase==='running'?`\n${strategy} 直属已明确验收与边界的必要卡用 plan + auto:true 预授权；候选须具备工具权限，否则手派。先查 status，策略调整用 replan，需求变化才 change。验收将齐用 converge，证据齐立即 finish；不等建议、不漏核实。${hiveGuide}`:'';
  return guide ? `${guide}${schedule}\n上下文维护不算开工或续推。遵循宿主压缩规则，不轮询。优先压缩已消化的工具输出，保留讨论中的需求、决定、验收标准、依赖和未完成项。对齐和暂停时只在会话内恢复，不导出文件。` : '';
}

function phaseGuide(state) {
  if (state.phase === 'recovery') return '蜂群释放待核实。只读核对任务板、未退出成员、外部命令和改动。用户核实后用面板恢复或 /swarm recover 归档，不能重放或擅自恢复。';
  if (state.phase === 'releasing') return '蜂群正在退出，停止派工。不能将请求中断说成已释放，外部进程要另查。';
  const organize=state.settings?.formation==='free'?`自由组队，上限 ${state.settings.ceiling} 个子代理，含组长，不含你。按关键路径和写入边界决定最小有效编队，必要时 swarm_control regroup 提交完整 roster 与理由；不动指定岗位、不变更模型，空闲交接后才能调配。职责优先写在任务 brief，避免不必要的岗位锁定。`:'尊重指定编队、职责、路由和并发，不擅改。';
  if (state.phase === 'align' || state.phase === 'standby') return `${state.phase==='align'?'蜂群已启用，尚未开工。':'上轮结束，蜂群冷待命。可查 status 历史，旧许可不沿用；只在有新需求时对齐。'}仅对齐：共识只留在聊天，不登记、不建卡、不派工、不修改文件或安装。决策≠开工，接受方案或委托细节不算启动；仅 Host 进入 running 后执行。启动意图未被识别时提示「直接开工」、面板或 /swarm start。
${alignmentGuide}
${organize} 一句话说明安排、理由和剩余额度。`;
  if (state.phase === 'paused') return '蜂群已暂停。仅只读说明进度、在途与退出情况，不派工或主动推进；等用户明确说「恢复派工」、使用面板或 /swarm resume。';
  if (state.phase !== 'running') return '';
  const {settings: s} = state;
  const flow = {
    continuous: '阶段汇报不等于审批。继续到交付，不要询问是否下一步。',
    stage: '每个主要阶段完成后用 milestone 记录并暂停，等用户继续。',
    checkpoint: '到用户指定节点用 milestone 并设 checkpoint=true 暂停；其余继续。',
  }[s.mode];
  const process = {
    adaptive: '轻量起步，按真实需要在任务板补接口、失败结论或检查点，不预建文档。',
    light: '只用会话和看板协调，不创建额外的管理资料。',
    enhanced: '在任务说明中补关键接口、阶段计划与交接证据，milestone 记决定及失败路线。',
    full: '按项目规范先写正式规格、实施计划和验收映射，再实施、测试与复盘。',
  }[s.engineering];
  return `蜂群执行中。每张新卡使用干净会话，brief 给必要背景。阶段待决用原 task 补 brief 续派，历史过重传 fresh=true。queue 中的任务由程序恢复；frozen 只冻结相关卡，核实前不重派、不另建替代卡，继续独立工作。你是总 Leader，只管理、只读复核、对用户交付；代码、文档、命令、实测和集成都委派执行员，繁忙就排队，不亲自执行。先用 swarm_control status 核对角色和 parent，不按编号猜。本轮以用户最新约定为准，清晰就直接推进，不重复求批；缺关键范围才 block。开工后首批建卡前用 consensus 登记已定共识（含直接开工可确定的目标和验收），不臆造授权；已登记或已有卡不补登。${organize}
查 status 的 seats[].configuredRoute、activeRoute、pendingRoute、routeSource、autoEffort（自动档值），区分指定、实际和下次生效。仅用户已开启顶层 autoEffort 且席位未手动锁定（locked、followLocked 均为假）可按难度用 effort 调档，禁止自行改模型。用户手调走面板或宿主明确聊天命令。
一句话说明阵容、理由和余量。优先复用原负责人；按接口和验收拆分，dispatch 分批并发派给直属：组长只收 kind=module、paths=[] 的模块目标，由他拆解、派本组、验收；直属 Staff 收 kind=execute。无直属 Staff 时把集成验证也交给组长安排。不越级。依赖先 plan 再按 task 派就绪卡。组内待命、排队、复核由插件推进，不重复派。模块受阻时解决原因并按原 task 补 brief 重派。只剩等待就结束本轮对话，不轮询。
进展先查 status：区分卡片事实、带时间的成员自报和未确认项；用户要求组长核实时，分别用 consult 传 seat 与 text，只咨询不验收。依赖暂停或待复验的工作不可使用。保护用户修改，共用接口先约定，独占操作串行，不擅建工作树。正式变化用 change 标受影响卡，优先于旧共识；仅讨论不变更。只读复核变更和测试证据，有缺口安排返工。finish 前独立逐项核对 AC，提交结果和真实证据，变更项在原位说明依据与复验；按返回值区分交付、释放、冷待命。必须用户协助才 block。${flow} ${process} 汇报：${s.report === 'quiet' ? '仅关键风险与交付' : s.report === 'detail' ? '阶段与重要进展，附实际证据' : '主要阶段、首次可见成果和重要变化'}。授权由用户控制。`;
}

export function briefFor(slot, task, version, supplement = '') {
  if (supplement) supplement += '\n有共识时按相关 AC 编号回传方法、实测结果、证据位置和缺口，不扩大任务或权限。';
  supplement+="\n"+hiveGuide+'\n'+(slot.role==='captain'?strategy+' 对可互换工作启用 auto:true，由本组空闲成员接手。':'发现剩余必要工作可独立分流，用 share.kind=split 说明保留项、可移交范围、证据与成本；需立即交接则 stage=true。未确认分流不得越界。仅有明确收益时在完成前的检查点附 share:{kind:"offer",to:目标卡号,summary:可接手范围及节省的成本}，不等待、不找活、不轮询。');
  if (slot.role === 'captain') return `蜂群组长：${slot.id}，纯管理，只读分析、拆解、组内委派和验收。不得写文件、跑命令或亲自执行。检查可用技能和工具，调用匹配项。模块 ${task.id} V${version}：${task.subject}\n${task.description}\n${supplement}\n职责：${slot.duty || '按模块目标安排'}。用 team_task_list/get 读取本模块，按最新 revision 用 team_task_update claim 领取自己的管理卡。swarm_group status 查看本组 Staff、子卡和回报。将独立工作、测试和写入委派本组，dispatch 一批 jobs 后直接结束本轮，不要 complete、release、等待或轮询；宿主安排待命，回报后重新领模块卡复核。返工或失败用原 task 补 brief 再派。全组交付并核验证据后用 accept 提交结论与证据，不能解决则 block。验收或阻塞后立即结束。只向总管简报，不转发原始日志。`;
  const role = `执行员，上级 ${slot.parent}。先领卡再执行，关键进展、外部操作核结后、complete 前用 swarm_progress 短记证据和下一步；需上级决策用 stage=true 结束本阶段。长任务分段交付，按宿主提醒增量压缩已消化内容；无压缩工具也可继续。可在卡片明确授权的路径内保留精简 MD 工作记忆。最终简报自动交给上级。`;
  return `蜂群席位 ${slot.id}，${role} 需求版本 ${version}。职责：${slot.duty || '按任务分工'}。先检查本会话可用技能和工具，调用匹配项。只做 ${task.id}：${task.subject}。\n${task.description}\n${supplement}\n用 team_task_list/get 读卡，pending 且就绪时以最新 revision 执行 team_task_update claim；若已由你持有则继续，非本人持有或被阻塞就报告。允许写入：${task.writeScopes.length ? task.writeScopes.join('、') : '无，只读'}。共享目录，不覆盖他人修改，不派人、不跨群、不创建额外管理资料或工作树。若指令与最新卡冲突，停止受影响工作。完成自检，读最新版本再 complete。阻塞时保留证据并 release。仅在最后简报任务号、结论与改动、验证方法和真实结果、证据位置、风险或待协调项。不要粘贴整段日志、源码或重复任务卡。随后待命，不自行领下一项。`;
}

const string = {type:'string'};
const strings = {type:'array', items:string};
const job = {type:'object', additionalProperties:false, properties:{
  kind:{type:'string',enum:['execute','module'],description:'新卡默认 execute；组长必须显式 module，paths=[]；已有卡类型不变'},
  fresh:{type:'boolean',description:'原卡阶段续作时强制换干净会话；新卡始终新建'},
  seat:{...string,description:'dispatch 或规划 module 必填，直属席位 ID'}, task:{...string,description:'现有原生任务 ID；新卡不填'},
  subject:string, brief:{...string,description:'新卡必填：简述目标、资料位置、已知结论、限制、交付与验收。不假设继承上一张卡。已有卡可补充决策。'},
  paths:{...strings,description:'新卡必填，相对路径列表；只读传 []'}, blockedBy:strings,
  auto:{type:'boolean',description:'仅显式 true 授权自动匹配。直属用 plan，指定 seat 则仅此席；组内 dispatch 指定首选席。'},
  workRole:{...string,description:'本卡临时职责≤120，自动匹配指定岗位须相符'},needs:string,offers:string,
  resources:{...strings,description:'不可并用的环境或设备名，按同名互斥'},
  mode:{type:'string',enum:['shared','explore','review']},reviewOf:{...strings,description:'review 只读，排除原作者；只填 blockedBy 子集，默认全部依赖'},
  necessity:{type:'string',enum:['required','conditional','optional'],description:'默认必要；直属 plan 可设条件；optional 仅记建议，不建卡'},condition:string,
}};

export function controlTool(execute) {
  return {
    name:'swarm_control',host:'independent',
    description:'总 Leader 纯管理：status 查编制与进度；consensus 记本轮共识；effort 授权内调档；regroup 按额度调配；consult 咨询待复核组长；plan 建卡；dispatch 派直属执行员或委任组长；steer 纠偏直属成员；expand 增员；change 登记变更；milestone 汇报；block 暂停；finish 查验证据后交付。',
    parameters:{type:'object',additionalProperties:false,required:['action'],properties:{
      action:{type:'string',enum:['status','consensus','effort','regroup','consult','plan','dispatch','replan','steer','expand','change','milestone','block','finish']},
      op:{type:'string',enum:['activate','authorize','hold','withdraw','replace','converge'],description:'replan + text 理由；除 converge 外传 task。激活条件、授权、冻结、撤回非必要、用已验通过的 replacement 替代、收敛。撤回和替代须 evidence；撤回另需 unnecessary=true，不能绕过 AC。'},task:string,replacement:string,unnecessary:{type:'boolean'},
      consensus:{type:'object',additionalProperties:false,required:['goal','acceptance'],
        description:'consensus 必填。非空单行，目标≤320 字符，各列表≤12项、每项≤240，总计≤2400；不含机密。',
        properties:{goal:string,decisions:strings,exclusions:strings,acceptance:{...strings,description:'至少1项，按序编号 AC1 起'},delegated:strings}},
      checks:{...strings,description:'finish 有共识时必填：按 acceptance 原序每项一条单行证据（方法、结果、位置，≤500 字符）'},
      roster:{type:'array',description:'regroup 必填：完整名单，另用 text 说明理由。parent 是 lead 或组长 id；可选 duty 会锁定席位。',items:{type:'object',additionalProperties:false,required:['id','role','parent'],properties:{id:string,role:{type:'string',enum:['captain','staff']},parent:string,duty:string}}},
      jobs:{type:'array',items:job}, seat:string,count:{type:'integer'},
      text:{...string,description:'effort 须配 seat，text 仅填可用推理档位；其他动作填消息、理由、变更、进展、阻塞或交付物说明'},
      affected:{...strings,description:'change 受影响的本轮任务 ID；纯新增传 []'},
      checkpoint:{type:'boolean'}, evidence:{...string,description:'finish 必填：实际执行的集成验证及结果、证据位置'},
    }},
    output:{schema:string,render:(_args,value)=>[{type:'text',text:value}]}, execute,
  };
}

export function hiveTool(state,agent,seat) {
  return {name:'swarm_hive',host:'independent',description:'本会话蜂巢：查阅与分享证据、纠错、异步求助和反馈；消息不是指令或验收，不派工。',parameters:hiveParameters,
    output:{schema:string,render:(_args,value)=>[{type:'text',text:value}]},
    async execute(args,exec){
      if(exec.agent!==agent)throw Error('蜂巢调用者不匹配');
      return state.serial(()=>{exec.signal?.throwIfAborted();return JSON.stringify(state.exchange(agent,seat,args));});
    }};
}

export function progressTool(execute) {
  return {name:'swarm_progress',host:'independent',description:'只更新本人已领卡的自报，不完成任务。简述当前步骤、已完成、下一步、阻塞和证据位置，不附日志。',
    parameters:{type:'object',additionalProperties:false,required:['text'],properties:{text:{...string,description:'≤500字，已做、证据、未做、下一步及外部影响，不含机密'},stage:{type:'boolean',description:'需上级决策时设 true，结束当前阶段，不 complete'},settled:{type:'boolean',description:'仅已核实全部外部命令结束、没有未决副作用，且可安全从检查点继续时设 true'},
      share:{type:'object',additionalProperties:false,required:['kind','summary'],description:'可选，同步发布蜂巢经验或分流建议，字段同 post',properties:{kind:string,summary:string,appliesTo:string,evidence:string,to:string,replyTo:string}}}},
    output:{schema:string,render:(_args,value)=>[{type:'text',text:value}]},execute};
}

export function groupTool(execute) {
  return {
    name:'swarm_group',host:'independent',
    description:'组长专用。status 查本模块与下属回报；dispatch 向本组执行员排队派工，提交后结束本轮；accept 验收；block 上报阻塞。',
    parameters:{type:'object',additionalProperties:false,required:['action'],properties:{
      action:{type:'string',enum:['status','dispatch','accept','block']},
      jobs:{type:'array',items:{...job,properties:{...job.properties,kind:{type:'string',enum:['execute']},
        seat:{...string,description:'本组 Staff 席位，必填；同席多卡串行'},
        task:{...string,description:'重派已有子卡填原 ID，可补 brief；不填则新建。blockedBy 只能引用本模块已有子卡。'}}}},
      text:{...string,description:'accept 结论或 block 原因；派工时可写给下次复核的交接说明'},
      evidence:{...string,description:'accept 必填，验证方法、实际结果与证据位置'},
    }},
    output:{schema:string,render:(_args,value)=>[{type:'text',text:value}]}, execute,
  };
}

import {routeCommand} from './routing.js';

// DSH 0.3.0-rc.2: 'user-rpc' is the MessageSourceMap key, not the runtime kind.
// Owner RPCs have no principal. An ordinary agent.followup({role:'user', ...})
// is NOT a user command. Never concatenate context, quotes or attachment blocks.
const nonempty = value => typeof value === 'string' && value.trim() !== '';

function ownerText(message) {
  const { id, role, source, content } = message ?? {};
  if (role !== 'user' || !nonempty(id) || source?.kind !== 'user' || !nonempty(source.rpcId)
    || 'principal' in source || Object.keys(source).some(k => !['kind', 'rpcId', 'clientTimeZone'].includes(k))) return null;
  if (!Array.isArray(content) || content.length !== 1 || content[0]?.type !== 'text'
    || !nonempty(content[0].text) || Object.keys(content[0]).some(k => k !== 'type' && k !== 'text')) return null;
  return { id: source.rpcId, text: content[0].text };
}

// These are shape checks, not proofs of freshness. The host must bind the root
// Session, check firstLiveSeq, and consume the first insertion of each RPC only
// once. A restored claim or queue move may have *identical* data and source.
export function freshInput(event) {
  if (event?.type !== 'agent/inbox/spliced' || event.surfaceOp !== undefined || event.sourceEventSeqs !== undefined) return null;
  const { target, start, inserted, removedCount, outcome } = event.data ?? {};
  if (!['next-turn', 'next-step'].includes(target) || !Number.isSafeInteger(start) || start < 0
    || (removedCount !== undefined && removedCount !== 0) || outcome !== undefined
    || !Array.isArray(inserted) || inserted.length !== 1) return null;
  return ownerText(inserted[0]);
}

export function userInput(event) {
  if (event?.type !== 'user/message' || event.surfaceOp !== 'append' || event.sourceEventSeqs !== undefined) return null;
  return ownerText(event.data);
}

// Deliberately a small, whole-utterance grammar. Unrecognised clauses, mixed
// questions, pasted examples and instructions in quotes fail the entire parse.
// A short affirmation may answer one unambiguous question, never a general
// assistant message that merely contains a keyword.
const ack = /^(?:可以|好的?|行|同意|确认|没问题|是的?|对|ok)$/i;
const proposal = /^(?:我建议|建议|是否|要不要|需要我|要|可以|现在)?(?:我们|这个项目)?(?:启用|开启|使用|用)蜂群(?:模式)?(?:吗|么|吧|[，,](?:可以吗|你同意吗|是否同意))?[?？。！!]?$/;
const confirmStart = /^(?:是否|要不要|要|可以|现在|我们|我来)?(?:就|直接)?(?:按(?:这个|这个方案|该方案|方案[一二三四五1-5]|第[一二三四五1-5]个方案))?(?:现在|直接)?(?:开工|开干|动手|开始执行|开始实施)(?:吗|么|[，,]可以吗|[?？])[?？]?$/;

function confirmation(previous, phase) {
  if (!nonempty(previous) || previous.length > 120) return [];
  const s = previous.trim().replace(/[ 　]/g, '');
  if (phase === 'off' && proposal.test(s) && /建议|[?？]|吗|么/.test(s)) return [{ action: 'on' }];
  if ((phase === 'align' || phase === 'standby') && confirmStart.test(s)) return [{ action: 'start' }];
  return [];
}

// c1 / c2 are the explicit group seats in the 1+2+10 preset. Do not infer
// them from free-form descriptions like “前端”; the host validates each seat.
function groupControl(s) {
  const normalized = s.replace(/^(暂停|恢复)([AB]组|C[12]|第?[一二12]组)$/i, '$2$1');
  const m = /^(?:让|把)?([AB]组|C[12]|第?[一二12]组)(先别动|先停一下|先暂停|暂停|暂停一下|停一下|停止派工|恢复|继续|继续执行|恢复派工)(?:[,，]([AB]组|C[12]|第?[一二12]组)继续)?$/i.exec(normalized);
  if (!m) return [];
  const seatOf = group => /a|1|一/i.test(group) ? 'c1' : 'c2';
  const seat = seatOf(m[1]);
  const action = /^(?:恢复|继续)/.test(m[2]) ? 'unhold' : 'hold';
  // “A 组停，B 组继续” is not permission to release a previous hold on B.
  if (m[3] && (action !== 'hold' || seat === seatOf(m[3]))) return [];
  return [{ action, seat }];
}

function control(s, phase) {
  if (/^(?:把)?蜂群(?:模式)?解散(?:掉)?$|^解散(?:这支|当前)?蜂群(?:模式)?$/.test(s)) return [{ action: 'off' }];
  if (phase !== 'paused' && phase !== 'running') return [];
  if (/^(?:(?:终止|停止|结束|取消)(?:本轮|这轮|当前轮次)(?:工作|任务|执行)?|(?:这轮|本轮)不做了)$/.test(s)) return [{ action: 'stop' }];
  if (/^(?:先停一下|立即暂停|马上暂停|立即停工|全部停下|停一下|暂停执行|停止当前工作)(?:[,，]这个方案不要了)?$/.test(s)) return [{ action: 'halt' }];
  if (phase === 'running' && /^(?:暂停(?:蜂群|调度|新?派工)?|先暂停派工|先别派工|(?:你们)?(?:把)?手头的(?:工作)?做完再停|做完手头的(?:工作)?再停)$/.test(s)) return [{ action: 'pause' }];
  if (phase === 'paused' && /^(?:恢复(?:蜂群|派工|执行|调度|工作)?|继续(?:执行|工作|开工|派工))$/.test(s)) return [{ action: 'resume' }];
  return groupControl(s);
}

const enabling = /^(?:这个项目|这次|本项目|当前项目|我们)?(?:就|请|帮我)?(?:启用|开启|启动|打开|使用|用|开)(1\+3|1\+5|1\+2\+10)?蜂群(?:模式)?/;
const template = /^(?:按|用|指定|选|采用)?(1\+3|1\+5|1\+2\+10)(?:编队|模板|阵容)?$/;
const formationSize = value => ({ '1+3': 3, '1+5': 5, '1+2+10': 10 })[value];
const roundOnly = /^(?:仅这轮|仅本轮|只限本轮|只限这轮|临时|这轮|本轮)/;
const quota = /^(?:给你|给蜂群|给团队|授权)([1-9]\d*)个?(?:智能体|子代理)?(?:额度|席位|名额)$/;
const setQuota = /^(?:把)?(?:蜂群|团队)?(?:额度|预算|席位上限)(?:调整为|设为|改为|上限|调到|降到|提高到|增加到|为|设成|改成|到)?([1-9]\d*)(?:个?(?:额度|席位|名额))?$/;
const start = /^(?:那就|那|就)?(?:现在|直接|马上|立即|请)?(按(?:这个|该方案|这个方案|方案[一二三四五1-5]|第[一二三四五1-5]个方案|计划|原计划|刚才的方案))?(?:这样|直接|开始)?(开工|开干|动手|干活|开始执行|开始实施|执行|实施|做|干)$/;
const task = /^(?:给[\p{L}\d_-]{1,40}(?:新增|加个|加一个|加上)|修复|修好|修一下|实现|新增|添加|完善|优化|改进|开发|重构|补上)[\p{L}\d_-]{1,60}$/u;
const ambiguous = /不|别|若|如果|再|然后|等到|请问|举例|例子|转述|比如|示例|引用|蜂群|额度|暂停|解散|开工|开干|吗|呢|么|如何|怎么|是否|能否|何时|多久|说|建议|假设|只|暂|考虑|计划|表示|写着|意思|指令|[后时前才]$/;

export function interpret(text, phase, previous = '') {
  if (!nonempty(text) || text.length > 500 || !['off', 'done', 'align', 'standby', 'running', 'paused', 'recovery'].includes(phase)) return [];
  if (['align','standby','running','paused'].includes(phase) && routeCommand(text)) return [{action:'route',text}];
  // DSH serialises selection quotes as Markdown blockquotes, with no metadata.
  if (/[^\p{L}\d 　_+，,！!。；;：:\-]|\d[ 　]+\d/u.test(text)) return [];
  const line = text.trim().replace(/[。！!]+$/, '').replace(/吧$/, '');
  const s = line.replace(/[ 　]/g, '');
  const initial = phase === 'off' || phase === 'done';
  if (ack.test(s)) return confirmation(previous, initial ? 'off' : phase);
  if (!initial) {
    const commands = control(s.replace(/^(?:请|麻烦|帮我)/, ''), phase);
    if (commands.length || phase === 'recovery') return commands;
  }

  // A colon after free-form text can introduce quoted material (修复文案：开工).
  const clauses = line.replace(/(额度|预算|席位上限)[:：](?= *\d)/g, '$1').split(/[,，；;。]/);
  if (ack.test(clauses[0].trim())) clauses.shift();
  let on = false, dispatch = false, discuss = false, free = false, size, budget, temporary, goal;
  for (const raw of clauses) {
    let clause = raw.replace(/[ 　]/g, '');
    if (!clause) return [];
    const enabled = enabling.exec(clause);
    if (enabled) {
      if (!initial || on) return [];
      on = true;
      size = formationSize(enabled[1]);
      clause = clause.slice(enabled[0].length);
      if (!clause) continue;
      clause = clause.replace(/^(?:并且|并|然后)/, '');
    }
    const preset = template.exec(clause);
    if (preset && on && !size) { size = formationSize(preset[1]); continue; }
    if (/^(?:你|由你)?(?:自己|自行|自主|自由)(?:组队|编队)$/.test(clause)) { free = true; continue; }
    if (/^(?:我们)?(?:先聊聊|先讨论|先讨论一下|先对齐|先给我看|先给我看方案|先看方案|先不开工|先别开工|只讨论|然后看着办)$/.test(clause)) { discuss = true; continue; }
    if (/^(?:仅这轮|仅本轮|只限本轮|只限这轮)$/.test(clause)) { temporary = true; continue; }
    const allocation = clause.replace(roundOnly, '').replace(/仅(?:这轮|本轮)$/, '');
    const amount = quota.exec(allocation) ?? setQuota.exec(allocation);
    if (amount && !budget) {
      budget = Number(amount[1]);
      if (!Number.isSafeInteger(budget)) return [];
      temporary ||= allocation !== clause;
      continue;
    }
    const go = start.exec(clause);
    if (go && !dispatch && !/^(?:做|干|执行|实施)$/.test(clause)) {
      dispatch = true;
      if (go[1] && go[1] !== '按这个') {
        if (goal) return [];
        goal = go[1];
      }
      continue;
    }
    if (!goal && task.test(clause) && !ambiguous.test(clause)) {
      goal = enabled ? clause : raw.trim();
      continue;
    }
    return [];
  }
  if ((initial && !on) || (size && budget) || (free && (!on || size)) || (temporary && (!budget || on))
    || (discuss && (!on || dispatch)) || (goal && !dispatch)
    || (dispatch && (phase === 'running' || phase === 'paused'))) return [];
  const actions = [];
  if (on) actions.push({ action: 'on', ...(size && { size }), ...(budget ? { budget } : free && { free }) });
  else if (budget) actions.push({ action: 'budget', budget, ...(temporary && { temporary: true }) });
  if (dispatch) actions.push({ action: 'start', ...(goal && { goal }) });
  return actions;
}

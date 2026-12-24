/** Swarm settings policy. Pure, dependency-free ESM shared by the Host and UI. */

const MAX_LIMIT = 16;
const MAX_TEXT = 2000;
const MAX_ROUTE_TEXT = 256;
const MEMBER_ID = /^[a-z][a-z0-9-]{0,15}$/u;
const ROLES = ['staff', 'captain'];
const MODES = ['continuous', 'stage', 'checkpoint'];
const REPORTS = ['standard', 'quiet', 'detail'];
const ENGINEERING = ['adaptive', 'light', 'enhanced', 'full'];
const FIXED_DURING_RUN = ['formation', 'mode', 'checkpoint', 'engineering', 'rounds'];
const ROSTER_FIELDS = ['id', 'role', 'parent', 'duty'];

function isRecord(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function invalid(message) {
  throw new Error(`蜂群设置无效：${message}`);
}

// Read only explicit data fields. Ignore unknown keys and never invoke getters
// when importing a template; sparse array slots are not valid entries either.
function field(record, key, label, optional = false) {
  const descriptor = Object.getOwnPropertyDescriptor(record, key);
  if (!descriptor && optional) return undefined;
  if (!descriptor) invalid(`${label}缺少字段「${key}」`);
  if (!Object.hasOwn(descriptor, 'value')) invalid(`${label} 的「${key}」必须是普通数据`);
  return descriptor.value;
}

function readList(list, label, validate) {
  if (!Array.isArray(list)) invalid(`${label} 必须是数组`);
  const result = [];
  for (let i = 0; i < list.length; i += 1) result.push(validate(field(list, i, label), i));
  return result;
}

function checkBounds(value, low, high, label) {
  if (!Number.isInteger(value) || value < low || value > high) {
    invalid(`${label} 必须是 ${low} 到 ${high} 的整数`);
  }
  return value;
}

function checkText(value, label, max = MAX_TEXT) {
  if (typeof value !== 'string') invalid(`${label} 必须是字符串`);
  if (value.length > max) invalid(`${label} 不能超过 ${max} 个字符`);
  if (value.includes('\0')) invalid(`${label} 不能包含空字符`);
  return value;
}

function routeText(value, label) {
  checkText(value, label, MAX_ROUTE_TEXT);
  if (!value || value.trim() !== value || /[\x00-\x1f\x7f\u2028\u2029]/u.test(value)) {
    invalid(`${label} 必须是非空单行文本，不能包含首尾空白或控制字符`);
  }
  return value;
}

function checkEnum(value, values, label) {
  if (typeof value !== 'string' || !values.includes(value)) {
    invalid(`${label} 必须是以下值之一：${values.join('、')}`);
  }
  return value;
}

function checkBoolean(value, label) {
  if (typeof value !== 'boolean') invalid(`${label} 必须是布尔值`);
  return value;
}

function checkId(value, label) {
  if (typeof value !== 'string' || !MEMBER_ID.test(value)) {
    invalid(`${label} 必须以小写字母开头，只含小写字母、数字或连字符，长度 1 到 16`);
  }
  if (value === 'lead') invalid(`${label} 不能使用保留名称 lead`);
  return value;
}

function checkPair(route, label) {
  if (!isRecord(route)) invalid(`${label} 必须是对象`);
  return {
    provider: routeText(field(route, 'provider', label), `${label}.provider`),
    model: routeText(field(route, 'model', label), `${label}.model`),
  };
}

function checkRoute(route, label) {
  const result = checkPair(route, label);
  const effort = field(route, 'reasoningEffort', label, true);
  if (effort !== undefined) result.reasoningEffort = routeText(effort, `${label}.reasoningEffort`);
  return result;
}

function normalizeMember(raw, index) {
  const label = `第 ${index + 1} 位成员`;
  if (!isRecord(raw)) invalid(`${label}必须是对象`);
  const id = checkId(field(raw, 'id', label), `${label}.id`);
  const role = checkEnum(field(raw, 'role', label), ROLES, `${label}.role`);
  const parent = field(raw, 'parent', label);
  if (parent !== 'lead') checkId(parent, `${label}.parent`);
  if (role === 'captain' && parent !== 'lead') invalid(`${label} 的 captain 必须直属 lead`);
  const duty = checkText(field(raw, 'duty', label), `${label}.duty`);
  const rawRoute = field(raw, 'route', label);
  const route = rawRoute === null ? null : checkRoute(rawRoute, `${label}.route`);
  if (id === parent) invalid(`${label} 不能把自己设为自己的上级`);
  return { id, role, parent, duty, route };
}

function seat(id, role = 'staff', parent = 'lead') {
  return { id, role, parent, duty: '', route: null };
}

// Drafts may have empty groups. Starting work and applying a regroup may not.
export function checkFormation(members) {
  if (!members.some(m => m.role === 'staff')) invalid('至少需要一名执行员，管理层不执行任务');
  const empty = members.filter(m => m.role === 'captain' && !members.some(s => s.role === 'staff' && s.parent === m.id));
  if (empty.length) invalid(`以下组长没有直属执行员：${empty.map(m => m.id).join('、')}。请先调整编队`);
}

/**
 * Build a fresh built-in formation. Ordinary templates are flat staff; 10
 * means two captains with five staff each, for twelve seats in total.
 */
export function preset(n = 3) {
  checkBounds(n, 1, MAX_LIMIT, '模板人数 n');
  const members = n === 10 ? [seat('c1', 'captain'), seat('c2', 'captain')] : [];
  for (let i = 1; i <= n; i += 1) {
    const parent = n === 10 ? (i <= 5 ? 'c1' : 'c2') : 'lead';
    members.push(seat(`s${i}`, 'staff', parent));
  }
  return {
    members,
    formation: 'fixed',
    matchParallel: true,
    parallel: members.length,
    after: 'standby',
    ask: false,
    auto: false,
    ceiling: members.length,
    mode: 'continuous',
    checkpoint: '',
    report: 'standard',
    engineering: 'adaptive',
    rounds: 24,
  };
}

/** A budget is not a request to create that many members or start any work. */
export function freePreset(ceiling = 12) {
  checkBounds(ceiling, 1, MAX_LIMIT, '席位上限 ceiling');
  return { ...preset(Math.min(3, ceiling)), formation: 'free', ceiling, parallel: ceiling };
}

/**
 * Strictly validate settings and return a detached whitelisted copy.
 * Unknown fields (tasks, paths, status, authorization, etc.) are not copied.
 * Never increase parallelism on import. Legacy templates have no follow flag
 * and their explicit parallel value may be a deliberate cost constraint.
 */
export function normalize(settings, limit = MAX_LIMIT) {
  const cap = checkBounds(limit, 1, MAX_LIMIT, '上限参数 limit');
  if (!isRecord(settings)) invalid('设置必须是普通对象');
  const rawMembers = field(settings, 'members', '设置');
  if (!Array.isArray(rawMembers)) invalid('members 必须是数组');
  if (rawMembers.length === 0) invalid('members 至少需要一位成员');
  if (rawMembers.length > cap) invalid(`成员数量不能超过上限 ${cap}`);

  const members = readList(rawMembers, '成员列表', normalizeMember);
  const byId = new Map();
  for (const member of members) {
    if (byId.has(member.id)) invalid(`成员 id 重复：${member.id}`);
    byId.set(member.id, member);
  }
  for (const member of members) {
    if (member.parent === 'lead') continue;
    const parent = byId.get(member.parent);
    if (!parent) invalid(`成员 ${member.id} 的上级 ${member.parent} 不存在`);
    if (parent.role !== 'captain') invalid(`成员 ${member.id} 的上级 ${member.parent} 不是 captain`);
  }
  const get = (key, fallback) => fallback !== undefined && !Object.hasOwn(settings, key)
    ? fallback : field(settings, key, '设置');
  return {
    members,
    formation: checkEnum(get('formation', 'fixed'), ['fixed', 'free'], '编队方式 formation'),
    matchParallel: checkBoolean(get('matchParallel', false), '并发跟随 matchParallel'),
    parallel: checkBounds(get('parallel'), 1, cap, '并发上限 parallel'),
    after: checkEnum(get('after', 'standby'), ['standby', 'disband'], '交付方式 after'),
    ask: checkBoolean(get('ask'), '申请扩编 ask'),
    auto: checkBoolean(get('auto'), '自动扩编 auto'),
    ceiling: checkBounds(get('ceiling'), members.length, cap, '席位上限 ceiling'),
    mode: checkEnum(get('mode'), MODES, '推进模式 mode'),
    checkpoint: checkText(get('checkpoint'), '检查点 checkpoint'),
    report: checkEnum(get('report'), REPORTS, '汇报方式 report'),
    engineering: checkEnum(get('engineering'), ENGINEERING, '工程策略 engineering'),
    rounds: checkBounds(get('rounds'), 1, 256, '轮数 rounds'),
  };
}

function recommendation(settings) {
  return settings.formation === 'free' ? settings.ceiling : settings.members.length;
}

/** Explicit recomputation after a template/budget edit, never on restore. */
export function match(settings, limit = MAX_LIMIT) {
  const next = normalize(settings, limit);
  if (next.matchParallel) next.parallel = recommendation(next);
  return next;
}

// Older callers set parallel directly on a preset. Treat such a mismatch as
// manual rather than raising their limit on the next staffing/budget change.
function followEdit(previous, next) {
  if (!next.matchParallel) return next;
  if (next.parallel !== previous.parallel) {
    next.matchParallel = next.parallel === recommendation(next);
  } else if (previous.matchParallel && previous.parallel !== recommendation(previous)) {
    next.matchParallel = false;
  } else {
    next.parallel = recommendation(next);
  }
  return next;
}

/**
 * Remove authorization and runtime state for reusable defaults and templates.
 * A free team's budget is a preference; fixed expansion grants are not.
 */
export function portable(settings) {
  const clean = normalize(settings);
  return { ...clean, ask: false, auto: false,
    ceiling: clean.formation === 'free' ? clean.ceiling : clean.members.length };
}

function sameMember(left, right) {
  if (left.id !== right.id || left.role !== right.role || left.parent !== right.parent ||
      left.duty !== right.duty) return false;
  if (left.route === null || right.route === null) return left.route === right.route;
  return left.route.provider === right.route.provider &&
    left.route.model === right.route.model &&
    left.route.reasoningEffort === right.route.reasoningEffort;
}

/**
 * Replace the whole roster inside an authorized free team's existing budget.
 * The tool cannot supply settings or routes. A duty omitted on a retained seat
 * means unchanged. Without provenance all nonempty duties are protected.
 */
export function regroup(settings, roster, locked, limit = MAX_LIMIT) {
  const base = normalize(settings, limit);
  if (base.formation !== 'free') invalid('指定编队不允许自主调配，仅自由组队可用');
  if (!(locked instanceof Set)) invalid('请提供忙碌或未交接席位集合 locked');
  if (!Array.isArray(roster)) invalid('完整编队 roster 必须是数组');
  if (roster.length > base.ceiling) invalid(`调配后成员数量不能超过已授权额度 ${base.ceiling}`);
  const current = new Map(base.members.map(m => [m.id, m]));
  const members = readList(roster, '完整编队', (raw, index) => {
    const label = `第 ${index + 1} 位成员`;
    if (!isRecord(raw)) invalid(`${label}必须是对象`);
    if (Reflect.ownKeys(raw).some(key => !ROSTER_FIELDS.includes(key))) {
      invalid(`${label}仅允许 id、role、parent 和可选 duty，不能设置模型路由或其他字段`);
    }
    const id = field(raw, 'id', label);
    const old = current.get(id);
    if (!old && locked.has(id)) invalid('不能复用未交接席位');
    return {
      id,
      role: field(raw, 'role', label),
      parent: field(raw, 'parent', label),
      duty: Object.hasOwn(raw, 'duty') ? field(raw, 'duty', label) : old?.duty ?? '',
      route: old?.route ?? null,
    };
  });
  const next = normalize({ ...base, members }, limit);
  const retained = new Map(next.members.map(m => [m.id, m]));
  for (const old of base.members) {
    const replacement = retained.get(old.id);
    if (replacement && sameMember(old, replacement)) continue;
    if (locked.has(old.id)) invalid(`席位 ${old.id} 忙碌或尚未交接，不能改动或移除`);
    if (old.duty || old.route) invalid(`席位 ${old.id} 已指定职责或模型，不能改动或移除`);
  }
  checkFormation(next.members);
  return followEdit(base, next);
}

/**
 * Validate an in-flight edit: only operational controls may change and only
 * direct staff may be appended. Existing members and their order are frozen.
 */
export function liveEdit(before, after, limit = MAX_LIMIT) {
  const previous = normalize(before, limit);
  const next = normalize(after, limit);
  for (const key of FIXED_DURING_RUN) {
    if (previous[key] !== next[key]) {
      invalid(`执行中不能修改 ${key}，仅允许修改 ask、auto、ceiling、parallel、matchParallel、after、report 或增加直属 staff`);
    }
  }
  if (next.members.length < previous.members.length) {
    invalid('执行中不能移除成员');
  }
  for (let index = 0; index < previous.members.length; index += 1) {
    if (!sameMember(previous.members[index], next.members[index])) {
      invalid(`执行中不能修改已有成员 ${previous.members[index].id} 的内容或顺序`);
    }
  }
  for (let index = previous.members.length; index < next.members.length; index += 1) {
    const added = next.members[index];
    if (added.role !== 'staff' || added.parent !== 'lead') {
      invalid('执行中只能增加直属 staff，不能新增 captain 或组内成员');
    }
  }
  return followEdit(previous, next);
}

/**
 * Propose added direct staff. Only commit a larger ceiling after user approval;
 * an automatic expansion must fit the ORIGINAL ceiling, not this proposal's.
 */
export function grow(settings, count, limit = MAX_LIMIT) {
  const base = normalize(settings, limit);
  if (!Number.isInteger(count) || count < 1) invalid('增员数量 count 必须是正整数');
  const total = base.members.length + count;
  if (total > limit) {
    invalid(`增员后成员数量为 ${total}，超过上限 ${limit}`);
  }
  const members = [...base.members];
  const used = new Set(members.map((member) => member.id));
  for (let i = 1; members.length < total; i += 1) {
    const id = `s${i}`;
    if (!used.has(id)) members.push(seat(id));
  }
  return followEdit(base, { ...base, members, ceiling: Math.max(base.ceiling, total) });
}

function checkRoutes(routes) {
  const seen = new Set();
  return readList(routes, '可用路由 routes', (raw, index) => {
    const label = `第 ${index + 1} 条可用路由`;
    const { provider, model } = checkPair(raw, label);
    const efforts = readList(field(raw, 'efforts', label), `${label}.efforts`,
      (value, i) => routeText(value, `${label}.efforts[${i}]`));
    if (new Set(efforts).size !== efforts.length) invalid(`${label} 的推理强度存在重复值`);
    const key = `${provider}\0${model}`;
    if (seen.has(key)) {
      invalid(`可用路由 routes 中存在重复的 provider/model：${provider}/${model}`);
    }
    seen.add(key);
    return { provider, model, efforts };
  });
}

/**
 * Resolve exactly one supported route. A member override is complete: an omitted
 * effort stays omitted (model default), never silently copied from the leader.
 */
export function routeFor(member, leader, routes) {
  if (!isRecord(member)) invalid('成员必须是对象');
  const route = field(member, 'route', '成员');
  const supported = checkRoutes(routes);
  const chosen = route === null ? checkRoute(leader, '总负责人路由') : checkRoute(route, '成员路由');
  const matched = supported.find(
    (route) => route.provider === chosen.provider && route.model === chosen.model,
  );
  if (!matched) {
    throw new Error(`不支持的模型路由：${chosen.provider}/${chosen.model}（可用路由中没有精确匹配项）`);
  }
  if (chosen.reasoningEffort !== undefined &&
      !matched.efforts.includes(chosen.reasoningEffort)) {
    throw new Error(
      `不支持的推理强度：${chosen.reasoningEffort}（模型 ${chosen.provider}/${chosen.model} 不支持该档位）`,
    );
  }
  return chosen;
}

function checkScope(path, listLabel, index) {
  const label = `${listLabel}第 ${index + 1} 项`;
  if (typeof path !== 'string') invalid(`${label}必须是字符串路径`);
  // Match DSH's writeScope syntax, then reject globs and Windows aliases.
  const normalized = path.replaceAll('\\', '/').replace(/^\.\//u, '').replace(/\/+$/u, '');
  const segments = normalized.split('/');
  if (segments[0] === '~' || /[\x00-\x1f<>:"|]/u.test(normalized) ||
      segments.some((segment) => !segment || /[. ]$/u.test(segment) ||
        /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/iu.test(segment))) {
    invalid(`无效的工作区相对路径：${JSON.stringify(path)}（不允许绝对路径、越界路径或无效的文件名）`);
  }
  if (/[*?\[\]{}]|[!+@]\(/u.test(normalized)) {
    invalid(`工作区相对路径不能包含通配符：${JSON.stringify(path)}`);
  }
  // Windows 文件系统路径不区分大小写；在这里统一按小写比较。
  return normalized.toLowerCase();
}

/**
 * Whether two write-scope lists share a path prefix, case-insensitively.
 * An empty list is read-only and does not conflict. Both lists are validated.
 */
export function overlap(pathsA, pathsB) {
  const left = readList(pathsA, '第一组写入范围', (path, i) => checkScope(path, '第一组写入范围', i));
  const right = readList(pathsB, '第二组写入范围', (path, i) => checkScope(path, '第二组写入范围', i));
  if (left.length === 0 || right.length === 0) return false;
  return left.some((a) => right.some((b) =>
    a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)));
}

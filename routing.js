import {routeFor} from './policy.js';

// A complete command, never a substring. Do not remove spaces inside ids, model
// names or effort values. Duty selectors are explicit exact labels, not search.
const targetPattern = /^(?:请|帮我)? *(?:把|将|让)? *(?:蜂群 *)?(?:(全部|全体|所有)(?:成员|席位|智能体)?|([sc][1-9]\d?(?: *(?:、|和|,|，) *[sc][1-9]\d?)*)|(?:职责|岗位) *[：:] *([\p{L}\d_-]{1,40}) +) *(?:的 *)?(.+)$/iu;
const personnel = /^(?:请 *)?(?:把|将|让) *([\p{L}\d_-]{1,36})人员 *的 *((?:推理强度|推理档位) *.+)$/u;
const counted = /^(?:请 *)?(?:把|将|让)? *(两|[一二三四五六七八九十]|1[0-6]|[1-9]) *(?:个|名) *([\p{L}\d_-]{2,36}?) *((?:改成|改为|调为|调到|设为|升到|降到) *(?:low|med|medium|high|xhigh|max))$/u;
const counts={一:1,两:2,二:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10};
const ambiguousDuty=/举例|示例|引用|如果|是否|假设|转发|转述|建议|开工|请问|不要|能否|说|这些|那些|这个|那个|他们|它们|她们|我们|你们|刚才|上面|下面|所有|全部|全体|^([他她它你我这那]|人|成员|人员|智能体|席位|员工|同事|组员|执行员|组长|代理|下属|模型|岗位|职责)$/u;
const change = /^(?:切换到|切换为|改为|调为|调到|改成|换成|换为|设为|设成|调整为|使用|用|切到|换到|升到|降到) */u;
const level = /^(?:推理(?:强度|档位)?|强度|档位|effort) */iu;
const modelPair = /^([\w][\w.+:/-]{0,255})(?: +(?:推理强度 *|推理档位 *)?([a-z][\w-]{0,30}))?$/iu;
const effortId = /^[a-z][\w-]{0,30}$/iu;
export function routeCommand(text) {
  if (typeof text!=='string' || text.length>500 || /[^\p{L}\d _+./:：,，、!！。　-]/u.test(text)) return null;
  const line=text.replaceAll('　',' ').trim().replace(/[!！。]$/u,'');
  const match=targetPattern.exec(line);
  let target,rest;
  if (match) {
    const [,all,ids,duty]=match;
    target=all ? {all:true} : ids ? {ids:ids.toLowerCase().split(/ *(?:、|和|,|，) */u)} : {duty};
    rest=match[4];
  } else {
    const person=personnel.exec(line), batch=counted.exec(line);
    if (person) {target={duty:person[1],personnel:true};rest=person[2];}
    else if (batch) {target={duty:batch[2],count:counts[batch[1]]??Number(batch[1])};rest=batch[3];}
    else return null;
  }
  if (target.duty && ambiguousDuty.test(target.duty)) return null;
  const body=rest.replace(/^都 */u,'');
  if (/^(?:模型 *)?(?:恢复|改回|切回|重新)?跟随(?: *(?:总管|总负责人|leader)(?: *的 *模型(?:配置)?)?)?$/iu.test(body)) return {target,follow:true};
  if (/^(?:提高|降低) *(?:一|1) *个? *(?:推理)?档位$/u.test(body)) return {target,delta:body.startsWith('提高')?1:-1};
  const adjustment=body.replace(level,'');
  if (/^(?:升|降)(?:一|1)?档$/u.test(adjustment)) return {target,delta:adjustment.startsWith('升')?1:-1};
  const value=adjustment.replace(change,'');
  if (value!==adjustment && effortId.test(value) && (body!==adjustment || /^(?:low|med|medium|high|xhigh|max)$/iu.test(value))) return {target,effort:value};
  if (body!==adjustment) return null;
  const model=body.replace(/^模型 */u,'');
  const name=model.replace(change,'');
  if (name===model) return null;
  const parts=modelPair.exec(name);
  if (!parts || (body===model && !parts[1].includes('/') && !/^(?:换成|换为|切换到|切换为|使用|用)/u.test(body))) return null;
  return {target,model:parts[1],...(parts[2]?{effort:parts[2]}:{})};
}

export function sameRoute(a,b) {
  return a?.provider===b?.provider && a?.model===b?.model && a?.reasoningEffort===b?.reasoningEffort;
}

export function effectiveRoute(slot,leader,autoEffort) {
  const route=slot.route ?? leader;
  if (!route) return null;
  const {provider,model}=route;
  const reasoningEffort=(!slot.route && autoEffort) || route.reasoningEffort;
  return {provider,model,...(reasoningEffort!==undefined?{reasoningEffort}:{})};
}

export function seatState(slot,leader,member,automatic,following) {
  const {id,role,parent,duty,route}=slot;
  const autoEffort=route ? null : automatic ?? null;
  const activeRoute=member?.active ? member.route ?? null : null;
  const target=effectiveRoute(slot,leader,autoEffort);
  return {id,role,parent,duty:duty.slice(0,180),locked:!!(route || duty.trim()),configuredRoute:route,
    activeRoute,effectiveRoute:target,pendingRoute:activeRoute && !sameRoute(target,activeRoute) ? target : null,
    routeSource:route?'manual':autoEffort?'auto':'follow',autoEffort,followLocked:!!following};
}

function resolveSeats(members,target) {
  if (target.all) return new Set(members.map(m=>m.id));
  if (target.duty) {
    const hits=members.filter(m=>m.duty.trim()===target.duty || (target.personnel && m.duty.trim()===`${target.duty}人员`));
    if (hits.length!==(target.count??1)) throw new Error('职责未精确匹配指定数量的席位，请明确指定席位 ID');
    return new Set(hits.map(m=>m.id));
  }
  const ids=new Set(target.ids);
  if (!ids.size || ids.size!==target.ids.length || [...ids].some(id=>!members.some(m=>m.id===id))) throw new Error('席位不存在或重复，请核对后重试');
  return ids;
}

const rank=['none','minimal','low','medium','high','xhigh','max'];
const canonical=e=>e==='med'?'medium':e;
export function effortFor(route,routes,effort,delta) {
  const supported=routes.find(r=>r.provider===route?.provider && r.model===route?.model)?.efforts;
  if (!supported) throw new Error('不支持的模型路由，请查看可用模型');
  if (delta) {
    const current=rank.indexOf(canonical(route.reasoningEffort));
    if (current<0 || !supported.includes(route.reasoningEffort)) throw new Error('当前档位不明确，请指定具体推理档位');
    for (let i=current+delta;i>=0 && i<rank.length;i+=delta) {
      const next=supported.filter(id=>canonical(id)===rank[i]);
      if (next.length===1) return next[0];
      if (next.length>1) break;
    }
    throw new Error('无明确的相邻可用档位，请指定具体推理档位');
  }
  if (typeof effort==='string' && supported.includes(effort)) return effort;
  const alternative=effort==='med'?'medium':effort==='medium'?'med':null;
  if (alternative && supported.includes(alternative)) return alternative;
  throw new Error(`不支持的推理强度：${route.provider}/${route.model} 可用档位 ${supported.join('、')||'无'}`);
}

// Build and validate every affected selection before committing any of them.
export function manualRoutes(settings,command,leader,routes,automatic) {
  const ids=resolveSeats(settings.members,command.target);
  let selected;
  if (command.model) {
    const hits=routes.filter(r=>r.model===command.model || `${r.provider}/${r.model}`===command.model);
    if (routes.some(r=>r.provider===command.model)) throw new Error('服务商名称不是明确的模型，请用完整 provider/model 指定');
    if (hits.length!==1) throw new Error('模型不可用或不唯一，请按面板的完整 provider/model 指定');
    const [{provider,model}]=hits;
    selected={provider,model};
  }
  const members=settings.members.map(slot=>{
    if (!ids.has(slot.id)) return slot;
    if (command.follow) {
      routeFor({route:null},leader,routes);
      return {...slot,route:null};
    }
    const route={...(selected ?? effectiveRoute(slot,leader,automatic.get(slot.id)))};
    if (command.effort || command.delta) route.reasoningEffort=effortFor(route,routes,command.effort,command.delta);
    return {...slot,route:routeFor({route},leader,routes)};
  });
  return {settings:{...settings,members},ids};
}

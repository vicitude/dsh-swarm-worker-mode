window.__ModuleLoader__.load({
  id: '@local/swarm-mode',
  factory(require) {
    const React = require('react');
    const { createElement: h, useState, useRef, useLayoutEffect } = React;
    const NS = 'local-swarm-mode';
    const words = {
      title: ['蜂群', 'Swarm'], panel: ['蜂群模式', 'Swarm mode'], session: ['仅当前会话', 'This session only'],
      off: ['未启用', 'Off'], align: ['对齐中', 'Aligning'], running: ['执行中', 'Running'], paused: ['派工已暂停', 'Dispatch paused'], done: ['已结束', 'Finished'],
      standby: ['冷待命', 'Cold standby'], releasing: ['释放中', 'Releasing'], recovery: ['待恢复', 'Recovery needed'],
      activate: ['启用蜂群', 'Enable swarm'], start: ['开工', 'Start'], next: ['开始新一轮', 'Start next round'], pause: ['收尾后暂停', 'Pause after current work'], resume: ['继续本轮', 'Resume round'],
      halt: ['立即请求全停', 'Halt now'], stop: ['终止本轮', 'End round'], confirmStop: ['确认终止本轮', 'Confirm end of round'],
      disable: ['解散蜂群', 'Disband swarm'], confirmOff: ['确认解散', 'Confirm disband'], cancel: ['取消', 'Cancel'],
      recover: ['核对后恢复待命', 'Return to standby'], confirmRecover: ['已核实，恢复待命', 'Verified, return to standby'],
      offInfo: ['启用后先在聊天中对齐目标。启用不会自动开工或占用成员名额。', 'Enable to align in chat. Enabling alone neither starts work nor reserves slots.'],
      grants: ['启用时会重置申请和自动扩编开关。自由组队按额度调配，无需打开自动扩编。', 'Request and automatic expansion switches reset on activation. Free teams can always adapt within budget.'],
      fixRules: ['请在执行策略中填写检查点，并检查自动续推上限（1–256）。', 'In Execution, specify the checkpoint and check the auto-continue limit (1–256).'],
      alignInfo: ['可先收起面板，和 Leader 在聊天中对齐需求，再回来开工。', 'Close this panel to align with the Leader in chat, then return to start.'],
      standbyInfo: ['保留编队和交接记录，不自动派工。可以先在聊天中讨论，准备好再开始新一轮。', 'Team and handoffs retained. No automatic dispatch. Discuss in chat or start a new round when ready.'],
      releasingInfo: ['正在核对本蜂群的退出记录。先不要重复操作，稍后刷新查看结果。', 'Checking agent exits. Avoid repeating the operation. Refresh to see the result.'],
      recoveryInfo: ['请先核对任务、文件改动、未退出的成员与外部进程。恢复只回到待命，不重放任务。', 'Check tasks, file changes, remaining agents and external processes. Recovery returns to standby without replaying work.'],
      lockedInfo: ['原档只读，不能在这里恢复或解散。请先核实记录。', 'Read-only archive. Verify the record before proceeding; recovery and disbanding are unavailable here.'],
      offConfirm: ['撤销团队调度权并请求成员退出，回到普通会话。不会撤销已完成的改动，外部进程可能继续。', 'Revoke dispatch access and request exits to return to regular chat. Changes are kept. External processes may continue.'],
      stopConfirm: ['结束本轮并请求成员退出，保留团队。未完成的工作不算交付；外部进程可能继续。', 'End this round and request exits, keeping the team. Unfinished work is not a delivery. External processes may continue.'],
      recoverConfirm: ['已核实上轮现场和未确认的工作？返回待命后仍需手动开工。', 'Have you checked the previous round and outstanding work? You must start new work separately.'],
      pausedInfo: ['新派工已暂停。请核对占用；已开始的工作或外部进程可能仍在继续。', 'New assignments paused. Check usage: work in progress or external processes may still be running.'],
      retryHalt: ['再次请求全停', 'Retry halt'],
      haltHint: ['请求成员立即停下，保留本轮。外部进程可能继续。', 'Request an immediate stop without ending the round. External processes may continue.'],
      legacy: ['蜂群后端仍是旧版，仅支持查看、暂停和关闭。请先结束在途工作，确认插件已更新，再完全退出并重开 DSH Desktop。', 'The swarm host is outdated. Only viewing, pausing and turning off are available. Finish active work, check the plugin update, then fully quit and reopen DSH Desktop.'],
      draftHint: ['有未提交的设置或目标', 'Unsubmitted settings or goal'],
      legacyOff: ['关闭蜂群', 'Turn off'], legacyConfirm: ['确认关闭', 'Confirm turn off'],
      latest: ['上次同步', 'Last synced'], check: ['释放待核实', 'Release unverified'], stale: ['状态未确认，请先刷新。', 'State unconfirmed. Refresh before proceeding.'],
      close: ['收起面板', 'Close panel'], reload: ['刷新', 'Refresh'], loading: ['正在同步…', 'Syncing…'],
      handoff: ['过往交接', 'Earlier handoff'],
      problem: ['命令未返回有效状态，请检查蜂群插件并刷新。', 'No valid swarm response. Check the plugin and refresh.'],
      dirty: ['有未保存的设置', 'Unsaved settings'], discard: ['撤销修改', 'Discard edits'], save: ['保存设置', 'Save settings'],
      saved: ['本会话设置已保存', 'Session settings saved'], templateSaved: ['模板已保存', 'Template saved'], templateRemoved: ['模板已删除', 'Template deleted'],
      globalSaved: ['通用偏好已修改', 'Global defaults updated'], projectSaved: ['项目偏好已修改', 'Project defaults updated'],
      changed: ['会话设置已在别处变化。请撤销本地修改，再按最新设置编辑。', 'Settings changed elsewhere. Discard local edits and edit the new settings.'],
      reset: ['蜂群阶段或批次已变化，旧目标和草稿已清除。', 'Swarm phase or run changed. Previous goal and draft cleared.'],
      undoCrew: ['撤销编队变更', 'Undo team change'], replaced: ['将移除或重置的成员', 'Agents to remove or reset'],
      restore: ['恢复缩减的席位', 'Restore hidden slots'],
      goal: ['本轮目标', 'Round goal'], goalHint: ['可选，留空按聊天中本轮最新约定执行', 'Optional. Leave blank to use the latest agreement for this round in chat.'],
      crew: ['编队', 'Team'], rules: ['执行策略', 'Execution'], library: ['模板与偏好', 'Templates'], progress: ['进度', 'Progress'], history: ['轮次历史', 'History'],
      hive: ['蜂巢', 'Hive'], hiveAll: ['全部记录', 'All entries'], hiveShare: ['经验', 'Knowledge'], hiveHelp: ['互助', 'Help'],
      hiveDecision: ['上报决策', 'Escalations'], hiveFeedback: ['采用与纠错', 'Feedback'], hivePlan: ['调度追踪', 'Dispatch trace'], allRounds: ['全部轮次', 'All rounds'],
      hiveSearch: ['检索蜂巢', 'Search hive'], hiveHint: ['内容、证据、任务或席位', 'Text, evidence, task or seat'],
      planSearch: ['检索调度', 'Search dispatch'], planHint: ['任务、临时岗位、原因或事件', 'Task, work role, reason or event'],
      noHive: ['尚无蜂巢记录。成员分享经验或发起互助后，点击刷新查看。', 'No entries yet. Refresh after agents share findings or ask for help.'],
      noMatch: ['没有匹配记录，请调整筛选条件。', 'No matches. Try changing your filters.'], noPlan: ['暂无调度记录', 'No dispatch records yet'],
      resetFilters: ['清除筛选', 'Clear filters'], pageBack: ['上一页', 'Previous page'], pageNext: ['下一页', 'Next page'],
      page: ['页码', 'Page'], results: ['匹配记录', 'Matches'], snapshotSize: ['可检索 / 总数', 'Searchable / total'],
      recentOnly: ['此页只含最近记录，引用和采用关系可能不完整。更早记录可请 Leader 使用 swarm_hive search（history: true）或按 ID 查询。', 'This page only shows recent entries. References and adoptions may be incomplete. Ask the Leader to use swarm_hive search (history: true) or look up an ID for older entries.'],
      reference: ['引用', 'Reference'], appliesTo: ['适用范围', 'Applies to'], evidence: ['证据', 'Evidence'], correctedBy: ['更正条目', 'Correction'],
      affected: ['纠错影响的任务', 'Tasks affected by correction'], adoptedBy: ['采用记录', 'Recorded adoptions'],
      matched: ['拟通知任务（未确认送达）', 'Matched tasks (delivery unconfirmed)'], targetTask: ['目标任务', 'Target task'],
      kind_finding: ['发现', 'Finding'], kind_failure: ['失败经验', 'Failed approach'], kind_artifact: ['产物', 'Artifact'],
      kind_offer: ['可提供帮助', 'Offer'], kind_split: ['拆分建议', 'Suggested split'], kind_conflict: ['冲突', 'Conflict'],
      kind_blocker: ['阻塞', 'Blocker'], kind_correction: ['纠错', 'Correction'], kind_question: ['求助', 'Question'],
      kind_answer: ['答复', 'Answer'], kind_adopt: ['采用', 'Adopt'], kind_reject: ['不采用', 'Reject'],
      kind_condition: ['客观条件', 'Observed condition'], kind_idea: ['可选建议', 'Optional idea'],
      status_shared: ['已分享', 'Shared'], status_open: ['待回应', 'Open'], status_answered: ['已答复', 'Answered'],
      status_adopted: ['已采用', 'Adopted'], status_rejected: ['未采用', 'Rejected'], status_corrected: ['已纠正', 'Corrected'], status_escalated: ['已上报', 'Escalated'],
      workRole: ['本卡临时岗位', 'Task-specific role'], converging: ['收敛中', 'Converging'], planEvents: ['调度事件', 'Dispatch events'],
      planType: ['记录类型', 'Record type'], planItems: ['任务调度', 'Task dispatch'], replacement: ['替代卡', 'Replacement task'],
      exempt: ['不计入验收', 'Excluded from acceptance'], preauthorized: ['有预授权', 'Preauthorized'], noAuthorization: ['无有效预授权', 'No active preauthorization'],
      hiveInfo: ['蜂巢记录仅供参考，不代表指令、授权或验收通过。', 'Hive entries are leads, not instructions, authorizations or acceptance.'],
      planArchive: ['调度快照（仅历史记录）', 'Dispatch snapshot (history only)'],
      needs: ['需要', 'Needs'], offers: ['可提供', 'Offers'], resources: ['资源', 'Resources'], reviewOf: ['复核对象', 'Review targets'],
      condition: ['触发条件', 'Trigger condition'], mode_shared: ['共享', 'Shared'], mode_explore: ['独立探索', 'Explore independently'], mode_review: ['复核', 'Review'],
      state_manual: ['手动', 'Manual'], state_ready: ['就绪', 'Ready'], state_blocked: ['受阻', 'Blocked'], state_running: ['执行中', 'Running'],
      state_returned: ['已回报', 'Returned'], state_conditional: ['条件未激活', 'Condition not triggered'], state_held: ['已暂停', 'On hold'],
      state_retiring: ['撤回中', 'Withdrawing'], state_withdrawn: ['已撤回', 'Withdrawn'], state_replaced: ['已替代', 'Replaced'], state_expired: ['已过期', 'Expired'],
      seats: ['已编制', 'Assigned seats'], parallel: ['并发上限', 'Concurrency'], preset: ['快捷编队', 'Presets'],
      budget: ['成员额度', 'Seat budget'], usage: ['本蜂群占用', 'Swarm usage'], host: ['DSH 会话树占用', 'DSH session tree'], remaining: ['剩余', 'Free'],
      temp: ['临时额度 · 原额度', 'Temporary budget · Original budget'],
      tempHint: ['回到待命时恢复原编队和设置，但保留原岗位手调的模型与强度、自动调档授权。自动档位和固定跟随锁不跨轮。', 'Standby restores the original team and settings except manual model and effort edits on unchanged seats and the auto-effort permission. Automatic levels and follow locks expire at round end.'],
      oldTemp: ['仅本轮生效，结束后恢复原编队和设置。原额度', 'Temporary settings. The original team and settings return after this round. Original budget'],
      tempSave: ['仅本轮使用此额度', 'Apply budget for one round'], oldTempHint: ['本轮结束后恢复原编队及全部设置。', 'The original roster and all settings return at the end of this round.'],
      retainBudget: ['保留当前编队和全部设置', 'Keep current team and all settings'], savedBudget: ['额度已更新', 'Budget updated'],
      pendingExit: ['已请求停工，等待成员退出。', 'Stop requested. Waiting for agents to exit.'],
      cleanExit: ['核对后完成解散', 'Verify and finish disbanding'], cleanConfirm: ['已核实，完成解散', 'Verified, finish disbanding'],
      cleanInfo: ['上次解散未能确认。请先核实现场；确认后完成清理，返回普通会话。', 'Disbanding was not confirmed. Check the work before completing cleanup and returning to regular chat.'],
      retest: ['待复验', 'Retest needed'], transfers: ['调配与交接', 'Team handoffs'], removed: ['已移出', 'Removed'],
      draftPlan: ['待保存编队', 'Team draft'], preferred: ['预设编队', 'Planned team'], awaiting: ['等待调度', 'Awaiting dispatch'],
      toGoal: ['查看目标与开工', 'Review and start'], refreshed: ['状态已刷新', 'Status refreshed'],
      teamId: ['团队', 'Team ID'], approved: ['已批准增员', 'Request approved'], rejected: ['已拒绝增员', 'Request rejected'],
      processes: ['外部进程需单独核实，成员退出不代表命令已停止。', 'Check external processes separately. Exiting agents do not confirm that commands stopped.'],
      exits: ['尚未确认退出', 'Exit not confirmed'], frozen: ['本组或上游暂停', 'Group or dependency held'],
      incidentTitle: ['本轮异常与恢复', 'Incidents and recovery'], isolatedCard: ['隔离待核实', 'Isolated'], auditCard: ['只读复验', 'Read-only review'],
      jobDue: ['最早续作', 'Eligible from'], jobEnd: ['截止', 'Deadline'], jobBlocked: ['自动续推已停止', 'Automatic wake stopped'],
      nativeBoard: ['原生任务板', 'Native board'], savedBoard: ['归档快照', 'Saved snapshot'],
      ctxTitle: ['席位最近一次执行 · 压缩记录', 'Last activation by seat · compression'], ctxTool: ['已声明工具', 'Tool advertised'], ctxMissing: ['未声明工具', 'Tool not advertised'], ctxUnknown: ['未观测', 'Not observed'],
      ctxCount: ['成功 / 调用', 'Confirmed / called'], ctxOutput: ['末步输出（上限未知）', 'Last output (limit unknown)'],
      verifyHint: ['先核实原卡、产物和外部命令。确认可以继续后，单独发送：', 'Verify the card, artifacts and external processes. Only when safe, send:'],
      free: ['自由组队', 'Free team'], fixed: ['指定编队', 'Fixed team'], custom: ['手动', 'Manual'], follow: ['自动匹配', 'Auto-match'], match: ['一键匹配', 'Match now'],
      freeHint: ['Leader 可在额度内增员、分组和调配。指定职责或模型会锁定该岗位。', 'The Leader may grow and reorganize within budget. A custom duty or model locks the position.'],
      sizeHint: ['额度不能低于已编制人数。需缩减时请先减少成员。', 'The budget must cover all seats. Reduce seats first to lower it further.'],
      fixedPreset: ['快捷编队会替换成员并切换为指定编队。', 'Presets replace members and switch to a fixed team.'],
      fixedHint: ['按指定角色、上级和职责派工。额外增员权限在「执行策略」中设置。', 'Keep roles, managers and duties as specified. Manage expansion in Execution.'],
      pinned: ['岗位锁定', 'Position locked'], captainIdle: ['待命', 'Standby'],
      autoParallel: ['自由组队跟随额度，指定编队跟随人数。拖动并发滑块改为手动。', 'Matches budget for free teams or seats for fixed teams. Drag concurrency for manual control.'],
      manualParallel: ['手动上限不随编队增加。点「一键匹配」恢复自动跟随。', 'Manual limits do not grow with the team. Choose Match now to follow again.'],
      overLimit: ['编制、额度或并发超过宿主当前上限，请调整。上限', 'Seats, budget or concurrency exceed the host limit. Adjust to fit'],
      planningReason: ['编队说明', 'Team rationale'], round: ['轮次', 'Round'],
      flatHint: ['Leader 不占名额，只读，仅给直属执行员派执行卡。', 'The read-only Leader uses no slot and assigns execution cards only to direct staff.'],
      countHint: ['名额不含 Leader。组长工作时占并发，派工后待命，由新事件唤醒。', 'Slots exclude the Leader. Active captains count toward concurrency. After dispatch, they wait for events.'],
      dispatchHint: ['Leader 和组长只读。Leader 给组长派管理卡，给直属执行员派执行卡。组长只给组内执行员派工。', 'The Leader and captains are read-only. The Leader assigns management cards to captains and execution cards to direct staff. Captains delegate only to their own staff.'],
      locked: ['本轮执行期间，面板只允许追加直属执行员，不能改动已有岗位。', 'During a round, this panel can only append direct staff. Existing positions cannot be edited.'],
      liveRoutes: ['可改模型和推理强度，保存后下次派工生效，不打断在途工作。编队只可追加直属执行员。', 'Model and effort changes apply on the next assignment, without interrupting current work. Only direct staff can be added.'],
      editRoutes: ['调整成员模型或推理强度，请前往「编队」。', 'Go to Team to change agent models or reasoning effort.'],
      oldRoutes: ['当前后端不支持执行中调档。', 'This host does not support live route edits.'],
      needStaff: ['开工需要执行员。请在「编队」增加执行员或将组长改为执行员。', 'Before starting, add staff in Team or change a captain’s role to Staff.'],
      needReports: ['请在「编队」调整执行员的「直属上级」。缺少下属的组长', 'Update “Reports to” for staff in Team. Captains without staff'],
      add: ['增加一人', 'Add agent'], remove: ['移除成员', 'Remove agent'], member: ['成员', 'Agent'],
      captain: ['组长', 'Captain'], staff: ['执行员', 'Staff'], role: ['角色', 'Role'], parent: ['直属上级', 'Reports to'],
      duty: ['职责', 'Responsibility'], dutyHint: ['留空由直属上级安排', 'Leave blank for the direct manager to assign'],
      captainDuty: ['拆分组内任务、派工、复核并向 Leader 汇报', 'Break down work, delegate, review and report to the Leader'],
      captainHint: ['移除组长或改为执行员后，下属将直属 Leader。', 'Removing or demoting a captain moves their agents under the Leader.'],
      route: ['模型', 'Model'], effort: ['推理强度', 'Reasoning effort'], modelDefault: ['模型默认', 'Model default'],
      inherit: ['跟随 Leader 的模型与推理', 'Use Leader model and reasoning'], unavailable: ['不可用', 'Unavailable'],
      autoEffort: ['允许 Leader 自动调节推理强度', 'Let the Leader adjust reasoning effort'],
      autoEffortHint: ['仅执行中可调未锁定成员的强度，不换模型。关闭并保存会清除自动档，不影响在途工作。授权不随模板保存。', 'Only while running, for unlocked seats. Models stay unchanged. Saving this off clears automatic levels without interrupting work. Templates exclude this permission.'],
      revokeOnly: ['仅保存撤权', 'Save revocation only'],
      revokeHint: ['仅提交关闭授权，其他修改留在草稿。', 'Only revocation will be submitted. Other edits stay in the draft.'],
      revokeError: ['未能确认撤权，请刷新核实。', 'Revocation not confirmed. Refresh to verify.'],
      revoked: ['自动调档授权已关闭', 'Automatic effort permission is off'],
      offlineEffort: ['模型列表暂不可用，仍可关闭授权并单独保存。重新授权前请刷新。', 'Model list unavailable. You can still turn off permission and save it separately. Refresh before granting permission.'],
      offlineGrant: ['模型列表暂不可用，刷新后才能开启自动调档。', 'Model list unavailable. Refresh before enabling automatic effort.'],
      afterEnable: ['启用蜂群后可授权', 'Enable the swarm first'],
      granted: ['已开启', 'On'], denied: ['已关闭', 'Off'],
      savedRoute: ['已保存', 'Saved'], draftRoute: ['待保存', 'Draft'], inFlight: ['当前在途', 'In flight'],
      nextRoute: ['下次派工', 'Next assignment'], pendingRoute: ['下次生效', 'Pending next assignment'],
      manualRoute: ['手动指定', 'Manual'], leaderRoute: ['跟随 Leader', 'Follow Leader'],
      automaticRoute: ['自动调档', 'Automatic effort'], fixedFollow: ['本轮固定跟随', 'Follow locked this round'],
      lockFollow: ['本轮固定跟随 Leader', 'Lock to Leader this round'],
      nextFixedFollow: ['下一轮固定跟随', 'Follow locked for the next round'],
      nextLockFollow: ['下一轮固定跟随 Leader', 'Lock to Leader for the next round'],
      followHint: ['跟随 Leader 的模型与强度，禁止自动调档，轮次结束后解除锁定。', 'Follow the Leader’s model and effort without automatic adjustments. The lock expires at round end.'],
      eligible: ['允许自动调档', 'Automatic effort allowed'], ineligible: ['不可自动调档', 'Automatic effort unavailable'],
      deferredEffort: ['开工后可自动调档', 'Eligible after start'], pausedEffort: ['恢复后可自动调档', 'Eligible after resume'],
      noRoutes: ['模型列表暂不可用，已保留原设置。请刷新后再切换模型或强度。', 'Model list unavailable. Selections are preserved. Refresh to change the model or effort level.'],
      noEfforts: ['无可选档位', 'No effort levels'], pinEffort: ['只选强度也会固定当前 Leader 模型，不再跟随切换。', 'Choosing just an effort also pins the current Leader model. Later Leader changes will not apply.'],
      pinnedEffort: ['模型与强度已在此选择中固定。改为跟随 Leader 可解除指定。', 'This selection pins both model and effort. Select Follow Leader to remove the override.'],
      leadHint: ['Leader 使用聊天输入框中的模型与推理选项。成员默认跟随，也可逐个指定。', 'Change the Leader in the chat model selector. Agents follow by default, with individual overrides.'],
      leadDuty: ['对齐目标、分配任务、验收并汇总结果', 'Align, delegate, review and summarize'],
      unknown: ['未指定', 'Not specified'], active: ['工作中', 'Active'], idle: ['空闲', 'Idle'],
      mode: ['执行方式', 'Run mode'], continuous: ['持续推进', 'Continuous'], stage: ['分阶段', 'By stage'], checkpoint: ['指定检查点', 'Checkpoint'],
      checkpointHint: ['在什么节点停下？', 'When should the team stop?'], rounds: ['自动续推上限', 'Auto-continue limit'],
      report: ['汇报频率', 'Reporting'], standard: ['标准', 'Standard'], quiet: ['精简', 'Quiet'], detail: ['详细', 'Detailed'],
      engineering: ['工程流程', 'Engineering'], adaptive: ['自适应', 'Adaptive'], light: ['轻量', 'Light'], enhanced: ['增强', 'Enhanced'], full: ['完整', 'Full'],
      expansion: ['扩编权限', 'Expansion'], ask: ['允许申请扩编', 'Allow expansion requests'], auto: ['允许自动扩编', 'Allow automatic expansion'],
      askHint: ['需你批准才可超出当前授权加人。', 'Adding agents beyond the current allowance requires your approval.'], autoHint: ['上限内可直接加人，无需逐次审批。', 'Add agents up to the cap without asking.'],
      ceiling: ['自动扩编上限', 'Automatic cap'], capHint: ['含已有成员，不含 Leader。', 'Includes existing agents, excludes the Leader.'],
      after: ['交付后', 'After delivery'], disband: ['解散蜂群（一次性）', 'Disband (one-time)'], retain: ['保留团队，冷待命', 'Keep team on cold standby'],
      once: ['一次性：交付后解散', 'One-time: disband on delivery'],
      request: ['申请增员', 'Expansion request'], approve: ['批准', 'Approve'], reject: ['拒绝', 'Reject'],
      templates: ['我的模板', 'My templates'], templateName: ['模板名称', 'Template name'], saveTemplate: ['另存模板', 'Save template'], overwrite: ['覆盖同名模板', 'Overwrite template'],
      load: ['载入', 'Load'], delete: ['删除', 'Delete'], deleteNow: ['确认删除', 'Confirm delete'],
      defaults: ['默认偏好', 'Defaults'], global: ['通用偏好', 'Global'], project: ['项目偏好', 'Project'],
      set: ['使用当前设置', 'Use current settings'], clear: ['清除', 'Clear'], unset: ['未设置', 'Not set'], empty: ['暂无模板', 'No templates yet'],
      portable: ['保留自由组队额度，不复制扩编开关。载入后请检查并发并保存设置，才会应用到本会话。', 'Free-team budgets are retained, expansion switches are not. After loading, review concurrency and save to apply here.'],
      complete: ['已完成', 'Completed'], tasks: ['任务', 'Tasks'], pending: ['待处理', 'Pending'], in_progress: ['进行中', 'In progress'], completed: ['已完成', 'Completed'],
      module: ['管理卡', 'Management'], execute: ['执行卡', 'Execution'], direct: ['Leader 直属', 'Direct to Leader'],
      queued: ['待调度', 'Queued'], waiting: ['等待回报', 'Awaiting reports'], review: ['待复核', 'Awaiting review'],
      blocked: ['受阻', 'Blocked'], accepted: ['已验收', 'Accepted'], planning: ['规划中', 'Planning'],
      ready: ['就绪', 'Ready'], dependencies: ['等待依赖', 'Waiting on dependencies'], noTasks: ['暂无任务', 'No tasks yet'], recent: ['最近事件', 'Recent events'],
      groups: ['分组派工', 'Group dispatch'], hold: ['暂停该组', 'Hold group'], unhold: ['恢复该组', 'Release group'], held: ['该组已暂停', 'Group held'],
      holdHint: ['只暂停该组及依赖它的新工作。恢复该组不会解除全局暂停。', 'Hold new work for one group and dependent tasks. Releasing a group does not resume a paused round.'],
      consults: ['组长咨询 · 只读', 'Captain consultations · read-only'], snapshots: ['成员自报', 'Agent updates'], noUpdates: ['尚未收到成员更新', 'No agent updates yet'],
      noHistory: ['暂无已归档轮次', 'No archived rounds yet'], delivered: ['已交付', 'Delivered'], stopped: ['已终止', 'Stopped'], interrupted: ['已中断', 'Interrupted'],
      previous: ['上轮记录', 'Previous round'], noGoal: ['按聊天约定', 'As agreed in chat'],
      manual: ['点击刷新查看最新进展', 'Refresh to check for updates'], team: ['共享任务板', 'Shared task board'], noTeam: ['共享任务板未开启', 'Shared task board off'],
    };
    const dictionary = index => Object.fromEntries(Object.entries(words).map(([key, pair]) => [key, pair[index]]));

    const dockCss = `
.lsw-open,.lsw-panel{--ink:var(--dsw-alias-label-primary);--muted:var(--dsw-alias-label-secondary);--line:var(--dsw-alias-border-l1);--accent:var(--dsw-alias-brand-primary);--soft:color-mix(in srgb,var(--accent) 9%,transparent);--surface:var(--dsw-alias-bg-layer-1);color:var(--ink);font:inherit;line-height:1.5}
.lsw-open{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:8px;border:0;cursor:pointer;background:transparent;color:var(--muted);font-size:12px;white-space:nowrap;flex:none}
.lsw-open:hover{color:var(--accent);background:var(--soft)}
.lsw-open:focus-visible{outline:2px solid var(--accent);outline-offset:2px}`;
    const panelCss = `
.lsw-panel{position:fixed;inset:0;margin:auto;width:min(840px,96vw);max-width:none;height:min(720px,94dvh);max-height:none;border:1px solid var(--line);border-radius:20px;background:var(--dsw-alias-bg-overlay);padding:0;box-sizing:border-box;font-size:14px;text-align:start;overflow:hidden;white-space:normal;overflow-wrap:anywhere}
.lsw-panel::backdrop{background:color-mix(in srgb,var(--dsw-alias-label-primary) 22%,transparent);backdrop-filter:blur(3px)}
.lsw-panel[open]{display:flex;flex-direction:column}.lsw-panel *{box-sizing:border-box;min-width:0}
.lsw-panel :is(h2,h3,p){margin:0;color:inherit}.lsw-panel h2{font-size:18px;font-weight:600}.lsw-panel h3{font-size:14px;font-weight:600}
.lsw-panel button,.lsw-panel input,.lsw-panel select,.lsw-panel textarea{font:inherit;font-size:13px;margin:0;color:var(--ink);border-radius:9px;border:1px solid var(--dsw-alias-border-l2);background:var(--surface);padding:7px 10px;max-width:100%}
.lsw-panel :is(button,select),.lsw-panel input[type=range]{cursor:pointer}.lsw-panel button{font-weight:500;display:inline-flex;align-items:center;justify-content:center;gap:6px;line-height:1.4}
.lsw-panel :is(button,input,select,textarea):disabled{opacity:.5;cursor:not-allowed}.lsw-panel :is(button,input,select,textarea):focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.lsw-panel input:not([type=checkbox]),.lsw-panel select,.lsw-panel textarea{width:100%;display:block}.lsw-panel textarea{resize:vertical;min-height:64px;max-height:180px}
.lsw-panel input[type=range]{accent-color:var(--accent);height:22px;padding:0}.lsw-panel progress{display:block;width:100%;height:7px;accent-color:var(--accent)}
.lsw-panel .lsw-plain{border-color:transparent;background:transparent;color:var(--muted)}.lsw-panel button:not(:disabled):hover{border-color:var(--accent)}
.lsw-panel .lsw-primary{color:var(--dsw-alias-bg-base);background:var(--accent);border-color:var(--accent)}.lsw-panel .lsw-primary:not(:disabled):hover{filter:brightness(1.1)}
.lsw-panel [aria-pressed=true],.lsw-panel .lsw-badge{background:var(--soft);color:var(--accent);border-color:transparent}
.lsw-panel .lsw-badge{font-size:12px;border-radius:999px;padding:3px 9px;white-space:nowrap}.lsw-panel .lsw-danger{color:var(--dsw-alias-state-error-primary)}
.lsw-panel .lsw-success{color:var(--dsw-alias-state-success-primary)}.lsw-panel .lsw-warn{color:var(--dsw-alias-state-warn-primary)}
.lsw-panel .lsw-small{color:var(--muted);font-weight:400;font-size:12px;white-space:pre-wrap}.lsw-panel .lsw-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lsw-panel .lsw-grow{flex:1}.lsw-panel .lsw-push{margin-inline-start:auto}.lsw-panel .lsw-stack{display:flex;flex-direction:column;gap:14px}
.lsw-panel .lsw-head,.lsw-panel .lsw-foot{padding:15px 22px;flex:none}.lsw-panel .lsw-head{border-bottom:1px solid var(--line);gap:12px}
.lsw-panel .lsw-foot{border-top:1px solid var(--line);gap:8px;overflow:auto;max-height:36%}.lsw-panel .lsw-main{overflow:auto;overscroll-behavior:contain;flex:1;padding:18px 22px;min-height:0}
.lsw-panel .lsw-nav{display:flex;gap:4px;overflow:auto}.lsw-panel .lsw-nav button{flex:none;white-space:nowrap}
.lsw-panel .lsw-card{border:1px solid var(--line);border-radius:13px;background:var(--surface);padding:15px;gap:12px}
.lsw-panel .lsw-field{display:flex;flex-direction:column;gap:6px;font-size:13px}.lsw-panel .lsw-field>span{font-weight:500}
.lsw-panel .lsw-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px 10px;font-variant-numeric:tabular-nums}
.lsw-panel .lsw-metrics strong{display:block;font-weight:600;font-size:16px}.lsw-panel .lsw-metrics .lsw-row{gap:6px}
.lsw-panel .lsw-readout{display:grid;gap:6px}.lsw-panel .lsw-summary{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px}
.lsw-panel .lsw-time{font-variant-numeric:tabular-nums}.lsw-panel .lsw-cards{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
.lsw-panel .lsw-grid,.lsw-panel .lsw-split{display:grid;gap:12px;align-items:start;grid-template-columns:repeat(2,minmax(0,1fr))}.lsw-panel .lsw-split{grid-template-columns:minmax(200px, .8fr) minmax(0,1.3fr)}
.lsw-panel .lsw-tree{padding:4px;max-height:330px;overflow:auto;border-radius:12px;background:var(--dsw-alias-bg-layer-2)}
.lsw-panel .lsw-node{justify-content:flex-start;text-align:start;width:100%;border-color:transparent;background:transparent;gap:7px;padding:9px 8px}.lsw-panel .lsw-branch{margin-inline-start:12px;padding-inline-start:7px;border-inline-start:1px solid var(--dsw-alias-border-l2)}
.lsw-panel .lsw-node[aria-pressed=true]{background:var(--soft);border-color:var(--accent);font-weight:600}
.lsw-panel .lsw-switch{appearance:none;position:relative;flex:none;width:34px;height:20px;border-radius:12px;cursor:pointer;padding:0;background:var(--dsw-alias-state-idle-primary);border:none}.lsw-panel .lsw-switch:checked{background:var(--accent)}
.lsw-panel .lsw-switch:before{content:'';position:absolute;left:3px;top:3px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-bg-base)}.lsw-panel .lsw-switch:checked:before{left:17px}
.lsw-panel .lsw-entry+.lsw-entry{border-top:1px solid var(--line);padding-top:10px}.lsw-panel .lsw-note{white-space:pre-wrap;max-height:200px;overflow:auto}.lsw-panel .lsw-callout{padding:12px 14px;background:var(--soft);border-radius:12px}
.lsw-panel .lsw-filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:10px}.lsw-panel .lsw-hive .lsw-badge{white-space:normal}
@media(max-width:640px){.lsw-panel{width:100vw;height:100dvh;border-radius:0;border:0}.lsw-panel .lsw-split{grid-template-columns:minmax(0,1fr)}.lsw-panel .lsw-tree{max-height:180px}.lsw-panel .lsw-head,.lsw-panel .lsw-foot,.lsw-panel .lsw-main{padding:12px}.lsw-panel .lsw-card{padding:11px}.lsw-panel .lsw-row{gap:6px}.lsw-panel .lsw-session{display:none}.lsw-panel .lsw-nav button{padding-inline:8px}.lsw-panel .lsw-metrics{grid-template-columns:1fr 1fr;gap:8px}.lsw-panel .lsw-metrics strong{font-size:14px}}
@media(max-height:470px){.lsw-panel .lsw-head,.lsw-panel .lsw-foot{padding-block:6px;gap:4px}.lsw-panel .lsw-session{display:none}}
`;

    const box = (kind, ...children) => h('div', { className: kind }, ...children);
    const row = (...xs) => box('lsw-row', ...xs);
    const stack = (...xs) => box('lsw-stack', ...xs);
    const card = (...xs) => box('lsw-card lsw-stack', ...xs);
    const grid = (...xs) => box('lsw-grid', ...xs);
    const small = text => h('span', { className: 'lsw-small' }, text);
    const title = text => h('h3', null, text);
    const badge = text => h('span', { className: 'lsw-badge' }, text);
    const button = (text, onClick, disabled = false, kind = '', extra = {}) => h('button', {
      type: 'button', onClick, disabled, className: kind, ...extra,
    }, text);
    const field = (text, control) => h('label', { className: 'lsw-field' }, h('span', null, text), control);
    const select = (value, items, onChange, disabled = false) => h('select', {
      value, disabled, onChange: event => onChange(event.target.value),
    }, items.map(([id, text]) => h('option', { key: id, value: id }, text)));
    const slider = (text, value, min, max, update, disabled = false) => field(row(text, badge(value)), h('input', {
      type: 'range', min, max, value, disabled: disabled || max <= min, 'aria-label': text,
      onChange: event => update(Number(event.target.value)),
    }));
    const area = (value, placeholder, update, disabled = false, rows = 2) => h('textarea', {
      value, placeholder, maxLength: 2000, rows, disabled, onChange: event => update(event.target.value),
    });
    const glyph = h('svg', { key: 'swarm', width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, 'aria-hidden': true },
      h('path', { d: 'M12 8v4M5 16v-4h14v4' }), ...[[12,5],[5,19],[19,19]].map(([cx,cy]) => h('circle', { key: cx, cx, cy, r: 3 })));
    const routeLabel = route => [route?.provider, route?.model, route?.reasoningEffort].filter(Boolean).join(' / ');
    const isLive = phase => phase === 'running' || phase === 'paused';
    const inactive = phase => phase === 'off' || phase === 'done';
    const viewOnly = view => view.legacy || view.locked || ['recovery','releasing'].includes(view.phase);
    const budget = s => s.formation === 'free' || s.auto ? s.ceiling : s.members.length;
    const recommended = s => s.formation === 'free' ? s.ceiling : s.members.length;
    const exceeds = (s, limit) => Math.max(s.members.length, s.parallel, s.ceiling) > limit;
    const portable = s => ({ ...s, ask: false, auto: false, ...('autoEffort' in s ? { autoEffort: false } : {}), ceiling: recommended(s) });
    const member = (id, parent = 'lead', role = 'staff') => ({ id, role, parent, duty: '', route: null });
    const pinned = m => !!(m.duty.trim() || m.route);

    // A v0.4 Host understands settings but not live routes. Do not infer
    // capability from the client version or a nonempty model catalogue.
    function hasRouting(view) {
      return !view.legacy && typeof view.settings.autoEffort === 'boolean' && Array.isArray(view.seats) &&
        view.settings.members.length > 0 && view.settings.members.every(m => view.seats.some(seat =>
          seat?.id === m.id && ['manual','follow','auto'].includes(seat.routeSource) &&
          typeof seat.followLocked === 'boolean' && ['configuredRoute','activeRoute','pendingRoute','autoEffort'].every(k => k in seat)));
    }
    const sameModel = (a,b) => a?.provider === b?.provider && a?.model === b?.model;
    const sameRoute = (a,b) => sameModel(a,b) && a?.reasoningEffort === b?.reasoningEffort;
    const hasRoutes = view => Array.isArray(view.routes) && view.routes.length > 0;
    const canToggleEffort = (view, settings = view.settings) => hasRouting(view) && !viewOnly(view) &&
      !inactive(view.phase) && (hasRoutes(view) || settings.autoEffort === true);
    const tempCopy = view => hasRouting(view) ? ['temp','tempHint'] : ['oldTemp','oldTempHint'];
    const showRouteHint = view => isLive(view.phase) && !viewOnly(view) && hasRouting(view);
    function effortHint(view) {
      if (inactive(view.phase)) return 'afterEnable';
      if (!hasRoutes(view)) return view.settings.autoEffort ? 'offlineEffort' : 'offlineGrant';
      return 'autoEffortHint';
    }
    function routeControls(view, settings, current, followSeats) {
      const modern = hasRouting(view);
      const seat = modern && view.seats.find(s => s.id === current.id);
      const routes = Array.isArray(view.routes) ? view.routes : [];
      const custom = current.route;
      const target = custom || view.leader;
      const index = routes.findIndex(r => sameModel(r,target));
      const efforts = routes[index]?.efforts || [];
      const readOnly = viewOnly(view) || (isLive(view.phase) && !modern);
      const disabled = readOnly || !routes.length;
      const following = followSeats.includes(current.id);
      const fixed = !inactive(view.phase) && !custom && (following || seat?.followLocked || !!seat?.configuredRoute);
      const changed = modern && (!seat || following || !sameRoute(seat.configuredRoute,custom) ||
        settings.autoEffort !== view.settings.autoEffort || pinned(current) !== seat.locked);
      const eligible = !!(canToggleEffort(view) && settings.autoEffort && !pinned(current) && !fixed && efforts.length);
      const eligibility = !eligible ? 'ineligible' : view.phase === 'running' ? 'eligible'
        : view.phase === 'paused' ? 'pausedEffort' : 'deferredEffort';
      const planned = view.phase === 'align' || view.phase === 'standby';
      const followLabel = planned ? 'nextFixedFollow' : 'fixedFollow';
      const followAction = planned ? 'nextLockFollow' : 'lockFollow';
      const canFollow = canToggleEffort(view) && !disabled && !custom && !fixed && index >= 0 && !!(settings.autoEffort || seat?.autoEffort);
      const next = seat && (seat.pendingRoute || seat.effectiveRoute || seat.configuredRoute ||
        (seat.autoEffort ? withEffort(view.leader || {},seat.autoEffort) : view.leader));
      return { modern, seat, routes, index, efforts, disabled, fixed, changed, eligible, eligibility, canFollow, next, followLabel, followAction };
    }
    function selectModel(routes, value, current) {
      if (!routes.length) return current;
      if (value === '') return null;
      const route = routes[Number(value)];
      if (!route) return current;
      const {provider,model,efforts} = route;
      const reasoningEffort = current?.reasoningEffort;
      return { provider, model, ...(reasoningEffort && efforts.includes(reasoningEffort) ? { reasoningEffort } : {}) };
    }
    const withEffort = ({provider,model}, value) => ({ provider, model, ...(value ? { reasoningEffort: value } : {}) });

    function roster(size, current = []) {
      const members = current.slice(0, size);
      for (let i = 1; members.length < size; i++) {
        if (!members.some(m => m.id === `s${i}`)) members.push(member(`s${i}`));
      }
      return members.map(m => m.parent !== 'lead' && !members.some(p => p.id === m.parent && p.role === 'captain')
        ? { ...m, parent: 'lead' } : m);
    }
    // The dynamic client has no local module imports. Mirror the Host's preset plan.
    function preset(staff) {
      const members = staff === 10
        ? [member('c1', 'lead', 'captain'), member('c2', 'lead', 'captain'),
          ...roster(staff).map((m, i) => ({ ...m, parent: i < 5 ? 'c1' : 'c2' }))]
        : roster(staff);
      return portable({ members, formation: 'fixed', parallel: members.length, matchParallel: true });
    }

    // Only the effective plan leaves the editor. Dragging seats does not change
    // the explicit cap or destroy hidden members and their reporting relationships.
    const begin = raw => ({ raw, size: raw.members.length });
    function project({ raw, size }) {
      const next = { ...raw, members: roster(size, raw.members), ceiling: Math.max(raw.ceiling, size) };
      if (next.matchParallel) next.parallel = recommended(next);
      return next;
    }
    function changeDraft(state, patch, op, id) {
      const { raw, size } = state;
      // Keep a short undo stack for destructive operations, not every keystroke or slider tick.
      const history = () => [{ raw, size, followSeats: state.followSeats }, ...(state.history || [])].slice(0, 16);
      if (op === 'replace') {
        const next = { ...raw, ...patch };
        // Presets cannot lift a manual limit. An imported manual cap can only lower it.
        if (!raw.matchParallel) {
          next.parallel = patch.matchParallel ? raw.parallel : Math.min(raw.parallel, patch.parallel);
          next.matchParallel = false;
        }
        return { ...begin(next), history: history() };
      }
      if (op === 'resize') {
        const members = patch > raw.members.length ? roster(patch, raw.members) : raw.members;
        return { ...state, size: patch, raw: { ...raw, members } };
      }
      if (op === 'follow') {
        const next = changeDraft(state, { route: null }, 'member', id);
        return { ...next, followSeats: [...new Set([...(state.followSeats || []), id])] };
      }
      if (op === 'remove' || op === 'member') {
        const remove = op === 'remove';
        const members = raw.members.filter(m => !remove || m.id !== id).map(m => {
          if (m.id === id) return { ...m, ...patch };
          if (m.parent === id && (remove || patch.role === 'staff')) return { ...m, parent: 'lead' };
          return m;
        });
        const structural = remove || patch.role === 'staff';
        const followSeats = remove || patch.route ? state.followSeats?.filter(x => x !== id) : state.followSeats;
        return { raw: { ...raw, members }, size: remove ? size - 1 : size, followSeats,
          history: structural ? history() : state.history };
      }
      return { ...state, raw: { ...raw, ...patch } };
    }
    // Explicit follow is round-local intent, even when the saved override was
    // already null. Never put it in reusable settings or the budget shortcut.
    function savePlan(view, draft, settings) {
      const followSeats = (draft?.followSeats || []).filter(id => settings.members.some(m => m.id === id && !m.route));
      const dirty = !!draft && (followSeats.length > 0 || JSON.stringify(settings) !== JSON.stringify(view.settings));
      // Revoke from the last Host snapshot, never from an unrelated draft. The
      // exact same payload is safe if the catalogue disappears mid-request.
      const revoke = dirty && view.settings.autoEffort === true && settings.autoEffort === false && canToggleEffort(view);
      const grantOffline = dirty && !view.settings.autoEffort && settings.autoEffort && hasRouting(view) && !hasRoutes(view);
      const payload = revoke ? { settings: { ...view.settings, autoEffort: false } } : followSeats.length ? { settings, followSeats } : { settings };
      return { dirty, followSeats, payload, revoke, grantOffline };
    }
    function afterRevocation(view, next, draft, t) {
      if (!hasRouting(next) || next.settings.autoEffort !== false || next.seats.some(seat => seat.autoEffort != null) ||
        resetRequired(view, next)) throw new Error(t('revokeError'));
      // Undoing an older roster edit must not silently restore permission.
      const off = state => ({ ...state, raw: { ...state.raw, autoEffort: false } });
      const remaining = { ...off(draft), history: draft.history?.map(off) };
      return savePlan(next, remaining, project(remaining)).dirty ? remaining : null;
    }
    function savedChanged(prev, next) {
      if (JSON.stringify(prev.settings) !== JSON.stringify(next.settings) || hasRouting(prev) !== hasRouting(next)) return true;
      // Activity can settle while editing. A new automatic level or explicit
      // follow lock, unlike in-flight activity, changes the meaning of a draft.
      return hasRouting(next) && (!sameRoute(prev.leader,next.leader) || prev.seats.some(old => {
        const seat = next.seats.find(s => s.id === old.id);
        return old.followLocked !== seat?.followLocked || old.autoEffort !== seat?.autoEffort;
      }));
    }
    function losses(before, members) {
      return before.filter(m => {
        const n = members.find(x => x.id === m.id);
        return !n || m.role !== n.role || m.parent !== n.parent || m.duty !== n.duty ||
          m.route?.provider !== n.route?.provider || m.route?.model !== n.route?.model ||
          m.route?.reasoningEffort !== n.route?.reasoningEffort;
      }).map(m => m.id);
    }
    function reviewDraft(state, saved, members) {
      const { raw, size, history = [] } = state;
      const significant = m => saved.members.some(x => x.id === m.id) || m.role !== 'staff' || m.route || m.duty || m.parent !== 'lead';
      const removed = losses(raw.members.filter(significant), members);
      const prior = history[0];
      const replaced = history.flatMap(previous => losses(
        previous.raw.members.filter((m, i) => i < previous.size || significant(m)), members));
      const missing = saved.members.filter(m => !members.some(n => n.id === m.id)).map(m => m.id);
      const affected = [...new Set([...missing, ...removed, ...replaced])];
      if (removed.length && size < raw.members.length) {
        const restored = raw.members.reduce((n, m, i) => significant(m) ? i + 1 : n, size);
        if (restored > size) return { affected, label: 'restore', undo: { ...state, size: restored } };
      }
      return { affected, label: 'undoCrew', undo: prior && { ...prior, history: history.slice(1) } };
    }
    function resetRequired(prev, next) {
      return !!prev && (prev.teamId !== next.teamId || prev.run !== next.run || prev.round !== next.round || prev.legacy !== next.legacy ||
        prev.locked !== next.locked || (prev.phase !== next.phase && !(isLive(prev.phase) && isLive(next.phase))));
    }
    // An incomplete team may be edited and saved. Only Start requires a runnable roster.
    function startWarning(members, t) {
      const staff = members.filter(m => m.role === 'staff');
      if (!staff.length) return t('needStaff');
      const empty = members.filter(m => m.role === 'captain' && !staff.some(s => s.parent === m.id));
      return empty.length ? `${t('needReports')}: ${empty.map(m => m.id).join(', ')}` : '';
    }
    const receipt = (action, scope) => ({ save: 'saved', budget: 'savedBudget', approve: 'approved', reject: 'rejected', template: 'templateSaved', removeTemplate: 'templateRemoved',
      default: scope === 'project' ? 'projectSaved' : 'globalSaved' })[action];

    function Crew({ view, settings, edit, selected, pick, t, followSeats }) {
      const { members, parallel, formation, ceiling, matchParallel } = settings;
      const { limit, leader } = view;
      const live = isLive(view.phase);
      const readOnly = viewOnly(view);
      const locked = live || readOnly;
      const modern = hasRouting(view);
      const free = formation === 'free';
      const seatLimit = free ? Math.min(limit, ceiling) : limit;
      const current = members.find(m => m.id === selected);
      const active = current?.id ?? 'lead';
      const captains = members.filter(m => m.role === 'captain');
      const switchFormation = next => {
        if (next !== formation) edit({ formation: next, auto: false, ceiling: next === 'free' ? budget(settings) : members.length });
      };
      const resize = count => {
        const next = edit(count, 'resize');
        if (count > members.length) pick(next.members[count - 1].id);
        else if (!next.members.some(m => m.id === selected)) pick('lead');
      };
      const change = patch => edit(patch, 'member', selected);
      const remove = () => {
        edit({}, 'remove', selected);
        pick('lead');
      };
      const node = seat => {
        const { id, role } = seat;
        const agent = view.roster?.find(m => m.id === id);
        const name = id === 'lead' ? 'Leader' : `${t(role)} · ${id}`;
        const children = members.filter(m => m.parent === id);
        return h('div', { key: id },
          button([h('span', { key: 'label', className: 'lsw-grow' }, name,
            free && role && pinned(seat) && box('lsw-small', t('pinned'))),
            agent && !view.uncertain && h('span', { key: 'status', className: agent.active ? 'lsw-success' : 'lsw-small' }, t(agent.active ? 'active' : live && role === 'captain' ? 'captainIdle' : 'idle'))],
          () => pick(id), false, 'lsw-node', { 'aria-pressed': active === id, title: agent?.name }),
          children.length > 0 && box('lsw-branch', children.map(node)));
      };
      const autoChanged = settings.autoEffort !== view.settings.autoEffort;
      return stack(card(
        locked ? row(title(t(formation)), live && small(modern ? t('liveRoutes') : `${t('locked')} ${t('oldRoutes')}`)) : row(
          ...['free','fixed'].map(mode => button(t(mode), () => switchFormation(mode), false, '', { key: mode, 'aria-pressed': formation === mode }))),
        !readOnly && small(t(free ? 'freeHint' : 'fixedHint')),
        !locked && row(small(t('preset')), ...[3,5,10].map(staff => {
          const plan = preset(staff);
          const tooLarge = limit < plan.members.length;
          return button(staff === 10 ? '1 + 2 + 10' : `1 + ${staff}`, () => {
            edit(plan, 'replace'); pick('s1');
          }, tooLarge, '', { title: tooLarge ? `${t('overLimit')}: ${limit}` : t('fixedPreset') });
        }), small(t('fixedPreset'))),
        !readOnly && box('lsw-cards',
          free && slider(t('budget'), ceiling, members.length, Math.max(limit, ceiling), value => edit({ ceiling: value })),
          slider(t('seats'), members.length, live ? view.settings.members.length : 1, Math.max(seatLimit, members.length), resize),
          slider(t('parallel'), parallel, 1, Math.max(limit, parallel), value => edit({ parallel: value, matchParallel: false }))),
        !readOnly && row(badge(t(matchParallel ? 'follow' : 'custom')),
          !matchParallel && button(`${t('match')} · ${recommended(settings)}`, () => edit({ matchParallel: true })),
          box('lsw-grow', small(t(matchParallel ? 'autoParallel' : 'manualParallel')))),
        !readOnly && free && ceiling === members.length && small(t('sizeHint')),
        row(box('lsw-grow', small(t(captains.length ? 'countHint' : 'flatHint'))),
          !readOnly && button(`+ ${t('add')}`, () => resize(members.length + 1), members.length >= seatLimit)),
        captains.length > 0 && small(t('dispatchHint')),
        modern && !readOnly && h('label', { className: 'lsw-row' },
          box('lsw-grow', t('autoEffort'), box('lsw-small', t(effortHint(view)))),
          autoChanged && small(`${t('savedRoute')}: ${t(view.settings.autoEffort ? 'granted' : 'denied')} → ${t('draftRoute')}: ${t(settings.autoEffort ? 'granted' : 'denied')}`),
          h('input', { type: 'checkbox', role: 'switch', className: 'lsw-switch', checked: settings.autoEffort,
            'aria-checked': settings.autoEffort, 'aria-label': t('autoEffort'), disabled: !canToggleEffort(view, settings),
            onChange: e => edit({ autoEffort: e.target.checked }) }))),
      box('lsw-split', box('lsw-tree', node({ id: 'lead' })), !current ? card(title('Leader'),
        box('lsw-note', routeLabel(leader) || t('unknown')), small(t('leadHint')), small(t('leadDuty'))) : card(
        row(title(current.id), free && pinned(current) && badge(t('pinned')), !modern && small(routeLabel(current.route || leader) || t('unknown'))),
        grid(field(t('role'), select(current.role, ['staff','captain'].map(role => [role, t(role)]), role => change({ role, parent: 'lead' }), locked)),
          field(t('parent'), select(current.parent, [['lead','Leader'], ...captains.filter(m => m.id !== active).map(m => [m.id, m.id])], parent => change({ parent }), locked || current.role === 'captain'))),
        h(RouteEditor, { view, settings, current, followSeats, change, edit, t }),
        field(t('duty'), area(current.duty, t(current.role === 'captain' ? 'captainDuty' : 'dutyHint'), duty => change({ duty }), locked)),
        current.role === 'captain' && !locked && small(t('captainHint')),
        !locked && row(button(t('remove'), remove, members.length <= 1, 'lsw-plain lsw-danger')))));
    }

    function RouteEditor({ view, settings, current, followSeats, change, edit, t }) {
      const { modern, seat, routes, index, efforts, disabled, fixed, changed, eligibility, canFollow, next, followLabel, followAction } =
        routeControls(view, settings, current, followSeats);
      const custom = current.route;
      const label = route => routeLabel(route) || t('unknown');
      const auto = !custom && !fixed && settings.autoEffort && seat?.autoEffort;
      const mode = fixed ? followLabel : auto ? 'automaticRoute' : 'leaderRoute';
      const source = seat?.routeSource === 'manual' ? 'manualRoute' : seat?.followLocked ? followLabel
        : seat?.routeSource === 'auto' ? 'automaticRoute' : 'leaderRoute';
      const routeOptions = [['', t(modern ? 'leaderRoute' : 'inherit')], ...routes.map((r, i) => [String(i), routeLabel(r)])];
      if (custom && index < 0) routeOptions.push(['-1', `${t('unavailable')} · ${routeLabel(custom)}`]);
      const chooseRoute = value => {
        if (disabled) return;
        if (value === '' && canToggleEffort(view)) return edit({}, 'follow', current.id);
        change({ route: selectModel(routes, value, custom) });
      };
      const effort = custom?.reasoningEffort || '';
      const options = [['', custom ? t('modelDefault') : t(mode)], ...efforts.map(e => [e,e])];
      if (effort && !efforts.includes(effort)) options.push([effort, `${t('unavailable')} · ${effort}`]);
      const chooseEffort = value => {
        if (disabled || index < 0 || (!custom && !value)) return;
        change({ route: withEffort(routes[index], value) });
      };
      return stack(
        modern && seat && box('lsw-readout lsw-callout',
          small(`${t('savedRoute')}: ${t(source)}${seat.configuredRoute ? ` · ${label(seat.configuredRoute)}` : seat.autoEffort ? ` · ${seat.autoEffort}` : ''}`),
          seat.activeRoute && small(`${t('inFlight')}: ${label(seat.activeRoute)}`),
          !view.uncertain && small(`${t(seat.pendingRoute ? 'pendingRoute' : 'nextRoute')}: ${label(next)}`)),
        modern && row(changed && badge(t('draftRoute')), small(t(custom ? 'manualRoute' : mode)),
          small(t(eligibility))),
        !routes.length && box('lsw-warn', t('noRoutes')),
        field(t('route'), select(custom ? String(index) : '', routeOptions, chooseRoute, disabled)),
        (custom || modern) && (efforts.length || effort ? field(t('effort'), select(effort, options, chooseEffort, disabled || index < 0))
          : index >= 0 && small(t('noEfforts'))),
        modern && !custom && !disabled && efforts.length > 0 && small(t('pinEffort')),
        modern && custom && effort && small(t('pinnedEffort')),
        (canFollow || fixed) && small(t('followHint')),
        canFollow && row(button(t(followAction), () => edit({}, 'follow', current.id))));
    }

    function Rules({ view, settings: s, edit, t }) {
      const live = isLive(view.phase);
      const free = s.formation === 'free';
      const reset = inactive(view.phase);
      const options = (name, choices) => field(t(name), select(s[name], choices.map(v => [v,t(v)]), value => edit({ [name]: value }), live && name !== 'report'));
      const toggle = name => h('label', { className: 'lsw-row' }, box('lsw-grow', t(name), box('lsw-small', t(name+'Hint'))), h('input', {
        type: 'checkbox', role: 'switch', className: 'lsw-switch', checked: s[name], 'aria-checked': s[name], disabled: reset,
        onChange: e => edit({ [name]: e.target.checked }),
      }));
      return stack(card(field(t('after'), select(s.after, [['standby', t('retain')], ['disband', t('disband')]], after => edit({ after })))),
      card(title(t('expansion')), reset && small(t('grants')), toggle('ask'), !free && toggle('auto'),
        free ? small(`${t('budget')}: ${s.ceiling} · ${t('freeHint')}`) : stack(
          slider(t('ceiling'), s.ceiling, s.members.length, Math.max(view.limit, s.ceiling), ceiling => edit({ ceiling }), !s.auto && s.ceiling <= view.limit), small(t('capHint')))),
      card(grid(options('mode', ['continuous','stage','checkpoint']), options('report', ['standard','quiet','detail'])),
        s.mode === 'checkpoint' && field(t('checkpoint'), area(s.checkpoint, t('checkpointHint'), checkpoint => edit({ checkpoint }), live)),
        grid(options('engineering', ['adaptive','light','enhanced','full']),
          field(t('rounds'), h('input', { type: 'number', min: 1, max: 256, value: s.rounds, disabled: live,
            onChange: e => edit({ rounds: e.target.value === '' ? '' : Number(e.target.value) }),
            onBlur: () => edit({ rounds: Math.min(256, Math.max(1, Math.round(s.rounds))) }),
          })))));
    }

    function Library({ view, settings, load, send, t, invalid }) {
      const [input, setInput] = useState('');
      const [removing, setRemoving] = useState(null);
      const name = input.trim();
      const exists = view.templates.some(tpl => tpl.name === name);
      const summary = s => s ? [t(s.formation), `${t('seats')} ${s.members.length} / ${budget(s)}`,
        `${t('parallel')} ${s.parallel} (${t(s.matchParallel ? 'follow' : 'custom')})`, s.after === 'disband' && t('once'),
        exceeds(s, view.limit) && `${t('overLimit')}: ${view.limit}`].filter(Boolean).join(' · ') : t('unset');
      const item = (name, s, scope) => {
        const id = scope ? `default:${scope}` : `template:${name}`;
        const remove = () => {
          if (removing !== id) return setRemoving(id);
          setRemoving(null);
          if (scope) send('default', { scope, settings: null });
          else send('removeTemplate', { name });
        };
        return h('div', { key: id, className: 'lsw-entry lsw-row' }, box('lsw-grow', name, box('lsw-small', summary(s))),
          s && button(t('load'), () => load(portable(s)), isLive(view.phase) || exceeds(s, view.limit)),
          scope && button(t('set'), () => send('default', { scope, settings: portable(settings) }), invalid),
          s && button(t(removing === id ? 'deleteNow' : scope ? 'clear' : 'delete'), remove, false, 'lsw-plain lsw-danger'),
          removing === id && button(t('cancel'), () => setRemoving(null), false, 'lsw-plain'));
      };
      return stack(small(t('portable')), card(title(t('templates')),
        row(box('lsw-grow', h('input', { maxLength: 40, value: input, placeholder: t('templateName'), 'aria-label': t('templateName'), onChange: e => setInput(e.target.value) })),
          button(t(exists ? 'overwrite' : 'saveTemplate'), async () => {
            if (await send('template', { name, settings: portable(settings) })) setInput('');
          }, !name || invalid)),
        view.templates.length === 0 && small(t('empty')), view.templates.map(tpl => item(tpl.name, tpl.settings))),
      card(title(t('defaults')), ['global','project'].map(scope => item(t(scope), view.defaults[scope], scope))));
    }

    function taskState({ stage, status, ready }) {
      if (['queued', 'waiting', 'review', 'blocked', 'accepted', 'planning'].includes(stage)) return stage;
      return status === 'pending' ? ready ? 'ready' : 'dependencies' : status;
    }
    function taskDetails({ id, kind, group, seat, ownerName }, roster, t) {
      const type = (kind === 'module' || kind === 'execute') && t(kind);
      const team = group === 'lead' ? t('direct') : group && `${t('captain')} ${group}`;
      const owner = seat || (ownerName && (roster?.find(m => m.name === ownerName)?.id || ownerName));
      return [id, type, team, owner !== group && owner].filter(Boolean).join(' · ');
    }
    const at = value => value && Number.isFinite(Date.parse(value)) && h('time', {
      className: 'lsw-time lsw-small', dateTime: value, title: value,
    }, new Date(value).toLocaleString());

    // Task roles belong to a dispatch, not to the saved roster. The planner alone
    // knows whether a dormant/withdrawn card is still required by another card.
    function progressPlan(view) {
      const byId = new Map((view.planner?.items || []).map(item => [item.task, item]));
      const retest = new Set(view.needsRetest);
      const required = (view.tasks || []).filter(task => byId.get(task.id)?.exempt !== true);
      const complete = required.filter(task => task.status === 'completed' && !retest.has(task.id)).length;
      return { byId, complete, total: required.length, retest };
    }
    function progressBadge(native, plan) {
      if (['isolatedCard','auditCard','retest','frozen','awaiting'].includes(native)) return native;
      if (plan?.exempt === true) return 'exempt';
      if (plan?.state === 'retiring' || (['ready','dependencies','in_progress'].includes(native) &&
          ['blocked','expired','held','conditional','withdrawn','replaced','running'].includes(plan?.state))) {
        return `state_${plan.state}`;
      }
      return native;
    }
    const hiveLevels = { share: 'hiveShare', help: 'hiveHelp', feedback: 'hiveFeedback', decision: 'hiveDecision' };
    const hiveLabel = (prefix, value, t) => Object.hasOwn(words, `${prefix}_${value}`) ? t(`${prefix}_${value}`) : value;
    const hiveSeat = seat => seat === 'lead' ? 'Leader' : seat;
    function roundLabel(view, run, t) {
      const number = run === view.run ? view.round : view.history?.find(item => item.run === run)?.round;
      return number ? `${t('round')} ${number} · ${run}` : run;
    }
    function planLines(item, t) {
      return [item.workRole && `${t('workRole')}: ${item.workRole}`, item.reason,
        ...['condition','needs','offers','resources','reviewOf','replacement','evidence'].map(key => {
          const text = Array.isArray(item[key]) ? item[key].join(', ') : item[key];
          return text && `${t(key)}: ${text}`;
        })].filter(Boolean);
    }
    function hivePage(view, { level = '', run = '', query = '', page = 1, planType = '' }, t) {
      const planning = level === 'plan';
      const entries = view.hive?.entries || [];
      const runs = [...new Set([view.run, ...entries.map(item => item.run), run].filter(Boolean))];
      const needle = query.trim().toLowerCase();
      const matches = (...fields) => !needle || fields.join(' ').toLowerCase().includes(needle);
      const rows = [];
      if (planning) {
        // The planner snapshot has no historical runs. Never pair it with an
        // earlier round from the hive, even if task ids happen to coincide.
        const cards = new Map((view.tasks || []).map(task => [task.id, task]));
        (view.planner?.events || []).forEach((event, i) => {
          if (planType !== 'items' && matches(event)) rows.push({ key: `event-${i}`, event });
        });
        for (const item of planType === 'events' ? [] : view.planner?.items || []) {
          const task = cards.get(item.task);
          const state = hiveLabel('state', item.state, t);
          const mode = hiveLabel('mode', item.mode, t);
          const dispatch = typeof item.auto === 'boolean' ? t(item.auto ? 'preauthorized' : 'noAuthorization') : '';
          const lines = planLines(item, t);
          if (matches(item.task, task?.subject, task?.seat, item.state, state, item.mode, mode, dispatch, ...lines)) {
            rows.push({ key: `plan-${item.task}`, item, task, state, mode, dispatch, lines });
          }
        }
      } else {
        const lookup = new Map(entries.map(item => [item.id, item]));
        const adoptions = new Map();
        for (const { kind, replyTo, task, seat, run: adoptedRun } of entries) {
          if (kind === 'adopt' && replyTo) {
            if (!adoptions.has(replyTo)) adoptions.set(replyTo, new Set());
            adoptions.get(replyTo).add(`${task || hiveSeat(seat)} · ${roundLabel(view, adoptedRun, t)}`);
          }
        }
        for (const item of entries) {
          if (run && item.run !== run) continue;
          if (level === 'feedback' ? !['adopt','reject','correction'].includes(item.kind) : level && item.level !== level) continue;
          const kind = hiveLabel('kind', item.kind, t);
          const status = hiveLabel('status', item.status, t);
          const source = lookup.get(item.replyTo);
          const adopted = [...(adoptions.get(item.id) || [])];
          if (matches(item.id, item.run, item.task, item.seat, hiveSeat(item.seat), item.kind, kind, item.status, status,
            item.summary, item.appliesTo, item.evidence, item.replyTo, item.correctedBy, item.to, item.affected, item.matched, adopted)) {
            rows.push({ key: item.id, item, kind, status, source, adopted });
          }
        }
      }
      const size = 8;
      const pages = Math.max(1, Math.ceil(rows.length / size));
      const current = Math.max(1, Math.min(page, pages));
      return { planning, runs, pages, current, count: rows.length, rows: rows.slice((current - 1) * size, current * size) };
    }
    function HiveEntry({ record, view, t }) {
      const { item, kind, status, source, adopted } = record;
      const line = (key, text) => text && box('lsw-note lsw-small', `${t(key)}: ${text}`);
      return h('article', { className: 'lsw-entry lsw-readout' },
        row(badge(kind), h('strong', null, hiveSeat(item.seat)), item.task, item.to && small(`${t('targetTask')}: ${item.to}`),
          box('lsw-grow'), small(status), at(item.at)),
        box('lsw-note', item.summary),
        item.replyTo && line('reference', [item.replyTo, source?.run, source?.task, source?.summary].filter(Boolean).join(' · ')),
        line('correctedBy', item.correctedBy),
        line('appliesTo', item.appliesTo), line('evidence', item.evidence), line('matched', item.matched?.join(', ')),
        line('adoptedBy', adopted.join(', ')), item.affected?.length > 0 && box('lsw-warn', `${t('affected')}: ${item.affected.join(', ')}`),
        small([item.id, roundLabel(view, item.run, t)].filter(Boolean).join(' · ')));
    }
    function DispatchEntry({ record, t }) {
      const { event, item, task, state, mode, dispatch, lines } = record;
      if (event != null) return box('lsw-entry lsw-small', `${t('planEvents')} · ${event}`);
      return h('article', { className: 'lsw-entry lsw-readout' },
        row(h('strong', null, item.task), task?.seat, badge(state), mode && small(mode), dispatch && small(dispatch), item.exempt === true && small(t('exempt'))),
        task?.subject && box('lsw-note', task.subject), lines.length > 0 && box('lsw-note lsw-small', lines.join('\n')));
    }
    function Hive({ view, t, filter, setFilter }) {
      const { planning, runs, pages, current, count, rows } = hivePage(view, filter, t);
      const change = patch => setFilter({ ...filter, page: 1, ...patch });
      const levels = [['', 'hiveAll'], ...Object.entries(hiveLevels), ...(view.planner ? [['plan','hivePlan']] : [])];
      const filtered = filter.query || (planning ? filter.planType : filter.level || filter.run);
      const available = view.hive.entries.length;
      return box('lsw-hive lsw-stack', card(
        row(...levels.map(([level, label]) => button(t(label), () => change({ level, query: planning !== (level === 'plan') ? '' : filter.query }),
          false, 'lsw-plain', { key: label, 'aria-pressed': level === filter.level }))),
        box('lsw-filters', field(t(planning ? 'planSearch' : 'hiveSearch'), h('input', {
          type: 'search', placeholder: t(planning ? 'planHint' : 'hiveHint'), value: filter.query,
          onChange: e => change({ query: e.target.value }),
        })), planning ? field(t('planType'), select(filter.planType,
          [['',t('hiveAll')], ['items',t('planItems')], ['events',t('planEvents')]], planType => change({ planType }))) : field(t('round'), select(filter.run,
          [['', t('allRounds')], ...runs.map(run => [run, roundLabel(view, run, t)])], run => change({ run })))),
        planning ? row(title(t(isLive(view.phase) ? 'hivePlan' : 'planArchive')), small(roundLabel(view, view.run, t)),
          view.planner?.converging && badge(t('converging'))) : small(t('hiveInfo')),
        !planning && view.hive.total > available && small(`${t('snapshotSize')}: ${available} / ${view.hive.total} · ${t('recentOnly')}`),
        row(h('span', { role: 'status', className: 'lsw-small' }, `${t('results')}: ${count} · ${t('page')} ${current} / ${pages}`),
          filtered && button(t('resetFilters'), () => change({ query: '', run: '', planType: '', level: planning ? 'plan' : '' }), false, 'lsw-plain'),
          box('lsw-grow'), pages > 1 && button(t('pageBack'), () => change({ page: current - 1 }), current === 1),
          pages > 1 && button(t('pageNext'), () => change({ page: current + 1 }), current === pages)),
        !count && small(t(filtered ? 'noMatch' : planning ? 'noPlan' : 'noHive')),
        rows.map(record => h(planning ? DispatchEntry : HiveEntry, { key: record.key, record, view, t }))));
    }

    // Occupancy is a host snapshot, never inferred from a draft, card count or child labels.
    function Metrics({ view, settings, dirty, t }) {
      const { capacity, phase, running, uncertain } = view;
      const total = budget(settings);
      const seats = settings.members.length;
      const known = Number.isInteger(capacity?.running) && Number.isInteger(capacity?.limit);
      const free = n => `${t('remaining')} ${Math.max(0, n)}`;
      const metric = (name, value, detail) => box('lsw-readout', small(t(name)),
        row(h('strong', null, value), detail && small(detail)));
      const usage = uncertain || phase === 'recovery' || !Number.isInteger(running) ? t('check') :
        inactive(phase) ? String(running) : `${running} / ${view.settings.parallel}`;
      return box('lsw-callout lsw-metrics',
        metric('usage', usage),
        metric('host', known ? `${capacity.running} / ${capacity.limit}` : '—', known && free(capacity.limit - capacity.running)),
        metric(dirty ? 'draftPlan' : inactive(phase) ? 'preferred' : 'seats', `${seats} / ${total}`, `${t('budget')} · ${free(total - seats)}`),
        metric('parallel', settings.parallel, t(settings.matchParallel ? 'follow' : 'custom')));
    }

    function History({ view, t }) {
      if (!view.history?.length) return card(small(t('noHistory')));
      return stack(view.history.map(item => h('section', { key: item.run, className: 'lsw-card lsw-stack' },
        row(title(`${t('round')} ${item.round ?? '—'}`), badge(t(item.outcome)),
          item.teamId && small(`${t('teamId')} ${item.teamId.slice(0,8)}`), small(item.run), box('lsw-grow'), at(item.at)),
        box('lsw-note', item.goal || t('noGoal')),
        row(small(`${t('complete')} ${item.completed} / ${item.total}`),
          item.stale?.length > 0 && small(`${t('retest')}: ${item.stale.join(', ')}`)),
        item.note && box('lsw-note lsw-callout', item.note))));
    }

    function Groups({ view, t, send }) {
      const captains = view.settings.members.filter(m => m.role === 'captain');
      if (!captains.length) return null;
      return card(title(t('groups')), small(t('holdHint')), box('lsw-cards', captains.map(({ id, duty }) => {
        const held = view.held?.includes(id);
        const action = held ? 'unhold' : 'hold';
        return h('div', { key: id, className: 'lsw-summary' },
          box('lsw-grow', `${t('captain')} · ${id}`, duty && box('lsw-note lsw-small', duty), held && box('lsw-warn', t('held'))),
          button(t(action), () => send(action, { seat: id }), false, '', { 'aria-label': `${t(action)} · ${id}` }));
      })));
    }

    function Progress({ view, t, send }) {
      const { tasks = [], events = [], goal, snapshots = [], transfers = [], consults = [] } = view;
      const { queue = [], frozen = [], faults = [], context = [], auditOnly = [] } = view;
      const live = isLive(view.phase);
      const archived = inactive(view.phase) || view.phase === 'standby';
      const { byId, complete, total, retest } = progressPlan(view);
      const states = tasks.map(task => {
        if (frozen.some(f=>f.task===task.id)) return 'isolatedCard';
        if (auditOnly.includes(task.id)) return 'auditCard';
        if (retest.has(task.id)) return 'retest';
        if (task.status === 'pending' && (task.held || view.held?.includes(task.group))) return 'frozen';
        if (view.waiting?.includes(task.id)) return 'awaiting';
        return taskState(task);
      });
      const currentIds = new Set(tasks.map(task => task.id));
      const endpoint = seat => seat === 'lead' ? 'Leader' : seat || t('removed');
      return stack(
        showRouteHint(view) && small(t('editRoutes')),
        live && !viewOnly(view) && h(Groups, { view, t, send }),
        live && !!(queue.length || frozen.length || faults.length || view.rootDue || view.rootBlocked) && card(title(t('incidentTitle')),
          view.rootBlocked && box('lsw-warn', `Leader · ${t('jobBlocked')}`),
          !!view.rootDue && row('Leader', small(t('jobDue')), at(new Date(view.rootDue).toISOString())),
          frozen.map(f=>h('div',{key:`blocked-${f.task}`,className:'lsw-entry lsw-readout'},
            row(badge(t('isolatedCard')), f.task, f.seat), box('lsw-note', f.why), small(`${t('verifyHint')} /swarm verified ${f.task}`))),
          queue.map(j=>h('div',{key:`job-${j.task}`,className:'lsw-entry lsw-readout'},
            row(j.task, j.seat, badge(j.type), j.count && small(`${j.count} / 2`)),
            row(small(t('jobDue')),at(new Date(j.due).toISOString()),small(t('jobEnd')),at(new Date(j.deadline).toISOString())))),
          faults.map(f=>h('div',{key:`fault-${f.task}`,className:'lsw-entry lsw-small'},
            [f.task, f.target ? `${f.seat} → ${f.target}` : f.seat, f.type, f.status, f.output!=null && `${t('ctxOutput')}: ${f.output}`].filter(Boolean).join(' · ')))),
        consults.length > 0 && card(title(t('consults')), consults.map(item => h('div', { key: item.seat, className: 'lsw-entry lsw-readout' },
          row(h('strong', null, item.seat), badge(t(item.state))), box('lsw-note', item.question)))),
        card(row(title(t(archived ? 'previous' : 'tasks')), small(`${t('complete')} ${complete} / ${total}`),
          total < tasks.length && small(`${t('exempt')}: ${tasks.length - total}`),
          view.planner?.converging && badge(t('converging')),
          !archived && small(t(view.team ? 'team' : 'noTeam')), view.boardSource && small(t(view.boardSource==='native'?'nativeBoard':'savedBoard'))),
          goal && box('lsw-note', `${t('goal')}: ${goal}`),
          (total > 0 || view.phase === 'running') && h('progress', {
            'aria-label': t('tasks'), max: total || 1, value: total ? complete : undefined,
          }),
          !tasks.length && small(t('noTasks')), tasks.map((task, i) => {
            const plan = byId.get(task.id);
            const workRole = plan?.workRole || task.workRole;
            const label = progressBadge(states[i], plan);
            const state = label !== `state_${plan?.state}` && hiveLabel('state', plan?.state, t);
            return h('div', { key: task.id, className: 'lsw-entry lsw-row' },
              box('lsw-grow', task.subject, h('div', { className: 'lsw-small', title: task.ownerName }, taskDetails(task, view.roster, t)),
                workRole && box('lsw-small', `${t('workRole')}: ${workRole}`),
                plan && box('lsw-small', [state, plan.reason].filter(Boolean).join(' · '))),
              badge(t(label)));
          })),
        (live || snapshots.length > 0) && card(title(t('snapshots')), !snapshots.length && small(t('noUpdates')),
          [...snapshots].sort((a,b) => Date.parse(b.at) - Date.parse(a.at)).map(item => h('div', { key: item.seat, className: 'lsw-entry lsw-readout' },
            row(h('strong', null, item.seat), small(item.task), !currentIds.has(item.task) && badge(t('handoff')),
              box('lsw-grow'), at(item.at)), box('lsw-note', item.text)))),
        live && context.length>0 && h('details', {className:'lsw-readout'},h('summary',null,t('ctxTitle')),
          context.map(c=>h('div',{key:c.seat,className:'lsw-entry lsw-small'},[c.seat,c.task,
            t(c.available==null?'ctxUnknown':c.available?'ctxTool':'ctxMissing'), `${t('ctxCount')}: ${c.confirmed} / ${c.calls}`,
            c.output!=null && `${t('ctxOutput')}: ${c.output}`].filter(Boolean).join(' · ')))),
        transfers.length > 0 && card(title(t('transfers')), [...transfers].reverse().map((item, i) => h('div', { key: i, className: 'lsw-entry lsw-readout' },
          row(h('strong', null, item.seat), `${endpoint(item.from)} → ${endpoint(item.to)}`, small(item.task), box('lsw-grow'), at(item.at)),
          item.text && box('lsw-note', item.text), item.why && small(item.why)))),
        events.length > 0 && card(title(t('recent')),
          events.slice(0, 12).map((event, i) => h('div', { className: 'lsw-entry lsw-small', key: i }, event))));
    }

    function Dialog({ close, t, children }) {
      const ref = useRef(null);
      useLayoutEffect(() => {
        const dialog = ref.current;
        dialog.showModal();
        return () => dialog.close();
      }, []);
      return h('dialog', { ref, className: 'lsw-panel', 'aria-label': t('panel'),
        onCancel: e => { e.preventDefault(); close(); }, onKeyDown: e => e.stopPropagation(), onClick: e => e.stopPropagation(),
      }, children);
    }

    function parseView(text, t) {
      let data;
      try { data = JSON.parse(text); } catch { throw new Error(t('problem')); }
      const s = data?.settings;
      if (!Array.isArray(s?.members) || !Number.isInteger(data.rev) || !Number.isInteger(data.limit) ||
        !['off','align','running','paused','done','standby','recovery','releasing'].includes(data.phase)) throw new Error(t('problem'));
      // A partially updated installation can still monitor, pause or turn off a v0.3 swarm.
      const legacy = !['fixed','free'].includes(s.formation) || typeof s.matchParallel !== 'boolean' || !['standby','disband'].includes(s.after);
      const settings = legacy ? { ...s, formation: 'fixed', matchParallel: false, after: 'standby' } : s;
      return { ...data, settings, legacy, synced: new Date().toLocaleTimeString() };
    }
    function tabsFor(view) {
      if (view.locked) return ['progress'];
      const hive = !view.legacy && Array.isArray(view.hive?.entries) ? ['hive'] : [];
      return viewOnly(view) ? ['progress', ...hive, 'crew', ...(!view.legacy ? ['history'] : [])]
        : ['crew','rules','progress', ...hive, 'history','library'];
    }
    const initialTab = view => isLive(view.phase) || viewOnly(view) || view.phase === 'done' ? 'progress' : 'crew';
    function allowed(view, action) {
      if (action === 'status') return true;
      if (!view || view.locked || view.phase === 'releasing') return false;
      if (view.legacy) return (action === 'pause' && view.phase === 'running') || (action === 'off' && !inactive(view.phase));
      if (view.phase === 'recovery') return action === 'recover' || action === 'off';
      return true; // Host is authoritative and validates revision, phase and payload.
    }

    // DSH provides one stable inputActions object per session binding. The two
    // layouts share the editor, not the visibility or a destructive confirmation.
    function createEditors() {
      const sessions = new WeakMap();
      return (binding, sessionId) => {
        const existing = sessions.get(binding);
        if (existing?.sessionId === sessionId) return existing;
        const emptyFilter = () => ({ level: '', run: '', query: '', page: 1, planType: '' });
        let snapshot = { view: null, draft: null, goal: '', tab: 'crew', selected: 's1', hiveFilter: emptyFilter(),
          error: '', feedback: '', busy: false, conflict: false };
        const listeners = new Set();
        const editor = {
          sessionId, read: () => snapshot,
          subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
          set(key, value) {
            if (snapshot[key] === value) return;
            if (key === 'view' && (!value || !snapshot.view || snapshot.view.teamId !== value.teamId ||
                snapshot.view.run !== value.run || snapshot.view.round !== value.round || value.locked || !value.hive)) {
              snapshot = { ...snapshot, hiveFilter: emptyFilter() };
            }
            snapshot = { ...snapshot, [key]: value };
            for (const fn of listeners) fn();
          },
        };
        sessions.set(binding, editor);
        return editor;
      };
    }
    function Dock({ t, sessionId, useDocumentPortal, execute, editor, hero }) {
      const Portal = useDocumentPortal();
      const [open, setOpen] = useState(false);
      const [confirming, confirm] = useState('');
      const { view, draft, goal, tab, selected, error, feedback, busy, conflict, hiveFilter } =
        React.useSyncExternalStore(editor.subscribe, editor.read);
      const setter = key => value => editor.set(key, value);
      const setView = setter('view'), setDraft = setter('draft'), setGoal = setter('goal');
      const setTab = setter('tab'), pick = setter('selected'), setConflict = setter('conflict');
      const setBusy = setter('busy'), setError = setter('error'), setFeedback = setter('feedback');
      const settings = draft ? project(draft) : view?.settings;
      const review = open && draft && reviewDraft(draft, view.settings, settings.members);
      const phase = view?.phase;
      const live = isLive(phase);
      const enabled = !!view && !inactive(phase);
      const readOnly = view && viewOnly(view);
      const canStart = !readOnly && (phase === 'align' || phase === 'standby');
      const recovery = phase === 'recovery' && !view.locked;
      const cleanup = recovery && inactive(view.recoveryTarget);
      const { dirty, followSeats, payload, revoke, grantOffline } = savePlan(view, draft, settings);
      const [temp, tempHint] = view ? tempCopy(view) : [];
      const warning = open && !readOnly && settings && !live && startWarning(settings.members, t);
      const invalidRules = !readOnly && settings && (!Number.isInteger(settings.rounds) || settings.rounds < 1 || settings.rounds > 256 ||
        (settings.mode === 'checkpoint' && !settings.checkpoint.trim()));
      const beyond = !readOnly && settings && exceeds(settings, view.limit);
      const invalid = invalidRules || beyond || conflict;
      const budgetOnly = enabled && !readOnly && dirty && !followSeats.length && settings.formation === 'free' && settings.ceiling !== view.settings.ceiling &&
        JSON.stringify(settings) === JSON.stringify(project(begin({ ...view.settings, ceiling: settings.ceiling })));
      const edit = (patch, op, id) => {
        setFeedback('');
        const next = changeDraft(draft || begin(view.settings), patch, op, id);
        setDraft(next);
        return project(next);
      };
      const discard = () => { setDraft(null); setConflict(false); setFeedback(''); };
      const undo = () => {
        setDraft(review.undo); setFeedback(''); pick(review.undo.raw.members[0].id);
      };
      const close = () => { setOpen(false); confirm(''); };
      const send = async (action, extra = {}) => {
        if (editor.read().busy || !allowed(view, action)) return false;
        const revoking = action === 'save' && revoke;
        setBusy(true); setFeedback(''); setError(''); confirm('');
        try {
          const payload = action === 'status' ? { action } : { action, rev: view.rev, ...extra };
          const response = await execute(sessionId, '/swarm ui ' + JSON.stringify(payload));
          if (!response.ok) throw new Error(response.error?.message || t('problem'));
          const result = response.value?.result;
          if (result?.kind === 'error') throw new Error(result.text);
          if (!result?.text) throw new Error(t('problem'));
          const next = parseView(result.text, t);
          const remaining = revoking && afterRevocation(view, next, draft, t);
          setView(next);
          const reset = resetRequired(view, next);
          if (reset) {
            discard(); setGoal(''); pick(next.settings.members[0]?.id || 'lead');
            if (action === 'status' && (dirty || goal)) setFeedback('reset');
          } else if (revoking) setDraft(remaining);
          else if (['save','off','budget'].includes(action)) discard();
          else if (draft && savedChanged(view, next)) {
            if (dirty) setConflict(true);
            else discard();
          }
          const message = revoking ? 'revoked' : receipt(action, extra.scope);
          if (message) setFeedback(message);
          if (!view || reset || !tabsFor(next).includes(tab)) setTab(initialTab(next));
          else if (action === 'status' && open) setFeedback('refreshed');
          return true;
        } catch (cause) {
          const detail = cause?.message || String(cause);
          setError(revoking && detail !== t('revokeError') ? `${t('revokeError')} ${detail}` : detail);
          return false;
        } finally {
          setBusy(false);
        }
      };
      const pending = dirty || !!goal.trim();
      const dock = button([glyph, t(hero ? 'panel' : 'title'), pending ? ' •' : ''], () => {
        setOpen(true); send('status');
      }, false, 'lsw-open', { title: pending ? `${t('panel')} · ${t('draftHint')}` : t('panel'), 'aria-haspopup': 'dialog', 'aria-expanded': open });
      // A closed dock cannot know about a newer chat command. Do not advertise stale phase/usage.
      if (!open) return h(React.Fragment, null, h('style', null, dockCss), dock);
      const shared = { view, settings, edit, t };
      const blocked = busy || !!error;
      const confirmation = confirming === 'recover' ? (cleanup ? 'cleanConfirm' : 'confirmRecover')
        : confirming === 'stop' ? 'confirmStop' : view?.legacy ? 'legacyConfirm' : 'confirmOff';
      const explanation = confirming === 'recover' && cleanup ? 'cleanInfo' : `${confirming}Confirm`;
      const phaseHint = view?.locked ? 'lockedInfo' : view?.legacy ? 'legacy' : cleanup ? 'cleanInfo'
        : phase === 'paused' && view.halted && view.running ? 'pendingExit'
        : phase === 'running' ? null : phase === 'done' ? 'offInfo' : `${phase}Info`;
      const exiting = view?.pendingExits?.length ? view.pendingExits : (view?.roster || [])
        .filter(m => m.active).map(m => ({ seat: m.id, task: m.task }));
      const showStart = !dirty && !conflict && canStart;
      const main = open && view && stack(
        !view.locked && h(Metrics, { view, settings, dirty, t }),
        phaseHint && h('div', { className: readOnly ? 'lsw-callout lsw-warn' : 'lsw-small' }, t(phaseHint)),
        view.baseBudget != null && box('lsw-warn', `${t(temp)}: ${view.baseBudget}`, hasRouting(view) && box('lsw-small', t(tempHint))),
        settings.after === 'disband' && !readOnly && box('lsw-warn', t('once')),
        view.note && (readOnly || live || tab === 'progress' || phase === 'standby') && box('lsw-note lsw-small', view.note),
        (view.halted || recovery || phase === 'releasing' || phase === 'standby') && small(t('processes')),
        (view.halted || recovery || phase === 'releasing') && exiting.length > 0 &&
          box('lsw-warn', `${t('exits')}: ${exiting.map(({seat, task}) => [seat, task].filter(Boolean).join(' / ')).join(', ')}`),
        canStart && tab === 'crew' && field(t('goal'), area(goal, t('goalHint'), setGoal)),
        view.formationReason && !view.locked && (tab === 'crew' || tab === 'progress') &&
          box('lsw-note lsw-small', `${t('planningReason')}: ${view.formationReason}`),
        view.request && live && !readOnly && box('lsw-callout lsw-stack',
          row(title(`${t('request')} +${view.request.count}`), box('lsw-grow'),
            button(t('reject'), () => send('reject'), dirty), button(t('approve'), () => send('approve'), dirty, 'lsw-primary')),
          box('lsw-note', view.request.reason)),
        tab === 'crew' && !view.locked && h(Crew, { ...shared, selected, pick, followSeats }),
        tab === 'rules' && !readOnly && h(Rules, shared),
        tab === 'library' && !readOnly && h(Library, { ...shared, send, invalid, load: s => { edit(s, 'replace'); setTab('crew'); pick(s.members[0]?.id); } }),
        tab === 'progress' && !view.locked && h(Progress, { ...shared, send }),
          tab === 'hive' && tabsFor(view).includes('hive') && h(Hive, { view, t, filter: hiveFilter, setFilter: setter('hiveFilter') }),
        tab === 'history' && h(History, { view, t }));
      return h(React.Fragment, null,
        h('style', null, dockCss), dock,
        h(Portal, null, h(Dialog, { close, t }, h('style', null, panelCss),
          box('lsw-head lsw-stack', row(glyph, h('h2', null, t('panel')), phase && badge(t(phase)),
            view?.round > 0 && !inactive(phase) && small(`${t('round')} ${view.round}`),
            box('lsw-grow'), box('lsw-session lsw-small', t('session')),
            view && h('span', { className: 'lsw-small', title: t('latest') }, view.synced),
            button(t('reload'), () => send('status'), busy, 'lsw-plain', { title: t('manual') }),
            button('✕', close, false, 'lsw-plain', { 'aria-label': t('close'), title: t('close') })),
          view && !view.locked && box('lsw-nav', tabsFor(view).map(key => button(t(key), () => { setTab(key); confirm(''); }, busy, 'lsw-plain', { key, 'aria-pressed': tab === key })))),
          h('div', { className: 'lsw-main', key: `${view?.run}:${tab}:${view?.request ? 'ask' : 'no-ask'}`, 'aria-busy': busy, inert: blocked || !!confirming || undefined }, main),
          box('lsw-foot lsw-stack',
            busy && row(small(t('loading')), h('progress', { 'aria-label': t('loading') })),
            error && h('div', { role: 'alert', className: 'lsw-danger' }, `${error} · ${t('stale')}`),
            conflict && h('div', { role: 'alert', className: 'lsw-warn' }, t('changed')),
            revoke && !conflict && small(t('revokeHint')),
            grantOffline && small(t('offlineGrant')),
            invalidRules && h('div', { role: 'alert', className: 'lsw-warn' }, t('fixRules')),
            beyond && h('div', { role: 'alert', className: 'lsw-warn' }, `${t('overLimit')}: ${view.limit}`),
            !confirming && warning && h('div', { role: 'status', className: 'lsw-warn' }, warning),
            !confirming && review && (review.affected.length > 0 || (dirty && review.undo)) && row(
              review.affected.length > 0 && box('lsw-grow lsw-warn', `${t('replaced')}: ${review.affected.join(', ')}`),
              review.undo && button(t(review.label), undo, blocked, 'lsw-plain')),
            confirming ? row(box('lsw-grow', small(t(explanation))), button(t('cancel'), () => confirm(''), busy),
              button(t(confirmation), () => send(confirming), blocked, confirming === 'recover' && !cleanup ? 'lsw-primary' : 'lsw-danger')) :
            view && row(
              enabled && allowed(view,'off') && !cleanup && button(t(view.legacy ? 'legacyOff' : 'disable'), () => confirm('off'), blocked, 'lsw-plain lsw-danger'),
              live && !readOnly && button(t('stop'), () => confirm('stop'), blocked, 'lsw-plain lsw-danger'),
              live && !readOnly && (!view.halted || view.running > 0) && button(t(view.halted ? 'retryHalt' : 'halt'), () => send('halt'), blocked, 'lsw-danger', { title: t('haltHint') }),
              phase === 'running' && allowed(view,'pause') && button(t('pause'), () => send('pause'), blocked),
              box('lsw-grow'), feedback && h('span', { role: 'status', className: 'lsw-success' }, t(feedback)),
              dirty && h('span', { role: 'status', className: 'lsw-warn' }, t('dirty')),
              (dirty || conflict || review?.affected.length > 0) && button(t('discard'), discard, busy, 'lsw-plain'),
              budgetOnly && view.baseBudget == null && button(t('tempSave'), () => send('budget', { budget: settings.ceiling, temporary: true }), blocked || invalid, '', { title: t(tempHint) }),
              view.baseBudget != null && !dirty && !readOnly && settings.formation === 'free' && button(t('retainBudget'), () => send('budget', { budget: settings.ceiling, temporary: false }), blocked || invalid),
              dirty && !readOnly && button(t(revoke ? 'revokeOnly' : 'save'), () => send('save', payload), blocked || (revoke ? conflict : invalid || grantOffline), 'lsw-primary'),
              !readOnly && !dirty && inactive(phase) && button(t('activate'), () => send('on'), blocked || invalid, 'lsw-primary'),
              showStart && tab !== 'crew' && button(t('toGoal'), () => setTab('crew'), blocked),
              showStart && tab === 'crew' && button(t(phase === 'standby' ? 'next' : 'start'), () => send('start', { goal: goal.trim() }), blocked || invalid || !!warning, 'lsw-primary'),
              !readOnly && !dirty && phase === 'paused' && button(t('resume'), () => send('resume'), blocked || invalid || !!(view.halted && view.running), 'lsw-primary'),
              recovery && allowed(view,'recover') && button(t(cleanup ? 'cleanExit' : 'recover'), () => confirm('recover'), blocked, 'lsw-primary'))))));
    }

    // Command history must never echo the control protocol into the conversation.
    function CommandRow({ node, t }) {
      const outcome = node.outcome;
      if (!outcome || !outcome.text || (outcome.kind === 'success' && outcome.text.trimStart().startsWith('{'))) return null;
      return h('div', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 13,
        color: outcome.kind === 'error' ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-label-secondary)' } }, `${t('title')} · ${outcome.text}`);
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.commands'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: dictionary(0), en: dictionary(1) }));
        ctx.slots.inject('conversation.chat.commandview', () => ctx.slots.register({
          name: 'conversation.chat.commandview', key: 'swarm', locale: NS,
        }, CommandRow));
        const editorFor = createEditors();
        const register = (name, id, order, hero) => ctx.slots.inject(name, () => ctx.slots.register({
          name, id, order, locale: NS,
          inject: () => ({ execute: (sessionId, line) => ctx.remote.commands.execute(sessionId, line, []) }),
        }, props => h(Dock, { ...props, key: props.sessionId, hero,
          editor: editorFor(props.inputActions, props.sessionId) })));
        register('conversation.composer.dock', NS, 5, false);
        register('conversation.hero.options', `${NS}-hero`, 20, true);
      },
    };
  },
});

export const VIP_PLAN_LEVEL_TEXT_MAP = {
  0: '免费版',
  1: '黄金会员',
  2: '白金会员',
  3: '至尊会员'
};

export const VIP_PLAN_OFFICIAL_PRESET_MAP = {
  FREE: {
    name: '免费版',
    groupCreateMaxActive: 0,
    groupMemberMaxCount: 0,
    messageRecallMinutes: 0,
    recommended: false
  },
  GOLD: {
    name: '黄金会员',
    groupCreateMaxActive: 1,
    groupMemberMaxCount: 200,
    messageRecallMinutes: 2,
    recommended: true
  },
  PLATINUM: {
    name: '白金会员',
    groupCreateMaxActive: 3,
    groupMemberMaxCount: 500,
    messageRecallMinutes: 5,
    recommended: false
  },
  ULTIMATE: {
    name: '至尊会员',
    groupCreateMaxActive: 5,
    groupMemberMaxCount: 1000,
    messageRecallMinutes: 10,
    recommended: false
  },
  SUPREME: {
    name: '至尊会员',
    groupCreateMaxActive: 5,
    groupMemberMaxCount: 1000,
    messageRecallMinutes: 10,
    recommended: false
  }
};

export const VIP_PLAN_ENTITLEMENT_SECTIONS = [
  {
    key: 'basic-group',
    title: '基础群管理功能',
    desc: '所有可建群套餐都建议具备的基础能力。',
    items: [
      { key: 'group.create.max_active', label: '可创建群聊数', type: 'int', desc: '0=不可创建，-1=不限' },
      { key: 'group.member.max_count', label: '单群人数上限', type: 'int', desc: '单个群聊最多容纳人数' }
    ]
  },
  {
    key: 'advanced-group',
    title: '高级群管理功能',
    desc: '适合常规运营群、会员群。',
    items: [
      { key: 'group.allow_invite', label: '允许普通成员邀请好友', type: 'bool', desc: 'true/false' },
      { key: 'group.allow_share_card', label: '允许普通成员分享名片', type: 'bool', desc: 'true/false' },
      { key: 'group.allow_member_add_friend', label: '允许普通成员加好友', type: 'bool', desc: 'true/false' },
      { key: 'group.hide_history_for_new_member', label: '新成员不可查看入群前消息', type: 'bool', desc: 'true/false' }
    ]
  },
  {
    key: 'enterprise-group',
    title: '企业级群管理功能',
    desc: '适合企业内控或高隐私要求场景。',
    items: [
      { key: 'group.silent_member_notice', label: '静默群成员动态消息', type: 'bool', desc: 'true/false' },
      { key: 'group.hide_member_id', label: '不能查看群成员 ID', type: 'bool', desc: 'true/false' }
    ]
  },
  {
    key: 'friend',
    title: '好友能力',
    desc: '好友申请与待处理容量控制。',
    items: [
      { key: 'friend.apply.daily_limit', label: '每日好友申请数', type: 'int', desc: '每天最多可发起的好友申请数' },
      { key: 'friend.apply.pending_limit', label: '待处理好友申请上限', type: 'int', desc: '发送后等待通过的申请上限' }
    ]
  },
  {
    key: 'message-call',
    title: '消息与通话',
    desc: '撤回、语音、视频等会话能力。',
    items: [
      { key: 'call.voice.initiate.enabled', label: '允许发起语音通话', type: 'bool', desc: 'true/false' },
      { key: 'call.video.initiate.enabled', label: '允许发起视频通话', type: 'bool', desc: 'true/false' },
      { key: 'call.initiate.daily_limit', label: '每日通话次数', type: 'int', desc: '0=不支持，-1=不限' },
      { key: 'call.max_duration_minutes', label: '单次通话时长', type: 'int', desc: '单位分钟，-1=不限' },
      { key: 'message.recall.minutes', label: '消息撤回时长', type: 'int', desc: '0=不支持，-1=不限' }
    ]
  },
  {
    key: 'upload',
    title: '上传限制',
    desc: '文件、图片、视频体积限制。',
    items: [
      { key: 'upload.file.max_mb', label: '文件上传大小', type: 'int', desc: '单位 MB' },
      { key: 'upload.image.max_mb', label: '图片上传大小', type: 'int', desc: '单位 MB' },
      { key: 'upload.video.max_mb', label: '视频上传大小', type: 'int', desc: '单位 MB' }
    ]
  }
];

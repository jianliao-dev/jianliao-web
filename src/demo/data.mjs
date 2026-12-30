// Offline fixtures only. These identities do not exist on the messaging server.
export const accounts = [
  { id: 71001, userName: 'demo01', nickName: '林夏', signature: '喜欢散步和拍照' },
  { id: 71002, userName: 'demo02', nickName: '小周', signature: '周末一起去骑车' },
  { id: 71003, userName: 'demo03', nickName: '阿宁', signature: '正在整理旅行相册' }
].map(user => ({ ...user, showNickName: user.nickName, online: true, onlineWeb: true, headImage: '', headImageThumb: '' }))

export const group = {
  id: 71010, name: '周末出游计划', showGroupName: '周末出游计划',
  ownerId: accounts[0].id, notice: '周六早上九点，公园南门集合。', memberCount: accounts.length
}

export function seedMessages(now) {
  const [xia, zhou, ning] = accounts
  return [
    [xia, zhou, '上次说的那条骑行路线，你还记得吗？'],
    [zhou, xia, '记得！从公园南门出发，沿河骑到白桥，大概半小时。'],
    [ning, xia, '我带相机，想拍一张大家在桥上的合照。'],
    [xia, ning, '好呀，我来带三脚架。'],
    [ning, zhou, '你有多余的头盔吗？'],
    [zhou, ning, '有的，我给你带一个。'],
    [xia, null, '周六九点在公园南门碰面，大家方便吗？'],
    [zhou, null, '可以。我带水和头盔，骑到白桥再休息。'],
    [ning, null, '那我带三明治！还有谁想喝咖啡？']
  ].map(([sender, recipient, content], index) => ({
    id: index + 1, type: 0, status: 3, content, sendTime: now - (10 - index) * 60000,
    sendId: sender.id, sendNickName: sender.nickName,
    ...(recipient ? { recvId: recipient.id } : { groupId: group.id, atUserIds: [] })
  }))
}

export function visibleTo(message, userId) {
  return message.groupId === group.id || message.recvId === userId || message.sendId === userId
}

export const MAX_PLAYERS = 8
export const ROUND_DURATIONS: readonly number[] = [30, 60, 90, 120, 180, 240, 300]
export const DEFAULT_ROUND_SECONDS = 120
export const REVEAL_MS = 4400

export function formatRoundDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  if (!minutes) return remainder + ' 秒'
  if (!remainder) return minutes + ' 分钟'
  return minutes + ' 分 ' + remainder + ' 秒'
}

export const INKS = [
  { name: '墨黑', color: '#22223e' },
  { name: '红色', color: '#e94758' },
  { name: '橙色', color: '#ea721b' },
  { name: '绿色', color: '#218f68' },
  { name: '蓝色', color: '#4663db' },
  { name: '紫色', color: '#9b4fd2' },
] as const

export const BUILT_IN_WORDS = [
  '西瓜', '火山', '牙刷', '企鹅', '大象', '闹钟', '煎鸡蛋', '摩天轮', '滑雪', '灯塔',
  '刺猬', '章鱼', '雪人', '扫把', '地铁', '风筝', '冰淇淋', '独角兽', '降落伞', '龙卷风',
  '鸵鸟', '仙人掌', '胡萝卜', '爆米花', '菠萝', '太阳镜', '考拉', '陀螺', '吉他', '面包',
  '消防车', '洗衣机', '天文望远镜', '小提琴', '机器人', '斑马线', '潜水艇', '小丑',
  '跳绳', '乌龟', '滑板', '放烟花', '木偶', '蜘蛛网', '过山车', '蜗牛', '皮划艇', '机器人吸尘器',
] as const

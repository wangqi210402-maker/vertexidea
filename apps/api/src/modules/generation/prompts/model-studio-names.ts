/** Library names for virtual models. DeepSeek copies any example surname. */

const SURNAMES = [
  '周',
  '陈',
  '赵',
  '吴',
  '郑',
  '王',
  '李',
  '张',
  '刘',
  '黄',
  '杨',
  '何',
  '高',
  '罗',
  '梁',
  '宋',
  '唐',
  '许',
  '邓',
  '冯',
  '曹',
  '彭',
  '曾',
  '萧',
  '蔡',
  '潘',
  '袁',
  '于',
  '董',
  '余',
  '叶',
  '蒋',
  '杜',
  '丁',
  '魏',
  '韩',
  '姜',
  '崔',
  '陆',
  '范',
  '方',
  '石',
  '姚',
  '谭',
  '邹',
  '熊',
  '金',
  '郝',
  '孔',
  '白',
  '孟',
  '秦',
  '顾',
  '谢',
  '江',
  '钟',
  '沈',
  '徐',
  '孙',
  '马',
  '朱',
  '胡',
  '郭',
  '林',
  '苏',
] as const

const GIVEN = [
  '清和',
  '安然',
  '知夏',
  '念初',
  '予安',
  '书宁',
  '景禾',
  '听澜',
  '望舒',
  '怀瑾',
  '采薇',
  '疏影',
  '明昭',
  '静姝',
  '嘉树',
  '南枝',
  '星河',
  '月白',
  '青梧',
  '芷兰',
  '薇宁',
  '瑶光',
  '婷然',
  '雪见',
  '竹音',
  '荷风',
  '梨涡',
  '杏雨',
  '桃夭',
  '桐华',
  '柏舟',
  '柳如',
  '乔茵',
  '若溪',
  '以宁',
  '可岚',
  '慕晴',
  '语桐',
  '婉清',
  '舒迟',
] as const

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const current = out[i]!
    out[i] = out[j]!
    out[j] = current
  }
  return out
}

/** Surnames used by recent stills. Stops the next jobs from landing on 张 / 林 again. */
const recentSurnames: string[] = []
const RECENT_SURNAME_CAP = 24

export function clearRecentModelStudioNames(): void {
  recentSurnames.length = 0
}

/** One batch: different surname on every still, and not a surname just used. */
export function assignModelStudioNames(
  count: number,
  random: () => number = Math.random,
): string[] {
  if (!Number.isFinite(count) || count < 1) return []
  const blocked = new Set(recentSurnames)
  let pool = SURNAMES.filter((surname) => !blocked.has(surname))
  if (pool.length < count) pool = [...SURNAMES]
  const surnames = shuffle(pool, random)
  const given = shuffle(GIVEN, random)
  const names: string[] = []
  const used = new Set<string>()
  for (let i = 0; i < count; i++) {
    const surname = surnames[i % surnames.length]!
    let name = ''
    for (let g = 0; g < given.length; g++) {
      const candidate = surname + given[(i + g) % given.length]!
      if (!used.has(candidate)) {
        name = candidate
        break
      }
    }
    if (!name) name = `${surname}${i + 1}`
    used.add(name)
    names.push(name)
    recentSurnames.push(surname)
  }
  while (recentSurnames.length > RECENT_SURNAME_CAP) recentSurnames.shift()
  return names
}

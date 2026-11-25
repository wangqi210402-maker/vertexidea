import { describe, expect, it } from 'vitest'
import {
  DETAIL_TEMPLATE_IMAGE_CAP,
  normalizeDetailTemplateCategoryName,
  selectDetailTemplateSources,
  type DetailTemplateCandidate,
} from '@vertexidea/shared'

function file(
  patch: Partial<DetailTemplateCandidate> & Pick<DetailTemplateCandidate, 'relativePath'>,
): DetailTemplateCandidate {
  return {
    role: 'detail',
    kind: 'image',
    sortIndex: 0,
    objectKey: `${patch.relativePath}.src`,
    jobId: null,
    ...patch,
  }
}

describe('normalizeDetailTemplateCategoryName', () => {
  it('keeps a short name and rejects an empty or oversized one', () => {
    expect(normalizeDetailTemplateCategoryName('  短 靴  ')).toBe('短 靴')
    expect(normalizeDetailTemplateCategoryName('   ')).toBeNull()
    expect(normalizeDetailTemplateCategoryName('鞋'.repeat(33))).toBeNull()
  })
})

describe('selectDetailTemplateSources', () => {
  it('keeps detail images only and prefers a generated object', () => {
    const selected = selectDetailTemplateSources(
      [
        file({ relativePath: '主图/a.jpg', role: 'main', sortIndex: 0, jobId: 'job-main' }),
        file({ relativePath: '详情图/b.jpg', sortIndex: 2, jobId: 'job-b', objectKey: 'src-b' }),
        file({ relativePath: '说明.txt', kind: 'text', sortIndex: 1, objectKey: null }),
        file({ relativePath: '详情图/a.jpg', sortIndex: 1, jobId: 'job-a', objectKey: 'src-a' }),
      ],
      [
        { jobId: 'job-a', objectKey: 'out-a' },
        { jobId: 'job-b', objectKey: null },
        { jobId: 'job-a', objectKey: 'older-a' },
      ],
    )
    expect(selected.omitted).toBe(0)
    expect(selected.items).toEqual([
      { fileName: 'a.jpg', objectKey: 'out-a', sortIndex: 0, from: 'generated' },
      { fileName: 'b.jpg', objectKey: 'src-b', sortIndex: 1, from: 'original' },
    ])
  })

  it('drops images with no bytes and stores one copy of a repeated key', () => {
    const selected = selectDetailTemplateSources(
      [
        file({ relativePath: '详情图/empty.jpg', objectKey: null, sortIndex: 0 }),
        file({ relativePath: '详情图/one.jpg', objectKey: 'same', sortIndex: 1 }),
        file({ relativePath: '详情图/two.jpg', objectKey: 'same', sortIndex: 2 }),
      ],
      [],
    )
    expect(selected.items.map((item) => item.fileName)).toEqual(['one.jpg'])
  })

  it('renames colliding file names and reports images past the cap', () => {
    const files = Array.from({ length: DETAIL_TEMPLATE_IMAGE_CAP + 2 }, (_, index) =>
      file({
        relativePath: '详情图/shoe.jpg',
        objectKey: `obj/${index}.jpg`,
        sortIndex: index,
      }),
    )
    const selected = selectDetailTemplateSources(files, [])
    expect(selected.items).toHaveLength(DETAIL_TEMPLATE_IMAGE_CAP)
    expect(selected.omitted).toBe(2)
    expect(selected.items[0]?.fileName).toBe('shoe.jpg')
    expect(selected.items[1]?.fileName).toBe('shoe-2.jpg')
    expect(selected.items.at(-1)?.sortIndex).toBe(DETAIL_TEMPLATE_IMAGE_CAP - 1)
  })
})

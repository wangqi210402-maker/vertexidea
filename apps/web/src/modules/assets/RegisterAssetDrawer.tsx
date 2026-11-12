import { useId, useState, type FormEvent } from 'react'
import type { Asset } from '@vertexidea/shared'
import {
  Button,
  Drawer,
  Field,
  Input,
  Plus,
  Select,
} from '@vertexidea/ui'
import { createAsset } from '../../api/resources'
import { useMediaUpload } from '../../shell/media-transfer'
import styles from './assets.module.css'

type RegisterKind = 'image' | 'video' | 'file'

type Props = {
  open: boolean
  token: string
  onOpenChange: (open: boolean) => void
  onCreated?: (asset: Asset) => void
  /** When set, lock kind and hide the type select (product-set uses image). */
  fixedKind?: RegisterKind
  defaultTags?: string[]
}

function acceptForKind(kind: RegisterKind): string | undefined {
  if (kind === 'video') return 'video/mp4,video/webm,video/quicktime'
  if (kind === 'image') return 'image/jpeg,image/png,image/webp,image/gif'
  return undefined
}

export function RegisterAssetDrawer({
  open,
  token,
  onOpenChange,
  onCreated,
  fixedKind,
  defaultTags = ['upload'],
}: Props) {
  const formId = useId()
  const { runUpload } = useMediaUpload()
  const [name, setName] = useState('')
  const [sku, setSku] = useState('')
  const [kind, setKind] = useState<RegisterKind>(fixedKind ?? 'image')
  const [file, setFile] = useState<File | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setName('')
      setSku('')
      setKind(fixedKind ?? 'image')
      setFile(null)
      setError(null)
      setPending(false)
    }
  }

  const activeKind = fixedKind ?? kind

  const onCreate = async (e: FormEvent) => {
    e.preventDefault()
    if (!file) {
      setError('请选择要上传的文件')
      return
    }
    setPending(true)
    setError(null)
    try {
      const displayName = name.trim() || file.name
      let created: Asset | null = null
      const { keys, failures } = await runUpload({
        token,
        label: displayName,
        files: [file],
        kind: activeKind,
        withPreview: activeKind === 'image',
        onUploaded: async (result) => {
          created = await createAsset(
            token,
            {
              name: displayName,
              kind: activeKind,
              mimeType: file.type || 'application/octet-stream',
              sizeBytes: file.size,
              objectKey: result.objectKey,
              thumbObjectKey: result.thumbObjectKey,
              sku: sku.trim() || null,
              tags: defaultTags,
            },
            crypto.randomUUID(),
          )
        },
      })
      if (!keys[0] || failures.length > 0 || !created) {
        throw new Error(failures[0] || '上传失败')
      }
      onCreated?.(created)
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : '上传失败')
    } finally {
      setPending(false)
    }
  }

  return (
    <Drawer
      open={open}
      title="登记素材"
      description="文件直传对象存储（TOS），API 只签发上传地址"
      onClose={() => onOpenChange(false)}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            variant="primary"
            leadingIcon={<Plus size={14} />}
            disabled={pending || !file}
            onClick={() => {
              const form = document.getElementById(formId) as HTMLFormElement | null
              form?.requestSubmit()
            }}
          >
            {pending ? '上传中…' : '上传'}
          </Button>
        </>
      }
    >
      <form id={formId} className={styles.formGrid} onSubmit={(e) => void onCreate(e)}>
        {error ? <p className={styles.flash}>{error}</p> : null}
        <Field label="文件" htmlFor={`${formId}-file`}>
          <Input
            id={`${formId}-file`}
            type="file"
            accept={acceptForKind(activeKind)}
            required
            onChange={(e) => {
              const next = e.target.files?.[0] ?? null
              setFile(next)
              if (next && !name.trim()) {
                setName(next.name.replace(/\.[^.]+$/, ''))
              }
            }}
          />
        </Field>
        <Field label="名称" htmlFor={`${formId}-name`}>
          <Input
            id={`${formId}-name`}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </Field>
        <Field label="货号" htmlFor={`${formId}-sku`}>
          <Input
            id={`${formId}-sku`}
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            placeholder="可选，用于分组"
          />
        </Field>
        {fixedKind ? null : (
          <Field label="类型" htmlFor={`${formId}-kind`}>
            <Select
              id={`${formId}-kind`}
              value={kind}
              onChange={(e) => setKind(e.target.value as RegisterKind)}
            >
              <option value="image">图片</option>
              <option value="video">视频</option>
              <option value="file">文件</option>
            </Select>
          </Field>
        )}
      </form>
    </Drawer>
  )
}

export type { Props as RegisterAssetDrawerProps }

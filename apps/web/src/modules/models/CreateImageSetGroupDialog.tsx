import { useId, useState } from 'react'
import type { ImageSetGroup } from '@vertexidea/shared'
import { Button, Dialog, Field, Input } from '@vertexidea/ui'
import { createImageSetGroup } from '../../api/resources'
import styles from './models.module.css'

type Props = {
  open: boolean
  token: string
  onOpenChange: (open: boolean) => void
  onCreated?: (group: ImageSetGroup) => void
}

export function CreateImageSetGroupDialog({
  open,
  token,
  onOpenChange,
  onCreated,
}: Props) {
  const formId = useId()
  const [name, setName] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setName('')
      setPending(false)
      setError(null)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const label = name.trim()
    if (!label) {
      setError('请填写分类名称')
      return
    }
    if (!token) {
      setError('未登录')
      return
    }
    setPending(true)
    setError(null)
    try {
      const created = await createImageSetGroup(
        token,
        { name: label },
        crypto.randomUUID(),
      )
      onOpenChange(false)
      onCreated?.(created)
    } catch (err) {
      setError(err instanceof Error ? err.message : '新建分类失败')
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open={open}
      title="新建分类"
      description="分类用于归拢项目私有套图，可稍后在分类内上传套图"
      onClose={() => !pending && onOpenChange(false)}
      size="sm"
      footer={
        <>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button
            variant="primary"
            disabled={pending || !name.trim()}
            onClick={() => {
              const formEl = document.getElementById(
                formId,
              ) as HTMLFormElement | null
              formEl?.requestSubmit()
            }}
          >
            {pending ? '创建中…' : '确认创建'}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className={styles.createForm}
        onSubmit={(e) => void handleSubmit(e)}
      >
        <Field label="分类名称" htmlFor="isg-name">
          <Input
            id="isg-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如：白底静物"
            autoFocus
            disabled={pending}
          />
        </Field>
        {error ? (
          <p className={styles.createError} role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Dialog>
  )
}

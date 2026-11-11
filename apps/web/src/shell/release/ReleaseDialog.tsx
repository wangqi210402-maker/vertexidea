import { Button, Dialog } from '@vertexidea/ui'

export function ReleaseDialog({
  open,
  onUpdate,
  onLater,
}: {
  open: boolean
  onUpdate: () => void
  onLater: () => void
}) {
  return (
    <Dialog
      open={open}
      size="sm"
      title="有新版本"
      description="点击更新后继续。正在执行的任务会保留。"
      onClose={onLater}
      footer={
        <Button variant="primary" onClick={onUpdate}>
          更新
        </Button>
      }
    />
  )
}

import { Textarea, Field } from '@vertexidea/ui'
import styles from './pay.module.css'

export function SecretBox(props: {
  id: string
  label: string
  configured: boolean
  value: string
  onChange: (value: string) => void
}) {
  return (
    <>
      <Field label={props.label} htmlFor={props.id}>
        <Textarea
          id={props.id}
          className={styles.pem}
          rows={4}
          value={props.value}
          onChange={(ev) => props.onChange(ev.target.value)}
          autoComplete="off"
          spellCheck={false}
          placeholder={props.configured ? '已保存，留空则不修改' : '粘贴后保存'}
        />
      </Field>
      <p className={styles.secretMeta}>
        {props.configured ? `${props.label}：已保存` : `${props.label}：尚未填写`}
      </p>
    </>
  )
}

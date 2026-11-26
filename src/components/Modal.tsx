import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

interface Props {
  title: string
  className?: string
  close: () => void
  children: ReactNode
}

export function Modal({ title, className, close, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog ref={ref} className={className} aria-labelledby={titleId} onCancel={(event) => {
      event.preventDefault()
      close()
    }}>
      <div className="dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button className="btn quiet small" type="button" onClick={close}>关闭</button>
      </div>
      {children}
    </dialog>
  )
}

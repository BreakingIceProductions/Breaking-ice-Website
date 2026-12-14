'use client'

import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'
import { R2Upload } from './r2-upload'

/**
 * A contractor's upload: a new version of a cut, straight into the review room. It is never sent to
 * the client from here (the server refuses that for contractors anyway); Josh sends it once he's watched it.
 */
export function CrewUpload({ projectId, titles = [], fixedTitle }: { projectId: string; titles?: string[]; fixedTitle?: string }) {
  const router = useRouter()
  const id = useId()
  const [title, setTitle] = useState(fixedTitle ?? titles[0] ?? '')
  const [msg, setMsg] = useState('')
  return (
    <div className="stack gap-3">
      {fixedTitle ? (
        <p className="small muted m0">Adds the next version of {fixedTitle}. Josh sends it to the client once he’s watched it.</p>
      ) : (
        <>
          <label htmlFor={`t-${id}`} className="small muted">Title (the same title makes it the next version)</label>
          <input id={`t-${id}`} className="input" list={`l-${id}`} value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} placeholder="Main film" />
          <datalist id={`l-${id}`}>{titles.map((t) => <option key={t} value={t} />)}</datalist>
          <p className="small muted m0">It isn’t sent to the client. Josh sends it once he’s watched it.</p>
        </>
      )}
      <R2Upload
        projectId={projectId}
        title={title}
        notes=""
        send={false}
        onAdded={(m) => {
          setMsg(m)
          router.refresh()
        }}
      />
      {msg && <p className="small muted m0" role="status">{msg}</p>}
    </div>
  )
}

import { redirect } from 'next/navigation'

/** Leads and projects share one board now: Pipeline, with Sales on the left. Old links land there. */
export default function Leads() {
  redirect('/admin/pipeline')
}

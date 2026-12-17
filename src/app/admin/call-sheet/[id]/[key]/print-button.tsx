'use client'

export function PrintButton() {
  return <button type="button" className="btn btn-primary btn-sm cs-p-print" onClick={() => window.print()}>Print or save as PDF</button>
}

import type { CSSProperties } from 'react'

export const btn: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    height: '36px',
    padding: '0 12px',
    gap: '8px',
    fontSize: '14px',
    fontWeight: 500,
    flexShrink: 0
}
export const icon = { size: 16, strokeWidth: 1.5 }
export const title: CSSProperties = { fontSize: '28px', fontWeight: 700, lineHeight: 1.3 }
export const dialog: CSSProperties = { padding: '16px', width: 'min(432px, calc(100vw - 64px))', display: 'flex', flexDirection: 'column', gap: '16px' }
export const dialogTitle: CSSProperties = { fontSize: '18px', fontWeight: 700, lineHeight: 1.4 }
export const label: CSSProperties = { fontSize: '13px', color: 'var(--text-secondary)' }
export const error: CSSProperties = { fontSize: '14px', color: 'var(--negative)', whiteSpace: 'pre-wrap' }

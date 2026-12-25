import { useState } from 'react'
import { IconButton } from '@concrnt/ui'
import { Check, Copy } from 'lucide-react'
import { icon } from './style.ts'

export const CopyUrl = (props: { url: string }) => {
    const [copied, setCopied] = useState(false)

    return (
        <IconButton
            title={copied ? 'コピーしました' : 'URL をコピー'}
            style={{ color: 'var(--text-muted)', flexShrink: 0 }}
            onClick={(e) => {
                e.stopPropagation()
                void navigator.clipboard.writeText(props.url).then(() => {
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1500)
                })
            }}
        >
            {copied ? <Check {...icon} /> : <Copy {...icon} />}
        </IconButton>
    )
}

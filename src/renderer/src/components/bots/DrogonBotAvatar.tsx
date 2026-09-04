import { Bot } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { DrogonBotCharacterPreset } from '../../../../shared/drogon-bot-contract'
import { getDrogonBotAvatarSrc } from '@/lib/drogon-bot-avatar-assets'

export function DrogonBotAvatar({
  preset,
  alt,
  className
}: {
  preset: DrogonBotCharacterPreset
  alt: string
  className?: string
}): React.JSX.Element {
  const src = getDrogonBotAvatarSrc(preset)

  return (
    <span
      role="img"
      aria-label={alt}
      className={cn(
        'flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted text-muted-foreground',
        className
      )}
    >
      {src ? (
        <img
          src={src}
          alt=""
          aria-hidden
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
        />
      ) : (
        <Bot className="size-4" aria-hidden />
      )}
    </span>
  )
}

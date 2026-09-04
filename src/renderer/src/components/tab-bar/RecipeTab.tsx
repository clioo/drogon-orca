import { Network, Pin, X } from 'lucide-react'
import { useSortable } from '@dnd-kit/sortable'
import type { Tab } from '../../../../shared/tab-types'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTabStripPointerActivation } from './tab-strip-pointer-activation'
import {
  ACTIVE_TAB_INDICATOR_CLASSES,
  getDropIndicatorClasses,
  getTabRootStateClasses,
  getTabStripBorderClasses,
  type DropIndicator
} from './drop-indicator'
import { preventMiddleButtonDefault } from './middle-button-default-guard'
import type { TabDragItemData } from '../tab-group/useTabDragSplit'
import { TAB_CONTAINER_WIDTH_CLASSES, TAB_LABEL_WIDTH_CLASSES } from './tab-width-rules'

export default function RecipeTab({
  tab,
  isActive,
  isPinned,
  hasTabsToRight,
  onActivate,
  onClose,
  dragData,
  dropIndicator,
  includeTopTabBorder = true
}: {
  tab: Tab & { contentType: 'recipe' }
  isActive: boolean
  isPinned: boolean
  hasTabsToRight: boolean
  onActivate: () => void
  onClose: () => void
  dragData: TabDragItemData
  dropIndicator?: DropIndicator
  includeTopTabBorder?: boolean
}): React.JSX.Element {
  const { attributes, listeners, setNodeRef } = useSortable({
    id: tab.id,
    data: dragData
  })
  const title = (tab.customLabel ?? tab.label) || 'Recipe'
  const { onPointerDown } = useTabStripPointerActivation({ onActivate })
  return (
    <div className={TAB_CONTAINER_WIDTH_CLASSES}>
      <Tooltip>
        <TooltipTrigger asChild>
          <div
            ref={setNodeRef}
            data-testid="recipe-tab"
            data-tab-id={tab.id}
            data-active={isActive ? 'true' : 'false'}
            data-pinned={isPinned ? 'true' : 'false'}
            {...attributes}
            {...listeners}
            className={`group relative flex h-full cursor-pointer select-none items-center px-1.5 text-xs outline-none focus:outline-none focus-visible:outline-none ${getTabStripBorderClasses(hasTabsToRight, { includeTopBorder: includeTopTabBorder })} ${getDropIndicatorClasses(dropIndicator ?? null)} ${getTabRootStateClasses(isActive)}`}
            onPointerDown={(event) => {
              onPointerDown(
                event,
                listeners?.onPointerDown as
                  | ((event: React.PointerEvent<Element>) => void)
                  | undefined
              )
            }}
            onMouseDown={(event) => {
              if (event.button === 1) {
                event.preventDefault()
              }
            }}
            onMouseUp={preventMiddleButtonDefault}
            onAuxClick={(event) => {
              if (event.button === 1) {
                event.preventDefault()
                event.stopPropagation()
                if (!isPinned) {
                  onClose()
                }
              }
            }}
          >
            {isActive ? <span className={ACTIVE_TAB_INDICATOR_CLASSES} aria-hidden /> : null}
            <Network className="mr-1 size-3 shrink-0 text-muted-foreground" aria-hidden />
            {isPinned ? (
              <Pin className="mr-1 size-3 shrink-0 text-muted-foreground" aria-hidden />
            ) : null}
            <span className={`${TAB_LABEL_WIDTH_CLASSES} mr-1`}>{title}</span>
            {!isPinned ? (
              <button
                type="button"
                data-tab-close-button="true"
                aria-label={`Close tab ${title}`}
                className={`relative z-10 flex size-4 shrink-0 items-center justify-center rounded-sm ${isActive ? 'text-muted-foreground hover:bg-muted hover:text-foreground' : 'text-transparent group-hover:text-muted-foreground hover:!bg-muted hover:!text-foreground focus-visible:!bg-muted focus-visible:!text-foreground'}`}
                onPointerDown={(event) => event.stopPropagation()}
                onMouseDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  onClose()
                }}
              >
                <X className="size-3" />
              </button>
            ) : null}
          </div>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>
          {title}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}

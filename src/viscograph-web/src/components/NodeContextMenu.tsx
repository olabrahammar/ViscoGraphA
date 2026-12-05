import {
  GitFork,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
} from 'lucide-react';
import { useRef } from 'react';
import type { FocusDepth } from '../store/useGraphStore';
import { NODE_TYPE_META, type NodeDto } from '../types/graph';
import {
  clampFloatingPosition,
  useMeasuredSize,
  type BoxSize,
} from './floatingPosition';

export interface NodeScreenBounds {
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
}

export interface NodeContextMenuProps {
  node: NodeDto;
  screenPos: NodeScreenBounds;
  containerSize: BoxSize;
  isPinned: boolean;
  focusDepth: FocusDepth;
  onAddChild: () => void;
  onEdit: () => void;
  onToggleFocusDepth: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
}

const FALLBACK_MENU_SIZE: BoxSize = { width: 216, height: 248 };

export function NodeContextMenu({
  node,
  screenPos,
  containerSize,
  isPinned,
  focusDepth,
  onAddChild,
  onEdit,
  onToggleFocusDepth,
  onTogglePin,
  onDelete,
}: NodeContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuSize = useMeasuredSize(menuRef, FALLBACK_MENU_SIZE);

  const meta = NODE_TYPE_META[node.type];
  const gap = 12;

  // Prefer anchoring to the top-right edge of the node; flip left if near right edge.
  let preferredLeft = screenPos.x + screenPos.halfWidth + gap;
  if (preferredLeft + menuSize.width + 12 > containerSize.width) {
    preferredLeft = screenPos.x - screenPos.halfWidth - menuSize.width - gap;
  }
  const preferredTop = screenPos.y - screenPos.halfHeight - 8;

  const { left, top } = clampFloatingPosition(
    preferredLeft,
    preferredTop,
    menuSize,
    containerSize,
  );

  return (
    <div
      ref={menuRef}
      className="vg-floating-menu vg-glass"
      style={{ left, top }}
      role="menu"
      aria-label={`Actions for ${node.name}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="vg-floating-menu-header">
        <span
          className="vg-type-dot"
          style={{ backgroundColor: meta.color }}
          aria-hidden="true"
        />
        <span className="vg-floating-menu-title" title={node.name}>
          {node.name}
        </span>
        <span className="vg-floating-menu-type">{meta.label}</span>
      </div>

      <div className="vg-floating-menu-actions">
        <button
          type="button"
          role="menuitem"
          className="vg-menu-btn is-primary"
          onClick={onAddChild}
        >
          <Plus size={14} aria-hidden="true" />
          <span>Add child node</span>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vg-menu-btn"
          onClick={onEdit}
        >
          <Pencil size={14} aria-hidden="true" />
          <span>Edit details</span>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vg-menu-btn"
          onClick={onToggleFocusDepth}
        >
          <GitFork size={14} aria-hidden="true" />
          <span>{focusDepth === 1 ? 'Expand 2-hop' : '1-hop focus'}</span>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vg-menu-btn"
          onClick={onTogglePin}
        >
          {isPinned ? (
            <>
              <PinOff size={14} aria-hidden="true" />
              <span>Unpin</span>
            </>
          ) : (
            <>
              <Pin size={14} aria-hidden="true" />
              <span>Pin locally</span>
            </>
          )}
        </button>

        <div className="vg-menu-divider" role="separator" />

        <button
          type="button"
          role="menuitem"
          className="vg-menu-btn is-danger"
          onClick={onDelete}
        >
          <Trash2 size={14} aria-hidden="true" />
          <span>Delete</span>
        </button>
      </div>
    </div>
  );
}

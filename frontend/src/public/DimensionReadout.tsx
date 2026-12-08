import type { DimensionAnnotation, DimensionId } from './dimensionAnnotations';

/**
 * Interactive CAD dimension readout for the 2D motor canvas.
 *
 * Each row mirrors its annotation's dashed swatch; hovering or clicking a row
 * highlights that exact dimension line on the 2D cross-section.
 */
export function DimensionReadout({ annotations, activeDimension, onSelect, onHover }: {
  annotations: DimensionAnnotation[];
  activeDimension: DimensionId | null;
  onSelect: (dimension: DimensionId | null) => void;
  onHover: (dimension: DimensionId | null) => void;
}) {
  return (
    <div className="public-dimension-readout" aria-label="Main component dimensions">
      {annotations.map((annotation) => {
        const isActive = annotation.id === activeDimension;
        const hasLine = annotation.shapes.length > 0;
        return (
          <button
            type="button"
            key={annotation.id}
            className={`dim-row${isActive ? ' is-active' : ''}${hasLine ? '' : ' is-lineless'}`}
            aria-pressed={isActive}
            title={hasLine
              ? (annotation.note
                ? `${annotation.label}, ${annotation.note} — click to highlight it`
                : 'Click to highlight this dimension on the motor')
              : `${annotation.label} is ${annotation.note ?? 'not shown in cross-section'}`}
            onClick={() => onSelect(isActive ? null : annotation.id)}
            onPointerEnter={() => onHover(hasLine ? annotation.id : null)}
            onPointerLeave={() => onHover(null)}
            onFocus={() => onHover(hasLine ? annotation.id : null)}
            onBlur={() => onHover(null)}
          >
            <span className="dim-swatch" aria-hidden="true" style={hasLine ? undefined : { borderTopColor: 'transparent' }} />
            <span className="dim-label">{annotation.label}</span>
            <span className="dim-value">{annotation.value}</span>
          </button>
        );
      })}
    </div>
  );
}

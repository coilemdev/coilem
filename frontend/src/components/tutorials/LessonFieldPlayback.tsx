import React from 'react';
import { FLUX_OVER_RANGE_COLOR, FLUX_SCALE_MAX_T, HEAT_COLORS } from '../../public/fluxColorScale';
import { useLessonSolveClient } from './lessonSolveClient';
import type { MotorConstantsPlaybackData } from './lessonSolveTypes';

type LayerId = 'geometry' | 'flux_density' | 'field_lines' | 'flux_lines' | 'mesh';

interface LessonFieldPlaybackProps {
  playback: MotorConstantsPlaybackData;
  showFluxDensity: boolean;
  showFieldLines: boolean;
  /** The field as connected lines, for a playback that carries that layer. */
  showFluxLines?: boolean;
  showMesh: boolean;
  playing: boolean;
  /** Electrical cycles shown per second: the playback speed times the pole pairs. */
  cyclesPerSecond: number;
  /** Called when the rotor position on show changes. */
  onFrame: (index: number) => void;
  /** Called when the pictures cannot be loaded, as when the solver has dropped an old run. */
  onLost?: () => void;
  label: string;
}

/** Each position is flattened to one picture this many pixels square. */
const FRAME_SIZE_PX = 640;
const LOAD_CONCURRENCY = 4;

/**
 * Plays a solved field from its drawn images, the ones the Solve view plays.
 *
 * Drawing a position from the raw solver data takes about a tenth of a second,
 * which caps playback near nine positions a second. Here every position is
 * flattened once into a bitmap, so showing the next one is a single draw.
 */
export function LessonFieldPlayback({
  playback, showFluxDensity, showFieldLines, showFluxLines = false, showMesh, playing, cyclesPerSecond, onFrame, onLost, label,
}: LessonFieldPlaybackProps) {
  const solveClient = useLessonSolveClient();
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const bitmapsRef = React.useRef<Array<ImageBitmap | null>>([]);
  const indexRef = React.useRef(0);
  const [loaded, setLoaded] = React.useState(0);
  const [hasFrame, setHasFrame] = React.useState(false);
  const hasFrameRef = React.useRef(false);
  const [failed, setFailed] = React.useState(false);
  const onFrameRef = React.useRef(onFrame);
  onFrameRef.current = onFrame;
  const onLostRef = React.useRef(onLost);
  onLostRef.current = onLost;
  const frameCount = playback.frames.length;
  const layerKey = `${showFluxDensity ? 'f' : ''}${showFieldLines ? 'l' : ''}${showFluxLines ? 'c' : ''}${showMesh ? 'm' : ''}`;

  const draw = React.useCallback((index: number) => {
    const canvas = canvasRef.current;
    const bitmap = bitmapsRef.current[index];
    if (!canvas || !bitmap) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (!hasFrameRef.current) {
      hasFrameRef.current = true;
      setHasFrame(true);
    }
  }, []);

  // Flatten the layers on show into one bitmap per rotor position.
  React.useEffect(() => {
    const controller = new AbortController();
    const layers: LayerId[] = [
      'geometry',
      ...(showFluxDensity ? ['flux_density' as const] : []),
      ...(showMesh ? ['mesh' as const] : []),
      ...(showFluxLines ? ['flux_lines' as const] : []),
      ...(showFieldLines ? ['field_lines' as const] : []),
    ];
    const previous = bitmapsRef.current;
    const bitmaps: Array<ImageBitmap | null> = new Array(frameCount).fill(null);
    let done = 0;
    setFailed(false);

    const loadFrame = async (index: number) => {
      const scratch = document.createElement('canvas');
      scratch.width = FRAME_SIZE_PX;
      scratch.height = FRAME_SIZE_PX;
      const context = scratch.getContext('2d');
      if (!context) throw new Error('no 2d context');
      for (const layer of layers) {
        const artifactId = playback.frames[index].layers[layer];
        if (!artifactId) continue;
        const blob = await solveClient.fetchPlaybackImage(artifactId, controller.signal);
        const image = await createImageBitmap(blob, {
          resizeWidth: FRAME_SIZE_PX, resizeHeight: FRAME_SIZE_PX, resizeQuality: 'high',
        });
        context.drawImage(image, 0, 0);
        image.close();
      }
      const flattened = await createImageBitmap(scratch);
      if (controller.signal.aborted) { flattened.close(); return; }
      bitmaps[index] = flattened;
      done += 1;
      setLoaded(done);
      // Swap pictures only once the new set can replace the old one in full.
      if (done === frameCount) {
        bitmapsRef.current = bitmaps;
        previous.forEach((bitmap) => bitmap?.close());
        draw(indexRef.current % frameCount);
      } else if (previous.every((bitmap) => bitmap === null) && index === 0) {
        bitmapsRef.current = bitmaps;
        draw(0);
      }
    };

    setLoaded(0);
    let next = 0;
    const worker = async () => {
      while (next < frameCount && !controller.signal.aborted) {
        const index = next;
        next += 1;
        await loadFrame(index);
      }
    };
    Promise.all(Array.from({ length: LOAD_CONCURRENCY }, worker)).catch(() => {
      if (controller.signal.aborted) return;
      setFailed(true);
      onLostRef.current?.();
    });
    return () => {
      controller.abort();
      // Pictures that never replaced the old set are dropped here.
      if (bitmapsRef.current !== bitmaps) bitmaps.forEach((bitmap) => bitmap?.close());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback, layerKey, solveClient]);

  React.useEffect(() => () => {
    bitmapsRef.current.forEach((bitmap) => bitmap?.close());
    bitmapsRef.current = [];
  }, []);

  const ready = bitmapsRef.current.length === frameCount && bitmapsRef.current.every(Boolean);
  const allLoaded = loaded === frameCount;

  // Play: the position follows the clock, so a slow frame is skipped, not queued.
  React.useEffect(() => {
    if (!playing || !ready || frameCount < 2) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    let frame = 0;
    const startIndex = indexRef.current;
    const startMs = performance.now();
    const framesPerSecond = cyclesPerSecond * frameCount;
    const tick = (now: number) => {
      // Faster than the screen refreshes, positions are skipped; the speed stays true.
      const index = (startIndex + Math.floor(((now - startMs) / 1000) * framesPerSecond)) % frameCount;
      if (index !== indexRef.current) {
        indexRef.current = index;
        draw(index);
        onFrameRef.current(index);
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
    // `allLoaded` restarts the loop when a new set of pictures has been swapped in.
  }, [allLoaded, cyclesPerSecond, draw, frameCount, playing, ready]);

  return (
    <figure className="mc-playback">
      <canvas ref={canvasRef} width={FRAME_SIZE_PX} height={FRAME_SIZE_PX} role="img" aria-label={label} />
      {showFluxDensity ? (
        <figcaption className="mc-playback-scale">
          <span>|B| 0.0</span>
          <i aria-hidden="true" style={{ background: `linear-gradient(90deg, ${HEAT_COLORS.join(', ')})` }} />
          <span>{playback.flux_scale_max_T.toFixed(1)} T</span>
          {playback.flux_scale_max_T >= FLUX_SCALE_MAX_T - 1e-6 ? (
            <span className="mc-playback-scale-over">
              <b aria-hidden="true" style={{ background: FLUX_OVER_RANGE_COLOR }} />
              &gt; {playback.flux_scale_max_T.toFixed(1)} T
            </span>
          ) : null}
        </figcaption>
      ) : null}
      {!failed && !hasFrame ? (
        <p className="mc-empty mc-field-wait is-working" role="status" aria-live="polite">
          Drawing the field: {loaded}/{frameCount}…
        </p>
      ) : null}
      {failed ? <p className="mc-playback-status">The field pictures could not be loaded.</p>
        : !allLoaded && hasFrame ? <p className="mc-playback-status is-working" role="status" aria-live="polite">Drawing the field: {loaded}/{frameCount}</p> : null}
    </figure>
  );
}

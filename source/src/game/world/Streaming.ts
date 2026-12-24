/**
 * Decide when the main thread should rescan the streaming ring.
 *
 * Worker jobs run asynchronously, so being in flight is not itself a reason to repeat the same
 * full render-distance scan every animation frame. Chunk/mesh replies set `workChanged`; movement
 * is immediate; otherwise scan periodically as a safety net for dropped/stale replies.
 */
export const STREAMING_IDLE_SCAN_FRAMES = 10;

export function shouldScanChunks(moved: boolean, workChanged: boolean, skippedFrames: number): boolean {
  return moved || workChanged || skippedFrames >= STREAMING_IDLE_SCAN_FRAMES;
}

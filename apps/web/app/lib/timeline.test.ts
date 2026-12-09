import { describe, expect, it } from 'vitest';
import {
  clampTimelinePixelsPerSecond,
  deleteTimelineClip,
  formatTimelineRulerLabel,
  getTimelineClipBoundaries,
  getTimelineContentXFromTime,
  getTimelineCutPosition,
  getTimelineDuration,
  getTimelineFitPixelsPerSecond,
  getTimelinePositionAtTime,
  getTimelineRulerInterval,
  getTimelineRulerMarks,
  getTimelineSecondsFromPixelDelta,
  getTimelineTimeFromContentX,
  getTimelineTrimSnapTargets,
  getTimelineZoomRange,
  maximumTimelinePixelsPerSecond,
  minimumTimelineClipDuration,
  removeTimelineClipSide,
  snapTimelineTime,
  splitTimelineClip,
  timelineEndPaddingPixels,
  trimTimelineClip,
  type TimelineClip,
} from './timeline';

const clips: TimelineClip[] = [
  { id: 'clip-a', mediaId: 'media-a', trimStart: 0, trimEnd: 5 },
  { id: 'clip-b', mediaId: 'media-b', trimStart: 2, trimEnd: 9 },
];

const mediaDurations = new Map<string, number | null>([
  ['media-a', 5],
  ['media-b', 12],
]);

describe('getTimelinePositionAtTime', () => {
  it('returns null for an empty timeline', () => {
    expect(getTimelinePositionAtTime([], 0)).toBeNull();
  });

  it('selects the following clip at an exact boundary', () => {
    const position = getTimelinePositionAtTime(clips, 5, mediaDurations);

    expect(position?.clip.id).toBe('clip-b');
    expect(position?.clipIndex).toBe(1);
    expect(position?.clipStart).toBe(5);
    expect(position?.localOffset).toBe(0);
    expect(position?.sourceTime).toBe(2);
  });

  it('maps global time through trimStart', () => {
    const position = getTimelinePositionAtTime(clips, 8, mediaDurations);

    expect(position?.clip.id).toBe('clip-b');
    expect(position?.localOffset).toBe(3);
    expect(position?.sourceTime).toBe(5);
  });

  it('maps total duration to a safe frame inside the last clip', () => {
    const position = getTimelinePositionAtTime(clips, 12, mediaDurations);

    expect(position?.clip.id).toBe('clip-b');
    expect(position?.sourceTime).toBeLessThan(9);
    expect(position?.sourceTime).toBeCloseTo(8.999, 3);
  });

  it('maps adjacent clips of the same media with different trims', () => {
    const sameMediaClips: TimelineClip[] = [
      { id: 'clip-a1', mediaId: 'media-a', trimStart: 0, trimEnd: 5 },
      { id: 'clip-a2', mediaId: 'media-a', trimStart: 10, trimEnd: 20 },
    ];
    const durations = new Map([['media-a', 30]]);

    expect(getTimelinePositionAtTime(sameMediaClips, 4.9, durations)?.sourceTime).toBeCloseTo(4.9);
    expect(getTimelinePositionAtTime(sameMediaClips, 5, durations)?.sourceTime).toBe(10);
  });
});

describe('timeline pixel mapping', () => {
  it('converts trim drag pixels to seconds with the current zoom', () => {
    expect(getTimelineSecondsFromPixelDelta(40, 20)).toBe(2);
    expect(getTimelineSecondsFromPixelDelta(-20, 20)).toBe(-1);
    expect(getTimelineSecondsFromPixelDelta(40, 80)).toBe(0.5);
  });

  it('maps content pixels to timeline time and clamps to duration', () => {
    expect(getTimelineTimeFromContentX(160, 12, 20)).toBe(8);
    expect(getTimelineTimeFromContentX(-20, 12, 20)).toBe(0);
    expect(getTimelineTimeFromContentX(400, 12, 20)).toBe(12);
    expect(getTimelineTimeFromContentX(50, 12, 5)).toBe(10);
  });

  it('maps timeline time to content pixels and clamps to duration', () => {
    expect(getTimelineContentXFromTime(8, 12, 20)).toBe(160);
    expect(getTimelineContentXFromTime(-1, 12, 20)).toBe(0);
    expect(getTimelineContentXFromTime(15, 12, 20)).toBe(240);
  });
});

describe('timeline zoom', () => {
  it('fits the whole timeline inside the visible width with end padding', () => {
    const pixelsPerSecond = getTimelineFitPixelsPerSecond(195, 1500);

    expect(195 * pixelsPerSecond + timelineEndPaddingPixels).toBeCloseTo(1500);
  });

  it('caps the fit zoom for very short timelines', () => {
    expect(getTimelineFitPixelsPerSecond(1, 1500)).toBe(maximumTimelinePixelsPerSecond);
  });

  it('allows zooming out to half of the fit zoom and clamps manual zoom', () => {
    const range = getTimelineZoomRange(10);

    expect(range.minimum).toBe(5);
    expect(clampTimelinePixelsPerSecond(1, range)).toBe(5);
    expect(clampTimelinePixelsPerSecond(1000, range)).toBe(maximumTimelinePixelsPerSecond);
  });

  it('picks ruler intervals that keep labels apart', () => {
    expect(getTimelineRulerInterval(200)).toBe(0.5);
    expect(getTimelineRulerInterval(20)).toBe(5);
    expect(getTimelineRulerInterval(1)).toBe(120);
  });

  it('creates ruler marks up to the visible end', () => {
    expect(getTimelineRulerMarks(25, 10)).toEqual([0, 10, 20]);
    expect(getTimelineRulerMarks(1.5, 0.5)).toEqual([0, 0.5, 1, 1.5]);
  });

  it('formats ruler labels with tenths only when needed', () => {
    expect(formatTimelineRulerLabel(90, 30)).toBe('01:30');
    expect(formatTimelineRulerLabel(1.5, 0.5)).toBe('00:01.5');
    expect(formatTimelineRulerLabel(3720, 600)).toBe('01:02:00');
  });
});

describe('snapTimelineTime', () => {
  it('snaps to the closest target inside the threshold', () => {
    expect(snapTimelineTime(4.93, [0, 5, 5.2], 0.1)).toBe(5);
  });

  it('keeps the time when no target is close enough', () => {
    expect(snapTimelineTime(4.5, [0, 5], 0.1)).toBe(4.5);
  });

  it('lists clip boundaries in timeline time', () => {
    expect(getTimelineClipBoundaries(clips)).toEqual([0, 5, 12]);
  });

  it('uses fixed boundaries and the playhead as left-edge snap targets', () => {
    expect(getTimelineTrimSnapTargets(clips, 'clip-b', 'start', 7)).toEqual([7, 0]);
    expect(getTimelineTrimSnapTargets(clips, 'clip-a', 'start', 3)).toEqual([3, 12]);
  });

  it('uses only the playhead as a right-edge snap target', () => {
    expect(getTimelineTrimSnapTargets(clips, 'clip-a', 'end', 3)).toEqual([3]);
    expect(getTimelineTrimSnapTargets(clips, 'missing', 'end', 3)).toEqual([]);
  });
});

describe('trimTimelineClip', () => {
  const clip: TimelineClip = {
    id: 'clip-trim',
    mediaId: 'media-a',
    trimStart: 2,
    trimEnd: 10,
  };

  it('trims the left edge without changing trimEnd', () => {
    expect(trimTimelineClip(clip, 'start', 4, 20)).toEqual({
      ...clip,
      trimStart: 4,
    });
  });

  it('trims the right edge without changing trimStart', () => {
    expect(trimTimelineClip(clip, 'end', 8, 20)).toEqual({
      ...clip,
      trimEnd: 8,
    });
  });

  it('clamps trim edges to source boundaries', () => {
    expect(trimTimelineClip(clip, 'start', -5, 12).trimStart).toBe(0);
    expect(trimTimelineClip(clip, 'end', 50, 12).trimEnd).toBe(12);
  });

  it('enforces the minimum clip duration', () => {
    const leftTrimmed = trimTimelineClip(clip, 'start', clip.trimEnd, 20);
    const rightTrimmed = trimTimelineClip(clip, 'end', clip.trimStart, 20);

    expect(leftTrimmed.trimEnd - leftTrimmed.trimStart).toBeCloseTo(minimumTimelineClipDuration);
    expect(rightTrimmed.trimEnd - rightTrimmed.trimStart).toBeCloseTo(minimumTimelineClipDuration);
  });
});

describe('timeline split', () => {
  it('splits a clip in the middle with two new IDs', () => {
    const result = splitTimelineClip([clips[1]!], 'clip-b', 5, 'clip-b-left', 'clip-b-right');

    expect(result).toEqual([
      { id: 'clip-b-left', mediaId: 'media-b', trimStart: 2, trimEnd: 5 },
      { id: 'clip-b-right', mediaId: 'media-b', trimStart: 5, trimEnd: 9 },
    ]);
  });

  it('rejects a split at either clip boundary', () => {
    expect(splitTimelineClip([clips[0]!], 'clip-a', 0, 'left', 'right')).toBeNull();
    expect(splitTimelineClip([clips[0]!], 'clip-a', 5, 'left', 'right')).toBeNull();
  });

  it('finds the clip under the playhead without a selection', () => {
    expect(getTimelineCutPosition(clips, 8)).toEqual({
      clip: clips[1],
      clipStart: 5,
      sourceTime: 5,
    });
  });

  it('rejects a cut when the playhead is too close to a clip edge', () => {
    expect(getTimelineCutPosition(clips, 5)).toBeNull();
    expect(getTimelineCutPosition(clips, 5.05)).toBeNull();
    expect(getTimelineCutPosition([], 1)).toBeNull();
  });
});

describe('removeTimelineClipSide', () => {
  it('removes the part left of the cut by moving trimStart', () => {
    expect(removeTimelineClipSide(clips, 'clip-b', 'left', 5)).toEqual([
      clips[0],
      { ...clips[1], trimStart: 5 },
    ]);
  });

  it('removes the part right of the cut by moving trimEnd', () => {
    expect(removeTimelineClipSide(clips, 'clip-b', 'right', 5)).toEqual([
      clips[0],
      { ...clips[1], trimEnd: 5 },
    ]);
  });

  it('rejects cuts that would leave a clip shorter than the minimum', () => {
    expect(removeTimelineClipSide(clips, 'clip-b', 'left', 2.05)).toBeNull();
    expect(removeTimelineClipSide(clips, 'missing', 'right', 5)).toBeNull();
  });
});

describe('deleteTimelineClip', () => {
  it('deletes a middle clip and keeps no-gap duration derived from the remaining clips', () => {
    const threeClips: TimelineClip[] = [
      clips[0]!,
      clips[1]!,
      { id: 'clip-c', mediaId: 'media-c', trimStart: 3, trimEnd: 7 },
    ];
    const result = deleteTimelineClip(threeClips, 'clip-b');

    expect(result.map((clip) => clip.id)).toEqual(['clip-a', 'clip-c']);
    expect(getTimelineDuration(result)).toBe(9);
  });

  it('deletes the final clip', () => {
    expect(deleteTimelineClip(clips, 'clip-b')).toEqual([clips[0]]);
  });

  it('returns an empty timeline after deleting the only clip', () => {
    expect(deleteTimelineClip([clips[0]!], 'clip-a')).toEqual([]);
  });
});

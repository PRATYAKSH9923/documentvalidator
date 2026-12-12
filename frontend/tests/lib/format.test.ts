import { formatConfidence, formatDuration, formatFileSize } from '../../src/lib/format';

describe('format', () => {
  it('formats durations', () => {
    expect(formatDuration(42)).toBe('42 ms');
    expect(formatDuration(1500)).toBe('1.5 s');
    expect(formatDuration(125_000)).toBe('2 min 5 s');
  });
  it('formats confidence as a percentage', () => {
    expect(formatConfidence(0.826)).toBe('83%');
  });
  it('formats file sizes', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });
});

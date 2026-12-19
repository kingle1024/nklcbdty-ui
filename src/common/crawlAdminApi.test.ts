import { formatCrawlTime, formatDuration } from './crawlAdminApi';

jest.mock('axios', () => ({}));
jest.mock('./adminApi', () => ({}));

describe('formatCrawlTime', () => {
  const now = new Date(2026, 11, 19, 10, 0, 0);
  it('오늘이면 시각만', () => {
    expect(formatCrawlTime('2026-12-19T07:00:12', now)).toBe('오늘 07:00');
  });
  it('다른 날이면 월-일 시각', () => {
    expect(formatCrawlTime('2026-12-18T07:24:01', now)).toBe('12-18 07:24');
  });
  it('없으면 -', () => {
    expect(formatCrawlTime(null, now)).toBe('-');
  });
});

describe('formatDuration', () => {
  it('1분 미만', () => {
    expect(formatDuration('2026-12-19T07:00:00', '2026-12-19T07:00:42')).toBe('42초');
  });
  it('1분 이상', () => {
    expect(formatDuration('2026-12-19T07:00:00', '2026-12-19T07:03:05')).toBe('3분 5초');
  });
  it('끝나지 않았으면 null', () => {
    expect(formatDuration('2026-12-19T07:00:00', null)).toBeNull();
  });
});

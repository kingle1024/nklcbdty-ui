import {
  CompanyCrawlStatus,
  CrawlRun,
  detectFinished,
  formatCrawlTime,
  formatDuration,
  formatElapsed,
} from './crawlAdminApi';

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

describe('formatElapsed', () => {
  const now = new Date(2026, 11, 19, 10, 1, 5);
  it('시작부터 지금까지', () => {
    expect(formatElapsed('2026-12-19T10:00:00', now)).toBe('1분 5초');
  });
  it('시계가 어긋나 미래면 null', () => {
    expect(formatElapsed('2026-12-19T10:05:00', now)).toBeNull();
  });
});

describe('detectFinished', () => {
  const run = (id: number, status: string, newCount: number | null = null): CrawlRun => ({
    id,
    companyCd: 'NAVER',
    trigger: 'ADMIN',
    status,
    startedAt: '2026-12-19T10:00:00',
    finishedAt: status === 'RUNNING' ? null : '2026-12-19T10:00:29',
    newCount,
    errorMessage: null,
    requestedBy: 'admin',
  });
  const company = (state: CompanyCrawlStatus['state'], lastRun: CrawlRun | null): CompanyCrawlStatus => ({
    companyCd: 'NAVER',
    companyNm: '네이버',
    state,
    lastRun,
    lastSuccessAt: null,
    liveCount: 0,
    totalCount: 0,
    linkErrorCount: 0,
  });
  const res = (c: CompanyCrawlStatus) => ({ companies: [c], recent: [] });

  it('실행 중이던 크롤이 끝나면 잡는다', () => {
    const done = detectFinished(res(company('RUNNING', run(2, 'RUNNING'))), res(company(null, run(2, 'SUCCESS', 16))));
    expect(done).toHaveLength(1);
    expect(done[0].run.newCount).toBe(16);
  });
  it('대기 중이었다가 폴링 사이에 통째로 끝나도 잡는다', () => {
    const done = detectFinished(res(company('QUEUED', run(1, 'SUCCESS'))), res(company(null, run(2, 'FAILED'))));
    expect(done.map((d) => d.run.status)).toEqual(['FAILED']);
  });
  it('정기 크롤(state 없이 RUNNING)이 끝나도 잡는다', () => {
    expect(detectFinished(res(company(null, run(3, 'RUNNING'))), res(company(null, run(3, 'SUCCESS'))))).toHaveLength(1);
  });
  it('아직 실행 중이면 없다', () => {
    expect(detectFinished(res(company('QUEUED', run(1, 'SUCCESS'))), res(company('RUNNING', run(2, 'RUNNING'))))).toEqual([]);
  });
  it('원래 쉬고 있던 회사는 없다', () => {
    expect(detectFinished(res(company(null, run(1, 'SUCCESS'))), res(company(null, run(1, 'SUCCESS'))))).toEqual([]);
  });
  it('시작 기록이 안 남아 lastRun 이 그대로면 없다', () => {
    expect(detectFinished(res(company('RUNNING', run(1, 'SUCCESS'))), res(company(null, run(1, 'SUCCESS'))))).toEqual([]);
  });
  it('첫 로드는 없다', () => {
    expect(detectFinished(null, res(company(null, run(1, 'SUCCESS'))))).toEqual([]);
  });
});

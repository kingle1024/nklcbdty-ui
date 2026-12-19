import adminApi from './adminApi';

// 관리자 크롤 재실행·크롤링 현황(/api/admin/crawl).
// 실행 요청은 서버 큐에 들어가고 202 로 바로 돌아온다. 진행은 현황을 다시 읽어서 본다.

export type CrawlRunStatus = 'RUNNING' | 'SUCCESS' | 'FAILED';
export type CrawlInFlight = 'QUEUED' | 'RUNNING';

export interface CrawlRun {
  id: number;
  companyCd: string;
  trigger: 'SCHEDULE' | 'ADMIN' | string;
  status: CrawlRunStatus | string;
  startedAt: string | null;
  finishedAt: string | null;
  newCount: number | null;
  errorMessage: string | null;
  requestedBy: string | null;
}

export interface CompanyCrawlStatus {
  companyCd: string;
  companyNm: string;
  state: CrawlInFlight | null;
  lastRun: CrawlRun | null;
  lastSuccessAt: string | null;
  liveCount: number;
  totalCount: number;
  linkErrorCount: number;
}

export interface CrawlStatusResponse {
  companies: CompanyCrawlStatus[];
  recent: CrawlRun[];
}

export const fetchCrawlStatus = async (): Promise<CrawlStatusResponse> => {
  const { data } = await adminApi.get<CrawlStatusResponse>('/api/admin/crawl/status');
  return {
    companies: Array.isArray(data?.companies) ? data.companies : [],
    recent: Array.isArray(data?.recent) ? data.recent : [],
  };
};

/** @returns 큐에 새로 들어간 회사 코드 */
export const runCrawl = async (companyCd: string): Promise<string[]> => {
  const { data } = await adminApi.post(`/api/admin/crawl/${encodeURIComponent(companyCd)}`);
  return Array.isArray(data?.queued) ? data.queued : [];
};

/** @returns 큐에 새로 들어간 회사 코드(이미 대기·실행 중인 회사는 빠진다) */
export const runAllCrawls = async (): Promise<string[]> => {
  const { data } = await adminApi.post('/api/admin/crawl/all');
  return Array.isArray(data?.queued) ? data.queued : [];
};

/** "2026-12-19T07:00:12" → "12-19 07:00". 오늘이면 시각만. */
export const formatCrawlTime = (iso: string | null | undefined, now: Date = new Date()): string => {
  if (!iso) return '-';
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return iso;
  const [, y, mo, d, h, mi] = m;
  const today =
    Number(y) === now.getFullYear() && Number(mo) === now.getMonth() + 1 && Number(d) === now.getDate();
  return today ? `오늘 ${h}:${mi}` : `${mo}-${d} ${h}:${mi}`;
};

/** 걸린 시간. 끝나지 않았으면 null. */
export const formatDuration = (startedAt: string | null, finishedAt: string | null): string | null => {
  if (!startedAt || !finishedAt) return null;
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const sec = Math.round(ms / 1000);
  return sec < 60 ? `${sec}초` : `${Math.floor(sec / 60)}분 ${sec % 60}초`;
};

export const TRIGGER_LABEL: Record<string, string> = { SCHEDULE: '정기', ADMIN: '수동' };

/** 지금 대기·실행 중인가. 다른 경로(정기 크롤)가 돌리는 중이면 state 는 null 이고 lastRun 이 RUNNING 이다. */
export const isInFlight = (c: CompanyCrawlStatus): boolean =>
  c.state !== null || c.lastRun?.status === 'RUNNING';

/** 실행 중이면 시작부터 지금까지. 시계가 어긋나 음수거나 하루를 넘으면 null. */
export const formatElapsed = (startedAt: string | null | undefined, now: Date = new Date()): string | null => {
  if (!startedAt) return null;
  const ms = now.getTime() - new Date(startedAt).getTime();
  if (!Number.isFinite(ms) || ms < 0 || ms > 24 * 3600 * 1000) return null;
  const sec = Math.floor(ms / 1000);
  return sec < 60 ? `${sec}초` : `${Math.floor(sec / 60)}분 ${sec % 60}초`;
};

export interface CrawlFinished {
  companyCd: string;
  companyNm: string;
  run: CrawlRun;
}

/**
 * 직전 현황에서 대기·실행 중이던 회사 가운데, 이번 현황에서 끝난(SUCCESS/FAILED) 실행을 고른다.
 * 실행 요청 → 현황 폴링 사이에 크롤이 통째로 끝나도 lastRun 이 새 기록으로 바뀌었으면 잡는다.
 */
export const detectFinished = (
  prev: CrawlStatusResponse | null,
  next: CrawlStatusResponse
): CrawlFinished[] => {
  if (!prev) return [];
  const before = new Map(prev.companies.map((c) => [c.companyCd, c]));
  const finished: CrawlFinished[] = [];
  next.companies.forEach((c) => {
    const p = before.get(c.companyCd);
    const run = c.lastRun;
    if (!p || !isInFlight(p) || isInFlight(c) || !run) return;
    if (run.status !== 'SUCCESS' && run.status !== 'FAILED') return;
    const sameRunAsBefore = p.lastRun?.id === run.id && p.lastRun?.status === run.status;
    if (sameRunAsBefore) return;
    finished.push({ companyCd: c.companyCd, companyNm: c.companyNm, run });
  });
  return finished;
};

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useHistory } from 'react-router-dom';
import { IonPage, IonContent, IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { refreshOutline, playOutline, playForwardOutline } from 'ionicons/icons';
import { Helmet } from 'react-helmet';
import CommonHeader from '../common/CommonHeader';
import AdminSidebar from '../common/AdminSidebar';
import { isAdminLoggedIn } from '../common/adminApi';
import {
  CompanyCrawlStatus,
  CrawlRun,
  CrawlFinished,
  CrawlStatusResponse,
  detectFinished,
  fetchCrawlStatus,
  formatCrawlTime,
  formatDuration,
  formatElapsed,
  isInFlight,
  runAllCrawls,
  runCrawl,
  TRIGGER_LABEL,
} from '../common/crawlAdminApi';
import './AdminCrawl.css';

// 크롤이 대기·실행 중이면 자주, 아니면 가끔 현황을 다시 읽는다.
const BUSY_POLL_MS = 4000;
const IDLE_POLL_MS = 30000;
// 화면에 남겨 둘 "방금 끝난 크롤" 결과 수
const FINISHED_KEEP = 10;

// 서버의 SUCCESS 는 크롤 → 저장 → 목록 캐시 갱신이 끝난 뒤에 찍힌다. 그래서 "완료" 로 보여 준다.
const statusOf = (c: CompanyCrawlStatus): { label: string; className: string } => {
  if (c.state === 'QUEUED') return { label: '대기 중', className: 'crawl-badge queued' };
  if (c.state === 'RUNNING') return { label: '진행 중', className: 'crawl-badge running' };
  const run = c.lastRun;
  if (!run) return { label: '기록 없음', className: 'crawl-badge none' };
  if (run.status === 'SUCCESS') return { label: '완료', className: 'crawl-badge success' };
  if (run.status === 'FAILED') return { label: '실패', className: 'crawl-badge failed' };
  // 다른 경로(정기 크롤)가 지금 돌리는 중
  return { label: '진행 중', className: 'crawl-badge running' };
};

const runStatusLabel = (r: CrawlRun) =>
  r.status === 'SUCCESS' ? '완료' : r.status === 'FAILED' ? '실패' : '진행 중';

const finishedText = ({ companyNm, run }: CrawlFinished): string => {
  const duration = formatDuration(run.startedAt, run.finishedAt);
  if (run.status === 'FAILED') {
    return `${companyNm} 크롤 실패${duration ? ` (${duration})` : ''}${run.errorMessage ? ` — ${run.errorMessage}` : ''}`;
  }
  return `${companyNm} 크롤 완료 — 신규 ${run.newCount ?? 0}건${duration ? ` · ${duration}` : ''}`;
};

const errorMessageOf = (e: unknown, fallback: string): string => {
  const res = (e as { response?: { status?: number; data?: { message?: string } } })?.response;
  if (res?.data?.message) return res.data.message;
  if (res?.status === 404) return '서버에 크롤 관리 API 가 아직 없습니다. 백엔드 배포가 반영되면 보입니다.';
  if (!res) return `${fallback} (서버 응답 없음 — 서버 오류이거나 네트워크 문제입니다)`;
  return fallback;
};

const AdminCrawl: React.FC = () => {
  const history = useHistory();
  const [data, setData] = useState<CrawlStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<string | null>(null); // 회사 코드 또는 'ALL'

  useEffect(() => {
    if (!isAdminLoggedIn()) {
      history.replace('/admin');
    }
  }, [history]);

  const [finished, setFinished] = useState<CrawlFinished[]>([]);
  const [now, setNow] = useState(() => new Date());

  const requestSeq = useRef(0);
  const lastData = useRef<CrawlStatusResponse | null>(null);

  const load = useCallback(async (quiet = false) => {
    const seq = ++requestSeq.current;
    if (!quiet) setLoading(true);
    try {
      const result = await fetchCrawlStatus();
      if (seq !== requestSeq.current) return;
      // 진행하던 크롤이 끝났으면 결과(완료·신규 건수·소요 / 실패 사유)를 위에 띄운다.
      const done = detectFinished(lastData.current, result);
      lastData.current = result;
      if (done.length > 0) {
        setFinished((prev) => [...done, ...prev].slice(0, FINISHED_KEEP));
        // "요청했습니다" 안내는 남은 크롤이 없으면 걷는다.
        if (!result.companies.some(isInFlight)) setNotice(null);
      }
      setData(result);
      setNow(new Date());
      setError(null);
    } catch (e) {
      if (seq !== requestSeq.current) return;
      setError(errorMessageOf(e, '크롤링 현황을 불러오지 못했습니다.'));
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const busy = !!data && data.companies.some(isInFlight);

  useEffect(() => {
    const timer = window.setInterval(() => load(true), busy ? BUSY_POLL_MS : IDLE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [busy, load]);

  // 진행 중이면 경과 시간이 초 단위로 흐르게 한다.
  useEffect(() => {
    if (!busy) return undefined;
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, [busy]);

  const handleRun = async (c: CompanyCrawlStatus) => {
    setSubmitting(c.companyCd);
    setNotice(null);
    try {
      await runCrawl(c.companyCd);
      setNotice(`${c.companyNm} 크롤을 요청했습니다. 끝나면 결과가 여기에 뜹니다.`);
    } catch (e) {
      setNotice(errorMessageOf(e, `${c.companyNm} 크롤 요청에 실패했습니다.`));
    } finally {
      setSubmitting(null);
      load(true);
    }
  };

  const handleRunAll = async () => {
    if (!window.confirm('모든 회사의 크롤을 차례로 돌립니다. 20분 넘게 걸릴 수 있습니다. 진행할까요?')) return;
    setSubmitting('ALL');
    setNotice(null);
    try {
      const queued = await runAllCrawls();
      setNotice(
        queued.length === 0
          ? '모든 회사가 이미 대기 중이거나 실행 중입니다.'
          : `${queued.length}개 회사를 차례로 크롤합니다. 한 곳씩 끝날 때마다 결과가 여기에 뜹니다.`
      );
    } catch (e) {
      setNotice(errorMessageOf(e, '전체 크롤 요청에 실패했습니다.'));
    } finally {
      setSubmitting(null);
      load(true);
    }
  };

  const companies = data?.companies ?? [];
  const nameOf = (cd: string) => companies.find((c) => c.companyCd === cd)?.companyNm ?? cd;

  return (
    <IonPage>
      <Helmet>
        <title>크롤링 관리</title>
        <meta charSet="utf-8" />
      </Helmet>
      <CommonHeader />
      <IonContent>
        <div style={{ display: 'flex', alignItems: 'flex-start' }}>
          <AdminSidebar />
          <div className="crawl-main">
            <header className="crawl-header">
              <div>
                <h1>크롤링 관리</h1>
                <p>회사별로 공고를 다시 긁어옵니다. 매일 07:00 정기 크롤 결과도 함께 보입니다.</p>
              </div>
              <div className="crawl-actions">
                <IonButton fill="outline" color="medium" onClick={() => load()} disabled={loading}>
                  <IonIcon slot="start" icon={refreshOutline} />
                  새로고침
                </IonButton>
                <IonButton onClick={handleRunAll} disabled={submitting !== null || !data}>
                  {submitting === 'ALL' ? <IonSpinner name="crescent" /> : <IonIcon slot="start" icon={playForwardOutline} />}
                  모두 실행
                </IonButton>
              </div>
            </header>

            {notice && <div className="crawl-notice">{notice}</div>}
            {error && <div className="crawl-error">{error}</div>}
            {finished.length > 0 && (
              <div className="crawl-finished">
                <div className="crawl-finished-head">
                  <strong>방금 끝난 크롤</strong>
                  <button type="button" onClick={() => setFinished([])}>지우기</button>
                </div>
                <ul>
                  {finished.map((f) => (
                    <li key={f.run.id} className={f.run.status === 'FAILED' ? 'failed' : 'success'}>
                      <span className="crawl-finished-at">{formatCrawlTime(f.run.finishedAt, now)}</span>
                      {finishedText(f)}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {loading && !data ? (
              <div className="crawl-loading"><IonSpinner name="crescent" /></div>
            ) : (
              <>
                <div className="crawl-table-wrap">
                  <table className="crawl-table">
                    <thead>
                      <tr>
                        <th>회사</th>
                        <th>상태</th>
                        <th>마지막 실행</th>
                        <th title="크롤 → 저장 → 목록 갱신까지 끝까지 성공한 시각(시작 시각이 아님)">마지막 완료</th>
                        <th className="num">신규</th>
                        <th className="num">노출 중</th>
                        <th className="num" title="링크 점검이 상세페이지를 못 열어 숨겨진 공고(end_date=2000-01-01)">링크오류</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {companies.map((c) => {
                        const badge = statusOf(c);
                        const run = c.lastRun;
                        const duration = run ? formatDuration(run.startedAt, run.finishedAt) : null;
                        const inFlight = c.state !== null;
                        const running = run?.status === 'RUNNING';
                        const elapsed = running && c.state !== 'QUEUED' ? formatElapsed(run?.startedAt, now) : null;
                        return (
                          <tr key={c.companyCd}>
                            <td className="company">{c.companyNm}</td>
                            <td>
                              <span className={badge.className}>
                                {isInFlight(c) && <IonSpinner name="dots" className="crawl-badge-spinner" />}
                                {badge.label}
                              </span>
                              {elapsed && <span className="crawl-sub">{elapsed} 경과</span>}
                              {run?.status === 'FAILED' && !inFlight && run.errorMessage && (
                                <div className="crawl-err-msg" title={run.errorMessage}>{run.errorMessage}</div>
                              )}
                            </td>
                            <td>
                              {run ? (
                                <>
                                  {formatCrawlTime(run.startedAt, now)} 시작
                                  <span className="crawl-sub">
                                    {TRIGGER_LABEL[run.trigger] ?? run.trigger}
                                    {running
                                      ? ' · 진행 중'
                                      : run.finishedAt
                                        ? ` · ${duration ? `${duration} 만에 ` : ''}${run.status === 'FAILED' ? '실패' : '완료'}`
                                        : ''}
                                  </span>
                                </>
                              ) : '-'}
                            </td>
                            <td>{formatCrawlTime(c.lastSuccessAt, now)}</td>
                            <td className="num">{run?.newCount ?? '-'}</td>
                            <td className="num">
                              <strong className={c.liveCount === 0 ? 'zero' : undefined}>{c.liveCount}</strong>
                              <span className="crawl-sub"> / {c.totalCount}</span>
                            </td>
                            <td className={`num${c.linkErrorCount > 0 ? ' warn' : ''}`}>{c.linkErrorCount}</td>
                            <td className="num">
                              <IonButton
                                size="small"
                                fill="outline"
                                onClick={() => handleRun(c)}
                                disabled={inFlight || submitting !== null}
                              >
                                {submitting === c.companyCd ? (
                                  <IonSpinner name="crescent" />
                                ) : (
                                  <>
                                    <IonIcon slot="start" icon={playOutline} />
                                    실행
                                  </>
                                )}
                              </IonButton>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="crawl-help">
                  완료 = 크롤 → 저장 → 목록 갱신까지 끝난 것(요청이 접수된 것이 아님) · 신규 = 마지막 실행에서 새로 저장한 공고 수(기존 공고의 마감일 갱신은 세지 않음) · 노출 중 / 전체 = 지금 목록에 보이는 공고 / 쌓인 공고
                </p>

                <h2 className="crawl-h2">최근 실행 이력</h2>
                {data && data.recent.length === 0 ? (
                  <p className="crawl-help">아직 기록이 없습니다. 이 화면이 배포된 뒤의 실행부터 쌓입니다.</p>
                ) : (
                  <div className="crawl-table-wrap">
                    <table className="crawl-table compact">
                      <thead>
                        <tr>
                          <th>시작</th>
                          <th>회사</th>
                          <th>구분</th>
                          <th>결과</th>
                          <th>소요</th>
                          <th className="num">신규</th>
                          <th>메모</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data?.recent ?? []).map((r) => (
                          <tr key={r.id}>
                            <td>{formatCrawlTime(r.startedAt)}</td>
                            <td>{nameOf(r.companyCd)}</td>
                            <td>{TRIGGER_LABEL[r.trigger] ?? r.trigger}{r.requestedBy ? ` (${r.requestedBy})` : ''}</td>
                            <td className={r.status === 'FAILED' ? 'warn' : undefined}>{runStatusLabel(r)}</td>
                            <td>
                              {r.status === 'RUNNING'
                                ? (formatElapsed(r.startedAt, now) ?? '-') + ' 경과'
                                : formatDuration(r.startedAt, r.finishedAt) ?? '-'}
                            </td>
                            <td className="num">{r.newCount ?? '-'}</td>
                            <td className="crawl-err-msg" title={r.errorMessage ?? ''}>{r.errorMessage ?? ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
};

export default AdminCrawl;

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
  CrawlStatusResponse,
  fetchCrawlStatus,
  formatCrawlTime,
  formatDuration,
  runAllCrawls,
  runCrawl,
  TRIGGER_LABEL,
} from '../common/crawlAdminApi';
import './AdminCrawl.css';

// 크롤이 대기·실행 중이면 자주, 아니면 가끔 현황을 다시 읽는다.
const BUSY_POLL_MS = 4000;
const IDLE_POLL_MS = 30000;

const statusOf = (c: CompanyCrawlStatus): { label: string; className: string } => {
  if (c.state === 'RUNNING') return { label: '실행 중', className: 'crawl-badge running' };
  if (c.state === 'QUEUED') return { label: '대기 중', className: 'crawl-badge queued' };
  const run = c.lastRun;
  if (!run) return { label: '기록 없음', className: 'crawl-badge none' };
  if (run.status === 'SUCCESS') return { label: '성공', className: 'crawl-badge success' };
  if (run.status === 'FAILED') return { label: '실패', className: 'crawl-badge failed' };
  // 다른 경로(정기 크롤)가 지금 돌리는 중
  return { label: '실행 중', className: 'crawl-badge running' };
};

const runStatusLabel = (r: CrawlRun) =>
  r.status === 'SUCCESS' ? '성공' : r.status === 'FAILED' ? '실패' : '실행 중';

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

  const requestSeq = useRef(0);

  const load = useCallback(async (quiet = false) => {
    const seq = ++requestSeq.current;
    if (!quiet) setLoading(true);
    try {
      const result = await fetchCrawlStatus();
      if (seq !== requestSeq.current) return;
      setData(result);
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

  const busy =
    !!data &&
    data.companies.some((c) => c.state !== null || c.lastRun?.status === 'RUNNING');

  useEffect(() => {
    const timer = window.setInterval(() => load(true), busy ? BUSY_POLL_MS : IDLE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [busy, load]);

  const handleRun = async (c: CompanyCrawlStatus) => {
    setSubmitting(c.companyCd);
    setNotice(null);
    try {
      await runCrawl(c.companyCd);
      setNotice(`${c.companyNm} 크롤을 시작했습니다.`);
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
          : `${queued.length}개 회사를 차례로 크롤합니다.`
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
                        <th>마지막 성공</th>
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
                        return (
                          <tr key={c.companyCd}>
                            <td className="company">{c.companyNm}</td>
                            <td>
                              <span className={badge.className}>{badge.label}</span>
                              {run?.status === 'FAILED' && !inFlight && run.errorMessage && (
                                <div className="crawl-err-msg" title={run.errorMessage}>{run.errorMessage}</div>
                              )}
                            </td>
                            <td>
                              {run ? (
                                <>
                                  {formatCrawlTime(run.startedAt)}
                                  <span className="crawl-sub">
                                    {TRIGGER_LABEL[run.trigger] ?? run.trigger}
                                    {duration ? ` · ${duration}` : ''}
                                  </span>
                                </>
                              ) : '-'}
                            </td>
                            <td>{formatCrawlTime(c.lastSuccessAt)}</td>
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
                  신규 = 마지막 실행에서 새로 저장한 공고 수(기존 공고의 마감일 갱신은 세지 않음) · 노출 중 / 전체 = 지금 목록에 보이는 공고 / 쌓인 공고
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
                            <td>{formatDuration(r.startedAt, r.finishedAt) ?? '-'}</td>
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

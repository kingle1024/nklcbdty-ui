import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useHistory } from 'react-router-dom';
import { IonPage, IonContent, IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { refreshOutline } from 'ionicons/icons';
import { Helmet } from 'react-helmet';
import CommonHeader from '../common/CommonHeader';
import AdminSidebar from '../common/AdminSidebar';
import { isAdminLoggedIn } from '../common/adminApi';
import { formatVisitTime } from '../common/visitorLogApi';
import { fetchMembers, filterMembers, Member, PasswordResetResult, resetMemberPassword } from '../common/memberAdminApi';
import './AdminVisitors.css';
import './AdminMembers.css';

const MIN_PASSWORD_LENGTH = 8; // 백엔드 LocalAuthService 와 같은 기준
const MAX_PASSWORD_LENGTH = 64;

type ApiError = { response?: { status?: number; data?: { message?: string } } };

const displayName = (m: Member): string => m.nickname || m.loginId || m.userId;

const AdminMembers: React.FC = () => {
  const history = useHistory();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [target, setTarget] = useState<Member | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [result, setResult] = useState<PasswordResetResult | null>(null);

  useEffect(() => {
    if (!isAdminLoggedIn()) {
      history.replace('/admin');
    }
  }, [history]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setMembers(await fetchMembers());
    } catch (e) {
      setError(
        (e as ApiError)?.response?.status === 404
          ? '서버에 회원 관리 API 가 아직 없습니다. 백엔드 배포가 반영되면 보입니다.'
          : '회원 목록을 불러오지 못했습니다.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(() => filterMembers(members ?? [], keyword), [members, keyword]);

  const openReset = (member: Member | null) => {
    setTarget(member);
    setNewPassword('');
    setResetError(null);
    setResult(null);
  };

  const onReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target?.accountId || resetting) return;
    if (newPassword && (!newPassword.trim() || newPassword.length < MIN_PASSWORD_LENGTH)) {
      setResetError(`비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상으로 입력해 주세요.`);
      return;
    }
    setResetting(true);
    setResetError(null);
    try {
      setResult(await resetMemberPassword(target.accountId, newPassword));
      setNewPassword('');
    } catch (err) {
      setResetError((err as ApiError)?.response?.data?.message ?? '비밀번호를 초기화하지 못했습니다.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <IonPage>
      <Helmet>
        <title>회원 관리 - 관리자</title>
        <meta charSet="utf-8" />
      </Helmet>
      <CommonHeader />
      <IonContent>
        <div style={{ display: 'flex', alignItems: 'flex-start' }}>
          <AdminSidebar />
          <div className="visitors-main">
            <header className="visitors-header">
              <div>
                <h1>회원 관리</h1>
                <p>로그인 아이디는 로그인 창에 넣는 값입니다. 이메일과 다를 수 있습니다.</p>
              </div>
              <IonButton fill="outline" size="small" onClick={load} disabled={loading}>
                <IonIcon slot="start" icon={refreshOutline} />
                새로고침
              </IonButton>
            </header>

            <div className="visitors-filters">
              <strong>
                {members ? `${rows.length.toLocaleString()}명` : '-'}
              </strong>
              <div className="visitors-search">
                <input
                  type="search"
                  value={keyword}
                  placeholder="닉네임·이메일·아이디 검색"
                  aria-label="회원 검색"
                  onChange={(e) => setKeyword(e.target.value)}
                />
              </div>
            </div>

            {target && (
              <section className="member-reset" aria-label="비밀번호 초기화">
                <h2>{displayName(target)} 비밀번호 초기화</h2>
                {result ? (
                  <>
                    <p role="status">
                      비밀번호를 바꿨습니다.
                      {result.temporaryPassword && ' 임시 비밀번호는 지금만 볼 수 있으니 닫기 전에 복사해 두세요.'}
                    </p>
                    <dl>
                      <dt>로그인 아이디</dt>
                      <dd>{result.loginId}</dd>
                      {result.temporaryPassword && (
                        <>
                          <dt>임시 비밀번호</dt>
                          <dd>{result.temporaryPassword}</dd>
                        </>
                      )}
                    </dl>
                    <button type="button" onClick={() => openReset(null)}>닫기</button>
                  </>
                ) : (
                  <>
                    <p>
                      로그인 아이디 <strong>{target.loginId}</strong> · 비워 두면 임시 비밀번호를 만듭니다.
                      초기화하면 이 회원은 모든 기기에서 최대 1시간 안에 로그아웃됩니다.
                    </p>
                    <form onSubmit={onReset}>
                      <input
                        type="password"
                        value={newPassword}
                        maxLength={MAX_PASSWORD_LENGTH}
                        placeholder={`새 비밀번호 (${MIN_PASSWORD_LENGTH}자 이상, 선택)`}
                        aria-label="새 비밀번호"
                        autoComplete="new-password"
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                      <button type="submit" className="is-primary" disabled={resetting}>
                        {resetting ? '초기화 중…' : '초기화'}
                      </button>
                      <button type="button" onClick={() => openReset(null)} disabled={resetting}>취소</button>
                    </form>
                    {resetError && <p className="member-reset-error" role="alert">{resetError}</p>}
                  </>
                )}
              </section>
            )}

            {error ? (
              <div className="visitors-empty visitors-error">{error}</div>
            ) : !members ? (
              <div className="visitors-empty">
                <IonSpinner name="crescent" />
              </div>
            ) : rows.length === 0 ? (
              <div className="visitors-empty">조건에 맞는 회원이 없습니다.</div>
            ) : (
              <div className={`visitors-table-wrap${loading ? ' is-loading' : ''}`}>
                <table className="visitors-table">
                  <thead>
                    <tr>
                      <th>닉네임</th>
                      <th>로그인 아이디</th>
                      <th>이메일</th>
                      <th>회원 ID</th>
                      <th>가입</th>
                      <th>최근 로그인·갱신</th>
                      <th>비밀번호</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((m) => (
                      <tr key={m.userId}>
                        <td className="nowrap">{m.nickname || '-'}</td>
                        <td className="nowrap">
                          {m.loginId ? <span className="member-login-id">{m.loginId}</span> : <span className="muted">카카오 전용</span>}
                        </td>
                        <td>{m.email || '-'}</td>
                        <td className="nowrap mono">{m.userId}</td>
                        <td className="nowrap muted">{formatVisitTime(m.joinedDts)}</td>
                        <td className="nowrap muted">{formatVisitTime(m.lastTokenDts)}</td>
                        <td>
                          {m.accountId ? (
                            <button
                              type="button"
                              className="member-reset-btn"
                              disabled={resetting}
                              onClick={() => openReset(m)}
                            >
                              초기화
                            </button>
                          ) : (
                            <span className="muted">없음</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
};

export default AdminMembers;

import React, { useCallback, useEffect, useState } from 'react';
import { useHistory } from 'react-router-dom';
import { IonPage, IonContent, IonButton, IonSpinner, IonIcon, IonAlert } from '@ionic/react';
import { copyOutline, checkmarkOutline, addOutline, sparklesOutline } from 'ionicons/icons';
import { Helmet } from 'react-helmet';
import CommonHeader from '../common/CommonHeader';
import Sidebar from '../common/Sidebar';
import { useAuth } from '../common/AuthContextType';
import { NoteForm, TroubleshootingDetail, copyToClipboard } from '../common/troubleshootingApi';
import {
  CareerEntry,
  CareerForm,
  formatPeriod,
  formatTenure,
  groupCareer,
} from '../common/careerApi';
import {
  TS_UNAVAILABLE,
  createMyCareer,
  createMyTroubleshooting,
  deleteMyCareer,
  deleteMyTroubleshooting,
  fetchMyCareer,
  fetchMyTroubleshooting,
  myCareerAllToText,
  updateMyCareer,
  updateMyTroubleshooting,
} from '../common/myCareerApi';
import AdminCareerEditor, { CareerEditorApi, EditTarget } from './AdminCareerEditor';
import AdminTroubleshootingEditor, { NoteEditTarget, NoteEditorApi } from './AdminTroubleshootingEditor';
import MyTroubleshootingList from './MyTroubleshootingList';
import MyTroubleshootingAiDraft from './MyTroubleshootingAiDraft';
import MyCareerAiDraft from './MyCareerAiDraft';
import { EditButton, EntryBody, ProjectItem } from './AdminCareer';
import './Mypage.css';
import './AdminTroubleshooting.css';
import './AdminCareer.css';
import './MyCareer.css';

const MY_API: CareerEditorApi = { create: createMyCareer, update: updateMyCareer, remove: deleteMyCareer };

/** 사용자 기록은 slug 가 없고 id 로 찾는다 */
const MY_TS_API: NoteEditorApi = {
  create: createMyTroubleshooting,
  update: (note, input) => updateMyTroubleshooting(note.id, input),
  remove: (note) => deleteMyTroubleshooting(note.id),
  withSlug: false,
};

/**
 * 마이페이지 "내 경력". 회사·프로젝트(경력기술서)·학력·자격증을 적어 두고 회사별로 묶어 본다.
 *
 * 관리자 경력 화면(AdminCareer)과 보여주는 방식·편집 모달을 같이 쓰고, 저장처만 사용자 본인의
 * 경력(/api/my-career)이다. 같은 화면 아래쪽에 트러블슈팅 기록(/api/my-career/troubleshooting)도
 * 함께 적는다 — 메뉴를 따로 두지 않는다. '전체 복사' 는 경력과 트러블슈팅을 마크다운 한 덩어리로 뽑아
 * 이력서·포트폴리오 초안에 붙여 쓰게 한다.
 */
const MyCareer: React.FC = () => {
  const history = useHistory();
  const { isLoggedIn } = useAuth();
  const [entries, setEntries] = useState<CareerEntry[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'failed'>('idle');
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [notes, setNotes] = useState<TroubleshootingDetail[] | null>(null);
  // 트러블슈팅만 못 불러온 사유(옛 서버 등). 경력은 그대로 보여 주고 그 칸 안에만 안내한다
  const [notesError, setNotesError] = useState('');
  const [noteTarget, setNoteTarget] = useState<NoteEditTarget | null>(null);
  const [noteAiOpen, setNoteAiOpen] = useState(false);
  // 트러블슈팅 AI 초안의 '고쳐서 저장' 으로 편집 모달을 열었으면, 닫을 때 남은 초안 화면으로 돌아간다
  const [backToNoteAi, setBackToNoteAi] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  // AI 초안의 '고쳐서 저장' 으로 편집 모달을 열었으면, 닫을 때 남은 초안 화면으로 돌아간다
  const [backToAi, setBackToAi] = useState(false);

  // 마이페이지는 로그인 전용이다. 다른 마이페이지 화면과 같이 비로그인 진입은 메인으로 보낸다
  useEffect(() => {
    if (!isLoggedIn) {
      history.replace('/');
    }
  }, [isLoggedIn, history]);

  const loadNotes = useCallback(async () => {
    try {
      setNotes(await fetchMyTroubleshooting());
      setNotesError('');
    } catch (error) {
      const message = error instanceof Error ? error.message : '트러블슈팅 기록을 가져오지 못했습니다.';
      // 아직 API 가 없는 서버면 칸 안의 안내로 충분하다. 그 밖의 실패는 알림으로도 알린다
      setNotesError(message);
      if (message !== TS_UNAVAILABLE) {
        setErrorMessage(message);
      }
    }
  }, []);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      // 둘은 서로 기다릴 이유가 없다. 트러블슈팅 실패가 경력 화면을 막지 않게 따로 받는다
      const [career] = await Promise.all([fetchMyCareer(), loadNotes()]);
      setEntries(career);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '경력을 가져오지 못했습니다.');
    } finally {
      setIsLoading(false);
    }
  }, [loadNotes]);

  useEffect(() => {
    if (isLoggedIn) {
      load();
    }
  }, [isLoggedIn, load]);

  const noteList = notes ?? [];
  const totalCount = (entries?.length ?? 0) + noteList.length;

  const handleCopyAll = async () => {
    if (totalCount === 0) return;
    const ok = await copyToClipboard(myCareerAllToText(entries ?? [], noteList));
    setCopyState(ok ? 'done' : 'failed');
    if (!ok) {
      setErrorMessage('클립보드에 넣지 못했습니다. 브라우저 권한을 확인해 주세요.');
    }
    window.setTimeout(() => setCopyState('idle'), ok ? 2200 : 4000);
  };

  const list = entries ?? [];
  const { companies, personal, others } = groupCareer(list);
  const edit = (entry: CareerEntry) => setEditTarget({ entry });
  const add = (preset: Partial<CareerForm> = {}) => setEditTarget({ preset });

  const closeEditor = () => {
    setEditTarget(null);
    if (backToAi) {
      setBackToAi(false);
      setAiOpen(true);
    }
  };

  const handleSaved = () => {
    closeEditor();
    load();
  };

  const closeNoteEditor = () => {
    setNoteTarget(null);
    if (backToNoteAi) {
      setBackToNoteAi(false);
      setNoteAiOpen(true);
    }
  };

  const handleNoteSaved = () => {
    closeNoteEditor();
    loadNotes();
  };

  const editNoteDraft = (preset: Partial<NoteForm>) => {
    setNoteAiOpen(false);
    setBackToNoteAi(true);
    setNoteTarget({ preset });
  };

  // 프로젝트 칸 자동완성: 이미 쓴 프로젝트 이름 + 회사 이름
  const noteProjects = Array.from(new Set([...noteList.map((n) => n.project), ...companies.map((c) => c.name)]));

  const troubleshootingSection = (
    <MyTroubleshootingList
      notes={notes}
      unavailable={notesError === TS_UNAVAILABLE ? notesError : ''}
      onAdd={() => setNoteTarget({ preset: {} })}
      onAiFill={() => setNoteAiOpen(true)}
      onEdit={(note) => setNoteTarget({ note })}
    />
  );

  const editDraft = (preset: Partial<CareerForm>) => {
    setAiOpen(false);
    setBackToAi(true);
    setEditTarget({ preset });
  };

  return (
    <IonPage>
      <Helmet>
        <title>내 경력 - 마이페이지</title>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="description" content="회사별 경력과 경력기술서를 적어 두는 곳" />
      </Helmet>
      <CommonHeader />
      <IonContent>
        <div className="mypage-container">
          <Sidebar activeTab="career" />
          <div className="content my-career">
            <header className="ts-head">
              <div>
                <h1>내 경력</h1>
                <p>
                  회사·프로젝트·학력·자격증과 트러블슈팅을 적어 두세요.
                  {entries ? ` 경력 ${list.length}건 · 트러블슈팅 ${noteList.length}건.` : ''}
                </p>
              </div>
              <div className="ts-head-actions">
                <IonButton size="default" onClick={() => add({ entryType: 'company' })} disabled={isLoading}>
                  <IonIcon slot="start" icon={addOutline} />
                  추가
                </IonButton>
                <IonButton fill="outline" size="default" onClick={() => setAiOpen(true)} disabled={isLoading}>
                  <IonIcon slot="start" icon={sparklesOutline} />
                  AI 로 채우기
                </IonButton>
                {/* 경력 + 트러블슈팅을 마크다운으로 복사 — 이력서·포트폴리오 초안에 붙여 넣는 용도 */}
                <IonButton
                  fill="outline"
                  size="default"
                  onClick={handleCopyAll}
                  disabled={isLoading || totalCount === 0}
                  color={copyState === 'failed' ? 'danger' : copyState === 'done' ? 'success' : undefined}
                >
                  <IonIcon slot="start" icon={copyState === 'done' ? checkmarkOutline : copyOutline} />
                  {copyState === 'done' ? `${totalCount}건 복사됨` : copyState === 'failed' ? '복사 실패' : '전체 복사'}
                </IonButton>
              </div>
            </header>

            {isLoading ? (
              <div className="ts-loading">
                <IonSpinner name="crescent" />
                <span>경력을 불러오는 중...</span>
              </div>
            ) : list.length === 0 ? (
              <div className="ts-list">
              <div className="ts-empty my-career-empty">
                아직 적어 둔 경력이 없습니다.
                <br />
                다니는(다녔던) 회사부터 추가하고, 회사 카드의 &apos;프로젝트&apos; 로 경력기술서 항목을 붙여 보세요.
                <div>
                  <IonButton onClick={() => add({ entryType: 'company' })}>
                    <IonIcon slot="start" icon={addOutline} />
                    첫 경력 추가
                  </IonButton>
                  <IonButton fill="outline" onClick={() => setAiOpen(true)}>
                    <IonIcon slot="start" icon={sparklesOutline} />
                    이력서로 한 번에 채우기
                  </IonButton>
                </div>
              </div>
              {troubleshootingSection}
              </div>
            ) : (
              <div className="ts-list">
                {companies.map((c) => {
                  const period = c.head ? formatPeriod(c.head) : '';
                  const tenure = c.head ? formatTenure(c.head) : '';
                  return (
                    <section key={c.name} className="ts-card cr-company">
                      <div className="cr-company-head">
                        <h2>{c.name}</h2>
                        {period && (
                          <span className="cr-period">
                            {period}
                            {tenure && ` · ${tenure}`}
                          </span>
                        )}
                        {c.head && !c.head.endedOn && c.head.startedOn && <span className="cr-badge">재직 중</span>}
                        <span className="cr-head-actions">
                          {c.head ? (
                            <EditButton onClick={() => edit(c.head as CareerEntry)} />
                          ) : (
                            <EditButton
                              label="회사 정보 추가"
                              icon={addOutline}
                              onClick={() => add({ entryType: 'company', company: c.name })}
                            />
                          )}
                          <EditButton
                            label="프로젝트"
                            icon={addOutline}
                            onClick={() => add({ entryType: 'project', company: c.name })}
                          />
                        </span>
                      </div>
                      {c.head && (
                        <>
                          <div className="cr-sub">
                            {[c.head.title, c.head.team, c.head.role].filter(Boolean).join(' · ')}
                          </div>
                          <EntryBody entry={c.head} />
                        </>
                      )}
                      {c.projects.length > 0 && (
                        <div className="cr-projects">
                          {c.projects.map((p) => (
                            <ProjectItem key={p.id} entry={p} onEdit={edit} />
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })}

                {/* 개인 프로젝트는 붙일 회사 카드가 없다. 하나도 없을 때도 칸을 두고 추가 버튼을 단다 */}
                <section className="ts-card cr-company">
                  <div className="cr-company-head">
                    <h2>개인 프로젝트</h2>
                    <span className="cr-head-actions">
                      <EditButton
                        label="프로젝트"
                        icon={addOutline}
                        onClick={() => add({ entryType: 'project', company: '' })}
                      />
                    </span>
                  </div>
                  {personal.length > 0 ? (
                    <div className="cr-projects">
                      {personal.map((p) => (
                        <ProjectItem key={p.id} entry={p} onEdit={edit} />
                      ))}
                    </div>
                  ) : (
                    <div className="cr-sub">회사와 상관없이 직접 만든 프로젝트를 적어 두세요.</div>
                  )}
                </section>

                {/* 개인 프로젝트 칸과 같이, 비어 있어도 칸을 두고 추가 버튼을 단다. 수상·기타는 모달에서 종류를 바꾼다 */}
                <section className="ts-card cr-company">
                  <div className="cr-company-head">
                    <h2>학력·자격증·기타</h2>
                    <span className="cr-head-actions">
                      <EditButton label="학력" icon={addOutline} onClick={() => add({ entryType: 'education' })} />
                      <EditButton label="자격증" icon={addOutline} onClick={() => add({ entryType: 'certificate' })} />
                    </span>
                  </div>
                  {others.length > 0 ? (
                    <div className="cr-projects">
                      {others.map((o) => (
                        <ProjectItem key={o.id} entry={o} onEdit={edit} />
                      ))}
                    </div>
                  ) : (
                    <div className="cr-sub">학교·자격증·수상 이력을 적어 두세요.</div>
                  )}
                </section>

                {troubleshootingSection}
              </div>
            )}
          </div>
        </div>

        <AdminCareerEditor
          api={MY_API}
          target={editTarget}
          companies={companies.map((c) => c.name)}
          onClose={closeEditor}
          onSaved={handleSaved}
        />

        <AdminTroubleshootingEditor
          api={MY_TS_API}
          target={noteTarget}
          projects={noteProjects}
          onClose={closeNoteEditor}
          onSaved={handleNoteSaved}
        />

        <MyTroubleshootingAiDraft
          isOpen={noteAiOpen}
          onClose={() => setNoteAiOpen(false)}
          onEditDraft={editNoteDraft}
          onSaved={loadNotes}
        />

        <MyCareerAiDraft
          isOpen={aiOpen}
          onClose={() => setAiOpen(false)}
          onEditDraft={editDraft}
          onSaved={load}
        />

        <IonAlert
          isOpen={!!errorMessage}
          onDidDismiss={() => setErrorMessage('')}
          header="알림"
          message={errorMessage}
          buttons={['확인']}
        />
      </IonContent>
    </IonPage>
  );
};

export default MyCareer;

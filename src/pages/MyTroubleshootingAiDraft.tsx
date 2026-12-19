import React, { useRef, useState } from 'react';
import { IonModal, IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { closeOutline, documentAttachOutline, sparklesOutline, createOutline } from 'ionicons/icons';
import { NoteForm, formatOccurredOn } from '../common/troubleshootingApi';
import {
  MAX_DRAFT_FILE_BYTES,
  TroubleshootingDraft,
  createMyTroubleshooting,
  draftMyTroubleshooting,
  noteDraftToForm,
  noteDraftToInput,
} from '../common/myCareerApi';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** '고쳐서 저장' — 이 모달을 닫고 트러블슈팅 편집 모달을 초안 값으로 연다. 남은 초안은 이 컴포넌트가 들고 있다 */
  onEditDraft: (preset: Partial<NoteForm>) => void;
  /** 몇 건 저장한 뒤. 목록을 다시 불러오게 한다 */
  onSaved: () => void;
}

/**
 * 내 경력의 트러블슈팅 "AI 로 채우기". 장애 메모·대화·PR 설명·로그를 붙여 넣거나 파일로 올리면
 * 서버가 AI 로 증상·원인·해결을 나눠 준다(경력 AI 채우기와 같은 흐름).
 *
 * 원문에 없는 필수 칸(발생일·원인 등)은 AI 가 지어내지 않고 비워 두므로, 그런 초안은 바로 저장할 수 없고
 * '고쳐서 저장' 으로 편집 모달에서 채운다.
 */
const MyTroubleshootingAiDraft: React.FC<Props> = ({ isOpen, onClose, onEditDraft, onSaved }) => {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [drafts, setDrafts] = useState<TroubleshootingDraft[] | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [truncated, setTruncated] = useState(false);
  // AI 가 찾은 건수. 저장·편집으로 목록이 비었을 때 '못 찾았다' 와 '다 처리했다' 를 가른다
  const [foundCount, setFoundCount] = useState(0);
  const [busy, setBusy] = useState<'' | 'reading' | 'saving'>('');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const reset = () => {
    setDrafts(null);
    setSelected(new Set());
    setTruncated(false);
    setFoundCount(0);
    setError('');
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (picked && picked.size > MAX_DRAFT_FILE_BYTES) {
      setError('파일은 10MB 까지 올릴 수 있습니다.');
      return;
    }
    setError('');
    setFile(picked);
  };

  const handleRead = async () => {
    if (!text.trim() && !file) {
      setError('장애·버그 내용을 붙여 넣거나 파일을 올려 주세요.');
      return;
    }
    setBusy('reading');
    setError('');
    try {
      const result = await draftMyTroubleshooting(text, file);
      setDrafts(result.drafts);
      setFoundCount(result.drafts.length);
      setTruncated(result.truncated);
      // 빈 필수 칸이 있거나 이미 있는 것은 처음부터 빼 둔다
      setSelected(
        new Set(result.drafts.map((d, i) => (d.duplicate || d.missing.length > 0 ? -1 : i)).filter((i) => i >= 0)),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI 로 정리하지 못했습니다.');
    } finally {
      setBusy('');
    }
  };

  const toggle = (i: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  /** 저장했거나 편집으로 넘긴 초안을 목록에서 뺀다. 선택 번호도 같이 당긴다 */
  const removeDrafts = (indexes: number[]) => {
    if (!drafts) return;
    const gone = new Set(indexes);
    const keep: TroubleshootingDraft[] = [];
    const nextSelected = new Set<number>();
    drafts.forEach((d, i) => {
      if (gone.has(i)) return;
      if (selected.has(i)) nextSelected.add(keep.length);
      keep.push(d);
    });
    setDrafts(keep);
    setSelected(nextSelected);
  };

  const handleSaveSelected = async () => {
    if (!drafts || selected.size === 0) return;
    setBusy('saving');
    setError('');
    const order = Array.from(selected).sort((a, b) => a - b);
    const saved: number[] = [];
    let failure = '';
    for (const i of order) {
      try {
        await createMyTroubleshooting(noteDraftToInput(drafts[i]));
        saved.push(i);
      } catch (e) {
        failure = `'${drafts[i].title}': ${e instanceof Error ? e.message : '저장하지 못했습니다.'}`;
        break;
      }
    }
    removeDrafts(saved);
    setBusy('');
    if (saved.length > 0) onSaved();
    if (failure) {
      setError(`${saved.length}건 저장 후 멈췄습니다. ${failure}`);
    } else if (saved.length === drafts.length) {
      setText('');
      setFile(null);
      reset();
      onClose();
    }
  };

  const handleEdit = (i: number) => {
    if (!drafts) return;
    const preset = noteDraftToForm(drafts[i]);
    removeDrafts([i]);
    onEditDraft(preset);
  };

  const reviewing = drafts !== null;

  return (
    <IonModal isOpen={isOpen} onDidDismiss={onClose} className="cr-editor-modal">
      <div className="cr-editor">
        <header className="cr-editor-head">
          <h2>AI 로 트러블슈팅 채우기</h2>
          <IonButton fill="clear" onClick={onClose} disabled={busy !== ''}>
            <IonIcon icon={closeOutline} />
          </IonButton>
        </header>

        <div className="cr-editor-body">
          {!reviewing ? (
            <>
              <p className="cr-ai-hint">
                장애 메모, 슬랙 대화, PR 설명, 에러 로그를 그대로 붙여 넣거나 파일(PDF, TXT, MD)을 올리세요. AI 가 증상·원인·해결로
                나눠 정리합니다. 원문에 없는 내용은 지어내지 않고 비워 두니, 확인한 뒤 채워서 저장하세요.
              </p>
              <label className="cr-field">
                <span>붙여 넣기</span>
                <textarea
                  rows={12}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={
                    '예)\n3/2 결제 API 500 다발. 로그: HikariPool-1 - Connection is not available\n원인: 정산 배치가 긴 트랜잭션으로 풀 점유\n조치: 배치 트랜잭션 분리, 풀 타임아웃 조정 → p99 120ms 회복'
                  }
                  disabled={busy !== ''}
                />
              </label>
              <div className="cr-ai-file">
                <input ref={fileInput} type="file" accept=".pdf,.txt,.md" hidden onChange={handleFile} />
                <IonButton fill="outline" size="small" onClick={() => fileInput.current?.click()} disabled={busy !== ''}>
                  <IonIcon slot="start" icon={documentAttachOutline} />
                  파일 올리기
                </IonButton>
                {file && (
                  <span className="cr-ai-file-name">
                    {file.name}
                    <button type="button" onClick={() => setFile(null)} disabled={busy !== ''} aria-label="파일 빼기">
                      ✕
                    </button>
                  </span>
                )}
              </div>
              <p className="cr-ai-note">
                붙여 넣은 내용은 정리하는 데에만 AI(Google Gemini)로 보내고 서버에 남기지 않습니다. 경력 AI 채우기와 합쳐 한 시간에
                10번까지 쓸 수 있습니다.
              </p>
            </>
          ) : drafts.length === 0 && foundCount > 0 ? (
            <p className="cr-ai-hint">남은 초안이 없습니다. 다른 글을 정리하려면 &apos;다시 정리하기&apos; 를 누르세요.</p>
          ) : drafts.length === 0 ? (
            <p className="cr-ai-hint">정리할 장애·버그를 찾지 못했습니다. 증상과 원인이 들어간 글로 다시 시도해 보세요.</p>
          ) : (
            <>
              <p className="cr-ai-hint">
                정리한 기록 {drafts.length}건. 저장할 것을 고르세요. 빈 칸이 있는 기록은 &apos;고쳐서 저장&apos; 으로 채워 주세요.
                {truncated && ' (글이 길어 앞부분만 읽었습니다.)'}
              </p>
              <ul className="cr-ai-list">
                {drafts.map((d, i) => {
                  const incomplete = d.missing.length > 0;
                  return (
                    <li key={`${i}-${d.title}`} className={selected.has(i) ? 'on' : ''}>
                      <label>
                        <input
                          type="checkbox"
                          checked={selected.has(i)}
                          onChange={() => toggle(i)}
                          disabled={busy !== '' || incomplete}
                        />
                        <span className="cr-ai-type">트러블슈팅</span>
                        <span className="cr-ai-main">
                          <strong>{d.title}</strong>
                          <small>
                            {[d.occurredOn ? formatOccurredOn(d.occurredOn) : null, d.project, d.severity]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                          {d.rootCause && <small className="cr-ai-summary">원인: {d.rootCause}</small>}
                          {incomplete && <small className="cr-ai-missing">빈 칸: {d.missing.join(', ')}</small>}
                        </span>
                        {d.duplicate && <span className="cr-ai-dup">이미 있음</span>}
                      </label>
                      <IonButton fill="clear" size="small" onClick={() => handleEdit(i)} disabled={busy !== ''}>
                        <IonIcon slot="start" icon={createOutline} />
                        고쳐서 저장
                      </IonButton>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        {error && <p className="cr-editor-error">{error}</p>}

        <footer className="cr-editor-foot">
          {reviewing ? (
            <IonButton fill="clear" onClick={reset} disabled={busy !== ''}>
              다시 정리하기
            </IonButton>
          ) : (
            <span />
          )}
          <div className="cr-editor-foot-right">
            {!reviewing ? (
              <IonButton onClick={handleRead} disabled={busy !== ''}>
                {busy === 'reading' ? (
                  <>
                    <IonSpinner name="crescent" style={{ width: 16, height: 16, marginRight: 6 }} />
                    AI 가 읽는 중… (최대 1분)
                  </>
                ) : (
                  <>
                    <IonIcon slot="start" icon={sparklesOutline} />
                    AI 로 정리하기
                  </>
                )}
              </IonButton>
            ) : (
              <IonButton onClick={handleSaveSelected} disabled={busy !== '' || selected.size === 0}>
                {busy === 'saving' ? (
                  <IonSpinner name="crescent" style={{ width: 16, height: 16 }} />
                ) : (
                  `선택한 ${selected.size}건 저장`
                )}
              </IonButton>
            )}
          </div>
        </footer>
      </div>
    </IonModal>
  );
};

export default MyTroubleshootingAiDraft;

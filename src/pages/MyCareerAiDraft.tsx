import React, { useRef, useState } from 'react';
import { IonModal, IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { closeOutline, documentAttachOutline, sparklesOutline, createOutline } from 'ionicons/icons';
import { CareerForm, ENTRY_TYPES, formatPeriod } from '../common/careerApi';
import {
  CareerDraft,
  MAX_DRAFT_FILE_BYTES,
  createMyCareer,
  draftMyCareer,
  draftToForm,
  draftToInput,
} from '../common/myCareerApi';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** '고쳐서 저장' — 이 모달을 닫고 편집 모달을 초안 값으로 연다. 남은 초안은 이 컴포넌트가 들고 있다 */
  onEditDraft: (form: CareerForm) => void;
  /** 몇 건 저장한 뒤. 목록을 다시 불러오게 한다 */
  onSaved: () => void;
}

const typeLabel = (value: string): string =>
  (ENTRY_TYPES.find((t) => t.value === value)?.label ?? value).replace(' (경력기술서)', '');

/** 회사·프로젝트는 '~ 현재' 까지, 자격증처럼 끝이 없는 것은 그 달만 보인다 */
const draftPeriod = (d: CareerDraft): string => {
  if (d.entryType === 'company' || d.entryType === 'project' || d.endedOn) {
    return formatPeriod(d);
  }
  return d.startedOn ? d.startedOn.slice(0, 7).replace('-', '.') : '';
};

/**
 * 마이페이지 "AI 로 채우기". 이력서·경력기술서를 붙여 넣거나 파일로 올리면 서버가 AI 로 항목을 뽑아 준다.
 *
 * 받은 초안은 바로 저장하지 않는다 — 고른 것만 저장하고, 고칠 게 있으면 '고쳐서 저장' 으로 편집 모달을 연다.
 * 그동안 이 모달은 닫히지만 컴포넌트는 남아 있어서, 다시 열면 남은 초안이 그대로 있다.
 */
const MyCareerAiDraft: React.FC<Props> = ({ isOpen, onClose, onEditDraft, onSaved }) => {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [drafts, setDrafts] = useState<CareerDraft[] | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [truncated, setTruncated] = useState(false);
  const [busy, setBusy] = useState<'' | 'reading' | 'saving'>('');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const reset = () => {
    setDrafts(null);
    setSelected(new Set());
    setTruncated(false);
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
      setError('경력 내용을 붙여 넣거나 이력서 파일을 올려 주세요.');
      return;
    }
    setBusy('reading');
    setError('');
    try {
      const result = await draftMyCareer(text, file);
      setDrafts(result.drafts);
      setTruncated(result.truncated);
      // 이미 저장된 것과 겹치는 항목은 처음부터 빼 둔다
      setSelected(new Set(result.drafts.map((d, i) => (d.duplicate ? -1 : i)).filter((i) => i >= 0)));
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
    const keep: CareerDraft[] = [];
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
    // 회사 → 프로젝트 순서가 섞이지 않게 한 건씩 차례로 보낸다
    for (const i of order) {
      try {
        await createMyCareer(draftToInput(drafts[i]));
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
      // 다 저장했으면 처음 화면으로 돌려 두고 닫는다
      setText('');
      setFile(null);
      reset();
      onClose();
    }
  };

  const handleEdit = (i: number) => {
    if (!drafts) return;
    const form = draftToForm(drafts[i]);
    removeDrafts([i]);
    onEditDraft(form);
  };

  const reviewing = drafts !== null;

  return (
    <IonModal isOpen={isOpen} onDidDismiss={onClose} className="cr-editor-modal">
      <div className="cr-editor">
        <header className="cr-editor-head">
          <h2>AI 로 경력 채우기</h2>
          <IonButton fill="clear" onClick={onClose} disabled={busy !== ''}>
            <IonIcon icon={closeOutline} />
          </IonButton>
        </header>

        <div className="cr-editor-body">
          {!reviewing ? (
            <>
              <p className="cr-ai-hint">
                이력서·경력기술서 내용을 그대로 붙여 넣거나 파일(PDF, TXT, MD)을 올리세요. AI 가 회사·프로젝트·학력·자격증으로
                나눠 정리합니다. 바로 저장되지 않고, 확인한 뒤 고른 것만 저장합니다.
              </p>
              <label className="cr-field">
                <span>붙여 넣기</span>
                <textarea
                  rows={12}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={'예)\nA사 (2021.03 ~ 현재) 백엔드 개발자\n- 주문 시스템 개편: Spring Boot, Kafka … 응답 시간 40% 단축'}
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
              <p className="cr-ai-note">붙여 넣은 내용은 정리하는 데에만 AI(Google Gemini)로 보내고 서버에 남기지 않습니다.</p>
            </>
          ) : drafts.length === 0 ? (
            <p className="cr-ai-hint">정리할 경력을 찾지 못했습니다. 회사 이름과 기간이 들어간 글로 다시 시도해 보세요.</p>
          ) : (
            <>
              <p className="cr-ai-hint">
                정리한 항목 {drafts.length}건. 저장할 것을 고르세요. 고칠 게 있으면 &apos;고쳐서 저장&apos; 을 누르세요.
                {truncated && ' (글이 길어 앞부분만 읽었습니다.)'}
              </p>
              <ul className="cr-ai-list">
                {drafts.map((d, i) => {
                  const period = draftPeriod(d);
                  return (
                    <li key={`${i}-${d.title}`} className={selected.has(i) ? 'on' : ''}>
                      <label>
                        <input type="checkbox" checked={selected.has(i)} onChange={() => toggle(i)} disabled={busy !== ''} />
                        <span className="cr-ai-type">{typeLabel(d.entryType)}</span>
                        <span className="cr-ai-main">
                          <strong>{d.title}</strong>
                          <small>
                            {[d.company, d.team, d.role, period]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                          {d.summary && <small className="cr-ai-summary">{d.summary}</small>}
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

export default MyCareerAiDraft;

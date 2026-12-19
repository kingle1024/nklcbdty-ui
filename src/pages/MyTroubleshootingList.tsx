import React, { useState } from 'react';
import { IonIcon } from '@ionic/react';
import { addOutline, chevronDownOutline, chevronUpOutline, sparklesOutline } from 'ionicons/icons';
import { TroubleshootingDetail, formatOccurredOn, severityMeta } from '../common/troubleshootingApi';
import { EditButton } from './AdminCareer';

/** 펼쳤을 때 보여 줄 본문. 순서는 관리자 상세 화면과 같다 */
const SECTIONS: Array<{ key: keyof TroubleshootingDetail; title: string; log?: boolean }> = [
  { key: 'symptom', title: '증상', log: true },
  { key: 'rootCause', title: '원인' },
  { key: 'resolution', title: '해결' },
  { key: 'verification', title: '검증' },
  { key: 'prevention', title: '재발 방지' },
];

interface Props {
  /** null 이면 아직 못 불러왔다(옛 서버 등) — unavailable 에 그 사유가 있다 */
  notes: TroubleshootingDetail[] | null;
  unavailable: string;
  onAdd: () => void;
  /** 'AI 로 채우기' — 장애 메모·로그를 붙여 넣어 초안을 받는다 */
  onAiFill: () => void;
  onEdit: (note: TroubleshootingDetail) => void;
}

/**
 * 내 경력 화면 안의 '트러블슈팅' 칸. 카드를 누르면 본문(증상·원인·해결…)이 펼쳐진다.
 *
 * 따로 상세 화면을 두지 않은 이유: 메뉴를 나누지 않고 경력과 한 화면에서 보려는 것이라,
 * 다른 화면으로 넘어가면 그 뜻이 없어진다.
 */
const MyTroubleshootingList: React.FC<Props> = ({ notes, unavailable, onAdd, onAiFill, onEdit }) => {
  const [openIds, setOpenIds] = useState<Set<number>>(new Set());

  const toggle = (id: number) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section className="ts-card cr-company my-ts">
      <div className="cr-company-head">
        <h2>트러블슈팅</h2>
        {notes && notes.length > 0 && <span className="cr-period">{notes.length}건</span>}
        <span className="cr-head-actions">
          {!unavailable && (
            <>
              <EditButton label="기록" icon={addOutline} onClick={onAdd} />
              <EditButton label="AI 로 채우기" icon={sparklesOutline} onClick={onAiFill} />
            </>
          )}
        </span>
      </div>

      {unavailable ? (
        <div className="cr-sub">{unavailable}</div>
      ) : !notes || notes.length === 0 ? (
        <div className="cr-sub">해결한 장애·버그를 증상 → 원인 → 해결 순서로 적어 두세요. 면접·포트폴리오에서 바로 꺼내 쓸 수 있습니다.</div>
      ) : (
        <div className="my-ts-list">
          {notes.map((note) => {
            const open = openIds.has(note.id);
            const sev = severityMeta(note.severity);
            return (
              <article key={note.id} className={`my-ts-item${open ? ' open' : ''}`}>
                <button type="button" className="my-ts-summary" onClick={() => toggle(note.id)} aria-expanded={open}>
                  <span className="ts-card-top">
                    <span className="ts-card-date">{formatOccurredOn(note.occurredOn)}</span>
                    {note.severity && <span className={sev.className}>{sev.label}</span>}
                    <span>{note.project}</span>
                    {note.errorCode && <span className="ts-mono">{note.errorCode}</span>}
                  </span>
                  <span className="my-ts-title">{note.title}</span>
                  {note.lesson && <span className="ts-card-lesson">{note.lesson}</span>}
                  <IonIcon className="my-ts-chevron" icon={open ? chevronUpOutline : chevronDownOutline} />
                </button>

                {open && (
                  <div className="my-ts-body">
                    {SECTIONS.map(({ key, title, log }) => {
                      const value = note[key];
                      if (typeof value !== 'string' || !value.trim()) return null;
                      return (
                        <div className="ts-section" key={key as string}>
                          <h2>{title}</h2>
                          <p className={`ts-body${log ? ' log' : ''}`}>{value}</p>
                        </div>
                      );
                    })}
                    {(note.techStack.length > 0 || note.tags.length > 0) && (
                      <div className="ts-card-tags">
                        {note.techStack.map((t) => (
                          <span key={`t-${t}`}>{t}</span>
                        ))}
                        {note.tags.map((t) => (
                          <span key={`g-${t}`}>#{t}</span>
                        ))}
                      </div>
                    )}
                    {note.referenceLinks.length > 0 && (
                      <ul className="ts-links">
                        {note.referenceLinks.map((link, index) => (
                          <li key={`${link.label}-${index}`}>
                            {link.url ? (
                              <a href={link.url} target="_blank" rel="noopener noreferrer">
                                {link.label}
                              </a>
                            ) : (
                              link.label
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="my-ts-actions">
                      <EditButton onClick={() => onEdit(note)} />
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default MyTroubleshootingList;

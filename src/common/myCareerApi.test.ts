import { CareerEntry } from './careerApi';
import { TroubleshootingDetail } from './troubleshootingApi';
import {
  CareerDraft,
  draftErrorMessage,
  draftToForm,
  draftToInput,
  myCareerAllToText,
  myCareerErrorMessage,
  noteDraftErrorMessage,
  noteDraftToForm,
  noteDraftToInput,
  TroubleshootingDraft,
  withListDefaults,
  withNoteDefaults,
  withNoteDraftDefaults,
} from './myCareerApi';

// axios 1.x 는 ESM 이라 CRA jest 가 변환하지 못한다. 여기서 쓰는 건 isAxiosError 뿐이라 그것만 흉내 낸다
// (adminApi 는 불러오는 순간 axios.create 를 부르므로, 토큰 갱신 모듈은 axios 를 쓰므로 같이 막는다).
jest.mock('axios', () => ({ isAxiosError: (e: { isAxiosError?: boolean }) => !!e?.isAxiosError }));
jest.mock('./adminApi', () => ({}));
jest.mock('./UseTokenRefresh', () => ({ refreshOnce: jest.fn() }));

const axiosError = (status: number | null, data?: unknown) => ({
  isAxiosError: true,
  response: status === null ? undefined : { status, data },
});

describe('withListDefaults', () => {
  it('서버가 빠뜨린 목록 칸과 slug 를 채운다', () => {
    const raw = { id: 3, entryType: 'company', title: '회사' } as unknown as CareerEntry;
    const filled = withListDefaults(raw);
    expect(filled.achievements).toEqual([]);
    expect(filled.techStack).toEqual([]);
    expect(filled.tags).toEqual([]);
    expect(filled.referenceLinks).toEqual([]);
    expect(filled.slug).toBe('my-3');
  });

  it('있는 값은 그대로 둔다', () => {
    const raw = { id: 1, slug: null, techStack: ['Java'] } as unknown as CareerEntry;
    expect(withListDefaults(raw).techStack).toEqual(['Java']);
  });
});

describe('myCareerErrorMessage', () => {
  it('서버 메시지를 우선한다', () => {
    expect(myCareerErrorMessage(axiosError(400, { message: '제목을 입력해 주세요.' }), 'x')).toBe(
      '제목을 입력해 주세요.',
    );
  });

  it('메시지 없는 404 는 아직 배포 전인 서버로 본다', () => {
    expect(myCareerErrorMessage(axiosError(404), 'x')).toContain('아직 반영되지 않았습니다');
  });

  it('응답이 없으면 연결 실패', () => {
    expect(myCareerErrorMessage(axiosError(null), 'x')).toContain('연결할 수 없습니다');
  });

  it('axios 오류가 아니면 기본 문구', () => {
    expect(myCareerErrorMessage(new Error('boom'), '저장하지 못했습니다.')).toBe('저장하지 못했습니다.');
  });
});

describe('AI 초안 변환', () => {
  const draft: CareerDraft = {
    entryType: 'project',
    company: 'A사',
    title: '주문 개편',
    team: null,
    role: null,
    startedOn: '2023-05-01',
    endedOn: null,
    summary: '한 줄',
    description: null,
    achievements: ['응답 40% 단축', '장애 0건'],
    techStack: ['Java', 'Kafka'],
    tags: ['backend'],
    referenceLinks: ['블로그: https://example.com'],
    duplicate: true,
  };

  it('저장 요청에는 duplicate 를 싣지 않는다', () => {
    const input = draftToInput(draft);
    expect(input).not.toHaveProperty('duplicate');
    expect(input.title).toBe('주문 개편');
    expect(input.techStack).toEqual(['Java', 'Kafka']);
  });

  it('편집 폼으로 바꾸면 월·줄·쉼표 꼴이 된다', () => {
    const form = draftToForm(draft);
    expect(form.startedMonth).toBe('2023-05');
    expect(form.endedMonth).toBe('');
    expect(form.achievements).toBe('응답 40% 단축\n장애 0건');
    expect(form.techStack).toBe('Java, Kafka');
    expect(form.referenceLinks).toBe('블로그: https://example.com');
    expect(form.team).toBe('');
  });
});

describe('draftErrorMessage', () => {
  it('서버 문장이 있으면 그대로', () => {
    expect(draftErrorMessage(axiosError(429, { message: '한 시간에 10번' }))).toBe('한 시간에 10번');
  });

  it('message 없는 404 는 아직 배포 전으로 본다', () => {
    expect(draftErrorMessage(axiosError(404))).toContain('AI 정리 기능이 아직');
  });

  it('시간 초과는 나눠서 다시 하라고 한다', () => {
    expect(draftErrorMessage({ isAxiosError: true, code: 'ECONNABORTED' })).toContain('오래 걸려');
  });
});

describe('트러블슈팅 · 전체 복사', () => {
  const note = withNoteDefaults({
    id: 7,
    slug: null,
    occurredOn: '2026-03-02',
    project: '결제',
    title: '커넥션 풀 고갈로 500',
    symptom: 'HikariPool-1 - Connection is not available',
    rootCause: '긴 트랜잭션',
    resolution: '타임아웃 조정',
  } as unknown as TroubleshootingDetail);

  const company = withListDefaults({
    id: 1,
    entryType: 'company',
    company: '네카라',
    title: '백엔드 개발',
    startedOn: '2024-01-01',
    endedOn: null,
  } as unknown as CareerEntry);

  it('withNoteDefaults 는 slug 를 빈 문자열로, 목록 칸을 빈 배열로 채운다', () => {
    expect(note.slug).toBe('');
    expect(note.tags).toEqual([]);
    expect(note.techStack).toEqual([]);
    expect(note.referenceLinks).toEqual([]);
  });

  it('경력과 트러블슈팅을 한 문서로 잇는다', () => {
    const text = myCareerAllToText([company], [note]);
    expect(text).toContain('# 경력 기록 1건');
    expect(text).toContain('# 트러블슈팅 기록 1건');
    expect(text).toContain('## 커넥션 풀 고갈로 500');
    expect(text).toContain('HikariPool-1 - Connection is not available');
    expect(text.indexOf('# 경력 기록')).toBeLessThan(text.indexOf('# 트러블슈팅 기록'));
    // 사용자 기록에는 slug 가 없으니 slug 줄도 없어야 한다
    expect(text).not.toContain('slug');
  });

  it('한쪽이 비면 그쪽 제목은 넣지 않는다', () => {
    expect(myCareerAllToText([], [note])).not.toContain('경력 기록');
    expect(myCareerAllToText([company], [])).not.toContain('트러블슈팅 기록');
    expect(myCareerAllToText([], [])).toBe('');
  });
});

describe('트러블슈팅 AI 초안', () => {
  const draft = withNoteDraftDefaults({
    occurredOn: null,
    project: '결제',
    component: null,
    title: '커넥션 풀 고갈',
    severity: 'high',
    errorCode: null,
    symptom: 'HikariPool-1',
    rootCause: null,
    resolution: null,
    verification: null,
    prevention: null,
    lesson: null,
    tags: ['db'],
  } as unknown as TroubleshootingDraft);

  it('빠진 목록 칸과 표시를 채운다', () => {
    expect(draft.techStack).toEqual([]);
    expect(draft.referenceLinks).toEqual([]);
    expect(draft.missing).toEqual([]);
    expect(draft.duplicate).toBe(false);
  });

  it('편집 폼으로 바꿀 때 발생일이 없으면 폼 기본값(오늘)을 덮지 않는다', () => {
    const form = noteDraftToForm(draft);
    expect('occurredOn' in form).toBe(false);
    expect(form.symptom).toBe('HikariPool-1');
    expect(form.rootCause).toBe('');
    expect(form.tags).toBe('db');
    expect(noteDraftToForm({ ...draft, occurredOn: '2026-03-02' }).occurredOn).toBe('2026-03-02');
  });

  it('저장 요청에는 slug 를 보내지 않는다', () => {
    const input = noteDraftToInput({ ...draft, occurredOn: '2026-03-02', rootCause: 'a', resolution: 'b' });
    expect(input.slug).toBeNull();
    expect(input.occurredOn).toBe('2026-03-02');
    expect(input.tags).toEqual(['db']);
  });

  it('message 없는 404 는 아직 배포 전으로 본다', () => {
    expect(noteDraftErrorMessage(axiosError(404))).toContain('아직 반영되지 않았습니다');
    expect(noteDraftErrorMessage(axiosError(429, { message: '한 시간에 10번' }))).toBe('한 시간에 10번');
  });
});

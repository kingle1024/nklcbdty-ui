import { CareerEntry } from './careerApi';
import { CareerDraft, draftErrorMessage, draftToForm, draftToInput, myCareerErrorMessage, withListDefaults } from './myCareerApi';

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

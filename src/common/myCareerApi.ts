// 마이페이지 "내 경력" API. 백엔드 MyCareerController(/api/my-career) 와 짝이다.
//
// 요청·응답 모양은 관리자 경력(careerApi.ts, /api/admin/career)과 같아서 묶기·기간 표시·편집 폼은
// careerApi 의 함수를 그대로 쓴다. 다른 점은 인증뿐이다 — 관리자 토큰이 아니라 사용자 토큰이고,
// 1시간이면 만료되므로 401 에서 한 번 갱신해 재시도한다(myCalendarApi 와 같은 방식).
import axios from 'axios';
import API_URL from '../config';
import { refreshOnce } from './UseTokenRefresh';
import { CareerEntry, CareerEntryInput, CareerForm, careerToText, emptyForm } from './careerApi';
import { NoteForm, TroubleshootingDetail, TroubleshootingInput, noteToText } from './troubleshootingApi';

const BASE = `${API_URL}/api/my-career`;

const authHeaders = (): Record<string, string> => {
  const token = localStorage.getItem('jwtToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/** 리프레시 토큰까지 무효일 때만 부른다. 저장된 세션을 지우고 메인으로 보낸다 */
const clearAuthAndGoHome = () => {
  localStorage.removeItem('jwtToken');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('authUser');
  window.location.href = '/';
};

/** run 은 부를 때마다 authHeaders() 를 다시 읽어야 갱신된 토큰이 실린다 */
const withAuthRetry = async <T>(run: () => Promise<T>): Promise<T> => {
  try {
    return await run();
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const result = await refreshOnce();
      if (result === 'ok') {
        return run();
      }
      if (result === 'invalid') {
        clearAuthAndGoHome();
      }
    }
    throw error;
  }
};

/**
 * 오류를 사람이 읽을 문장으로. 서버가 준 message(검사 실패 등)가 있으면 그대로 쓴다.
 *
 * 404/405 이면서 message 가 없으면 이 API 가 아직 없는 옛 서버다 — 프론트는 머지 즉시 뜨고
 * 백엔드는 손으로 재배포해야 해서 그 사이에 이 화면이 먼저 열릴 수 있다.
 */
export const myCareerErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string } | undefined;
    if (data?.message) {
      return data.message;
    }
    const status = error.response?.status;
    if (status === 404 || status === 405) {
      return '서버에 내 경력 기능이 아직 반영되지 않았습니다. 잠시 후 다시 시도해 주세요.';
    }
    if (status === 401) {
      return '로그인이 필요합니다. 다시 로그인해 주세요.';
    }
    if (!error.response) {
      return '서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.';
    }
  }
  return fallback;
};

/** 서버가 빠뜨린 목록 칸을 채운다. 화면은 배열이 늘 있다고 보고 .length 를 읽는다 */
export const withListDefaults = (e: CareerEntry): CareerEntry => ({
  ...e,
  slug: e.slug ?? `my-${e.id}`,
  achievements: e.achievements ?? [],
  techStack: e.techStack ?? [],
  tags: e.tags ?? [],
  referenceLinks: e.referenceLinks ?? [],
});

export const fetchMyCareer = async (): Promise<CareerEntry[]> => {
  try {
    const { data } = await withAuthRetry(() =>
      axios.get<{ entries: CareerEntry[]; count: number }>(BASE, { headers: authHeaders() }),
    );
    return (data.entries ?? []).map(withListDefaults);
  } catch (error) {
    throw new Error(myCareerErrorMessage(error, '경력을 가져오지 못했습니다.'));
  }
};

export const createMyCareer = async (input: CareerEntryInput): Promise<CareerEntry> => {
  try {
    const { data } = await withAuthRetry(() => axios.post<CareerEntry>(BASE, input, { headers: authHeaders() }));
    return withListDefaults(data);
  } catch (error) {
    throw new Error(myCareerErrorMessage(error, '저장하지 못했습니다.'));
  }
};

export const updateMyCareer = async (id: number, input: CareerEntryInput): Promise<CareerEntry> => {
  try {
    const { data } = await withAuthRetry(() =>
      axios.put<CareerEntry>(`${BASE}/${id}`, input, { headers: authHeaders() }),
    );
    return withListDefaults(data);
  } catch (error) {
    throw new Error(myCareerErrorMessage(error, '저장하지 못했습니다.'));
  }
};

export const deleteMyCareer = async (id: number): Promise<void> => {
  try {
    await withAuthRetry(() => axios.delete(`${BASE}/${id}`, { headers: authHeaders() }));
  } catch (error) {
    throw new Error(myCareerErrorMessage(error, '삭제하지 못했습니다.'));
  }
};

/** AI 가 원문에서 뽑은 항목. 저장 요청 모양과 같고, 이미 저장된 것과 겹치면 duplicate */
export interface CareerDraft extends CareerEntryInput {
  duplicate: boolean;
}

export interface CareerDraftResult {
  drafts: CareerDraft[];
  /** 원문이 길어 앞부분만 읽었다 */
  truncated: boolean;
}

/** 파일 한 개 상한. 서버 multipart 상한(10MB)과 맞춘다 */
export const MAX_DRAFT_FILE_BYTES = 10 * 1024 * 1024;

/** AI 정리 오류 문장. 옛 서버(404/405)는 '아직 반영 안 됨' 으로 — 프론트가 먼저 뜰 수 있다 */
export const draftErrorMessage = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string } | undefined;
    const status = error.response?.status;
    if (!data?.message && (status === 404 || status === 405)) {
      return '서버에 AI 정리 기능이 아직 반영되지 않았습니다. 잠시 후 다시 시도해 주세요.';
    }
    if (!data?.message && error.code === 'ECONNABORTED') {
      return 'AI 가 너무 오래 걸려 멈췄습니다. 글을 조금 나눠서 다시 시도해 주세요.';
    }
  }
  return myCareerErrorMessage(error, 'AI 로 정리하지 못했습니다. 잠시 후 다시 시도해 주세요.');
};

/**
 * 붙여 넣은 글이나 이력서 파일을 AI 로 읽어 초안을 받는다. 저장은 하지 않는다 —
 * 화면에서 고른 것만 createMyCareer 로 저장한다. 서버가 모델을 갈아타며 최대 80초쯤 기다리므로 넉넉히 둔다.
 */
export const draftMyCareer = async (text: string, file: File | null): Promise<CareerDraftResult> => {
  try {
    const { data } = await withAuthRetry(() => {
      // 재시도할 때 같은 FormData 를 다시 보내면 브라우저에 따라 본문이 비므로 매번 새로 만든다
      const form = new FormData();
      if (text.trim()) form.append('text', text);
      if (file) form.append('file', file);
      return axios.post<CareerDraftResult>(`${BASE}/draft`, form, { headers: authHeaders(), timeout: 100_000 });
    });
    return {
      drafts: (data.drafts ?? []).map((d) => ({
        ...d,
        achievements: d.achievements ?? [],
        techStack: d.techStack ?? [],
        tags: d.tags ?? [],
        referenceLinks: d.referenceLinks ?? [],
        duplicate: !!d.duplicate,
      })),
      truncated: !!data.truncated,
    };
  } catch (error) {
    throw new Error(draftErrorMessage(error));
  }
};

/** 초안 → 저장 요청. duplicate 표시는 서버로 보내지 않는다 */
export const draftToInput = (d: CareerDraft): CareerEntryInput => ({
  entryType: d.entryType,
  company: d.company,
  title: d.title,
  team: d.team,
  role: d.role,
  startedOn: d.startedOn,
  endedOn: d.endedOn,
  summary: d.summary,
  description: d.description,
  achievements: d.achievements,
  techStack: d.techStack,
  tags: d.tags,
  referenceLinks: d.referenceLinks,
});

/** 초안 → 편집 폼. '고쳐서 저장' 이 편집 모달을 이 값으로 연다 */
export const draftToForm = (d: CareerDraft): CareerForm =>
  emptyForm({
    entryType: d.entryType,
    company: d.company ?? '',
    title: d.title ?? '',
    team: d.team ?? '',
    role: d.role ?? '',
    startedMonth: d.startedOn ? d.startedOn.slice(0, 7) : '',
    endedMonth: d.endedOn ? d.endedOn.slice(0, 7) : '',
    summary: d.summary ?? '',
    description: d.description ?? '',
    achievements: d.achievements.join('\n'),
    techStack: d.techStack.join(', '),
    tags: d.tags.join(', '),
    referenceLinks: d.referenceLinks.join('\n'),
  });

// ── 트러블슈팅 기록 (/api/my-career/troubleshooting) ─────────────────────────────
// 내 경력 화면 안에서 함께 다룬다(메뉴를 나누지 않는다). 요청·응답 모양은 관리자 기록
// (troubleshootingApi.ts)과 같아서 편집 폼·텍스트 만들기를 그대로 쓴다. slug 는 없다.

const TS_BASE = `${BASE}/troubleshooting`;

/** 옛 서버(이 API 가 아직 없음)에서 목록을 부르면 이 표시를 단 오류가 난다 — 화면은 칸 안에 안내만 한다 */
export const TS_UNAVAILABLE = '서버에 트러블슈팅 기능이 아직 반영되지 않았습니다. 잠시 후 다시 시도해 주세요.';

const tsErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string } | undefined;
    const status = error.response?.status;
    if (!data?.message && (status === 404 || status === 405)) {
      return TS_UNAVAILABLE;
    }
  }
  return myCareerErrorMessage(error, fallback);
};

/** 서버가 빠뜨린 칸을 채운다. 화면은 배열이 늘 있다고 보고 .length 를 읽는다 */
export const withNoteDefaults = (n: TroubleshootingDetail): TroubleshootingDetail => ({
  ...n,
  // 사용자 기록에는 slug 가 없다. 빈 문자열이면 텍스트로 뽑을 때 'slug' 줄이 빠진다
  slug: n.slug ?? '',
  techStack: n.techStack ?? [],
  tags: n.tags ?? [],
  referenceLinks: n.referenceLinks ?? [],
});

export const fetchMyTroubleshooting = async (): Promise<TroubleshootingDetail[]> => {
  try {
    const { data } = await withAuthRetry(() =>
      axios.get<{ notes: TroubleshootingDetail[]; count: number }>(TS_BASE, { headers: authHeaders() }),
    );
    return (data.notes ?? []).map(withNoteDefaults);
  } catch (error) {
    throw new Error(tsErrorMessage(error, '트러블슈팅 기록을 가져오지 못했습니다.'));
  }
};

export const createMyTroubleshooting = async (input: TroubleshootingInput): Promise<TroubleshootingDetail> => {
  try {
    const { data } = await withAuthRetry(() =>
      axios.post<TroubleshootingDetail>(TS_BASE, input, { headers: authHeaders() }),
    );
    return withNoteDefaults(data);
  } catch (error) {
    throw new Error(tsErrorMessage(error, '저장하지 못했습니다.'));
  }
};

export const updateMyTroubleshooting = async (
  id: number,
  input: TroubleshootingInput,
): Promise<TroubleshootingDetail> => {
  try {
    const { data } = await withAuthRetry(() =>
      axios.put<TroubleshootingDetail>(`${TS_BASE}/${id}`, input, { headers: authHeaders() }),
    );
    return withNoteDefaults(data);
  } catch (error) {
    throw new Error(tsErrorMessage(error, '저장하지 못했습니다.'));
  }
};

export const deleteMyTroubleshooting = async (id: number): Promise<void> => {
  try {
    await withAuthRetry(() => axios.delete(`${TS_BASE}/${id}`, { headers: authHeaders() }));
  } catch (error) {
    throw new Error(tsErrorMessage(error, '삭제하지 못했습니다.'));
  }
};

/** 트러블슈팅 기록 여러 건을 마크다운 한 덩어리로. 기록 사이는 `---` 로 끊는다 */
export const myNotesToText = (notes: TroubleshootingDetail[]): string => {
  // noteToText 가 기록마다 '# 제목' 으로 시작하므로 문서 제목과 섞이지 않게 한 단계 내린다
  const body = notes.map((n) => noteToText(n).replace(/^#/gm, '##').trim()).join('\n\n---\n\n');
  return `# 트러블슈팅 기록 ${notes.length}건\n\n${body}\n`;
};

/**
 * '전체 복사' 본문 — 경력과 트러블슈팅을 한 문서로. 이력서·포트폴리오 초안에 통째로 붙여 쓰는 용도다.
 * 한쪽이 비어 있으면 그쪽 제목도 넣지 않는다.
 */
export const myCareerAllToText = (entries: CareerEntry[], notes: TroubleshootingDetail[]): string => {
  const parts: string[] = [];
  if (entries.length) parts.push(careerToText(entries).trim());
  if (notes.length) parts.push(myNotesToText(notes).trim());
  return parts.length ? `${parts.join('\n\n---\n\n')}\n` : '';
};

// ── 트러블슈팅 AI 초안 (/api/my-career/troubleshooting/draft) ──────────────────────

/** AI 가 원문에서 뽑은 트러블슈팅 기록. 저장 요청 모양에 중복·빈 필수칸 표시가 붙는다 */
export interface TroubleshootingDraft {
  occurredOn: string | null;
  project: string | null;
  component: string | null;
  title: string;
  severity: string | null;
  errorCode: string | null;
  symptom: string | null;
  rootCause: string | null;
  resolution: string | null;
  verification: string | null;
  prevention: string | null;
  lesson: string | null;
  techStack: string[];
  tags: string[];
  /** 한 줄에 하나. "라벨: https://..." 또는 주소만 */
  referenceLinks: string[];
  /** 이미 저장된 기록과 제목이 같다 */
  duplicate: boolean;
  /** 원문에서 못 찾은 필수 칸(예: '발생일', '원인'). 있으면 바로 저장할 수 없고 고쳐서 저장해야 한다 */
  missing: string[];
}

export interface TroubleshootingDraftResult {
  drafts: TroubleshootingDraft[];
  truncated: boolean;
}

/** AI 정리 오류 문장. 옛 서버(404/405)는 '아직 반영 안 됨' 으로 */
export const noteDraftErrorMessage = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string } | undefined;
    const status = error.response?.status;
    if (!data?.message && (status === 404 || status === 405)) {
      return '서버에 트러블슈팅 AI 정리 기능이 아직 반영되지 않았습니다. 잠시 후 다시 시도해 주세요.';
    }
  }
  return draftErrorMessage(error);
};

/** 서버가 빠뜨린 칸을 채운다 */
export const withNoteDraftDefaults = (d: TroubleshootingDraft): TroubleshootingDraft => ({
  ...d,
  techStack: d.techStack ?? [],
  tags: d.tags ?? [],
  referenceLinks: d.referenceLinks ?? [],
  duplicate: !!d.duplicate,
  missing: d.missing ?? [],
});

/** 장애 메모·대화·로그를 AI 로 읽어 초안을 받는다. 저장은 하지 않는다 */
export const draftMyTroubleshooting = async (text: string, file: File | null): Promise<TroubleshootingDraftResult> => {
  try {
    const { data } = await withAuthRetry(() => {
      const form = new FormData();
      if (text.trim()) form.append('text', text);
      if (file) form.append('file', file);
      return axios.post<TroubleshootingDraftResult>(`${TS_BASE}/draft`, form, {
        headers: authHeaders(),
        timeout: 100_000,
      });
    });
    return { drafts: (data.drafts ?? []).map(withNoteDraftDefaults), truncated: !!data.truncated };
  } catch (error) {
    throw new Error(noteDraftErrorMessage(error));
  }
};

/** 초안 → 저장 요청. 필수 칸이 빈 초안(missing)에는 쓰지 않는다 */
export const noteDraftToInput = (d: TroubleshootingDraft): TroubleshootingInput => ({
  slug: null,
  occurredOn: d.occurredOn ?? '',
  project: d.project ?? '',
  component: d.component,
  title: d.title,
  severity: d.severity,
  errorCode: d.errorCode,
  symptom: d.symptom ?? '',
  rootCause: d.rootCause ?? '',
  resolution: d.resolution ?? '',
  verification: d.verification,
  prevention: d.prevention,
  lesson: d.lesson,
  techStack: d.techStack,
  tags: d.tags,
  referenceLinks: d.referenceLinks,
});

/** 초안 → 편집 폼. 발생일이 없으면 폼 기본값(오늘)을 둔다 */
export const noteDraftToForm = (d: TroubleshootingDraft): Partial<NoteForm> => ({
  ...(d.occurredOn ? { occurredOn: d.occurredOn } : {}),
  project: d.project ?? '',
  component: d.component ?? '',
  title: d.title ?? '',
  severity: d.severity ?? '',
  errorCode: d.errorCode ?? '',
  symptom: d.symptom ?? '',
  rootCause: d.rootCause ?? '',
  resolution: d.resolution ?? '',
  verification: d.verification ?? '',
  prevention: d.prevention ?? '',
  lesson: d.lesson ?? '',
  techStack: d.techStack.join(', '),
  tags: d.tags.join(', '),
  referenceLinks: d.referenceLinks.join('\n'),
});

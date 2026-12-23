import adminApi from './adminApi';

// 관리자 화면의 회원 관리(/api/admin/members).

export interface Member {
  userId: string;
  nickname: string | null;
  email: string | null;
  /** 비밀번호 로그인 계정 번호. 카카오로만 로그인하는 회원이면 null */
  accountId: number | null;
  /** 로그인 창에 넣는 아이디. 프로필 이메일과 다를 수 있다 */
  loginId: string | null;
  joinedDts: string | null;
  lastTokenDts: string | null;
}

export interface PasswordResetResult {
  loginId: string;
  /** 서버가 만든 임시 비밀번호. 직접 정했으면 null */
  temporaryPassword: string | null;
}

export const fetchMembers = async (): Promise<Member[]> => {
  const { data } = await adminApi.get('/api/admin/members');
  return Array.isArray(data) ? data : [];
};

/** newPassword 를 비우면 서버가 임시 비밀번호를 만들어 돌려준다. */
export const resetMemberPassword = async (accountId: number, newPassword: string): Promise<PasswordResetResult> => {
  const { data } = await adminApi.post(
    `/api/admin/members/${accountId}/reset-password`,
    newPassword ? { newPassword } : {}
  );
  return data;
};

/** 닉네임·이메일·로그인 아이디·회원 ID 중 하나라도 검색어를 담고 있으면 보여준다. */
export const filterMembers = (members: Member[], keyword: string): Member[] => {
  const k = keyword.trim().toLowerCase();
  if (!k) return members;
  return members.filter((m) =>
    [m.nickname, m.email, m.loginId, m.userId].some((v) => v?.toLowerCase().includes(k))
  );
};

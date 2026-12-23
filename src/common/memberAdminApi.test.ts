import { filterMembers, Member } from './memberAdminApi';

jest.mock('./adminApi', () => ({ __esModule: true, default: {} }));

const member = (over: Partial<Member>): Member => ({
  userId: 'kakao@1',
  nickname: null,
  email: null,
  accountId: null,
  loginId: null,
  joinedDts: null,
  lastTokenDts: null,
  ...over,
});

describe('filterMembers', () => {
  const members = [
    member({ userId: 'kakao@1', nickname: '홍길동', email: 'Hong@example.com', loginId: 'hong1' }),
    member({ userId: 'local@2' }),
  ];

  it('검색어가 비면 전부', () => expect(filterMembers(members, '  ')).toHaveLength(2));
  it('이메일은 대소문자를 가리지 않는다', () => expect(filterMembers(members, 'hong@')).toEqual([members[0]]));
  it('로그인 아이디와 회원 ID 로도 찾는다', () => {
    expect(filterMembers(members, 'hong1')).toEqual([members[0]]);
    expect(filterMembers(members, 'local@')).toEqual([members[1]]);
  });
});

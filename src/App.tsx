import React, { useEffect } from 'react';
import { Route } from 'react-router-dom';
import { IonApp, IonRouterOutlet, setupIonicReact } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import Home from './pages/Home';
import { AuthProvider } from './common/AuthContextType';
import { QueryClient, QueryClientProvider } from 'react-query';
import axios from 'axios';
import API_URL from './config';

/* Core CSS required for Ionic components to work properly */
import '@ionic/react/css/core.css';

/* Basic CSS for apps built with Ionic */
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';

/* Optional CSS utils that can be commented out */
import '@ionic/react/css/padding.css';
import '@ionic/react/css/float-elements.css';
import '@ionic/react/css/text-alignment.css';
import '@ionic/react/css/text-transformation.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';

/* Theme variables */
import './theme.css';
import Mypage from './pages/Mypage';
import MyCareer from './pages/MyCareer';
import MyCalendar from './pages/MyCalendar';
import ResumeMatchPage from './pages/ResumeMatchPage';
import ResumeReviewPage from './pages/ResumeReviewPage';
import Calendar from './pages/Calendar';
import Login from './pages/Login';
import Email from './pages/EmailInquiry';
import AdminHome from './pages/AdminHome';
import AdminSubscriptions from './pages/AdminSubscriptions';
import AdminJobDeleteRequests from './pages/AdminJobDeleteRequests';
import AdminTroubleshooting from './pages/AdminTroubleshooting';
import AdminTroubleshootingDetail from './pages/AdminTroubleshootingDetail';
import AdminCareer from './pages/AdminCareer';
import AdminWelfareCategories from './pages/AdminWelfareCategories';
import AdminMembers from './pages/AdminMembers';
import AdminVisitors from './pages/AdminVisitors';
import AdminCrawl from './pages/AdminCrawl';
import Board from './pages/Board';
import BoardDetail from './pages/BoardDetail';
import BoardWrite from './pages/BoardWrite';
import InstallPrompt from './components/InstallPrompt';

setupIonicReact();
const queryClient = new QueryClient();
const App: React.FC = () => {

  useEffect(() => {
    // cloudtype 서버 워밍업 — 목록/카테고리는 dodrambio KV 캐시가 응답하므로
    // 원본 서버가 잠들어 있기 쉽다. 방문자가 캐시된 목록을 보는 동안 미리 깨워두면
    // 로그인 등 캐싱 불가능한 실시간 API가 콜드스타트 없이 바로 응답한다.
    axios.get(`${API_URL}/api/job-delete-requests/pending-ids`).catch(() => undefined);
  }, []);

  return (
    <IonApp>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <IonReactRouter>
            <IonRouterOutlet>
              <Route path='/' component={Home} exact={true} />
              <Route path='/calendar' component={Calendar} exact={true} />
              <Route path='/mypage' component={Mypage} exact={true} />
              {/* 마이페이지 안의 나의 캘린더. 로그인해야 쓸 수 있다. */}
              <Route path='/mypage/calendar' component={MyCalendar} exact={true} />
              <Route path='/mypage/career' component={MyCareer} exact={true} />
              <Route path='/mypage/resume' component={ResumeMatchPage} exact={true} />
              <Route path='/mypage/resume-review' component={ResumeReviewPage} exact={true} />
              <Route path='/login' component={Login} exact={true} />
              <Route path='/email' component={Email} exact={true} />
              <Route path='/admin' component={AdminHome} exact={true} />
              <Route path='/admin/subscriptions' component={AdminSubscriptions} exact={true} />
              <Route path='/admin/job-delete-requests' component={AdminJobDeleteRequests} exact={true} />

              {/* 트러블슈팅 기록 열람. slug 는 영문 kebab-case 라 목록 경로와 겹치지 않지만,
                  IonRouterOutlet 은 Switch 처럼 첫 매치만 쓰지 않으므로 둘 다 exact 로 못박는다 */}
              <Route path='/admin/troubleshooting' component={AdminTroubleshooting} exact={true} />
              <Route
                path='/admin/troubleshooting/:slug'
                component={AdminTroubleshootingDetail}
                exact={true}
              />
              <Route path='/admin/career' component={AdminCareer} exact={true} />
              <Route path='/admin/welfare-categories' component={AdminWelfareCategories} exact={true} />
              <Route path='/admin/members' component={AdminMembers} exact={true} />
              <Route path='/admin/visitors' component={AdminVisitors} exact={true} />
              <Route path='/admin/crawl' component={AdminCrawl} exact={true} />

              {/* 자유게시판. :id 를 숫자로 못박아 /board/write 가 글 id 로 잡히지 않게 한다
                  (IonRouterOutlet 은 Switch 처럼 첫 매치만 쓰지 않아서 순서만으로는 부족하다) */}
              <Route path='/board' component={Board} exact={true} />
              <Route path='/board/write' component={BoardWrite} exact={true} />
              <Route path='/board/:id(\d+)/edit' component={BoardWrite} exact={true} />
              <Route path='/board/:id(\d+)' component={BoardDetail} exact={true} />

              {/* 공지사항. 작성은 관리자 API 로만 하므로 읽기 경로만 둔다 */}
              <Route path='/notice' exact={true} render={() => <Board boardType='notice' />} />
              <Route
                path='/notice/:id(\d+)'
                exact={true}
                render={() => <BoardDetail boardType='notice' />}
              />
            </IonRouterOutlet>
          </IonReactRouter>

          {/* 모바일 웹에서만 뜨는 "홈 화면에 앱 추가" 안내. 화면 전환과 무관하게 하단에 고정된다. */}
          <InstallPrompt />
        </AuthProvider>
      </QueryClientProvider>
    </IonApp>
  );
};


export default App;

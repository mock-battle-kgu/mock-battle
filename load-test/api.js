import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 50,
  duration: '30s',
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost';

export default function () {
  const home = http.get(`${BASE_URL}/`);
  check(home, {
    '홈페이지 200': (res) => res.status === 200,
  });

  const hallOfFame = http.get(`${BASE_URL}/api/hall-of-fame`);
  check(hallOfFame, {
    '명예의 전당 API 200': (res) => res.status === 200,
  });

  // v1.0 종목 조회 API 부하 테스트
  const stocks = http.get(`${BASE_URL}/api/stocks`);
  check(stocks, {
    '종목 조회 API 200': (res) => res.status === 200,
  });

  sleep(1);
}
// 통합 테스트만 실행 (npm run test:integration): 봇이 실제 소켓으로 한 판을 플레이
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/integration/**/*.test.js'],
  testTimeout: 20000,
};

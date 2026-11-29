// 루머 문장 파일 (data/rumor-templates.json)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadRumorTemplates } = require('../../src/game/rumorTemplates');

const write = (content) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rumor-')), 'templates.json');
  fs.writeFileSync(file, content);
  return file;
};

test('저장소의 문장 파일은 형식이 맞다', () => {
  const templates = loadRumorTemplates(path.resolve(__dirname, '../../data/rumor-templates.json'));
  expect(templates.up.length).toBeGreaterThanOrEqual(5);
  expect(templates.down.length).toBeGreaterThanOrEqual(5);
});

test('파일이 없거나 형식이 틀리면 오류 로그를 남기고 null', () => {
  const logger = { info: jest.fn(), error: jest.fn() };
  expect(loadRumorTemplates('/no/such/file.json', logger)).toBeNull();
  expect(loadRumorTemplates(write('{ not json'), logger)).toBeNull();
  expect(loadRumorTemplates(write(JSON.stringify({ up: ['종목 이름 없음'], down: ['{name}'] })), logger)).toBeNull();
  expect(logger.error).toHaveBeenCalledTimes(3);
});

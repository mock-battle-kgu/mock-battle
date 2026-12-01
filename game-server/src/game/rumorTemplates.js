// 루머 문장 파일 읽기 (data/rumor-templates.json)
// 파일이 없거나 형식이 틀리면 오류 로그를 남기고 null (RumorDeck의 예비 문장으로 동작)
const fs = require('fs');

function loadRumorTemplates(file, logger) {
  try {
    const templates = JSON.parse(fs.readFileSync(file, 'utf8'));
    const ok = ['up', 'down'].every(
      (d) => Array.isArray(templates[d]) && templates[d].length > 0 && templates[d].every((s) => typeof s === 'string' && s.includes('{name}')),
    );
    if (!ok) throw new Error('need non-empty "up" and "down" lists of sentences with {name}');
    logger?.info({ file, up: templates.up.length, down: templates.down.length }, 'rumor templates loaded');
    return templates;
  } catch (err) {
    logger?.error({ file, err: err.message }, 'rumor templates not loaded: using fallback sentences');
    return null;
  }
}

module.exports = { loadRumorTemplates };

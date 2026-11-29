// 루머 카드 (docs/protocol.md rumor:use, v1.0)
// - 한 사람당 cardsPerPlayer장, 다 쓰면 NO_RUMOR_CARD
// - 같은 종목에 루머가 나간 뒤 cooldownSec초 안에는 누가 쓰든 RUMOR_COOLDOWN (도배 방지, 카드는 줄지 않음)
// - 문장은 준비된 템플릿에서 고른다 (참가자가 직접 쓰지 않음). 한 판에 같은 문장은 되도록 다시 쓰지 않는다
const { GameError } = require('./errors');

const DIRECTIONS = ['up', 'down'];

// 문장 파일을 못 읽었을 때 쓰는 예비 문장 (서버가 떠 있는 한 루머 카드는 쓸 수 있게)
const FALLBACK_TEMPLATES = {
  up: ['{name}, 대형 호재 발표 임박설'],
  down: ['{name}, 대형 악재 발생설'],
};

class RumorDeck {
  constructor({ cardsPerPlayer, cooldownSec = 10, templates = FALLBACK_TEMPLATES, random = Math.random }) {
    templates ??= FALLBACK_TEMPLATES;
    for (const direction of DIRECTIONS) {
      if (!Array.isArray(templates?.[direction]) || templates[direction].length === 0) {
        throw new Error(`rumor templates need at least one "${direction}" sentence`);
      }
    }
    Object.assign(this, { cardsPerPlayer, cooldownSec, templates, random });
    this.usedCount = new Map(); // playerId → 쓴 장 수
    this.lastAt = new Map(); // stock → 마지막 루머 시각(t)
    this.usedTemplates = { up: new Set(), down: new Set() };
  }

  left(playerId) {
    return Math.max(0, this.cardsPerPlayer - this.used(playerId));
  }

  used(playerId) {
    return this.usedCount.get(playerId) ?? 0;
  }

  // 검사를 모두 통과하면 카드를 한 장 쓰고 문장을 돌려준다
  use({ playerId, stock, stockName, direction, t }) {
    if (!DIRECTIONS.includes(direction)) throw new GameError('INVALID_DIRECTION', 'direction must be up or down');
    if (this.left(playerId) <= 0) throw new GameError('NO_RUMOR_CARD', 'no rumor card left');
    const last = this.lastAt.get(stock);
    if (last !== undefined && t - last < this.cooldownSec) {
      throw new GameError('RUMOR_COOLDOWN', `wait ${this.cooldownSec - (t - last)}s for another rumor on this stock`);
    }

    this.usedCount.set(playerId, this.used(playerId) + 1);
    this.lastAt.set(stock, t);
    return { headline: this.pickTemplate(direction).replaceAll('{name}', stockName), left: this.left(playerId) };
  }

  pickTemplate(direction) {
    const all = this.templates[direction];
    const used = this.usedTemplates[direction];
    let candidates = all.map((_, i) => i).filter((i) => !used.has(i));
    if (candidates.length === 0) {
      used.clear();
      candidates = all.map((_, i) => i);
    }
    const index = candidates[Math.floor(this.random() * candidates.length)];
    used.add(index);
    return all[index];
  }
}

module.exports = { RumorDeck, DIRECTIONS, FALLBACK_TEMPLATES };

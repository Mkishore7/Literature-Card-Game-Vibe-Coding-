const { GAME_CONSTANTS, GAME_UTILS } = require('../shared/gameConstants');
const assert = require('assert');

// Mock room/player structure for tests
function makePlayer(id, name, team, hand = [], isNPC = false) {
  return { id, name, team, hand: [...hand], isNPC };
}

function makeRoom(players, settings = {}) {
  return {
    id: 'TEST',
    players,
    settings: Object.assign({
      allowAskingForOwnCards: false,
      allowClaimAnytime: false,
      incorrectClaimPenalty: 'cancel',
    }, settings),
    claimedSets: {},
    currentPlayer: players[0].id,
    lastQuestion: null,
    gameStarted: true,
  };
}

describe('Literature Game Logic', () => {
  it('should not allow asking for a card you already have (default)', () => {
    const p1 = makePlayer('p1', 'A', 'team1', ['2♣', '3♣']);
    const p2 = makePlayer('p2', 'B', 'team2', ['4♣']);
    const room = makeRoom([p1, p2]);
    const isValid = require('./server').isValidQuestion(room, 'p1', 'p2', '2♣');
    assert.strictEqual(isValid.valid, false);
    assert.match(isValid.reason, /already have/);
  });

  it('should allow asking for a card you already have if setting enabled', () => {
    const p1 = makePlayer('p1', 'A', 'team1', ['2♣', '3♣']);
    const p2 = makePlayer('p2', 'B', 'team2', ['4♣']);
    const room = makeRoom([p1, p2], { allowAskingForOwnCards: true });
    const isValid = require('./server').isValidQuestion(room, 'p1', 'p2', '2♣');
    assert.strictEqual(isValid.valid, true);
  });

  it('should not allow asking teammates', () => {
    const p1 = makePlayer('p1', 'A', 'team1', ['2♣']);
    const p2 = makePlayer('p2', 'B', 'team1', ['3♣']);
    const room = makeRoom([p1, p2]);
    const isValid = require('./server').isValidQuestion(room, 'p1', 'p2', '3♣');
    assert.strictEqual(isValid.valid, false);
    assert.match(isValid.reason, /teammate/);
  });

  it('should not allow asking a player with no cards', () => {
    const p1 = makePlayer('p1', 'A', 'team1', ['2♣']);
    const p2 = makePlayer('p2', 'B', 'team2', []);
    const room = makeRoom([p1, p2]);
    const isValid = require('./server').isValidQuestion(room, 'p1', 'p2', '3♣');
    assert.strictEqual(isValid.valid, false);
    assert.match(isValid.reason, /no cards/);
  });

  it('should not allow asking for a card if you have no card from the same half-suit', () => {
    const p1 = makePlayer('p1', 'A', 'team1', ['2♣']);
    const p2 = makePlayer('p2', 'B', 'team2', ['3♥']);
    const room = makeRoom([p1, p2]);
    const isValid = require('./server').isValidQuestion(room, 'p1', 'p2', '3♥');
    assert.strictEqual(isValid.valid, false);
    assert.match(isValid.reason, /same half-suit/);
  });

  it('should allow asking for a card if you have another card from the same half-suit', () => {
    const p1 = makePlayer('p1', 'A', 'team1', ['2♣', '3♣']);
    const p2 = makePlayer('p2', 'B', 'team2', ['4♣']);
    const room = makeRoom([p1, p2]);
    const isValid = require('./server').isValidQuestion(room, 'p1', 'p2', '4♣');
    assert.strictEqual(isValid.valid, true);
  });

  it('should transfer card and update hands on successful ask', () => {
    const p1 = makePlayer('p1', 'A', 'team1', ['2♣']);
    const p2 = makePlayer('p2', 'B', 'team2', ['3♣']);
    const room = makeRoom([p1, p2]);
    const processQuestion = require('./server').processQuestion;
    const result = processQuestion(room, 'p1', 'p2', '3♣');
    assert.strictEqual(result.success, true);
    assert.deepStrictEqual(p1.hand.includes('3♣'), true);
    assert.deepStrictEqual(p2.hand.includes('3♣'), false);
  });

  it('should pass turn to target player on failed ask', () => {
    const p1 = makePlayer('p1', 'A', 'team1', ['2♣']);
    const p2 = makePlayer('p2', 'B', 'team2', ['3♣']);
    const room = makeRoom([p1, p2]);
    const processQuestion = require('./server').processQuestion;
    const result = processQuestion(room, 'p1', 'p2', '4♣');
    assert.strictEqual(result.success, false);
    assert.strictEqual(room.currentPlayer, 'p2');
  });

  it('should validate a correct claim', () => {
    const p1 = makePlayer('p1', 'A', 'team1', ['2♣', '3♣', '4♣', '6♣']);
    const p2 = makePlayer('p2', 'B', 'team1', ['5♣', '7♣']);
    const p3 = makePlayer('p3', 'C', 'team2', ['2♥']);
    const room = makeRoom([p1, p2, p3]);
    const claim = {
      halfSuit: 'low-clubs',
      cardLocations: {
        p1: ['2♣', '3♣', '4♣', '6♣'],
        p2: ['5♣', '7♣']
      }
    };
    const validateClaim = require('./server').validateClaim;
    const result = validateClaim(room, 'p1', claim);
    assert.strictEqual(result.valid, true);
  });

  it('should reject an incorrect claim', () => {
    const p1 = makePlayer('p1', 'A', 'team1', ['2♣', '3♣']);
    const p2 = makePlayer('p2', 'B', 'team1', ['5♣']);
    const p3 = makePlayer('p3', 'C', 'team2', ['2♥']);
    const room = makeRoom([p1, p2, p3]);
    const claim = {
      halfSuit: 'low-clubs',
      cardLocations: {
        p1: ['2♣', '3♣'],
        p2: ['5♣']
      }
    };
    const validateClaim = require('./server').validateClaim;
    const result = validateClaim(room, 'p1', claim);
    assert.strictEqual(result.valid, false);
  });
});

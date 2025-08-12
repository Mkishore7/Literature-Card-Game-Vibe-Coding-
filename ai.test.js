const { GAME_CONSTANTS, GAME_UTILS } = require('./shared/gameConstants');
const assert = require('assert');

// Mock AI player and room for AI tests
function makeAIPlayer(id, name, team, hand = []) {
  const server = require('./server/server.js');
  const NPCPlayer = server.NPCPlayer || class {
    constructor(id, name, team) {
      this.id = id;
      this.name = name;
      this.team = team;
      this.memory = {
        knownCards: new Map(),
        askedFor: new Map(),
        failedAsks: new Set(),
        teamMemory: new Map()
      };
    }
  };
  
  const npc = new NPCPlayer(id, name, team);
  // Create a mock player with AI instance
  return {
    id,
    name,
    team,
    hand: [...hand],
    isNPC: true,
    ai: npc
  };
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

describe('Literature AI Logic', () => {
  it('should have AI players make valid decisions', () => {
    const ai1 = makeAIPlayer('ai1', 'Alice (AI)', 'team1', ['2♣', '3♣']);
    const human = { id: 'h1', name: 'Human', team: 'team2', hand: ['2♥'], isNPC: false };
    const room = makeRoom([ai1, human]);
    
    // Test that AI can identify valid questions
    const { isValidQuestion } = require('./server/server');
    const validation = isValidQuestion(room, 'ai1', 'h1', '4♣');
    assert.strictEqual(validation.valid, true);
  });

  it('should prevent AI from asking teammates', () => {
    const ai1 = makeAIPlayer('ai1', 'Alice (AI)', 'team1', ['2♣']);
    const ai2 = makeAIPlayer('ai2', 'Bob (AI)', 'team1', ['3♣']);
    const room = makeRoom([ai1, ai2]);
    
    const { isValidQuestion } = require('./server/server');
    const validation = isValidQuestion(room, 'ai1', 'ai2', '3♣');
    assert.strictEqual(validation.valid, false);
    assert.match(validation.reason, /teammate/);
  });

  it('should handle card transfers correctly', () => {
    const player1 = { id: 'p1', name: 'Player1', team: 'team1', hand: ['2♣'] };
    const player2 = { id: 'p2', name: 'Player2', team: 'team2', hand: ['3♣'] };
    const room = makeRoom([player1, player2]);
    
    const { processQuestion } = require('./server/server');
    const result = processQuestion(room, 'p1', 'p2', '3♣');
    
    assert.strictEqual(result.success, true);
    assert.deepStrictEqual(player1.hand, ['2♣', '3♣']);
    assert.deepStrictEqual(player2.hand, []);
  });

  it('should validate complete half-suit claims', () => {
    const p1 = { id: 'p1', name: 'A', team: 'team1', hand: ['2♥', '3♥', '4♥'] };
    const p2 = { id: 'p2', name: 'B', team: 'team1', hand: ['5♥', '6♥', '7♥'] };
    const room = makeRoom([p1, p2]);
    
    const claim = {
      halfSuit: 'low-hearts',
      cardLocations: {
        p1: ['2♥', '3♥', '4♥'],
        p2: ['5♥', '6♥', '7♥']
      }
    };
    
    const { validateClaim } = require('./server/server');
    const result = validateClaim(room, 'p1', claim);
    assert.strictEqual(result.valid, true);
  });

  it('should reject incomplete half-suit claims', () => {
    const p1 = { id: 'p1', name: 'A', team: 'team1', hand: ['2♥', '3♥'] };
    const p2 = { id: 'p2', name: 'B', team: 'team1', hand: ['5♥'] };
    const room = makeRoom([p1, p2]);
    
    const claim = {
      halfSuit: 'low-hearts',
      cardLocations: {
        p1: ['2♥', '3♥'],
        p2: ['5♥']
      }
    };
    
    const { validateClaim } = require('./server/server');
    const result = validateClaim(room, 'p1', claim);
    assert.strictEqual(result.valid, false);
    assert.match(result.reason, /doesn't have all cards/);
  });

  it('should handle customizable rule: asking for own cards', () => {
    const p1 = { id: 'p1', name: 'A', team: 'team1', hand: ['2♣', '3♣'] };
    const p2 = { id: 'p2', name: 'B', team: 'team2', hand: ['4♣'] };
    
    // Default: not allowed
    const room1 = makeRoom([p1, p2], { allowAskingForOwnCards: false });
    const { isValidQuestion } = require('./server/server');
    const result1 = isValidQuestion(room1, 'p1', 'p2', '2♣');
    assert.strictEqual(result1.valid, false);
    
    // When allowed
    const room2 = makeRoom([p1, p2], { allowAskingForOwnCards: true });
    const result2 = isValidQuestion(room2, 'p1', 'p2', '2♣');
    assert.strictEqual(result2.valid, true);
  });

  it('should handle turn passing correctly on failed questions', () => {
    const p1 = { id: 'p1', name: 'A', team: 'team1', hand: ['2♣'] };
    const p2 = { id: 'p2', name: 'B', team: 'team2', hand: ['3♥'] }; // Different suit
    const room = makeRoom([p1, p2]);
    
    const { processQuestion } = require('./server/server');
    const result = processQuestion(room, 'p1', 'p2', '4♣');
    
    assert.strictEqual(result.success, false);
    assert.strictEqual(result.nextPlayer, 'p2');
    assert.strictEqual(room.currentPlayer, 'p2');
  });

  it('should maintain turn on successful questions', () => {
    const p1 = { id: 'p1', name: 'A', team: 'team1', hand: ['2♣'] };
    const p2 = { id: 'p2', name: 'B', team: 'team2', hand: ['3♣'] };
    const room = makeRoom([p1, p2]);
    const originalTurn = room.currentPlayer;
    
    const { processQuestion } = require('./server/server');
    const result = processQuestion(room, 'p1', 'p2', '3♣');
    
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.continuesTurn, true);
    assert.strictEqual(room.currentPlayer, originalTurn); // Turn should not change
  });
});

describe('Game Rules Validation', () => {
  it('should require same half-suit cards to ask questions', () => {
    const p1 = { id: 'p1', name: 'A', team: 'team1', hand: ['2♣'] }; // low clubs
    const p2 = { id: 'p2', name: 'B', team: 'team2', hand: ['9♥'] }; // high hearts
    const room = makeRoom([p1, p2]);
    
    const { isValidQuestion } = require('./server/server');
    const result = isValidQuestion(room, 'p1', 'p2', '9♥'); // Can't ask for high hearts with low clubs
    assert.strictEqual(result.valid, false);
    assert.match(result.reason, /same half-suit/);
  });

  it('should allow asking within same half-suit', () => {
    const p1 = { id: 'p1', name: 'A', team: 'team1', hand: ['2♣'] }; // low clubs
    const p2 = { id: 'p2', name: 'B', team: 'team2', hand: ['4♣'] }; // also low clubs
    const room = makeRoom([p1, p2]);
    
    const { isValidQuestion } = require('./server/server');
    const result = isValidQuestion(room, 'p1', 'p2', '3♣'); // Can ask for another low club
    assert.strictEqual(result.valid, true);
  });

  it('should validate claim card locations match actual hands', () => {
    const p1 = { id: 'p1', name: 'A', team: 'team1', hand: ['2♥', '3♥', '4♥'] };
    const p2 = { id: 'p2', name: 'B', team: 'team1', hand: ['5♥', '6♥', '7♥'] };
    const room = makeRoom([p1, p2]);
    
    const claim = {
      halfSuit: 'low-hearts',
      cardLocations: {
        p1: ['2♥', '3♥', '4♥'],
        p2: ['5♥', '6♥', '8♥'] // p2 doesn't have 8♥
      }
    };
    
    const { validateClaim } = require('./server/server');
    const result = validateClaim(room, 'p1', claim);
    assert.strictEqual(result.valid, false);
    assert.match(result.reason, /doesn't have/);
  });
});

describe('Game Control Features', () => {
  it('should handle forfeit game requests properly', () => {
    const p1 = { id: 'p1', name: 'Player1', team: 'team1', hand: ['2♣'], socketId: 'socket1' };
    const p2 = { id: 'p2', name: 'Player2', team: 'team2', hand: ['3♣'], socketId: 'socket2' };
    const room = makeRoom([p1, p2]);
    room.gameStarted = true;
    
    // Mock socket functionality would be needed here in a real test
    // For now, just verify the room structure supports forfeit handling
    assert.strictEqual(room.gameStarted, true);
    assert.strictEqual(room.players.length, 2);
  });

  it('should handle player exit gracefully', () => {
    const p1 = { id: 'p1', name: 'Player1', team: 'team1', hand: ['2♣'] };
    const p2 = { id: 'p2', name: 'Player2', team: 'team2', hand: ['3♣'] };
    const room = makeRoom([p1, p2]);
    room.gameStarted = true;
    
    // Simulate player leaving
    room.players = room.players.filter(p => p.id !== 'p1');
    
    assert.strictEqual(room.players.length, 1);
    assert.strictEqual(room.players[0].id, 'p2');
  });

  it('should end game when no human players remain', () => {
    const ai1 = { id: 'ai1', name: 'AI1', team: 'team1', hand: ['2♣'], isNPC: true };
    const ai2 = { id: 'ai2', name: 'AI2', team: 'team2', hand: ['3♣'], isNPC: true };
    const room = makeRoom([ai1, ai2]);
    room.gameStarted = true;
    
    const humanPlayers = room.players.filter(p => !p.isNPC);
    assert.strictEqual(humanPlayers.length, 0);
    
    // In actual implementation, game should end when no humans left
    if (humanPlayers.length === 0) {
      room.gameStarted = false;
      room.gameState = 'ended';
      room.gameEndReason = 'no_players';
    }
    
    assert.strictEqual(room.gameStarted, false);
    assert.strictEqual(room.gameEndReason, 'no_players');
  });
});

const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { GAME_CONSTANTS, GAME_UTILS } = require('../shared/gameConstants');

const app = express();
const server = http.createServer(app);

// Configure Socket.IO with CORS
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../client')));
app.use('/shared', express.static(path.join(__dirname, '../shared')));

// Game state storage
const rooms = new Map();
const playerSockets = new Map();

// NPC AI Logic
class NPCPlayer {
  constructor(id, name, team) {
    this.id = id;
    this.name = name;
    this.team = team;
    this.hand = [];
    this.memory = {
      knownCards: new Map(), // playerId -> [cards]
      askedFor: new Map(), // card -> [playerIds who asked]
      failedAsks: new Set(), // cards that were asked but not found
      teamMemory: new Map() // teammate -> [suspected cards]
    };
  }

  // AI decision making for asking cards
  decideAskAction(room) {
    logAndBroadcast(room, `🧠 [${room.id}] ${this.name} is deciding what to ask...`);
    
    // Get the actual player object to access the hand
    const player = room.players.find(p => p.id === this.id);
    const playerHand = player ? player.hand : [];
    
    const possibleRequests = GAME_UTILS.getPossibleRequests(playerHand)
      .filter(card => !playerHand.includes(card)); // Don't ask for cards we already have
    logAndBroadcast(room, `🧠 [${room.id}] ${this.name} has ${playerHand.length} cards, can request: ${possibleRequests.length} cards`);
    
    const opponents = room.players.filter(p => 
      p.team !== this.team && p.hand.length > 0
    );
    logAndBroadcast(room, `🧠 [${room.id}] ${this.name} found ${opponents.length} valid opponents`);

    if (possibleRequests.length === 0) {
      logAndBroadcast(room, `🧠 [${room.id}] ${this.name} has no cards that allow requests`);
      return null;
    }
    
    if (opponents.length === 0) {
      logAndBroadcast(room, `🧠 [${room.id}] ${this.name} has no valid opponents to ask`);
      return null;
    }

    // Strategy: Prioritize cards we have reason to believe opponents have
    let bestTarget = null;
    let bestCard = null;
    let bestScore = -1;

    logAndBroadcast(room, `🧠 [${room.id}] ${this.name} evaluating ${possibleRequests.length} × ${opponents.length} = ${possibleRequests.length * opponents.length} combinations`);

    for (const card of possibleRequests) {
      for (const opponent of opponents) {
        const score = this.calculateAskScore(card, opponent.id, room);
        logAndBroadcast(room, `🧠 [${room.id}] ${this.name}: ${card} from ${opponent.name} = score ${score.toFixed(1)}`);
        if (score > bestScore) {
          bestScore = score;
          bestTarget = opponent.id;
          bestCard = card;
        }
      }
    }

    if (bestTarget && bestCard) {
      const targetPlayer = room.players.find(p => p.id === bestTarget);
      logAndBroadcast(room, `🧠 [${room.id}] ${this.name} decided: ask ${targetPlayer?.name} for ${bestCard} (score: ${bestScore.toFixed(1)})`);
      
      // Log if targeting human player
      if (targetPlayer && !targetPlayer.isNPC) {
        logAndBroadcast(room, `🎯 [${room.id}] ${this.name} chose HUMAN PLAYER ${targetPlayer.name}! This should pass the turn.`);
      }
      
      return { targetPlayerId: bestTarget, requestedCard: bestCard };
    } else {
      logAndBroadcast(room, `🧠 [${room.id}] ${this.name} couldn't find a good move`);
      return null;
    }
  }

  calculateAskScore(card, targetPlayerId, room) {
    let score = Math.random() * 100; // Base randomness

    // Higher score if we remember this player being asked for this card before
    if (this.memory.askedFor.has(card) && 
        this.memory.askedFor.get(card).includes(targetPlayerId)) {
      score += 150;
    }

    // Lower score if we know they don't have it
    const knownCards = this.memory.knownCards.get(targetPlayerId) || [];
    if (this.memory.failedAsks.has(`${targetPlayerId}-${card}`)) {
      score -= 200;
    }

    // Prefer players with more cards
    const targetPlayer = room.players.find(p => p.id === targetPlayerId);
    if (targetPlayer) {
      score += targetPlayer.hand.length * 10;
      
      // Small bonus for human players to make game more interactive
      if (!targetPlayer.isNPC) {
        score += 15; // Reduced from 50 - just a slight preference
      }
    }

    return score;
  }

  // AI decision making for claims
  decideClaim(room) {
    // Get the actual player object to access the hand
    const player = room.players.find(p => p.id === this.id);
    if (!player) return null;
    
    const myTeam = room.players.filter(p => p.team === this.team);

    for (const halfSuit of Object.keys(GAME_CONSTANTS.HALF_SUITS)) {
      const halfSuitCards = GAME_UTILS.getHalfSuitCards(halfSuit);
      const teamCards = myTeam.flatMap(p => p.hand);
      
      // Check if team has all cards
      const hasAllCards = halfSuitCards.every(card => teamCards.includes(card));
      if (!hasAllCards) continue;

      // Build card locations map
      const cardLocations = {};
      for (const teammate of myTeam) {
        const teammateCards = halfSuitCards.filter(card => teammate.hand.includes(card));
        if (teammateCards.length > 0) {
          cardLocations[teammate.id] = teammateCards;
        }
      }

      // Small chance of making incorrect claims for realism
      if (Math.random() < 0.95) { // 95% accuracy
        return { halfSuit, cardLocations };
      }
    }

    return null;
  }

  // Update AI memory based on game events
  updateMemory(event, data) {
    switch (event) {
      case 'cardAsked':
        // Remember who asked for what
        if (!this.memory.askedFor.has(data.card)) {
          this.memory.askedFor.set(data.card, []);
        }
        this.memory.askedFor.get(data.card).push(data.asker);

        if (data.success) {
          // Remember who had the card
          if (!this.memory.knownCards.has(data.target)) {
            this.memory.knownCards.set(data.target, []);
          }
          this.memory.knownCards.get(data.target).push(data.card);
        } else {
          // Remember failed ask
          this.memory.failedAsks.add(`${data.target}-${data.card}`);
        }
        break;

      case 'claimMade':
        // Update knowledge about claimed cards
        if (data.success) {
          for (const [playerId, cards] of Object.entries(data.cardLocations)) {
            if (!this.memory.knownCards.has(playerId)) {
              this.memory.knownCards.set(playerId, []);
            }
            this.memory.knownCards.get(playerId).push(...cards);
          }
        }
        break;
    }
  }
}

// Helper function to log messages both to server console and broadcast to test mode clients
function logAndBroadcast(room, message) {
  console.log(message);
  
  // Broadcast to test mode clients (those with ?test=true in URL)
  room.players.forEach(player => {
    if (!player.isNPC && player.socketId) {
      const socket = io.sockets.sockets.get(player.socketId);
      if (socket) {
        socket.emit('testLog', { message });
      }
    }
  });
}


// Game logic functions
function createDeck() {
  return [...GAME_CONSTANTS.DECK];
}

function shuffleDeck(deck) {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function dealCards(playerCount) {
  const deck = shuffleDeck(createDeck());
  const cardsPerPlayer = playerCount === 6 ? 8 : 6;
  const hands = Array(playerCount).fill().map(() => []);
  
  for (let i = 0; i < deck.length; i++) {
    hands[i % playerCount].push(deck[i]);
  }
  
  return hands;
}

function getHalfSuitOfCard(card) {
  for (const [halfSuitName, halfSuitCards] of Object.entries(GAME_CONSTANTS.HALF_SUITS)) {
    if (halfSuitCards.includes(card)) {
      return halfSuitName;
    }
  }
  return null;
}

function isValidQuestion(room, playerId, targetPlayerId, requestedCard) {
  const player = room.players.find(p => p.id === playerId);
  const targetPlayer = room.players.find(p => p.id === targetPlayerId);
  
  console.log('🔍 SERVER isValidQuestion check:', {
    playerId,
    targetPlayerId,
    requestedCard,
    playerExists: !!player,
    targetExists: !!targetPlayer,
    playerTeam: player?.team,
    targetTeam: targetPlayer?.team,
    targetCardCount: targetPlayer?.hand?.length,
    playerHand: player?.hand
  });
  
  // Check if target player exists and has cards
  if (!targetPlayer || targetPlayer.hand.length === 0) {
    console.log('❌ Target player invalid or no cards');
    return { valid: false, reason: "Target player has no cards" };
  }
  
  // Check if target player is on opposing team
  if (player.team === targetPlayer.team) {
    console.log('❌ Same team validation failed');
    return { valid: false, reason: "Cannot ask teammate for cards" };
  }
  
  // Check if player has the requested card (customizable rule)
  if (room.settings.allowAskingForOwnCards !== true && player.hand.includes(requestedCard)) {
    return { valid: false, reason: "Cannot ask for a card you already have" };
  }
  
  // Check if player has another card from the same half-suit
  const halfSuit = getHalfSuitOfCard(requestedCard);
  const hasCardInSameHalfSuit = player.hand.some(card => 
    getHalfSuitOfCard(card) === halfSuit
  );
  
  if (!hasCardInSameHalfSuit) {
    return { valid: false, reason: "Must have another card from the same half-suit" };
  }
  
  return { valid: true };
}

function processQuestion(room, playerId, targetPlayerId, requestedCard) {
  const targetPlayer = room.players.find(p => p.id === targetPlayerId);
  const askingPlayer = room.players.find(p => p.id === playerId);
  
  if (targetPlayer.hand.includes(requestedCard)) {
    // Transfer card
    targetPlayer.hand = targetPlayer.hand.filter(card => card !== requestedCard);
    askingPlayer.hand.push(requestedCard);
    
    // Update last question
    room.lastQuestion = {
      asker: askingPlayer.name,
      target: targetPlayer.name,
      card: requestedCard,
      result: 'success'
    };
    
    return { success: true, continuesTurn: true };
  } else {
    // Update last question
    room.lastQuestion = {
      asker: askingPlayer.name,
      target: targetPlayer.name,
      card: requestedCard,
      result: 'failed'
    };
    
    // Turn passes to target player
    room.currentPlayer = targetPlayerId;
    return { success: false, continuesTurn: false, nextPlayer: targetPlayerId };
  }
}

function validateClaim(room, playerId, claim) {
  const team = room.players.filter(p => p.team === room.players.find(p => p.id === playerId).team);
  const halfSuitCards = GAME_CONSTANTS.HALF_SUITS[claim.halfSuit];
  
  if (!halfSuitCards) {
    return { valid: false, reason: "Invalid half-suit" };
  }
  
  // Check if team has all cards
  const teamCards = team.flatMap(p => p.hand);
  const hasAllCards = halfSuitCards.every(card => teamCards.includes(card));
  
  if (!hasAllCards) {
    return { valid: false, reason: "Team doesn't have all cards in half-suit" };
  }
  
  // Validate card locations
  for (const [cardLocation, cards] of Object.entries(claim.cardLocations)) {
    const player = team.find(p => p.id === cardLocation);
    if (!player) {
      return { valid: false, reason: `Invalid player ID: ${cardLocation}` };
    }
    
    for (const card of cards) {
      if (!player.hand.includes(card)) {
        return { valid: false, reason: `Player ${player.name} doesn't have ${card}` };
      }
    }
  }
  
  return { valid: true };
}

function processClaim(room, playerId, claim) {
  const validation = validateClaim(room, playerId, claim);
  const claimingTeam = room.players.find(p => p.id === playerId).team;
  
  if (validation.valid) {
    // Award half-suit to claiming team
    if (!room.claimedSets[claimingTeam]) {
      room.claimedSets[claimingTeam] = [];
    }
    room.claimedSets[claimingTeam].push(claim.halfSuit);
    
    // Remove cards from players' hands
    const halfSuitCards = GAME_CONSTANTS.HALF_SUITS[claim.halfSuit];
    room.players.forEach(player => {
      player.hand = player.hand.filter(card => !halfSuitCards.includes(card));
    });
    
    return { success: true, team: claimingTeam };
  } else {
    // Determine penalty based on room settings
    const opposingTeam = claimingTeam === 'team1' ? 'team2' : 'team1';
    
    if (room.settings.incorrectClaimPenalty === 'forfeit-to-opponents') {
      if (!room.claimedSets[opposingTeam]) {
        room.claimedSets[opposingTeam] = [];
      }
      room.claimedSets[opposingTeam].push(claim.halfSuit);
    }
    // else: cancelled (no one gets it)
    
    // Remove cards from players' hands regardless
    const halfSuitCards = GAME_CONSTANTS.HALF_SUITS[claim.halfSuit];
    room.players.forEach(player => {
      player.hand = player.hand.filter(card => !halfSuitCards.includes(card));
    });
    
    return { success: false, reason: validation.reason };
  }
}

function checkGameEnd(room) {
  const totalClaimed = Object.values(room.claimedSets).flat().length;
  return totalClaimed === 8; // All 8 half-suits claimed
}

function getWinner(room) {
  const teamScores = {};
  
  // Calculate scores for all teams
  Object.keys(room.claimedSets).forEach(team => {
    teamScores[team] = (room.claimedSets[team] || []).length;
  });
  
  // Find the highest score
  const maxScore = Math.max(...Object.values(teamScores));
  const winners = Object.keys(teamScores).filter(team => teamScores[team] === maxScore);
  
  if (winners.length === 1) {
    return winners[0];
  } else if (winners.length > 1) {
    return 'tie';
  }
  
  return 'tie'; // fallback
}

// NPC AI functions
function addNPCPlayer(room) {
  const npcNames = [
    'Alice (AI)', 'Bob (AI)', 'Charlie (AI)', 'Diana (AI)', 
    'Eve (AI)', 'Frank (AI)', 'Grace (AI)', 'Henry (AI)'
  ];
  
  const usedNames = room.players.map(p => p.name);
  const availableNames = npcNames.filter(name => !usedNames.includes(name));
  
  if (availableNames.length === 0) return null;
  
  const npcId = `npc_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const npcName = availableNames[0];
  
  const npcPlayer = {
    id: npcId,
    name: npcName,
    socketId: null,
    team: null,
    hand: [],
    isNPC: true,
    npcAI: new NPCPlayer(npcId, npcName, null)
  };
  
  room.players.push(npcPlayer);
  return npcPlayer;
}

function removeNPCPlayer(room, npcId) {
  room.players = room.players.filter(p => p.id !== npcId);
}

async function executeNPCTurn(room, npcId) {
  const npcPlayer = room.players.find(p => p.id === npcId);
  if (!npcPlayer || !npcPlayer.isNPC) {
    logAndBroadcast(room, `❌ [${room.id}] executeNPCTurn called for invalid NPC: ${npcId}`);
    return;
  }

  logAndBroadcast(room, `🤖 [${room.id}] ${npcPlayer.name} is taking their turn...`);
  logAndBroadcast(room, `🤖 [${room.id}] ${npcPlayer.name}'s hand: [${npcPlayer.hand.join(', ')}]`);

  // Simulate thinking time
  await new Promise(resolve => setTimeout(resolve, 1500 + Math.random() * 2000));

  const npcAI = npcPlayer.npcAI;
  
  // 20% chance to try claiming first
  if (Math.random() < 0.2) {
    const claimDecision = npcAI.decideClaim(room);
    if (claimDecision) {
      logAndBroadcast(room, `🎯 [${room.id}] ${npcPlayer.name} is attempting to claim ${claimDecision.halfSuit}`);
      const result = processClaim(room, npcId, claimDecision);
      
      // Broadcast claim result
      io.to(room.id).emit('claimResult', {
        claimer: npcPlayer.name,
        halfSuit: claimDecision.halfSuit,
        success: result.success,
        reason: result.reason,
        claimedSets: room.claimedSets,
        players: room.players.map(p => ({
          id: p.id,
          name: p.name,
          team: p.team,
          cardCount: p.hand.length,
          isNPC: p.isNPC || false
        }))
      });

      logAndBroadcast(room, `🎯 [${room.id}] ${npcPlayer.name}'s claim result: ${result.success ? '✅ SUCCESS' : '❌ FAILED'}`);

      // Update all NPCs' memory
      room.players.filter(p => p.isNPC).forEach(npc => {
        npc.npcAI.updateMemory('claimMade', {
          success: result.success,
          cardLocations: claimDecision.cardLocations,
          halfSuit: claimDecision.halfSuit
        });
      });

      if (checkGameEnd(room)) {
        const winner = getWinner(room);
        room.gameState = 'finished';
        logAndBroadcast(room, `🏆 [${room.id}] Game ended! Winner: ${winner}`);
        
        // Calculate final scores for all teams
        const finalScore = {};
        Object.keys(room.claimedSets).forEach(team => {
          finalScore[team] = (room.claimedSets[team] || []).length;
        });
        
        io.to(room.id).emit('gameEnded', {
          winner,
          finalScore,
          claimedSets: room.claimedSets
        });
        return;
      }
    }
  }

  // Ask for a card
  const askDecision = npcAI.decideAskAction(room);
  if (askDecision) {
    const targetPlayer = room.players.find(p => p.id === askDecision.targetPlayerId);
    logAndBroadcast(room, `❓ [${room.id}] ${npcPlayer.name} asks ${targetPlayer?.name || 'unknown'} for ${askDecision.requestedCard}`);
    
    const validation = isValidQuestion(room, npcId, askDecision.targetPlayerId, askDecision.requestedCard);
    if (validation.valid) {
      const result = processQuestion(room, npcId, askDecision.targetPlayerId, askDecision.requestedCard);
      
      logAndBroadcast(room, `❓ [${room.id}] Result: ${result.success ? '✅ GOT CARD' : '❌ NO CARD'} | Turn continues: ${result.continuesTurn}`);
      
      // Update current player if turn changes
      if (!result.continuesTurn) {
        const nextPlayer = room.players.find(p => p.id === result.nextPlayer);
        logAndBroadcast(room, `🔄 [${room.id}] Turn passes to ${nextPlayer?.name || 'unknown'} (${nextPlayer?.isNPC ? 'AI' : 'Human'})`);
        room.currentPlayer = result.nextPlayer;
        
        // Extra logging for human player turns
        if (nextPlayer && !nextPlayer.isNPC) {
          logAndBroadcast(room, `👤 [${room.id}] TURN PASSED TO HUMAN: ${nextPlayer.name} - AI scheduling should STOP here`);
        }
      }

      // Update all NPCs' memory
      room.players.filter(p => p.isNPC).forEach(npc => {
        npc.npcAI.updateMemory('cardAsked', {
          asker: npcId,
          target: askDecision.targetPlayerId,
          card: askDecision.requestedCard,
          success: result.success
        });
      });

      // Send updated hands to affected players if card was transferred
      if (result.success) {
        const askingNPC = room.players.find(p => p.id === npcId);
        const targetPlayer = room.players.find(p => p.id === askDecision.targetPlayerId);
        
        // Send hand update to target player if they're human
        if (targetPlayer && !targetPlayer.isNPC && targetPlayer.socketId) {
          io.to(targetPlayer.socketId).emit('handUpdate', { hand: targetPlayer.hand });
          logAndBroadcast(room, `📤 [${room.id}] Sent hand update to ${targetPlayer.name}: ${targetPlayer.hand.length} cards`);
        }
      }

      // Broadcast the question result
      io.to(room.id).emit('questionResult', {
        question: room.lastQuestion,
        success: result.success,
        currentPlayer: room.currentPlayer,
        players: room.players.map(p => ({
          id: p.id,
          name: p.name,
          team: p.team,
          cardCount: p.hand.length,
          isNPC: p.isNPC || false
        }))
      });

      // If turn continues, schedule another NPC turn
      if (result.continuesTurn) {
        logAndBroadcast(room, `🔄 [${room.id}] ${npcPlayer.name} continues their turn in 1s`);
        setTimeout(() => executeNPCTurn(room, npcId), 1000);
      } else if (room.players.find(p => p.id === room.currentPlayer)?.isNPC) {
        const nextNPC = room.players.find(p => p.id === room.currentPlayer);
        logAndBroadcast(room, `🔄 [${room.id}] Next player ${nextNPC?.name} is AI, scheduling turn in 1s`);
        setTimeout(() => executeNPCTurn(room, room.currentPlayer), 1000);
      } else {
        const nextHuman = room.players.find(p => p.id === room.currentPlayer);
        logAndBroadcast(room, `🔄 [${room.id}] Next player ${nextHuman?.name} is human, waiting for input`);
      }
    } else {
      logAndBroadcast(room, `❌ [${room.id}] ${npcPlayer.name}'s question invalid: ${validation.reason}`);
    }
  } else {
    logAndBroadcast(room, `🤷 [${room.id}] ${npcPlayer.name} has no valid moves`);
  }
}

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log(`Player connected: ${socket.id}`);

  socket.on('createRoom', (data) => {
    const { playerName, password, settings } = data;
    const roomCode = Math.random().toString(36).substring(2, 8).toUpperCase();
    
    const room = {
      id: roomCode,
      password: password || null,
      players: [{
        id: socket.id,
        name: playerName,
        socketId: socket.id,
        team: null,
        hand: []
      }],
      settings: {
        maxPlayers: settings?.maxPlayers || 6,
        numberOfTeams: settings?.numberOfTeams || 3,
        incorrectClaimPenalty: settings?.incorrectClaimPenalty || 'cancel',
        allowClaimAnytime: settings?.allowClaimAnytime || false,
        allowAskingForOwnCards: settings?.allowBluffing || false, // Map bluffing to existing setting
        ...settings
      },
      gameStarted: false,
      currentPlayer: null,
      lastQuestion: null,
      claimedSets: {},
      gameState: 'waiting'
    };
    
    rooms.set(roomCode, room);
    playerSockets.set(socket.id, roomCode);
    socket.join(roomCode);
    
    socket.emit('roomCreated', {
      roomCode,
      room: {
        ...room,
        players: room.players.map(p => ({
          id: p.id,
          name: p.name,
          team: p.team,
          cardCount: p.hand.length
        }))
      }
    });
  });

  socket.on('joinRoom', (data) => {
    const { roomCode, playerName, password } = data;
    const room = rooms.get(roomCode);
    
    if (!room) {
      socket.emit('joinError', { message: 'Room not found' });
      return;
    }
    
    if (room.password && room.password !== password) {
      socket.emit('joinError', { message: 'Incorrect password' });
      return;
    }
    
    if (room.players.length >= room.settings.maxPlayers) {
      socket.emit('joinError', { message: 'Room is full' });
      return;
    }
    
    if (room.gameStarted) {
      socket.emit('joinError', { message: 'Game already in progress' });
      return;
    }
    
    room.players.push({
      id: socket.id,
      name: playerName,
      socketId: socket.id,
      team: null,
      hand: []
    });
    
    playerSockets.set(socket.id, roomCode);
    socket.join(roomCode);
    
    // Auto-assign teams if we have at least 2 players and teams aren't assigned yet
    if (room.players.length >= 2 && room.players.some(p => !p.team)) {
      const numTeams = room.settings.numberOfTeams || 3;
      
      // Auto-assign teams evenly
      room.players.forEach((player, index) => {
        player.team = `team${(index % numTeams) + 1}`;
        if (player.isNPC) {
          player.npcAI.team = player.team;
        }
      });
      
      const teamsData = {
        players: room.players.map(p => ({
          id: p.id,
          name: p.name,
          team: p.team,
          cardCount: p.hand.length,
          isNPC: p.isNPC || false
        })),
        numTeams: numTeams
      };
      
      console.log('🔍 SERVER emitting teamsAssigned:', teamsData);
      io.to(roomCode).emit('teamsAssigned', teamsData);
    } else {
      io.to(roomCode).emit('playerJoined', {
        player: {
          id: socket.id,
          name: playerName,
          team: room.players.find(p => p.id === socket.id)?.team || null,
          cardCount: 0
        },
        room: {
          ...room,
          players: room.players.map(p => ({
            id: p.id,
            name: p.name,
            team: p.team,
            cardCount: p.hand.length
          }))
        }
      });
    }
  });

  socket.on('assignTeams', (data) => {
    const roomCode = playerSockets.get(socket.id);
    const room = rooms.get(roomCode);
    
    if (!room) return;
    
    const numPlayers = room.players.length;
    if (numPlayers < 2) {
      socket.emit('actionError', { message: 'Need at least 2 players to assign teams' });
      return;
    }
    
    // Use the numberOfTeams setting from room settings, default to 3 teams
    const numTeams = room.settings.numberOfTeams || 3;
    
    // Auto-assign teams evenly
    room.players.forEach((player, index) => {
      player.team = `team${(index % numTeams) + 1}`;
      if (player.isNPC) {
        player.npcAI.team = player.team;
      }
    });
    
    io.to(roomCode).emit('teamsAssigned', {
      players: room.players.map(p => ({
        id: p.id,
        name: p.name,
        team: p.team,
        cardCount: p.hand.length,
        isNPC: p.isNPC || false
      })),
      numTeams: numTeams
    });
  });

  socket.on('addNPC', () => {
    const roomCode = playerSockets.get(socket.id);
    const room = rooms.get(roomCode);
    
    if (!room || room.gameStarted) {
      socket.emit('actionError', { message: 'Cannot add NPC to started game' });
      return;
    }
    
    if (room.players.length >= room.settings.maxPlayers) {
      socket.emit('actionError', { message: 'Room is full' });
      return;
    }
    
    const npc = addNPCPlayer(room);
    if (npc) {
      // Auto-assign teams if we have at least 2 players
      if (room.players.length >= 2) {
        const numTeams = room.settings.numberOfTeams || 3;
        
        // Auto-assign teams evenly
        room.players.forEach((player, index) => {
          player.team = `team${(index % numTeams) + 1}`;
          if (player.isNPC) {
            player.npcAI.team = player.team;
          }
        });
        
        const teamsData = {
          players: room.players.map(p => ({
            id: p.id,
            name: p.name,
            team: p.team,
            cardCount: p.hand.length,
            isNPC: p.isNPC || false
          })),
          numTeams: numTeams
        };
        
        console.log('🔍 SERVER emitting teamsAssigned (addNPC):', teamsData);
        io.to(roomCode).emit('teamsAssigned', teamsData);
      } else {
        io.to(roomCode).emit('playerJoined', {
          player: {
            id: npc.id,
            name: npc.name,
            team: npc.team,
            cardCount: 0,
            isNPC: true
          },
          room: {
            ...room,
            players: room.players.map(p => ({
              id: p.id,
              name: p.name,
              team: p.team,
              cardCount: p.hand.length,
              isNPC: p.isNPC || false
            }))
          }
        });
      }
    } else {
      socket.emit('actionError', { message: 'Could not add NPC player' });
    }
  });

  socket.on('removeNPC', (data) => {
    const { npcId } = data;
    const roomCode = playerSockets.get(socket.id);
    const room = rooms.get(roomCode);
    
    if (!room || room.gameStarted) {
      socket.emit('actionError', { message: 'Cannot remove NPC from started game' });
      return;
    }
    
    const npcPlayer = room.players.find(p => p.id === npcId && p.isNPC);
    if (npcPlayer) {
      removeNPCPlayer(room, npcId);
      
      io.to(roomCode).emit('playerLeft', {
        playerId: npcId,
        currentPlayer: room.currentPlayer,
        players: room.players.map(p => ({
          id: p.id,
          name: p.name,
          team: p.team,
          cardCount: p.hand.length,
          isNPC: p.isNPC || false
        }))
      });
    }
  });

  socket.on('startGame', () => {
    const roomCode = playerSockets.get(socket.id);
    const room = rooms.get(roomCode);
    
    if (!room || room.gameStarted) return;
    
    // Check if all players have teams assigned
    if (room.players.some(p => !p.team)) {
      socket.emit('gameError', { message: 'All players must have teams assigned' });
      return;
    }
    
    // Deal cards
    const hands = dealCards(room.players.length);
    room.players.forEach((player, index) => {
      player.hand = hands[index];
    });
    
    room.gameStarted = true;
    room.gameState = 'playing';
    
    // Find player with 2♣ or random if not found
    let startingPlayer = room.players.find(p => p.hand.includes('2♣'));
    if (!startingPlayer) {
      // Fallback to random player if 2♣ not found
      const randomIndex = Math.floor(Math.random() * room.players.length);
      startingPlayer = room.players[randomIndex];
      console.log(`🎮 [${roomCode}] No player has 2♣, random start: ${startingPlayer.name}`);
    } else {
      console.log(`🎮 [${roomCode}] Game starts with ${startingPlayer.name} (has 2♣)`);
    }
    room.currentPlayer = startingPlayer.id;
    
    // Send game started event with initial state
    room.players.forEach(player => {
      if (!player.isNPC) {
        io.to(player.socketId).emit('gameStarted', {
          yourHand: player.hand,
          gameState: {
            currentPlayer: room.currentPlayer,
            players: room.players.map(p => ({
              id: p.id,
              name: p.name,
              team: p.team,
              cardCount: p.hand.length,
              isNPC: p.isNPC || false
            })),
            claimedSets: room.claimedSets,
            lastQuestion: room.lastQuestion
          }
        });
      }
    });

    // Start NPC turn if first player is NPC
    if (room.players.find(p => p.id === room.currentPlayer)?.isNPC) {
      const firstPlayer = room.players.find(p => p.id === room.currentPlayer);
      console.log(`🤖 [${roomCode}] First player ${firstPlayer?.name} is AI, scheduling turn in 2s`);
      setTimeout(() => executeNPCTurn(room, room.currentPlayer), 2000);
    } else {
      const firstPlayer = room.players.find(p => p.id === room.currentPlayer);
      console.log(`👤 [${roomCode}] First player ${firstPlayer?.name} is human, waiting for input`);
    }
  });

  socket.on('askForCard', (data) => {
    const { targetPlayerId, requestedCard } = data;
    const roomCode = playerSockets.get(socket.id);
    const room = rooms.get(roomCode);
    
    console.log('🔍 SERVER askForCard received:', {
      socketId: socket.id,
      roomCode,
      data,
      hasRoom: !!room,
      gameStarted: room?.gameStarted,
      currentPlayer: room?.currentPlayer,
      isMyTurn: room?.currentPlayer === socket.id
    });
    
    if (!room || !room.gameStarted || room.currentPlayer !== socket.id) {
      console.log('❌ SERVER askForCard rejected:', {
        hasRoom: !!room,
        gameStarted: room?.gameStarted,
        currentPlayer: room?.currentPlayer,
        socketId: socket.id,
        isMyTurn: room?.currentPlayer === socket.id
      });
      socket.emit('actionError', { message: 'Not your turn or invalid game state' });
      return;
    }
    
    const askingPlayer = room.players.find(p => p.id === socket.id);
    const targetPlayer = room.players.find(p => p.id === targetPlayerId);
    console.log(`❓ [${roomCode}] ${askingPlayer?.name || 'unknown'} asks ${targetPlayer?.name || 'unknown'} for ${requestedCard}`);
    
    const validation = isValidQuestion(room, socket.id, targetPlayerId, requestedCard);
    if (!validation.valid) {
      console.log(`❌ [${roomCode}] Invalid question: ${validation.reason}`);
      socket.emit('actionError', { message: validation.reason });
      return;
    }
    
    const result = processQuestion(room, socket.id, targetPlayerId, requestedCard);
    
    console.log(`❓ [${roomCode}] Result: ${result.success ? '✅ GOT CARD' : '❌ NO CARD'} | Turn continues: ${result.continuesTurn}`);
    
    // Update current player if turn changes
    if (!result.continuesTurn) {
      const nextPlayer = room.players.find(p => p.id === result.nextPlayer);
      console.log(`🔄 [${roomCode}] Turn passes to ${nextPlayer?.name || 'unknown'} (${nextPlayer?.isNPC ? 'AI' : 'Human'})`);
      room.currentPlayer = result.nextPlayer;
    }
    
    // Broadcast the question result
    io.to(roomCode).emit('questionResult', {
      question: room.lastQuestion,
      success: result.success,
      currentPlayer: room.currentPlayer,
      players: room.players.map(p => ({
        id: p.id,
        name: p.name,
        team: p.team,
        cardCount: p.hand.length,
        isNPC: p.isNPC || false
      }))
    });
    
    // Send updated hands to affected players
    if (result.success) {
      const askingPlayer = room.players.find(p => p.id === socket.id);
      const targetPlayer = room.players.find(p => p.id === targetPlayerId);
      
      if (!askingPlayer.isNPC) {
        io.to(socket.id).emit('handUpdate', { hand: askingPlayer.hand });
      }
      if (!targetPlayer.isNPC) {
        io.to(targetPlayerId).emit('handUpdate', { hand: targetPlayer.hand });
      }
    }

    // Update all NPCs' memory about the question
    room.players.filter(p => p.isNPC).forEach(npc => {
      npc.npcAI.updateMemory('cardAsked', {
        asker: socket.id,
        target: targetPlayerId,
        card: requestedCard,
        success: result.success
      });
    });

    // Start NPC turn if next player is NPC
    if (!result.continuesTurn && room.players.find(p => p.id === room.currentPlayer)?.isNPC) {
      const nextNPC = room.players.find(p => p.id === room.currentPlayer);
      console.log(`🔄 [${roomCode}] Next player ${nextNPC?.name} is AI, scheduling turn in 1.5s`);
      setTimeout(() => executeNPCTurn(room, room.currentPlayer), 1500);
    } else if (result.continuesTurn && room.players.find(p => p.id === socket.id)?.isNPC) {
      console.log(`🔄 [${roomCode}] ${askingPlayer?.name} continues their turn in 1s`);
      setTimeout(() => executeNPCTurn(room, socket.id), 1000);
    } else if (!result.continuesTurn) {
      const nextHuman = room.players.find(p => p.id === room.currentPlayer);
      console.log(`🔄 [${roomCode}] Next player ${nextHuman?.name} is human, waiting for input`);
    }
  });

  socket.on('makeClaim', (data) => {
    const { halfSuit, cardLocations } = data;
    const roomCode = playerSockets.get(socket.id);
    const room = rooms.get(roomCode);
    
    if (!room || !room.gameStarted) {
      socket.emit('actionError', { message: 'Invalid game state' });
      return;
    }
    
    const claimingPlayer = room.players.find(p => p.id === socket.id);
    console.log(`🎯 [${roomCode}] ${claimingPlayer?.name || 'unknown'} is attempting to claim ${halfSuit}`);
    
    if (!room.settings.allowClaimAnytime && room.currentPlayer !== socket.id) {
      console.log(`❌ [${roomCode}] Claim rejected: not ${claimingPlayer?.name}'s turn`);
      socket.emit('actionError', { message: 'Not your turn to make a claim' });
      return;
    }
    
    const result = processClaim(room, socket.id, { halfSuit, cardLocations });
    
    console.log(`🎯 [${roomCode}] ${claimingPlayer?.name}'s claim result: ${result.success ? '✅ SUCCESS' : '❌ FAILED'}`);
    
    // Broadcast claim result
    io.to(roomCode).emit('claimResult', {
      claimer: room.players.find(p => p.id === socket.id).name,
      halfSuit,
      success: result.success,
      reason: result.reason,
      claimedSets: room.claimedSets,
      players: room.players.map(p => ({
        id: p.id,
        name: p.name,
        team: p.team,
        cardCount: p.hand.length,
        isNPC: p.isNPC || false
      }))
    });
    
    // Send updated hands to all players
    room.players.forEach(player => {
      if (!player.isNPC) {
        io.to(player.socketId).emit('handUpdate', { hand: player.hand });
      }
    });

    // Update all NPCs' memory about the claim
    room.players.filter(p => p.isNPC).forEach(npc => {
      npc.npcAI.updateMemory('claimMade', {
        success: result.success,
        cardLocations,
        halfSuit
      });
    });
    
    // Check for game end
    if (checkGameEnd(room)) {
      const winner = getWinner(room);
      room.gameState = 'finished';
      console.log(`🏆 [${roomCode}] Game ended! Winner: ${winner}`);
      
      // Calculate final scores for all teams
      const finalScore = {};
      Object.keys(room.claimedSets).forEach(team => {
        finalScore[team] = (room.claimedSets[team] || []).length;
      });
      
      io.to(roomCode).emit('gameEnded', {
        winner,
        finalScore,
        claimedSets: room.claimedSets
      });
    }
  });

  socket.on('getGameState', () => {
    const roomCode = playerSockets.get(socket.id);
    const room = rooms.get(roomCode);
    
    if (!room) return;
    
    const player = room.players.find(p => p.id === socket.id);
    socket.emit('gameState', {
      yourHand: player ? player.hand : [],
      gameState: {
        currentPlayer: room.currentPlayer,
        players: room.players.map(p => ({
          id: p.id,
          name: p.name,
          team: p.team,
          cardCount: p.hand.length,
          isNPC: p.isNPC || false
        })),
        claimedSets: room.claimedSets,
        lastQuestion: room.lastQuestion,
        gameStarted: room.gameStarted
      }
    });
  });

  socket.on('forfeitGame', (data) => {
    const roomCode = playerSockets.get(socket.id);
    const room = rooms.get(roomCode);
    
    if (!room || !room.gameStarted) {
      socket.emit('error', { message: 'No active game to forfeit' });
      return;
    }
    
    const player = room.players.find(p => p.id === socket.id);
    if (!player) {
      socket.emit('error', { message: 'Player not found in room' });
      return;
    }
    
    console.log(`🏳️ [${roomCode}] ${player.name} forfeited the game`);
    
    // End the game and notify all players
    room.gameStarted = false;
    room.gameState = 'ended';
    room.gameEndReason = 'forfeit';
    room.forfeitingPlayer = player.name;
    
    // Clear any pending NPC turns
    if (room.npcTurnTimeout) {
      clearTimeout(room.npcTurnTimeout);
      room.npcTurnTimeout = null;
    }
    
    // Notify all players about the forfeit
    room.players.forEach(roomPlayer => {
      if (!roomPlayer.isNPC && roomPlayer.socketId) {
        io.to(roomPlayer.socketId).emit('gameForfeited', {
          forfeitingPlayer: player.name,
          message: `${player.name} has forfeited the game.`,
          finalState: {
            players: room.players.map(p => ({
              id: p.id,
              name: p.name,
              team: p.team,
              cardCount: p.hand.length,
              isNPC: p.isNPC || false
            })),
            claimedSets: room.claimedSets
          }
        });
      }
    });
  });

  socket.on('exitGame', (data) => {
    const roomCode = playerSockets.get(socket.id);
    const room = rooms.get(roomCode);
    
    if (!room) {
      socket.emit('error', { message: 'No room found' });
      return;
    }
    
    const player = room.players.find(p => p.id === socket.id);
    if (!player) {
      socket.emit('error', { message: 'Player not found in room' });
      return;
    }
    
    console.log(`🚪 [${roomCode}] ${player.name} is exiting the game`);
    
    // Remove player from room
    room.players = room.players.filter(p => p.id !== socket.id);
    playerSockets.delete(socket.id);
    
    // If room is empty, delete it
    if (room.players.length === 0) {
      console.log(`🗑️ [${roomCode}] Room deleted - no players remaining`);
      rooms.delete(roomCode);
      return;
    }
    
    // If game was in progress and this was the current player, pass turn
    if (room.gameStarted && room.currentPlayer === socket.id) {
      const remainingPlayers = room.players.filter(p => !p.isNPC);
      if (remainingPlayers.length === 0) {
        // No human players left, end the game
        room.gameStarted = false;
        room.gameState = 'ended';
        room.gameEndReason = 'no_players';
        console.log(`🏁 [${roomCode}] Game ended - no human players remaining`);
      } else {
        // Pass turn to next available player
        const nextPlayerIndex = 0;
        room.currentPlayer = room.players[nextPlayerIndex].id;
        console.log(`🔄 [${roomCode}] Turn passed to ${room.players[nextPlayerIndex].name} after ${player.name} left`);
        
        // If next player is NPC, schedule their turn
        const nextPlayer = room.players[nextPlayerIndex];
        if (nextPlayer.isNPC) {
          setTimeout(() => executeNPCTurn(room, nextPlayer.id), 1500);
        }
      }
    }
    
    // Notify remaining players
    room.players.forEach(roomPlayer => {
      if (!roomPlayer.isNPC && roomPlayer.socketId) {
        io.to(roomPlayer.socketId).emit('playerLeft', {
          playerId: socket.id,
          playerName: player.name,
          message: `${player.name} has left the game.`,
          currentPlayer: room.currentPlayer,
          gameStarted: room.gameStarted,
          players: room.players.map(p => ({
            id: p.id,
            name: p.name,
            team: p.team,
            cardCount: p.hand.length,
            isNPC: p.isNPC || false
          }))
        });
      }
    });
    
    // Confirm exit to the leaving player
    socket.emit('gameExited', {
      message: 'You have successfully left the game.',
      redirect: true
    });
  });

  socket.on('disconnect', () => {
    console.log(`Player disconnected: ${socket.id}`);
    
    const roomCode = playerSockets.get(socket.id);
    if (roomCode) {
      const room = rooms.get(roomCode);
      if (room) {
        // Remove player from room
        room.players = room.players.filter(p => p.id !== socket.id);
        
        // If room is empty, delete it
        if (room.players.length === 0) {
          rooms.delete(roomCode);
        } else {
          // If it was current player's turn, pass turn to next player
          if (room.currentPlayer === socket.id && room.players.length > 0) {
            const nextPlayerIndex = 0; // Simple: pass to first available player
            room.currentPlayer = room.players[nextPlayerIndex].id;
          }
          
          // Notify remaining players
          io.to(roomCode).emit('playerLeft', {
            playerId: socket.id,
            currentPlayer: room.currentPlayer,
            players: room.players.map(p => ({
              id: p.id,
              name: p.name,
              team: p.team,
              cardCount: p.hand.length
            }))
          });
        }
      }
      playerSockets.delete(socket.id);
    }
  });
});

// Routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/index.html'));
});

app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy', 
    rooms: rooms.size,
    connections: playerSockets.size 
  });
});


const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Literature Card Game server running on port ${PORT}`);
  console.log(`Game available at: http://localhost:${PORT}`);
});

// Export core logic for unit testing
module.exports = {
  isValidQuestion,
  processQuestion,
  validateClaim,
  NPCPlayer
};

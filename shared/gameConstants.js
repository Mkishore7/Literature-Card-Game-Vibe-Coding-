// Shared game constants and utilities for Literature Card Game
// This file can be used by both client and server to avoid duplication

const GAME_CONSTANTS = {
  SUITS: ['hearts', 'diamonds', 'clubs', 'spades'],
  RANKS: ['2', '3', '4', '5', '6', '7', '9', '10', 'J', 'Q', 'K', 'A'],
  
  HALF_SUITS: {
    'low-hearts': ['2♥', '3♥', '4♥', '5♥', '6♥', '7♥'],
    'high-hearts': ['9♥', '10♥', 'J♥', 'Q♥', 'K♥', 'A♥'],
    'low-diamonds': ['2♦', '3♦', '4♦', '5♦', '6♦', '7♦'],
    'high-diamonds': ['9♦', '10♦', 'J♦', 'Q♦', 'K♦', 'A♦'],
    'low-clubs': ['2♣', '3♣', '4♣', '5♣', '6♣', '7♣'],
    'high-clubs': ['9♣', '10♣', 'J♣', 'Q♣', 'K♣', 'A♣'],
    'low-spades': ['2♠', '3♠', '4♠', '5♠', '6♠', '7♠'],
    'high-spades': ['9♠', '10♠', 'J♠', 'Q♠', 'K♠', 'A♠']
  },

  HALF_SUIT_DISPLAY_NAMES: {
    'low-hearts': 'Low ♥',
    'high-hearts': 'High ♥',
    'low-diamonds': 'Low ♦',
    'high-diamonds': 'High ♦',
    'low-clubs': 'Low ♣',
    'high-clubs': 'High ♣',
    'low-spades': 'Low ♠',
    'high-spades': 'High ♠'
  },

  HALF_SUITS_ARRAY: [
    { name: 'low-hearts', cards: ['2♥', '3♥', '4♥', '5♥', '6♥', '7♥'] },
    { name: 'high-hearts', cards: ['9♥', '10♥', 'J♥', 'Q♥', 'K♥', 'A♥'] },
    { name: 'low-diamonds', cards: ['2♦', '3♦', '4♦', '5♦', '6♦', '7♦'] },
    { name: 'high-diamonds', cards: ['9♦', '10♦', 'J♦', 'Q♦', 'K♦', 'A♦'] },
    { name: 'low-clubs', cards: ['2♣', '3♣', '4♣', '5♣', '6♣', '7♣'] },
    { name: 'high-clubs', cards: ['9♣', '10♣', 'J♣', 'Q♣', 'K♣', 'A♣'] },
    { name: 'low-spades', cards: ['2♠', '3♠', '4♠', '5♠', '6♠', '7♠'] },
    { name: 'high-spades', cards: ['9♠', '10♠', 'J♠', 'Q♠', 'K♠', 'A♠'] }
  ],

  HALF_SUIT_NAMES: {
    'low-hearts': 'Low ♥',
    'high-hearts': 'High ♥',
    'low-diamonds': 'Low ♦',
    'high-diamonds': 'High ♦',
    'low-clubs': 'Low ♣',
    'high-clubs': 'High ♣',
    'low-spades': 'Low ♠',
    'high-spades': 'High ♠'
  },

  SORT_ORDERS: {
    suits: { '♥': 0, '♦': 1, '♣': 2, '♠': 3 },
    ranks: { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '9': 9, '10': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14 }
  },

  NPC_NAMES: [
    'Alice (AI)', 'Bob (AI)', 'Charlie (AI)', 'Diana (AI)', 
    'Eve (AI)', 'Frank (AI)', 'Grace (AI)', 'Henry (AI)'
  ],

  // The complete deck - will be populated below
  DECK: []
};

// Build the deck from all half-suits
Object.values(GAME_CONSTANTS.HALF_SUITS).forEach(halfSuitCards => {
  GAME_CONSTANTS.DECK.push(...halfSuitCards);
});

// Shared utility functions
const GAME_UTILS = {
  getHalfSuitCards(halfSuit) {
    return GAME_CONSTANTS.HALF_SUITS[halfSuit] || [];
  },

  getHalfSuitOfCard(card) {
    for (const [halfSuitName, cards] of Object.entries(GAME_CONSTANTS.HALF_SUITS)) {
      if (cards.includes(card)) {
        return halfSuitName;
      }
    }
    return null;
  },

  formatHalfSuitName(halfSuit) {
    return GAME_CONSTANTS.HALF_SUIT_NAMES[halfSuit] || halfSuit;
  },

  getCardSuit(card) {
    const suit = card.slice(-1);
    switch (suit) {
      case '♥': return 'hearts';
      case '♦': return 'diamonds';
      case '♣': return 'clubs';
      case '♠': return 'spades';
      default: return '';
    }
  },

  sortCards(cards) {
    return cards.sort((a, b) => {
      const aSuit = a.slice(-1);
      const bSuit = b.slice(-1);
      const aRank = a.slice(0, -1);
      const bRank = b.slice(0, -1);

      if (GAME_CONSTANTS.SORT_ORDERS.suits[aSuit] !== GAME_CONSTANTS.SORT_ORDERS.suits[bSuit]) {
        return GAME_CONSTANTS.SORT_ORDERS.suits[aSuit] - GAME_CONSTANTS.SORT_ORDERS.suits[bSuit];
      }

      return GAME_CONSTANTS.SORT_ORDERS.ranks[aRank] - GAME_CONSTANTS.SORT_ORDERS.ranks[bRank];
    });
  },

  getPossibleRequests(playerHand) {
    const possibleCards = [];

    playerHand.forEach(card => {
      for (const [halfSuitName, cards] of Object.entries(GAME_CONSTANTS.HALF_SUITS)) {
        if (cards.includes(card)) {
          cards.forEach(possibleCard => {
            if (possibleCard !== card && !possibleCards.includes(possibleCard)) {
              possibleCards.push(possibleCard);
            }
          });
        }
      }
    });

    return possibleCards;
  }
};

// Export for Node.js (server)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { GAME_CONSTANTS, GAME_UTILS };
}

// Make available globally for browser (client)
if (typeof window !== 'undefined') {
  window.GAME_CONSTANTS = GAME_CONSTANTS;
  window.GAME_UTILS = GAME_UTILS;
}

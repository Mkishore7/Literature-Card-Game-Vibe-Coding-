class LiteratureGame {
  constructor() {
    this.socket = null;
    this.currentRoom = null;
    this.gameState = null;
    this.playerHand = [];
    this.currentPlayer = null;
    this.isMyTurn = false;
    this.testMode = window.location.search.includes('test=true'); // Enable with ?test=true
    this.soundEnabled = localStorage.getItem('soundEnabled') !== 'false'; // Default enabled
    
    this.initializeSocket();
    this.bindEventListeners();
    this.bindKeyboardShortcuts();
    this.showScreen('loading');
  }

  // Simple sound system using Web Audio API
  playSound(frequency, duration = 200, type = 'sine') {
    if (!this.soundEnabled) return;
    
    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);
      
      oscillator.frequency.value = frequency;
      oscillator.type = type;
      
      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + duration / 1000);
      
      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + duration / 1000);
    } catch (error) {
      // Silently handle audio context errors
      console.debug('Audio not available');
    }
  }

  playSuccessSound() {
    // Happy major chord progression
    this.playSound(523.25, 150); // C5
    setTimeout(() => this.playSound(659.25, 150), 100); // E5
    setTimeout(() => this.playSound(783.99, 300), 200); // G5
  }

  playErrorSound() {
    // Descending minor sounds
    this.playSound(440, 200); // A4
    setTimeout(() => this.playSound(369.99, 300), 200); // F#4
  }

  playNotificationSound() {
    // Simple notification chime
    this.playSound(800, 100);
    setTimeout(() => this.playSound(1000, 150), 120);
  }

  playTurnSound() {
    // Gentle turn indicator
    this.playSound(600, 200);
  }

  toggleSound() {
    this.soundEnabled = !this.soundEnabled;
    localStorage.setItem('soundEnabled', this.soundEnabled.toString());
    this.showInfo(`Sound ${this.soundEnabled ? 'enabled' : 'disabled'}`);
  }

  updateSoundButton() {
    const button = document.getElementById('toggleSoundBtn');
    if (button) {
      button.textContent = `${this.soundEnabled ? '🔊' : '🔇'} Sound: ${this.soundEnabled ? 'ON' : 'OFF'}`;
    }
  }

  bindKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      // Only handle shortcuts when game is active and not typing in inputs
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') {
        return;
      }

      const currentScreen = document.querySelector('.screen.active')?.id;
      
      if (currentScreen === 'gameScreen' && this.isMyTurn) {
        switch (e.key.toLowerCase()) {
          case 'a':
            // Focus on Ask tab
            e.preventDefault();
            this.switchTab('ask');
            document.getElementById('targetPlayer').focus();
            break;
          case 'c':
            // Focus on Claim tab
            e.preventDefault();
            this.switchTab('claim');
            document.getElementById('claimHalfSuit').focus();
            break;
          case 'g':
            // Focus on Game controls
            e.preventDefault();
            this.switchTab('controls');
            break;
          case 'enter':
            // Submit current action
            e.preventDefault();
            const activeTab = document.querySelector('.tab-btn.active')?.dataset.tab;
            if (activeTab === 'ask') {
              this.askForCard();
            } else if (activeTab === 'claim') {
              this.initiateClaim();
            }
            break;
          case 's':
            // Toggle sound
            e.preventDefault();
            this.toggleSound();
            this.updateSoundButton();
            break;
        }
      }

      // Global shortcuts
      switch (e.key.toLowerCase()) {
        case 'escape':
          // Close modals
          e.preventDefault();
          document.querySelectorAll('.modal.active').forEach(modal => {
            modal.classList.remove('active');
          });
          break;
      }
    });
  }

  switchTab(tabName) {
    // Remove active class from all tabs and panes
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.tab-pane').forEach(pane => pane.classList.remove('active'));
    
    // Add active class to selected tab and pane
    document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
    document.getElementById(`${tabName}Tab`).classList.add('active');
  }

  initializeSocket() {
    // For development, use localhost. For production, use the deployed server URL
    const serverUrl = window.location.hostname === 'localhost' 
      ? 'http://localhost:3000' 
      : 'YOUR_DEPLOYED_SERVER_URL_HERE'; // Replace with your actual server URL
    
    this.socket = io(serverUrl);
    
    this.socket.on('connect', () => {
      console.log('Connected to game server');
      this.showScreen('mainMenu');
      
      // Auto-test mode for development
      if (this.testMode) {
        this.startTestMode();
      }
    });

    this.socket.on('disconnect', () => {
      console.log('Disconnected from game server');
      this.showError('Connection lost. Please refresh and try again.');
    });

    // Test mode log handler
    if (this.testMode) {
      this.socket.on('testLog', (data) => {
        console.log(data.message);
      });
    }

    this.socket.on('connect_error', () => {
      this.showError('Could not connect to game server. Please try again later.');
    });

    // Room events
    this.socket.on('roomCreated', (data) => {
      console.log('🔍 CLIENT roomCreated received:', data);
      this.currentRoom = data.room;
      this.updateLobby();
      this.showScreen('gameLobby');
      this.showSuccess(`Room ${data.roomCode} created successfully!`);
    });

    this.socket.on('playerJoined', (data) => {
      this.currentRoom = data.room;
      this.updateLobby();
      this.showSuccess(`${data.player.name} joined the room`);
    });

    this.socket.on('teamsAssigned', (data) => {
      this.currentRoom.players = data.players;
      // Ensure gameState players are also updated if game has started
      if (this.gameState) {
        this.gameState.players = data.players;
      }
      this.updateLobby();
      this.showSuccess('Teams assigned successfully!');
    });

    this.socket.on('gameStarted', (data) => {
      this.playerHand = data.yourHand;
      this.gameState = data.gameState;
      this.updateGameScreen();
      this.showScreen('gameScreen');
      this.updateSoundButton(); // Initialize sound button state
      this.showSuccess('Game started! Good luck!');
      // Request fresh game state to ensure we have all player data
      this.socket.emit('getGameState');
    });

    // Game events
    this.socket.on('gameState', (data) => {
      this.playerHand = data.yourHand;
      this.gameState = data.gameState;
      this.updateGameScreen();
    });

    this.socket.on('questionResult', (data) => {
      this.gameState = { ...this.gameState, ...data };
      this.updateGameScreen();
      this.updateLastQuestion(data.question, data.success);
    });

    this.socket.on('handUpdate', (data) => {
      this.playerHand = data.hand;
      this.updatePlayerHand();
    });

    this.socket.on('claimResult', (data) => {
      this.gameState.claimedSets = data.claimedSets;
      this.gameState.players = data.players;
      this.updateGameScreen();
      
      if (data.success) {
        this.showSuccess(`${data.claimer} successfully claimed ${data.halfSuit}!`);
      } else {
        this.showError(`${data.claimer}'s claim failed: ${data.reason}`);
      }
    });

    this.socket.on('gameEnded', (data) => {
      this.showGameEnd(data);
    });

    this.socket.on('gameForfeited', (data) => {
      this.showGameForfeited(data);
    });

    this.socket.on('gameExited', (data) => {
      this.showSuccess(data.message);
      if (data.redirect) {
        this.socket.disconnect();
        this.socket.connect();
        this.showScreen('mainMenu');
      }
    });

    this.socket.on('playerLeft', (data) => {
      if (this.currentRoom) {
        this.currentRoom.players = data.players;
        this.gameState = { ...this.gameState, ...data };
        this.updateLobby();
        this.updateGameScreen();
        this.showInfo(data.message || `${data.playerName} left the game`);
      }
    });

    // Error events
    this.socket.on('joinError', (data) => {
      this.showError(data.message);
    });

    this.socket.on('actionError', (data) => {
      this.showError(data.message);
    });

    this.socket.on('gameError', (data) => {
      this.showError(data.message);
    });
  }

  bindEventListeners() {
    // Main menu
    document.getElementById('createRoomBtn').addEventListener('click', () => {
      if (this.validatePlayerName()) {
        this.showModal('createRoomModal');
      }
    });

    document.getElementById('joinRoomBtn').addEventListener('click', () => {
      if (this.validatePlayerName()) {
        this.showModal('joinRoomModal');
      }
    });

    document.getElementById('rulesBtn').addEventListener('click', () => {
      this.showModal('rulesModal');
    });

    // Create room modal
    document.getElementById('createRoomForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.createRoom();
    });

    document.getElementById('cancelCreate').addEventListener('click', () => {
      this.hideModal('createRoomModal');
    });

    // Dynamic team/player selection
    document.getElementById('numberOfTeams').addEventListener('change', () => {
      this.updatePlayerOptions();
    });

    // Initialize player options on load
    this.updatePlayerOptions();

    // Join room modal
    document.getElementById('joinRoomForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.joinRoom();
    });

    document.getElementById('cancelJoin').addEventListener('click', () => {
      this.hideModal('joinRoomModal');
    });

    // Rules modal
    document.getElementById('closeRules').addEventListener('click', () => {
      this.hideModal('rulesModal');
    });

    // Lobby
    document.getElementById('startGameBtn').addEventListener('click', () => {
      this.socket.emit('startGame');
    });

    document.getElementById('leaveLobbyBtn').addEventListener('click', () => {
      this.socket.disconnect();
      this.socket.connect();
      this.showScreen('mainMenu');
    });

    document.getElementById('copyRoomCode').addEventListener('click', () => {
      this.copyRoomCode();
    });

    // NPC management
    document.getElementById('addNPCBtn').addEventListener('click', () => {
      this.socket.emit('addNPC');
    });

    // Tab functionality for action panels
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const tabName = e.target.dataset.tab;
        this.switchTab(tabName);
      });
    });

    // Game actions
    document.getElementById('askCardBtn').addEventListener('click', () => {
      console.log('🔍 Ask button clicked!');
      this.askForCard();
    });

    document.getElementById('claimBtn').addEventListener('click', () => {
      this.initiateClaim();
    });

    // Game control actions
    document.getElementById('forfeitBtn').addEventListener('click', () => {
      this.confirmForfeit();
    });

    document.getElementById('exitBtn').addEventListener('click', () => {
      this.confirmExit();
    });

    document.getElementById('toggleSoundBtn').addEventListener('click', () => {
      this.toggleSound();
      this.updateSoundButton();
    });

    // Claim modal
    document.getElementById('cancelClaim').addEventListener('click', () => {
      this.hideModal('claimModal');
    });

    document.getElementById('confirmClaim').addEventListener('click', () => {
      this.confirmClaim();
    });

    // Game end modal
    document.getElementById('playAgainBtn').addEventListener('click', () => {
      this.hideModal('gameEndModal');
      // Reset game state and return to lobby
      this.gameState = null;
      this.playerHand = [];
      this.updateLobby();
      this.showScreen('gameLobby');
    });

    document.getElementById('returnToMenuBtn').addEventListener('click', () => {
      this.hideModal('gameEndModal');
      this.socket.disconnect();
      this.socket.connect();
      this.showScreen('mainMenu');
    });

    // Auto-uppercase room code input
    document.getElementById('roomCode').addEventListener('input', (e) => {
      e.target.value = e.target.value.toUpperCase();
    });
  }

  updatePlayerOptions() {
    const numberOfTeams = parseInt(document.getElementById('numberOfTeams').value);
    const maxPlayersSelect = document.getElementById('maxPlayers');
    
    // Clear existing options
    maxPlayersSelect.innerHTML = '';
    
    if (numberOfTeams === 2) {
      // Traditional 2-team options (48 cards must divide evenly)
      maxPlayersSelect.innerHTML = `
        <option value="6">6 Players (3 vs 3) - Classic</option>
        <option value="8">8 Players (4 vs 4)</option>
      `;
    } else if (numberOfTeams === 3) {
      // 3-team options (48 cards must divide evenly)
      maxPlayersSelect.innerHTML = `
        <option value="6">6 Players (2 vs 2 vs 2) - Recommended</option>
        <option value="12">12 Players (4 vs 4 vs 4)</option>
      `;
    }
  }

  validatePlayerName() {
    const name = document.getElementById('playerName').value.trim();
    if (!name) {
      this.showError('Please enter your name');
      return false;
    }
    if (name.length > 20) {
      this.showError('Name must be 20 characters or less');
      return false;
    }
    return true;
  }

  createRoom() {
    const playerName = document.getElementById('playerName').value.trim();
    const password = document.getElementById('roomPassword').value.trim();
    const maxPlayers = parseInt(document.getElementById('maxPlayers').value);
    const numberOfTeams = parseInt(document.getElementById('numberOfTeams').value);
    const allowClaimAnytime = document.getElementById('allowClaimAnytime').checked;
    const allowBluffing = document.getElementById('allowBluffing').checked;
    const incorrectClaimPenalty = document.getElementById('incorrectClaimPenalty').value;

    const createButton = document.querySelector('#createRoomForm button[type="submit"]');
    this.animateButtonClick(createButton);

    this.socket.emit('createRoom', {
      playerName,
      password: password || null,
      settings: {
        maxPlayers,
        numberOfTeams,
        allowClaimAnytime,
        allowBluffing,
        incorrectClaimPenalty
      }
    });

    this.hideModal('createRoomModal');
  }

  joinRoom() {
    const roomCode = document.getElementById('roomCode').value.trim();
    const password = document.getElementById('joinPassword').value.trim();
    const playerName = document.getElementById('playerName').value.trim();

    if (!roomCode) {
      this.showError('Please enter a room code');
      document.getElementById('roomCode').classList.add('shake');
      setTimeout(() => document.getElementById('roomCode').classList.remove('shake'), 500);
      return;
    }

    const joinButton = document.querySelector('#joinRoomForm button[type="submit"]');
    this.animateButtonClick(joinButton);

    this.socket.emit('joinRoom', {
      roomCode,
      playerName,
      password: password || null
    });

    this.hideModal('joinRoomModal');
  }

  updateLobby() {
    if (!this.currentRoom) return;

    // Update room code display
    document.getElementById('roomCodeDisplay').textContent = this.currentRoom.id;

    // Update players list
    const playersList = document.getElementById('playersList');
    playersList.innerHTML = '';

    this.currentRoom.players.forEach(player => {
      const playerCard = document.createElement('div');
      let cardClass = 'player-card';
      if (player.team) cardClass += ` ${player.team}`;
      if (player.isNPC) cardClass += ' npc';
      
      playerCard.className = cardClass;
      
      const teamText = player.team ? `Team ${player.team.slice(-1)}` : 'No team';
      const playerType = player.isNPC ? ' (AI)' : '';
      
      playerCard.innerHTML = `
        <div class="player-name">${player.name}${playerType}</div>
        <div class="player-team">${teamText}</div>
        ${player.isNPC ? `
          <div class="npc-controls">
            <button class="remove-npc-btn" onclick="game.removeNPC('${player.id}')">Remove</button>
          </div>
        ` : ''}
      `;
      playersList.appendChild(playerCard);
    });

    // Update dynamic teams display
    const teamsContainer = document.getElementById('teamsContainer');
    teamsContainer.innerHTML = '';

    // Get all unique teams
    const teams = [...new Set(this.currentRoom.players.map(p => p.team).filter(t => t))];
    
    teams.forEach(team => {
      const teamDiv = document.createElement('div');
      teamDiv.className = `team ${team}`;
      teamDiv.innerHTML = `
        <h4>Team ${team.slice(-1)}</h4>
        <div class="team-players"></div>
      `;
      
      const teamPlayersDiv = teamDiv.querySelector('.team-players');
      this.currentRoom.players
        .filter(player => player.team === team)
        .forEach(player => {
          const playerDiv = document.createElement('div');
          playerDiv.className = 'team-player';
          playerDiv.textContent = player.name;
          teamPlayersDiv.appendChild(playerDiv);
        });
      
      teamsContainer.appendChild(teamDiv);
    });

    // Enable start button if teams are assigned and minimum players
    const hasTeams = this.currentRoom.players.every(p => p.team);
    const minPlayers = this.currentRoom.players.length >= 2; // Updated minimum
    document.getElementById('startGameBtn').disabled = !(hasTeams && minPlayers);
  }

  updateGameScreen() {
    if (!this.gameState) return;

    // Update room code
    document.getElementById('roomCodeInGame').textContent = `Room: ${this.currentRoom?.id || ''}`;

    // Update current turn
    const currentPlayerObj = this.gameState.players.find(p => p.id === this.gameState.currentPlayer);
    const wasMyTurn = this.isMyTurn;
    this.isMyTurn = this.gameState.currentPlayer === this.socket.id;
    
    console.log('🔍 Turn update in updateGameState:', {
      currentPlayerId: this.gameState.currentPlayer,
      mySocketId: this.socket.id,
      isMyTurn: this.isMyTurn,
      wasMyTurn,
      currentPlayerExists: !!currentPlayerObj
    });
    
    if (currentPlayerObj) {
      const turnDisplay = document.getElementById('currentTurnDisplay');
      if (this.isMyTurn) {
        turnDisplay.textContent = "🎯 Your turn!";
        turnDisplay.className = "current-turn my-turn";
        
        // Show turn notification if it just became our turn
        if (!wasMyTurn) {
          this.showMyTurnNotification();
        }
      } else {
        turnDisplay.textContent = `⏳ ${currentPlayerObj.name}'s turn`;
        turnDisplay.className = "current-turn other-turn";
      }
    }

    // Update players around table
    this.updatePlayersAroundTable();
    
    // Update center scores
    this.updateCenterScores();
    
    // Update player hand
    this.updatePlayerHand();
    
    // Update target player dropdown
    this.updateTargetPlayers();
    
    // Update available cards to request
    this.updateRequestableCards();
    
    // Update last question
    if (this.gameState.lastQuestion) {
      this.updateLastQuestion(this.gameState.lastQuestion, this.gameState.lastQuestion.result === 'success');
    }

    // Update claimed sets
    this.updateClaimedSets();

    // Enable/disable actions based on turn
    this.updateActionAvailability();
  }

  updatePlayersAroundTable() {
    const playersContainer = document.getElementById('playersAroundTable');
    playersContainer.innerHTML = '';

    if (!this.gameState || !this.gameState.players) {
      console.log('No game state or players available');
      return;
    }

    const allPlayers = this.gameState.players;
    const totalPlayers = allPlayers.length;
    
    console.log('Updating players around table:', {
      totalPlayers,
      socketId: this.socket.id,
      players: allPlayers.map(p => ({ id: p.id, name: p.name, isNPC: p.isNPC }))
    });
    
    // Sort players to ensure consistent positioning
    // Put the human player first, then sort others by name for consistency
    const sortedPlayers = [...allPlayers].sort((a, b) => {
      if (a.id === this.socket.id) return -1;  // Human player first
      if (b.id === this.socket.id) return 1;
      return a.name.localeCompare(b.name);
    });
    
    sortedPlayers.forEach((player, index) => {
      console.log(`Processing player ${index}:`, {
        id: player.id,
        name: player.name,
        isNPC: player.isNPC,
        isHuman: player.id === this.socket.id,
        socketId: this.socket.id
      });
      
      const playerDiv = document.createElement('div');
      playerDiv.className = `player-position ${player.team || ''} ${player.isNPC ? 'npc' : ''} ${player.id === this.socket.id ? 'human-player' : ''}`;
      
      const isCurrentPlayer = player.id === this.gameState.currentPlayer;
      if (isCurrentPlayer) {
        playerDiv.classList.add('current-turn');
      }

      // Calculate position around the circle
      // Distribute players evenly around a circle
      const angle = (360 / totalPlayers) * index;
      const radius = 280; // Increased radius to place players outside the dashed circle
      const x = Math.cos((angle - 90) * Math.PI / 180) * radius; // -90 to start from top
      const y = Math.sin((angle - 90) * Math.PI / 180) * radius;
      
      // Use top/left positioning instead of transform to avoid conflicts
      const centerX = 300; // Half of 600px container
      const centerY = 300; // Half of 600px container
      playerDiv.style.left = `${centerX + x}px`;
      playerDiv.style.top = `${centerY + y}px`;

      // Generate avatar initials
      const initials = player.name.substring(0, 2).toUpperCase();
      
      // Add special indicator for human player
      const playerTypeIndicator = player.id === this.socket.id ? '👤' : (player.isNPC ? '🤖' : '');
      
      // Add turn indicator emoji for current player
      const turnIndicator = isCurrentPlayer ? '⭐' : '';
      
      playerDiv.innerHTML = `
        <div class="player-avatar">${initials}</div>
        <div class="player-name">${playerTypeIndicator} ${player.name}${player.isNPC ? ' (AI)' : ''} ${turnIndicator}</div>
        <div class="player-card-count">${player.cardCount || 0} cards</div>
        ${isCurrentPlayer ? '<div class="turn-indicator">Current Turn</div>' : ''}
      `;

      playersContainer.appendChild(playerDiv);
    });
  }

  updateCenterScores() {
    const claimedSets = this.gameState.claimedSets || {};
    const teamScoresContainer = document.getElementById('teamScoresContainer');
    teamScoresContainer.innerHTML = '';

    // Get all teams that exist
    const teams = Object.keys(claimedSets);
    const teamColors = ['team1', 'team2', 'team3']; // for CSS styling
    
    teams.forEach((team, index) => {
      const score = (claimedSets[team] || []).length;
      const teamNum = team.slice(-1);
      
      const scoreDiv = document.createElement('div');
      scoreDiv.className = `team-score ${teamColors[index] || 'team1'}`;
      scoreDiv.innerHTML = `
        <span class="team-name">Team ${teamNum}</span>
        <span class="score">${score}</span>
      `;
      teamScoresContainer.appendChild(scoreDiv);
      
      // Add VS divider between teams (except for last team)
      if (index < teams.length - 1) {
        const divider = document.createElement('div');
        divider.className = 'vs-divider';
        divider.textContent = 'VS';
        teamScoresContainer.appendChild(divider);
      }
    });
  }

  updateClaimedSets() {
    const teamClaimsContainer = document.getElementById('teamClaimsContainer');
    teamClaimsContainer.innerHTML = '';
    const claimedSets = this.gameState.claimedSets || {};

    // Get all teams that have claims
    const teams = Object.keys(claimedSets);
    const teamColors = ['team1', 'team2', 'team3']; // for CSS styling
    
    teams.forEach((team, index) => {
      if (claimedSets[team] && claimedSets[team].length > 0) {
        const teamNum = team.slice(-1);
        const teamSection = document.createElement('div');
        teamSection.className = `${teamColors[index] || 'team1'}-claims-section`;
        
        const title = document.createElement('h4');
        title.textContent = `Team ${teamNum} Claims`;
        teamSection.appendChild(title);
        
        const claimsDiv = document.createElement('div');
        claimsDiv.className = 'claimed-sets-list';
        
        claimedSets[team].forEach(set => {
          const setDiv = document.createElement('div');
          setDiv.className = 'claimed-set';
          setDiv.textContent = this.formatHalfSuitName(set);
          claimsDiv.appendChild(setDiv);
        });
        
        teamSection.appendChild(claimsDiv);
        teamClaimsContainer.appendChild(teamSection);
      }
    });
  }

  updatePlayerHand() {
    const cardsContainer = document.getElementById('playerCards');
    const cardCountElement = document.getElementById('handCardCount');
    
    cardsContainer.innerHTML = '';

    if (this.playerHand && this.playerHand.length > 0) {
      // Update card count
      cardCountElement.textContent = `${this.playerHand.length} cards`;
      
      // Sort cards by suit and rank
      const sortedHand = this.sortCards([...this.playerHand]);
      
      sortedHand.forEach(card => {
        const cardDiv = document.createElement('div');
        cardDiv.className = `card ${this.getCardSuit(card)}`;
        cardDiv.textContent = card;
        cardsContainer.appendChild(cardDiv);
      });
    } else {
      cardCountElement.textContent = '0 cards';
      cardsContainer.innerHTML = '<div class="no-cards">No cards in hand</div>';
    }
  }

  updateActionAvailability() {
    const askBtn = document.getElementById('askCardBtn');
    const claimBtn = document.getElementById('claimBtn');
    const askTab = document.querySelector('[data-tab="ask"]');
    const claimTab = document.querySelector('[data-tab="claim"]');

    if (!this.gameState) return;

    // Enable/disable based on turn and game settings
    const canAsk = this.isMyTurn;
    const canClaim = this.isMyTurn || (this.currentRoom?.settings?.allowClaimAnytime);
    
    console.log('🔍 Action availability:', { 
      canAsk, 
      canClaim, 
      isMyTurn: this.isMyTurn,
      currentPlayer: this.gameState.currentPlayer,
      mySocketId: this.socket.id
    });
    
    // Update button states
    askBtn.disabled = !canAsk;
    claimBtn.disabled = !canClaim;
    
    // Update tab appearance
    askTab.style.opacity = canAsk ? '1' : '0.6';
    claimTab.style.opacity = canClaim ? '1' : '0.6';
  }

  switchTab(tabName) {
    // Remove active class from all tabs and panes
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.tab-pane').forEach(pane => pane.classList.remove('active'));
    
    // Add active class to selected tab and pane
    document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
    document.getElementById(`${tabName}Tab`).classList.add('active');
  }

  updateTargetPlayers() {
    const targetSelect = document.getElementById('targetPlayer');
    targetSelect.innerHTML = '<option value="">Select opponent...</option>';

    if (!this.gameState) {
      console.log('❌ No gameState available');
      return;
    }

    // Use currentRoom.players as the source of truth for team assignments
    const roomPlayers = this.currentRoom?.players || [];
    const gameStatePlayers = this.gameState.players || [];
    
    console.log('🔍 Room players:', roomPlayers.map(p => ({ name: p.name, team: p.team, id: p.id })));
    console.log('🔍 GameState players:', gameStatePlayers.map(p => ({ name: p.name, team: p.team, id: p.id })));
    
    const myTeamFromRoom = roomPlayers.find(p => p.id === this.socket.id)?.team;
    const myTeamFromGameState = gameStatePlayers.find(p => p.id === this.socket.id)?.team;
    
    console.log('🔍 My team (room):', myTeamFromRoom, 'My team (gameState):', myTeamFromGameState);
    console.log('🔍 Using room players for team data, gameState for card counts');

    let validTargets = 0;
    roomPlayers.forEach(player => {
      const gameStatePlayer = gameStatePlayers.find(p => p.id === player.id);
      const isMe = player.id === this.socket.id;
      const sameTeam = player.team === myTeamFromRoom;
      const hasCards = gameStatePlayer?.cardCount > 0;
      
      console.log(`🔍 Player ${player.name}: isMe=${isMe}, sameTeam=${sameTeam}, hasCards=${hasCards}, team=${player.team}`);
      
      if (!isMe && !sameTeam && hasCards) {
        const option = document.createElement('option');
        option.value = player.id;
        option.textContent = `${player.name} (${gameStatePlayer?.cardCount || 0} cards)`;
        targetSelect.appendChild(option);
        validTargets++;
        console.log('✅ Added valid target:', player.name);
      }
    });
    
    console.log('🔍 Total valid targets:', validTargets);
  }

  updateRequestableCards() {
    const cardSelect = document.getElementById('requestCard');
    cardSelect.innerHTML = '<option value="">Select card...</option>';

    if (!this.playerHand || this.playerHand.length === 0) return;

    // Get all possible cards that can be requested based on player's hand
    const possibleCards = this.getPossibleRequests();
    
    possibleCards.sort().forEach(card => {
      const option = document.createElement('option');
      option.value = card;
      option.textContent = card;
      cardSelect.appendChild(option);
    });
  }

  updateLastQuestion(question, success) {
    const display = document.getElementById('lastQuestionDisplay');
    if (question) {
      const result = success ? 'got it' : 'didn\'t have it';
      display.textContent = `${question.asker} asked ${question.target} for ${question.card} - ${result}`;
    }
  }

  askForCard() {
    console.log('🔍 askForCard() called - START');
    console.log('🔍 Current game state:', {
      hasGameState: !!this.gameState,
      hasCurrentRoom: !!this.currentRoom,
      isMyTurn: this.isMyTurn,
      currentPlayer: this.gameState?.currentPlayer,
      mySocketId: this.socket.id
    });
    
    const targetPlayerId = document.getElementById('targetPlayer').value;
    const requestedCard = document.getElementById('requestCard').value;
    const askButton = document.getElementById('askCardBtn');
    
    console.log('🔍 Form values:', { targetPlayerId, requestedCard });
    console.log('🔍 Button disabled?', askButton.disabled);
    console.log('🔍 Is my turn?', this.isMyTurn);

    if (!targetPlayerId) {
      console.log('❌ No target player selected');
      this.showError('Please select a player to ask');
      document.getElementById('targetPlayer').classList.add('shake');
      setTimeout(() => document.getElementById('targetPlayer').classList.remove('shake'), 500);
      return;
    }

    if (!requestedCard) {
      console.log('❌ No card selected');
      this.showError('Please select a card to request');
      document.getElementById('requestCard').classList.add('shake');
      setTimeout(() => document.getElementById('requestCard').classList.remove('shake'), 500);
      return;
    }

    // Animate button click
    this.animateButtonClick(askButton);
    
    console.log('✅ Emitting askForCard event');
    this.socket.emit('askForCard', { targetPlayerId, requestedCard });
  }

  initiateClaim() {
    const halfSuit = document.getElementById('claimHalfSuit').value;
    const claimButton = document.getElementById('claimBtn');
    
    if (!halfSuit) {
      this.showError('Please select a half-suit to claim');
      document.getElementById('claimHalfSuit').classList.add('shake');
      setTimeout(() => document.getElementById('claimHalfSuit').classList.remove('shake'), 500);
      return;
    }

    // Animate button click
    this.animateButtonClick(claimButton);
    
    this.showClaimModal(halfSuit);
  }

  showClaimModal(halfSuit) {
    const modal = document.getElementById('claimModal');
    const halfSuitSpan = document.getElementById('claimingHalfSuit');
    const assignmentsDiv = document.getElementById('claimAssignments');

    halfSuitSpan.textContent = this.formatHalfSuitName(halfSuit);

    // Get cards in the half-suit
    const halfSuitCards = this.getHalfSuitCards(halfSuit);
    const myTeam = this.gameState.players.find(p => p.id === this.socket.id)?.team;
    const teammates = this.gameState.players.filter(p => p.team === myTeam);

    assignmentsDiv.innerHTML = '';

    halfSuitCards.forEach(card => {
      const assignmentDiv = document.createElement('div');
      assignmentDiv.className = 'claim-assignment';
      assignmentDiv.innerHTML = `
        <span class="card-name">${card}</span>
        <select class="card-assignment" data-card="${card}">
          <option value="">Select player...</option>
          ${teammates.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}
        </select>
      `;
      assignmentsDiv.appendChild(assignmentDiv);
    });

    this.showModal('claimModal');
  }

  confirmClaim() {
    const halfSuit = document.getElementById('claimHalfSuit').value;
    const assignments = document.querySelectorAll('.card-assignment');
    const cardLocations = {};

    let allAssigned = true;
    assignments.forEach(select => {
      const card = select.dataset.card;
      const playerId = select.value;
      
      if (!playerId) {
        allAssigned = false;
        return;
      }

      if (!cardLocations[playerId]) {
        cardLocations[playerId] = [];
      }
      cardLocations[playerId].push(card);
    });

    if (!allAssigned) {
      this.showError('Please assign all cards to players');
      return;
    }

    this.socket.emit('makeClaim', { halfSuit, cardLocations });
    this.hideModal('claimModal');
  }

  showGameEnd(data) {
    const modal = document.getElementById('gameEndModal');
    const title = document.getElementById('gameEndTitle');
    const details = document.getElementById('gameEndDetails');

    let titleText = 'Game Over!';
    let detailsHTML = '';

    if (data.winner === 'tie') {
      titleText = 'It\'s a Tie!';
      detailsHTML = `
        <p>Both teams claimed 4 half-suits each!</p>
        <div class="final-scores">
          <div>Team 1: ${data.finalScore.team1} half-suits</div>
          <div>Team 2: ${data.finalScore.team2} half-suits</div>
        </div>
      `;
    } else {
      const myTeam = this.gameState.players.find(p => p.id === this.socket.id)?.team;
      const didIWin = data.winner === myTeam;
      
      titleText = didIWin ? 'You Won!' : 'You Lost!';
      detailsHTML = `
        <p>${data.winner === 'team1' ? 'Team 1' : 'Team 2'} wins!</p>
        <div class="final-scores">
          <div>Team 1: ${data.finalScore.team1} half-suits</div>
          <div>Team 2: ${data.finalScore.team2} half-suits</div>
        </div>
      `;
    }

    title.textContent = titleText;
    details.innerHTML = detailsHTML;

    this.showModal('gameEndModal');
  }

  // Helper methods
  sortCards(cards) {
    const suitOrder = { '♥': 0, '♦': 1, '♣': 2, '♠': 3 };
    const rankOrder = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '9': 9, '10': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14 };

    return cards.sort((a, b) => {
      const aSuit = a.slice(-1);
      const bSuit = b.slice(-1);
      const aRank = a.slice(0, -1);
      const bRank = b.slice(0, -1);

      if (suitOrder[aSuit] !== suitOrder[bSuit]) {
        return suitOrder[aSuit] - suitOrder[bSuit];
      }

      return rankOrder[aRank] - rankOrder[bRank];
    });
  }

  getCardSuit(card) {
    const suit = card.slice(-1);
    switch (suit) {
      case '♥': return 'hearts';
      case '♦': return 'diamonds';
      case '♣': return 'clubs';
      case '♠': return 'spades';
      default: return '';
    }
  }

  getPossibleRequests() {
    const possibleCards = [];

    // For each card in hand, find its half-suit and add all other cards from that half-suit
    this.playerHand.forEach(card => {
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

  getHalfSuitCards(halfSuit) {
    return GAME_CONSTANTS.HALF_SUITS[halfSuit] || [];
  }

  formatHalfSuitName(halfSuit) {
    return GAME_CONSTANTS.HALF_SUIT_DISPLAY_NAMES[halfSuit] || halfSuit;
  }

  copyRoomCode() {
    const roomCode = this.currentRoom?.id;
    if (roomCode) {
      navigator.clipboard.writeText(roomCode).then(() => {
        this.showSuccess('Room code copied to clipboard!');
      }).catch(() => {
        // Fallback for older browsers
        const textArea = document.createElement('textarea');
        textArea.value = roomCode;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
        this.showSuccess('Room code copied to clipboard!');
      });
    }
  }

  removeNPC(npcId) {
    this.socket.emit('removeNPC', { npcId });
  }

  // Test mode for development
  startTestMode() {
    console.log('🧪 Test mode activated!');
    
    // Auto-fill player name
    document.getElementById('playerName').value = 'TestPlayer';
    
    // Auto-create room after a short delay
    setTimeout(() => {
      this.createTestRoom();
    }, 1000);
  }

  createTestRoom() {
    console.log('🧪 Creating test room...');
    
    this.socket.emit('createRoom', {
      playerName: 'TestPlayer',
      password: null,
      settings: {
        maxPlayers: 6,
        allowClaimAnytime: true,
        allowAskingForOwnCards: true,
        incorrectClaimPenalty: 'cancel'
      }
    });

    // Wait for room creation, then add NPCs
    const originalRoomCreated = this.socket._callbacks['$roomCreated'] || [];
    this.socket.off('roomCreated');
    
    this.socket.on('roomCreated', (data) => {
      // Call original handlers first
      originalRoomCreated.forEach(callback => callback(data));
      
      console.log('🧪 Room created, adding NPCs...');
      this.addTestNPCs();
    });
  }

  addTestNPCs() {
    let npcsAdded = 0;
    const maxNPCs = 5; // Add 5 NPCs for a 6-player game
    
    const addNextNPC = () => {
      if (npcsAdded < maxNPCs) {
        console.log(`🧪 Adding NPC ${npcsAdded + 1}/${maxNPCs}...`);
        this.socket.emit('addNPC');
        npcsAdded++;
        
        // Add next NPC after a short delay
        setTimeout(addNextNPC, 500);
      } else {
        // All NPCs added, assign teams and start game
        setTimeout(() => {
          console.log('🧪 Assigning teams...');
          this.socket.emit('assignTeams');
          
          setTimeout(() => {
            console.log('🧪 Starting game...');
            this.socket.emit('startGame');
          }, 1000);
        }, 1000);
      }
    };
    
    addNextNPC();
  }

  // UI Helper methods
  showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(screen => {
      screen.classList.remove('active');
    });
    document.getElementById(screenId).classList.add('active');
  }

  showModal(modalId) {
    document.getElementById(modalId).classList.add('active');
  }

  hideModal(modalId) {
    document.getElementById(modalId).classList.remove('active');
  }

  showError(message) {
    this.showToast(message, 'error', 5000);
  }

  showSuccess(message) {
    this.showToast(message, 'success', 4000);
  }

  showWarning(message) {
    this.showToast(message, 'warning', 4500);
  }

  showInfo(message) {
    this.showToast(message, 'success', 3000);
  }

  showToast(message, type = 'success', duration = 3000) {
    // Clear any existing toasts
    document.querySelectorAll('.toast.show').forEach(toast => {
      toast.classList.remove('show');
    });

    const toastId = type === 'error' ? 'errorToast' : 'successToast';
    const toast = document.getElementById(toastId);
    
    // Apply the correct type class
    toast.className = `toast ${type}`;
    toast.textContent = message;
    
    // Add entrance animation
    toast.classList.add('show');
    
    // Play appropriate sound
    switch (type) {
      case 'success':
        this.playSuccessSound();
        break;
      case 'error':
        this.playErrorSound();
        // Add shake effect for errors
        toast.classList.add('shake');
        setTimeout(() => toast.classList.remove('shake'), 500);
        break;
      case 'warning':
        this.playNotificationSound();
        break;
      default:
        this.playNotificationSound();
    }
    
    // Auto hide after duration
    setTimeout(() => {
      toast.classList.remove('show');
    }, duration);
  }

  showMyTurnNotification() {
    // Play turn sound
    this.playTurnSound();
    
    // Create overlay
    const overlay = document.createElement('div');
    overlay.className = 'my-turn-overlay';
    document.body.appendChild(overlay);

    // Create notification
    const notification = document.createElement('div');
    notification.className = 'my-turn-notification';
    notification.textContent = "It's Your Turn!";
    document.body.appendChild(notification);

    // Remove after animation
    setTimeout(() => {
      overlay.remove();
      notification.remove();
    }, 2000);
  }

  animateCardPlay(card) {
    if (card) {
      card.classList.add('fade-in');
      setTimeout(() => card.classList.remove('fade-in'), 300);
    }
  }

  animateButtonClick(button) {
    if (button) {
      button.classList.add('loading');
      setTimeout(() => button.classList.remove('loading'), 1000);
    }
  }

  confirmForfeit() {
    if (confirm('Are you sure you want to forfeit the game? This will end the game for all players.')) {
      this.socket.emit('forfeitGame');
    }
  }

  confirmExit() {
    if (confirm('Are you sure you want to exit the game? Other players will continue playing.')) {
      this.socket.emit('exitGame');
    }
  }

  showGameForfeited(data) {
    const message = `Game has been forfeited by ${data.forfeitingPlayer}.`;
    this.showError(message);
    
    // Show game end modal with forfeit information
    const modal = document.getElementById('gameEndModal');
    const title = modal.querySelector('.modal-content h2');
    const content = modal.querySelector('#gameEndContent');
    
    title.textContent = 'Game Forfeited';
    content.innerHTML = `
      <div class="forfeit-message">
        <p><strong>${data.forfeitingPlayer}</strong> has forfeited the game.</p>
        <p>The game has ended for all players.</p>
      </div>
      <div class="final-scores">
        <h4>Final Standings:</h4>
        ${this.generateFinalScoresHTML(data.finalState)}
      </div>
    `;
    
    this.showModal('gameEndModal');
  }

  generateFinalScoresHTML(finalState) {
    if (!finalState || !finalState.claimedSets) {
      return '<p>No final scores available.</p>';
    }
    
    const team1Score = finalState.claimedSets.team1 ? finalState.claimedSets.team1.length : 0;
    const team2Score = finalState.claimedSets.team2 ? finalState.claimedSets.team2.length : 0;
    
    return `
      <div class="score-display">
        <div class="team-score">Team 1: ${team1Score}</div>
        <div class="team-score">Team 2: ${team2Score}</div>
      </div>
    `;
  }
}

// Initialize the game when the page loads
let game; // Global reference for NPC removal buttons
document.addEventListener('DOMContentLoaded', () => {
  game = new LiteratureGame();
});

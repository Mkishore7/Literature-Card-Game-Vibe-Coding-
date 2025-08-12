# Literature Card Game

The implementation follows all traditional Literature rules while adding modern features like real-time multiplayer, mobile support, and customizable variations. The code is well-documented and ready for deployment!

## 🤖 AI Players (NPCs)

When you're short on friends or want to practice, you can add intelligent AI players to fill empty slots:

### How to Add AI Players:
1. In the lobby, click "Add AI Player" to add NPCs
2. AI players will appear with "(AI)" in their name
3. Remove AI players anytime before game starts by clicking "Remove"
4. AI players are automatically assigned to teams

### AI Intelligence Features:
- **Strategic Asking**: NPCs remember who asked for which cards and make intelligent guesses
- **Memory System**: AI tracks failed asks, successful transfers, and card locations
- **Team Awareness**: NPCs understand they're on a team and work toward team goals
- **Claiming Logic**: AI can successfully claim sets when their team has all cards
- **Realistic Timing**: NPCs pause to "think" like human players
- **Learning Behavior**: AI improves decisions based on game history

### Playing Against AI:
- You can only ask human players for cards (not AI players)
- AI players will ask you for cards on their turns
- AI players participate in team claims and strategy
- Mix of human and AI players creates dynamic gameplay

## 🎮 Game Features

- **Real-time Multiplayer**: Play with friends across the internet
- **AI Players (NPCs)**: Add intelligent computer players when short on friends
- **Password-Protected Rooms**: Create private games with room codes
- **Team-Based Gameplay**: 3v3 or 4v4 team configurations
- **Rule Customization**: Adjust claiming rules and penalties
- **Mobile-Friendly**: Responsive design works on all devices
- **Real-time Updates**: See moves and claims instantly

## 🃏 How to Play Literature

Literature is a team-based card game where players collect complete "half-suits" by asking opponents for specific cards.

### Game Setup
- 48 cards (standard deck minus all four 8s)
- 8 half-suits: Low (2-7) and High (9-A) for each suit
- Teams of 3 vs 3 (6 players) or 4 vs 4 (8 players)

### Gameplay
1. **Ask for Cards**: On your turn, ask an opponent for a specific card
2. **Valid Questions**: Must have another card from the same half-suit
3. **Successful Ask**: Get the card and continue your turn
4. **Failed Ask**: Turn passes to the player you asked
5. **Claim Sets**: When your team has all 6 cards of a half-suit, claim it

### Winning
The team that claims the most half-suits wins!

## 🚀 Getting Started

### For Players (Quick Play)
1. Visit the hosted game URL
2. Enter your name
3. Create or join a room with friends
4. Assign teams and start playing!

### For Developers

#### Prerequisites
- Node.js (v16 or higher)
- npm or yarn

#### Local Development Setup

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd Literature
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Start the development server**
   ```bash
   npm run dev
   ```

4. **Open your browser**
   Navigate to `http://localhost:3000`

#### Production Deployment

##### Backend Deployment (Choose one)

**Option 1: Railway**
1. Fork this repository
2. Connect to [Railway](https://railway.app)
3. Deploy the project
4. Note your deployment URL

**Option 2: Render**
1. Fork this repository  
2. Connect to [Render](https://render.com)
3. Create a new Web Service
4. Deploy with build command: `npm install`
5. Start command: `npm start`

**Option 3: Vercel**
1. Fork this repository
2. Connect to [Vercel](https://vercel.com)
3. Deploy as a Node.js project

##### Frontend Deployment (GitHub Pages)

1. **Update server URL**
   - Edit `client/game.js`
   - Replace `YOUR_DEPLOYED_SERVER_URL_HERE` with your backend URL

2. **Enable GitHub Pages**
   - Go to repository Settings → Pages
   - Source: Deploy from branch
   - Branch: main
   - Folder: /client

3. **Access your game**
   - Your game will be available at `https://yourusername.github.io/Literature`

## 🛠 Project Structure

```
Literature/
├── server/
│   └── server.js          # Node.js backend with Socket.IO
├── client/
│   ├── index.html         # Main game interface
│   ├── styles.css         # Responsive styling
│   └── game.js           # Frontend game logic
├── package.json
└── README.md
```

## ⚙️ Configuration Options

### Game Settings
- **Player Count**: 6 (3v3) or 8 (4v4) players
- **Claim Timing**: Allow claims only on your turn or anytime
- **Incorrect Claim Penalty**: Cancel half-suit or give to opponents
- **Room Passwords**: Optional password protection

### Technical Configuration
- **Port**: Default 3000 (configurable via PORT environment variable)
- **CORS**: Configured for cross-origin requests
- **Socket.IO**: Real-time WebSocket communication

## 🎯 Game Rules Details

### Valid Questions
- Must ask for a specific card (rank and suit)
- Must have another card from the same half-suit in your hand
- Cannot ask teammates for cards
- Cannot ask for cards you already have
- Target player must have at least one card

### Half-Suits
- **Low Hearts**: 2♥, 3♥, 4♥, 5♥, 6♥, 7♥
- **High Hearts**: 9♥, 10♥, J♥, Q♥, K♥, A♥
- **Low Diamonds**: 2♦, 3♦, 4♦, 5♦, 6♦, 7♦
- **High Diamonds**: 9♦, 10♦, J♦, Q♦, K♦, A♦
- **Low Clubs**: 2♣, 3♣, 4♣, 5♣, 6♣, 7♣
- **High Clubs**: 9♣, 10♣, J♣, Q♣, K♣, A♣
- **Low Spades**: 2♠, 3♠, 4♠, 5♠, 6♠, 7♠
- **High Spades**: 9♠, 10♠, J♠, Q♠, K♠, A♠

### Claiming Rules
- State exactly which teammate has which cards
- All cards must be correctly assigned
- Incorrect claims result in penalties (configurable)
- Game ends when all 8 half-suits are claimed

## 🔧 API Reference

### Socket Events

#### Client → Server
- `createRoom`: Create a new game room
- `joinRoom`: Join an existing room
- `assignTeams`: Auto-assign players to teams
- `startGame`: Begin the game
- `askForCard`: Request a card from an opponent
- `makeClaim`: Claim a complete half-suit

#### Server → Client
- `roomCreated`: Room successfully created
- `playerJoined`: New player joined
- `gameStarted`: Game began
- `questionResult`: Result of a card request
- `claimResult`: Result of a half-suit claim
- `gameEnded`: Game finished

## 🐛 Troubleshooting

### Common Issues

**Connection Problems**
- Check that the backend server is running
- Verify the server URL in `client/game.js`
- Ensure CORS is properly configured

**Game Not Starting**
- Verify all players have assigned teams
- Check minimum player count (4+ players)
- Ensure room creator clicks "Start Game"

**Cards Not Displaying**
- Check browser console for JavaScript errors
- Verify Socket.IO connection is established
- Refresh the page and rejoin the room

### Development Tips

**Local Testing**
- Use `http://localhost:3000` for local development
- Test with multiple browser windows/tabs
- Check browser developer tools for errors

**Deployment Issues**
- Verify environment variables are set correctly
- Check server logs for connection errors  
- Ensure WebSocket connections are allowed

## 📱 Browser Support

- Chrome 80+
- Firefox 75+
- Safari 13+
- Edge 80+
- Mobile Safari (iOS 13+)
- Chrome Mobile (Android 80+)

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is open source and available under the [MIT License](LICENSE).

## 🙏 Acknowledgments

- Literature card game rules based on traditional gameplay
- Socket.IO for real-time communication
- Modern web standards for responsive design

---

**Ready to play?** Deploy your own instance and start playing Literature with friends around the world! 🎉

# Literature Game Unit Tests

This document outlines the comprehensive unit test suite for the Literature card game server to prevent regressions and ensure game logic remains stable during development.

## Test Coverage

### Core Game Logic Tests (`server/server.test.js`)
- **Question Validation**: Tests the `isValidQuestion` function
  - Prevents asking for cards you already have (default behavior)
  - Allows asking for own cards when setting is enabled
  - Prevents asking teammates
  - Prevents asking players with no cards
  - Enforces same half-suit requirement for questions
  
- **Card Transfer Logic**: Tests the `processQuestion` function  
  - Successfully transfers cards when target has the requested card
  - Passes turn to target player when they don't have the card
  
- **Claim Validation**: Tests the `validateClaim` function
  - Validates correct claims with complete half-suits
  - Rejects incomplete claims (missing cards)

### AI and Advanced Logic Tests (`ai.test.js`)
- **AI Decision Making**: Tests AI player logic
  - AI makes valid question decisions
  - AI cannot ask teammates
  - AI respects game rules
  
- **Card Transfer Mechanics**: Extended tests for card transfers
  - Proper hand updates after successful asks
  - Turn management (continues on success, passes on failure)
  
- **Half-Suit Claims**: Comprehensive claim testing
  - Complete half-suit validation
  - Incomplete claim rejection
  - Card location verification
  
- **Customizable Rules**: Tests game settings
  - Asking for own cards setting
  - Different penalty modes
  
- **Game State Management**: Turn flow tests
  - Turn passing on failed questions
  - Turn continuation on successful questions
  - Same half-suit requirement enforcement

## Test Statistics
- **Total Tests**: 21 tests across 2 test suites
- **Core Logic Tests**: 10 tests (100% passing)
- **AI & Advanced Tests**: 11 tests (100% passing)

## Running Tests

### Run All Tests
```bash
# From project root
npx mocha ai.test.js

# From server directory  
npx mocha server.test.js
```

### Test Output Format
Tests use Mocha with clear descriptive names and assert meaningful error messages:
- ✔ Passing tests show green checkmarks
- ✗ Failing tests show detailed error messages with expected vs actual values
- Test execution time is tracked for performance monitoring

## Regression Prevention

These tests cover the critical game logic that was previously buggy:

1. **AI Logic Fixes**
   - AI accessing correct player hands
   - AI respecting customizable rules
   - AI making valid move decisions

2. **Turn Flow Issues**
   - Proper turn passing between human/AI players
   - Turn continuation on successful card requests
   - Correct handling of failed requests

3. **UI Sync Problems**  
   - Card transfer validation
   - Hand update logic
   - State synchronization

4. **Customizable Rules**
   - Settings-based behavior changes
   - Rule validation consistency

## Future Test Additions

When adding new features, consider adding tests for:
- New game modes or variants
- Additional customizable rules
- Enhanced AI behaviors
- Multiplayer edge cases
- Performance optimizations
- Error handling and recovery

## Test Maintenance

- Run tests after any logic changes
- Update tests when adding new features
- Keep test descriptions clear and specific
- Add regression tests for any new bugs discovered
- Maintain test isolation (each test is independent)

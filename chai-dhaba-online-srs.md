# Chai Dhaba Online — Software Requirements Specification (SRS)

**Version:** 1.0  
**Date:** 3 December 2026  
**Product:** Chai Dhaba Online  
**Source game:** Chai Dhaba by Brown Biscuit Games  
**Platform:** Web-first, responsive browser application  
**Access model:** Private multiplayer rooms  
**Authentication:** Guest identity (nickname; no account required)  
**Visual direction:** Pakistani dhaba / truck-art inspired  
**Rules policy:** Implement the published physical-game rules faithfully; do not invent or silently change game mechanics.

> **Source of truth:** [Official Chai Dhaba Rulebook — Brown Biscuit Games](https://brownbiscuitgames.com/pages/chai-dhaba-rulebook). Card-specific behavior must ultimately be taken from the actual card text/components. This SRS separates documented rules from details that need confirmation.

---

## 1. Purpose

Chai Dhaba Online will let friends play the Chai Dhaba tabletop card game together through a web browser. A player can create a private room, share an invitation link or room code, and start a multiplayer game once the required players have joined.

The application must reproduce the physical game's setup, turn flow, card effects, resource management, customer capacity, round events, and endgame conditions. The server is authoritative: clients display the game and submit player intentions, while the server validates and applies every state change.

## 2. Product goals

1. Make it possible for a group of friends to play remotely without creating accounts.
2. Preserve the published rules and the behavior of the physical game.
3. Keep every connected player's view synchronized in real time.
4. Prevent players from seeing hidden information or submitting illegal actions.
5. Recover gracefully from refreshes, temporary disconnections, and reconnects.
6. Provide a usable experience on desktop, tablet, and mobile browsers.
7. Capture enough game history to explain important state changes and resolve disputes.

### 2.1 Out of scope for the initial release

- Public matchmaking or a global lobby.
- Ranked matchmaking, leaderboards, seasons, or tournaments.
- User accounts, profiles, persistent social graphs, or payments.
- AI opponents or bots.
- Voice/video chat.
- Native iOS or Android applications.
- Custom house rules or user-created cards.
- Spectator mode, unless added as a later product decision.

## 3. Users and roles

| Role | Description | Permissions |
|---|---|---|
| Room host | Guest who creates the room | Configure room, invite players, start the game, manage pre-game room |
| Player | Guest who joins a room | Select character, view permitted game information, take legal actions on their turn, respond to events |
| Reconnected player | A player returning with the same guest session | Resume their seat and private hand, subject to reconnection policy |
| Server/game engine | Trusted application authority | Validate actions, manage decks, calculate effects, advance turns/rounds, determine outcomes |

A room host is not automatically allowed to override game rules. Host powers during an active game must be limited to explicitly defined administrative actions such as ending an abandoned room, if supported.

## 4. Assumptions and rules baseline

### 4.1 Player count and starting resources

| Rule | Published value |
|---|---:|
| Minimum players | 3 |
| Maximum players | 5 |
| Starting coins per player | 20 |
| Starting hand | 5 Mixed Deck cards |
| Normal maximum hand size | 6 |
| Starting waiters | 1 per player |
| Capacity per waiter | 5 customers |
| Customer pool for 3 players | 30 |
| Customer pool for 4 players | 40 |
| Customer pool for 5 players | 50 |
| First player | Randomly selected |
| Turn direction | Clockwise |

### 4.2 Important rule principles

- Customers determine the winner; coins are a tie-breaker, not the primary score.
- The central customer pool is limited.
- A customer token lost by a player is permanently removed from play and does not return to the central pool.
- Players cannot have a negative coin balance.
- Fractional calculations are rounded up to the next whole number.
- A player may use the hand-reset option once per game. They discard their hand and draw five fresh cards, and cannot play a card that turn.
- A player's active Attraction cards require upkeep at the start of that player's turn, unless the card says otherwise.
- Customers previously gained from an Attraction remain with the player if that Attraction is later discarded.
- A player who cannot afford a penalty goes bankrupt and is eliminated.

## 5. Game lifecycle

The game must support the following lifecycle:

1. Room created.
2. Players join the room.
3. Host waits until 3–5 players are present.
4. Players choose available characters.
5. Host starts the game.
6. Server prepares decks, resources, customer pool, and random first player.
7. Players take turns clockwise through the round structure.
8. Round-end events and income are processed according to the confirmed official sequence.
9. The game continues until the customer pool is depleted and the final-round condition is satisfied.
10. Final scores are calculated and a winner is announced.
11. Players can return to the room's results screen or create a new room.

The server must reject attempts to start a game with fewer than three players or more than five players.

## 6. Functional requirements

Priority definitions: **P0** = required for initial playable release; **P1** = important; **P2** = optional/later.

### 6.1 Landing page and guest identity

| ID | Priority | Requirement |
|---|---|---|
| FR-001 | P0 | The application shall provide a landing page with options to create a room or join an existing room. |
| FR-002 | P0 | The application shall allow a guest to enter a display name without creating an account. |
| FR-003 | P0 | The application shall validate display names for required length and disallowed content. |
| FR-004 | P0 | The application shall create or reuse a guest session identifier so a refresh does not automatically create a new player identity. |
| FR-005 | P1 | The application should allow a player to choose or update a simple avatar before joining a room. |

### 6.2 Private rooms and invitations

| ID | Priority | Requirement |
|---|---|---|
| FR-010 | P0 | A guest shall be able to create a private room. |
| FR-011 | P0 | The server shall generate a unique, hard-to-guess room code. |
| FR-012 | P0 | The room creator shall receive a shareable invitation URL and room code. |
| FR-013 | P0 | A guest shall be able to join using a valid room code or invitation URL. |
| FR-014 | P0 | A room shall accept no more than five players. |
| FR-015 | P0 | A room shall not start until at least three players have joined. |
| FR-016 | P0 | The lobby shall show joined players and their ready/character-selection status. |
| FR-017 | P0 | The host shall be able to start the game once the player-count and readiness conditions are met. |
| FR-018 | P1 | The host shall be able to remove a player from the lobby before the game starts. |
| FR-019 | P1 | The room shall expire after a configurable period of inactivity. |
| FR-020 | P0 | The server shall prevent a guest from occupying multiple seats in the same room using the same guest session. |

### 6.3 Character selection and game setup

| ID | Priority | Requirement |
|---|---|---|
| FR-030 | P0 | Each player shall select one available Dhaba Character before the game starts. |
| FR-031 | P0 | The same character shall not be selectable by multiple players if the physical component set contains unique character cards. Confirm uniqueness against the component set. |
| FR-032 | P0 | On game start, the server shall shuffle the Mixed Deck and Event Deck independently. |
| FR-033 | P0 | The server shall prepare the Waiter Cards Deck. |
| FR-034 | P0 | Each player shall receive five cards from the Mixed Deck. |
| FR-035 | P0 | Each player shall receive 20 coins and one active waiter. |
| FR-036 | P0 | The server shall initialize each player's customer count to zero unless the character/card rules specify otherwise. |
| FR-037 | P0 | The server shall initialize the customer pool to 30, 40, or 50 according to the number of players. |
| FR-038 | P0 | The server shall randomly select the first player and establish clockwise turn order. |
| FR-039 | P0 | The game shall not reveal deck order or other players' private hands to clients. |

### 6.4 Player dashboard and game table

| ID | Priority | Requirement |
|---|---|---|
| FR-040 | P0 | The game screen shall show the current player, turn/round status, and current phase. |
| FR-041 | P0 | Each player shall see their own hand, coin balance, customer count, waiter count, customer capacity, and active Attraction cards. |
| FR-042 | P0 | Players shall see public information for opponents: display name, character, coins, customers, waiter count/capacity, and active cards, to the extent permitted by the physical rules. |
| FR-043 | P0 | The game screen shall show the remaining central customer pool. |
| FR-044 | P0 | The game screen shall show the discard piles or public card history where relevant to play. |
| FR-045 | P0 | The interface shall visually distinguish the active player and the current phase. |
| FR-046 | P0 | The interface shall display a clear action log for important game events and state changes. |
| FR-047 | P1 | The interface should provide card detail views with card name, category, icon, cost/upkeep, effect, and valid targets. |

### 6.5 Turn and phase management

Every turn contains the following four phases, in order:

1. Pay Coins.
2. Draw Cards.
3. Play a Card.
4. Hire Waiters (optional).

| ID | Priority | Requirement |
|---|---|---|
| FR-050 | P0 | The server shall enforce clockwise turn order. |
| FR-051 | P0 | The server shall allow only the active player to perform normal turn actions. |
| FR-052 | P0 | The server shall enforce the four phases in the published order. |
| FR-053 | P0 | The server shall not allow a player to skip a mandatory phase unless the rules or a card effect explicitly allow it. |
| FR-054 | P0 | The server shall advance to the next phase only after the current phase is completed. |
| FR-055 | P0 | The server shall advance to the next eligible player after the turn is complete. |
| FR-056 | P1 | The UI should explain why an action is unavailable when a player attempts an illegal action. |

#### Phase 1 — Pay Coins

| ID | Priority | Requirement |
|---|---|---|
| FR-060 | P0 | At the start of a player's turn, the server shall process upkeep for each active Attraction card in accordance with its card text. |
| FR-061 | P0 | The player may discard an active Attraction instead of paying its upkeep. |
| FR-062 | P0 | If the player cannot pay an Attraction's upkeep, the server shall discard that Attraction. |
| FR-063 | P0 | Customers previously gained from a discarded Attraction shall remain with the player. |
| FR-064 | P0 | If upkeep is missed during Phase 1, the player shall not be allowed to pay it later in that turn or during another player's turn. |
| FR-065 | P0 | The server shall prevent coin balances from becoming negative. |

#### Phase 2 — Draw Cards

| ID | Priority | Requirement |
|---|---|---|
| FR-070 | P0 | The server shall draw from the Mixed Deck until the active player's hand reaches six cards. |
| FR-071 | P0 | The server shall not reveal the drawn cards to other players. |
| FR-072 | P0 | The server shall handle an exhausted Mixed Deck according to a confirmed official rule; it shall not invent a reshuffle rule. |

#### Phase 3 — Play a Card

| ID | Priority | Requirement |
|---|---|---|
| FR-080 | P0 | A player may play one eligible card from their hand during this phase, subject to card-specific rules. |
| FR-081 | P0 | The server shall validate the card type, target, cost, matching icon/category, and all preconditions before applying an effect. |
| FR-082 | P0 | The server shall move played cards to the correct active area or discard pile based on card type. |
| FR-083 | P0 | Action cards shall resolve immediately and shall not be counterable. |
| FR-084 | P0 | Attraction cards shall be placed face-up in the player's active area and maintained according to their card text and upkeep rules. |
| FR-085 | P0 | The server shall enforce matching-category restrictions when an Action card attacks a protected/specific Attraction category. |
| FR-086 | P0 | The server shall apply all card effects atomically so partial effects cannot leave the game in an invalid state. |

#### Phase 4 — Hire Waiters

| Waiter number | Hiring cost | Total capacity after hire |
|---:|---:|---:|
| 1 | Free starting waiter | 5 |
| 2 | 5 coins | 10 |
| 3 | 10 coins | 15 |
| 4 | 15 coins | 20 |

| ID | Priority | Requirement |
|---|---|---|
| FR-090 | P0 | The player may optionally hire a waiter during Phase 4. |
| FR-091 | P0 | The server shall charge the correct cost for the next waiter. |
| FR-092 | P0 | Each waiter shall add five customer capacity. |
| FR-093 | P0 | The server shall enforce the maximum waiter count supported by the physical game. The published table lists four waiters total. |
| FR-094 | P0 | A newly hired waiter shall not increase the capacity available for customer gains until the following round, as stated in the FAQ. |

### 6.6 Customer management and capacity

| ID | Priority | Requirement |
|---|---|---|
| FR-100 | P0 | The server shall maintain a shared central customer pool. |
| FR-101 | P0 | The server shall track each player's current customer count and serving capacity. |
| FR-102 | P0 | A player shall not hold more customers than their effective capacity. |
| FR-103 | P0 | If a card effect grants more customers than the player's available capacity, only the permitted number shall be gained; excess customers shall be discarded, subject to the card's exact wording. |
| FR-104 | P0 | A customer gained by a player shall be removed from the central pool. |
| FR-105 | P0 | A customer later lost by a player shall be permanently discarded and shall not return to the central pool. |
| FR-106 | P0 | The server shall prevent the central customer pool from becoming negative. |
| FR-107 | P0 | The server shall apply customer changes in a single authoritative transaction. |

### 6.7 Coins and income

| ID | Priority | Requirement |
|---|---|---|
| FR-110 | P0 | The server shall maintain a coin balance for each player. |
| FR-111 | P0 | Coins shall be deducted for upkeep, waiter hiring, and card/penalty costs as specified by the rules and card text. |
| FR-112 | P0 | At round end, each player shall receive income equal to their total current customers, from the general coin pool. |
| FR-113 | P0 | The server shall round fractional costs or calculations up to the next whole number. |
| FR-114 | P0 | A player shall never be allowed to spend more coins than they have. |
| FR-115 | P0 | If a player cannot afford a penalty, the server shall mark the player bankrupt and eliminate them, following the official rule. |

### 6.8 Events and counter-events

| ID | Priority | Requirement |
|---|---|---|
| FR-120 | P0 | The server shall manage the Event Deck separately from the Mixed Deck. |
| FR-121 | P0 | Event cards shall apply to all players at the end of a round, as described in the rulebook. |
| FR-122 | P0 | The server shall reveal the applicable Event card at the correct point in the round sequence. |
| FR-123 | P0 | The server shall allow eligible Counter Event cards to be played in response to a global Event. |
| FR-124 | P0 | A Counter Event shall protect/neutralize the negative effect for the responding player according to its text. |
| FR-125 | P0 | Playing a Counter Event does not consume the player's normal turn. |
| FR-126 | P0 | The server shall resolve the counter response window before applying the event effect to the responding player. |
| FR-127 | P0 | The server shall implement the FAQ's hand replenishment behavior after a Counter Event: the player draws two cards to refill their hand, subject to confirmation of exact timing and hand-size handling. |
| FR-128 | P0 | The server shall not allow Action cards to be countered. |

### 6.9 Hand reset

| ID | Priority | Requirement |
|---|---|---|
| FR-130 | P0 | Each player shall be allowed to use the hand-reset option once per game. |
| FR-131 | P0 | When used, the player's entire hand shall be discarded and five fresh cards drawn from the Mixed Deck. |
| FR-132 | P0 | A player who uses hand reset shall not play a card during that turn. |
| FR-133 | P0 | The server shall persist whether the player has already used the reset. |
| FR-134 | P0 | The UI shall clearly communicate the consequence before the player confirms the reset. |

### 6.10 Bankruptcy and elimination

| ID | Priority | Requirement |
|---|---|---|
| FR-140 | P0 | If a player cannot afford a penalty, the server shall eliminate that player as bankrupt. |
| FR-141 | P0 | The server shall prevent an eliminated player from taking further normal actions. |
| FR-142 | P0 | The server shall apply the confirmed official handling of an eliminated player's coins, cards, waiters, and customers. This behavior must be confirmed before implementation. |
| FR-143 | P0 | The game shall continue with remaining eligible players unless the end condition has been reached or no valid game remains. |

### 6.11 Round completion and endgame

| ID | Priority | Requirement |
|---|---|---|
| FR-150 | P0 | The server shall detect when the central customer pool is depleted. |
| FR-151 | P0 | Depletion of the customer pool shall trigger the final round immediately. |
| FR-152 | P0 | The current round shall continue until all players receive equal turns, as specified in the rulebook. |
| FR-153 | P0 | The server shall complete applicable end-of-round events and income before final scoring, following the confirmed sequence. |
| FR-154 | P0 | The winner shall be the eligible player with the highest customer count. |
| FR-155 | P0 | If players tie on customers, the player with the most remaining coins shall win. |
| FR-156 | P1 | If a tie remains after the published tie-breaker, the game shall use a tie result unless the publisher supplies another rule. |
| FR-157 | P0 | The results screen shall show the winner, final customer counts, remaining coins, and relevant tie-break outcome. |

### 6.12 Real-time synchronization and reconnect

| ID | Priority | Requirement |
|---|---|---|
| FR-160 | P0 | Game state changes shall be broadcast to all players in the room in real time. |
| FR-161 | P0 | Private information, including a player's hand and unrevealed deck order, shall only be sent to authorized clients. |
| FR-162 | P0 | The server shall be authoritative for all game state and rule validation. |
| FR-163 | P0 | A reconnecting player shall be able to reclaim their existing seat using their guest session credential. |
| FR-164 | P0 | On reconnect, the server shall send the player's current authorized game snapshot and any subsequent events. |
| FR-165 | P0 | A disconnected player shall not lose their seat immediately. The reconnection grace period must be configurable. |
| FR-166 | P1 | The game should show connection status for each player. |
| FR-167 | P1 | If a player remains disconnected beyond the grace period, the game shall follow a publisher-approved policy (pause, skip, or other behavior); do not invent this behavior. |
| FR-168 | P0 | The server shall reject duplicate or stale action submissions using action identifiers or state versions. |

### 6.13 Game log and error handling

| ID | Priority | Requirement |
|---|---|---|
| FR-170 | P0 | The server shall record meaningful state transitions: turn changes, phase changes, draws, plays, payments, customer changes, waiter hires, events, counters, eliminations, and game completion. |
| FR-171 | P0 | The client shall display a readable chronological activity log. |
| FR-172 | P0 | Rejected actions shall return a clear reason without changing game state. |
| FR-173 | P0 | A failed network request shall not result in an action being applied twice. |
| FR-174 | P1 | The UI should provide a card/effect explanation in the log when a complex effect resolves. |

---

## 7. Card catalogue and effect engine

The game engine should be data-driven. Do not hard-code individual card effects throughout UI components.

### 7.1 Card data model

Each card definition should support the following fields where applicable:

| Field | Description |
|---|---|
| `id` | Stable unique card identifier |
| `name` | Display name |
| `deck` | Mixed, Event, or Waiter |
| `type` | Attraction, Action, Event, Counter Event, or Waiter |
| `category` | Recipe, Electricity, Staff, Run by a Kid, Facilities Upgrade, Government, etc. |
| `icon` | Official card icon identifier |
| `artwork` | Asset reference |
| `description` | Official card text |
| `cost` | Play or purchase cost, if applicable |
| `upkeep` | Recurring coin cost, if applicable |
| `effect` | Structured effect definition |
| `targetRules` | Valid targets and target restrictions |
| `timing` | When the card can be played or triggered |
| `counterable` | Whether the effect can be countered |
| `duration` | Immediate, active, round-based, or card-defined |

### 7.2 Effect engine capabilities

The effect engine should support reusable operations such as:

- Add or remove coins.
- Add or remove customers.
- Draw or discard cards.
- Add or remove an active Attraction.
- Apply or remove a penalty.
- Hire or affect a waiter, if a card explicitly permits it.
- Apply a global event to all eligible players.
- Protect one player from an eligible event.
- Restrict targets by card category/icon.
- Check capacity and customer-pool availability.
- Apply rounding-up rules.
- Eliminate a player when a bankruptcy condition is met.

Every effect must be validated and resolved by the server. The UI may preview the effect, but the preview is not authoritative.

### 7.3 Card content requirement

Before the game can be considered rules-complete, the product team must transcribe and verify every physical card's exact text, icon, cost, upkeep, target restrictions, timing, and effect. The online implementation must not replace exact card text with guessed summaries.

---

## 8. Suggested game state model

This is a logical model, not a mandate for a particular database or framework.

### 8.1 Room

- `roomId`
- `roomCode`
- `hostPlayerId`
- `status`: waiting, in_progress, completed, expired
- `createdAt`, `lastActivityAt`
- `players[]`
- `gameId` (when started)

### 8.2 Player

- `playerId`
- `guestSessionId`
- `displayName`
- `characterId`
- `seatIndex`
- `connectionStatus`
- `isEliminated`
- `coins`
- `customers`
- `waiterCount`
- `customerCapacity`
- `hand[]` (private)
- `activeAttractions[]` (public, unless a rule says otherwise)
- `handResetUsed`

### 8.3 Game

- `gameId`
- `roomId`
- `status`
- `currentRound`
- `currentPlayerId`
- `currentPhase`
- `turnOrder[]`
- `customerPoolRemaining`
- `mixedDeckState` (server-private)
- `eventDeckState` (server-private)
- `waiterDeckState` (server-private)
- `discardPiles`
- `pendingEvent`
- `pendingResponses[]`
- `finalRoundTriggered`
- `eventLog[]`
- `stateVersion`

### 8.4 Card instance

A card instance should reference a card definition and have a unique instance ID. This allows two copies of the same card definition to be tracked independently.

### 8.5 State invariants

The server must maintain these invariants after every committed action:

1. A player's coin balance is never negative.
2. The customer pool is never negative.
3. Customers gained plus customers remaining in the pool plus customers permanently discarded must reconcile with the initial customer supply.
4. A player's customer count cannot exceed their effective capacity, except where an official card explicitly changes that rule.
5. Only the active player can submit normal turn actions.
6. A player cannot play more cards than the current rules permit.
7. A card instance cannot simultaneously exist in a hand, active area, and discard pile.
8. A hidden card is never included in another player's client payload.
9. A completed game cannot accept further gameplay actions.
10. Every committed action increments the game state version and is recorded in the event log.

---

## 9. UI and UX requirements

### 9.1 Visual direction

The interface should evoke a Pakistani roadside dhaba and truck-art aesthetic while remaining readable and functional.

Suggested visual language:

- Warm cream, earthy brown, deep green, and vivid truck-art accent colors.
- Decorative truck-art borders and motifs used selectively.
- Hand-painted signboard-inspired headings.
- Card illustrations and icons that remain legible at small sizes.
- A tabletop layout that makes player areas, central decks, and customer pool easy to understand.
- Clear visual states for active player, valid targets, pending event, and disabled actions.

Avoid allowing decoration to obscure game information or reduce contrast.

### 9.2 Required screens

1. **Landing page:** Create room, join room, enter nickname.
2. **Join room:** Room-code input and invitation-link handling.
3. **Lobby:** Player seats, character selection, readiness, room code, copy/share invite, host start control.
4. **Game table:** Shared board, player areas, decks, customer pool, current phase, turn indicator.
5. **Card detail/target selection:** Card text, effect preview, eligible targets, confirm/cancel.
6. **Event response:** Event explanation, response timer or response status if an approved timeout is defined, Counter Event selection.
7. **Reconnect/loading:** Connection state and recovery feedback.
8. **Results:** Winner, final standings, tie-break information, play-again/create-room actions.

### 9.3 Responsive behavior

- Desktop: prioritize a shared table view with all player areas visible where practical.
- Tablet: allow compact player panels and collapsible public information.
- Mobile: prioritize the active player's hand and actions; opponent panels and logs may be horizontally scrollable or collapsible.
- Core actions must not require hover.
- Touch targets must be large enough for reliable tapping.
- The UI must not rely on color alone to communicate card categories or action validity.

### 9.4 Accessibility

- Keyboard-operable navigation and actions.
- Visible focus states.
- Text alternatives for meaningful card imagery/icons.
- Sufficient text/background contrast.
- Screen-reader labels for buttons, player status, card details, and phase changes.
- Reduced-motion support for animations.

---

## 10. Non-functional requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-001 | Performance | Normal game actions should be acknowledged promptly under ordinary network conditions. Target p95 server acknowledgement below 500 ms, excluding client/network latency. |
| NFR-002 | Real-time | Connected players should receive committed state updates within approximately one second under ordinary network conditions. |
| NFR-003 | Consistency | The server shall be the single authority for game state; clients shall not independently determine outcomes. |
| NFR-004 | Reliability | A committed action shall not be applied more than once, even if the client retries. |
| NFR-005 | Recovery | Active games shall be recoverable after a client refresh or temporary disconnect. |
| NFR-006 | Security | Room membership and player actions shall be validated server-side. |
| NFR-007 | Privacy | Private hands and unrevealed deck information shall not be exposed to unauthorized players. |
| NFR-008 | Scalability | The system should support many concurrent rooms without one room's activity affecting another room's state. |
| NFR-009 | Compatibility | Support current versions of major desktop and mobile browsers. |
| NFR-010 | Responsive design | All core game actions shall be usable on mobile, tablet, and desktop layouts. |
| NFR-011 | Observability | Server errors, rejected actions, disconnects, and game lifecycle events should be logged with room/game correlation identifiers. |
| NFR-012 | Maintainability | Card definitions and effects should be data-driven and independently testable. |
| NFR-013 | Fairness | Random deck shuffling and first-player selection shall be performed server-side using a suitable secure random source. |
| NFR-014 | Data integrity | Game state updates shall be transactional or otherwise protected against partial application. |

---

## 11. Security and anti-cheat requirements

1. Never trust client-submitted coin totals, customer totals, card effects, turn numbers, or phase values.
2. Clients submit intentions (for example, `playCard` or `hireWaiter`); the server validates and calculates the resulting state.
3. Never send another player's hand to the client, even if the UI does not render it.
4. Do not send deck order or future event cards to clients.
5. Validate room membership on every room-scoped request and real-time message.
6. Use unguessable guest-session credentials and protect them from accidental exposure.
7. Rate-limit room creation, join attempts, and repeated invalid actions.
8. Use action IDs/state versions to prevent duplicate and stale requests.
9. Do not allow clients to choose random outcomes or alter shuffle results.
10. Sanitize player-provided display names and any chat-like text if chat is introduced later.

---

## 12. Recommended architecture boundaries

The implementation may use any suitable stack, but it should preserve these boundaries:

### Frontend

- Landing page, lobby, game table, cards, player panels, action prompts, results.
- Local presentation state only; no authoritative game rules.
- Real-time connection and snapshot/event handling.
- Responsive and accessible interaction patterns.

### Backend

- Guest sessions and room management.
- Lobby and seat management.
- Authoritative game engine.
- Card/effect registry.
- Deck shuffling and hidden-information handling.
- Turn/phase and round orchestration.
- Real-time room event distribution.
- Persistence and reconnection snapshots.

### Persistence

Persist at least:

- Room metadata and membership.
- Active game state.
- Player resources and card locations.
- Deck/discard state (server-side only).
- Current turn, phase, round, pending event/responses.
- Hand-reset usage and elimination state.
- State version and event log.

### Suggested server action pattern

1. Client sends an action request with `gameId`, `playerId` (derived/verified from session), `actionId`, expected `stateVersion`, and action payload.
2. Server authenticates the session and verifies room membership.
3. Server checks game status, current player, current phase, and action preconditions.
4. Game engine calculates the transition.
5. Server commits the new state atomically and increments `stateVersion`.
6. Server emits public updates to the room and private updates only to the relevant player(s).
7. Client renders the authoritative result.

---

## 13. Acceptance criteria for the first playable release

The release is acceptable when all of the following can be demonstrated:

1. Three to five guests can join one private room using a code or link.
2. A room with fewer than three players cannot start.
3. The host can start a valid room and all players receive the same public game state.
4. Each player receives the correct starting coins, hand size, waiter, and character.
5. The customer pool matches the number of players.
6. The first player is selected randomly and turn order proceeds clockwise.
7. The four phases are enforced in order.
8. Attraction upkeep is charged or the Attraction is discarded according to the rules.
9. The active player draws up to the hand limit.
10. Only legal cards and targets can be played, and effects resolve on the server.
11. Waiter hiring uses the correct costs and capacity increments.
12. Customer gains respect both the shared pool and player capacity.
13. Lost customers do not return to the central pool.
14. Round income is calculated from current customers.
15. Events and Counter Events resolve in the approved timing sequence.
16. The hand reset can be used only once and prevents a card play that turn.
17. Bankruptcy and elimination are handled according to confirmed rules.
18. Customer-pool depletion triggers the final-round process.
19. The winner is determined by customers, with coins as the tie-breaker.
20. A player can refresh or reconnect and recover their seat and private hand.
21. No client can manipulate hidden information or authoritative game resources.
22. The game is usable on supported desktop and mobile browsers.

---

## 14. Test scenarios

| ID | Scenario | Expected result |
|---|---|---|
| TC-001 | Attempt to start with two players | Start is rejected. |
| TC-002 | Join a room that already has five players | Join is rejected with a clear message. |
| TC-003 | Start a three-player game | Customer pool is initialized to 30. |
| TC-004 | Start a four-player game | Customer pool is initialized to 40. |
| TC-005 | Start a five-player game | Customer pool is initialized to 50. |
| TC-006 | Player starts with initial resources | 20 coins, five cards, one waiter, capacity five. |
| TC-007 | Player has active Attractions with upkeep | Upkeep is processed during Phase 1. |
| TC-008 | Player cannot afford an Attraction's upkeep | Attraction is discarded; previously gained customers remain. |
| TC-009 | Player tries to pay missed upkeep later | Server rejects the payment. |
| TC-010 | Player draws during Phase 2 | Hand is replenished to six, not above six, unless a specific rule permits otherwise. |
| TC-011 | Non-active player attempts a normal action | Action is rejected and state is unchanged. |
| TC-012 | Player hires second waiter | Five coins are deducted and capacity increases by five according to the approved timing rule. |
| TC-013 | Player attempts to spend more coins than available | Action is rejected; balance never becomes negative. |
| TC-014 | Customer gain exceeds available capacity | Only the allowed number is gained; excess is discarded as required by the rule. |
| TC-015 | Player loses customers | Lost tokens are permanently removed from play. |
| TC-016 | Player uses hand reset twice | Second use is rejected. |
| TC-017 | Player uses hand reset | Hand is replaced with five cards and no card may be played that turn. |
| TC-018 | Player attempts to counter an Action card | Counter attempt is rejected. |
| TC-019 | Eligible Counter Event is played | It resolves in the event response window and does not consume the normal turn. |
| TC-020 | Player cannot pay a penalty | Player is eliminated as bankrupt; no negative balance is created. |
| TC-021 | Customer pool becomes empty | Final round is triggered and current round completes as specified. |
| TC-022 | Players tie on customers | Remaining coins determine the winner. |
| TC-023 | Client retries the same action ID | Action is applied at most once. |
| TC-024 | Player refreshes during a game | Player resumes the same seat and sees their own hand. |
| TC-025 | Player attempts to inspect another player's hand | No private card data is returned. |

---

## 15. Rulebook ambiguities requiring confirmation

The published rulebook provides the high-level rules, but some details are not fully specified in its text. These must be confirmed against the physical cards or publisher before the game engine is finalized.

| ID | Question / ambiguity | Why it matters |
|---|---|---|
| RQ-001 | What exactly defines a round, and when does the Event Deck card get revealed relative to each player's turn? | Determines turn/round orchestration and event timing. |
| RQ-002 | Does every player receive income at the end of every round before or after the Event card resolves? | Changes coin totals and event outcomes. |
| RQ-003 | The turn rule says draw until hand size is six, while the FAQ says a player who counters an event draws two cards. What is the exact counter-event hand replenishment timing and resulting hand size? | Prevents inconsistent hand sizes. |
| RQ-004 | Does the Event Deck reveal one event per round, and what happens when it is exhausted? | Required for deck lifecycle. |
| RQ-005 | What happens when the Mixed Deck is exhausted? Is the discard pile reshuffled, or does drawing stop? | Required for draw behavior. |
| RQ-006 | Are the listed four waiters the absolute maximum, and can Waiter cards or card effects change this? | Required for capacity and hiring validation. |
| RQ-007 | The FAQ says a newly hired waiter cannot be used until the following round. Precisely when does the extra capacity become active? | Determines capacity checks during the current round. |
| RQ-008 | If an Attraction grants customers while the player is at capacity or the central pool is low, how are partial gains handled? | Determines customer allocation. |
| RQ-009 | If the customer pool is depleted during a player's effect, does the final-round trigger happen immediately, and how is the current round boundary calculated? | Determines endgame timing. |
| RQ-010 | What happens to a bankrupt player's customers, coins, active Attractions, hand, and waiters? | Required for elimination and scoring. |
| RQ-011 | If all remaining players are eliminated or unable to continue, how does the game end? | Prevents a stuck game. |
| RQ-012 | What happens if a player disconnects during a turn or while an Event response is pending? | Required for fair multiplayer behavior. |
| RQ-013 | Is there a response deadline for Counter Events? If so, what happens when a player does not respond? | Required for event flow and possible timeouts. |
| RQ-014 | Are character abilities or starting bonuses part of the game? If so, what are their exact effects? | Character selection may affect setup or gameplay. |
| RQ-015 | Are there any additional tie-breakers beyond remaining coins? | Required for deterministic results. |
| RQ-016 | When a player has multiple Attractions, in what order are upkeep and customer effects resolved? | Order may affect affordability and capacity. |
| RQ-017 | Can a player choose the order of multiple upkeep payments/discards? | Could affect strategic outcomes. |
| RQ-018 | Does the hand reset discard all five cards only when the hand contains five, or the entire current hand regardless of size? | The rulebook describes discarding the entire hand of five cards; hand size may vary. |

**Implementation rule:** Until these questions are answered, isolate the relevant behavior behind explicit game-engine policies/configuration and mark it as unresolved. Do not quietly choose an interpretation and present it as an official rule.

---

## 16. Delivery plan

### Milestone 1 — Foundation and lobby

- Project setup and responsive design system.
- Guest session and nickname.
- Create/join private room.
- Room code and invitation link.
- Lobby, player seats, character selection, host start.

### Milestone 2 — Core game engine

- Game setup and server-side shuffling.
- Player resources and customer pool.
- Turn order and phase state machine.
- Draw, play, discard, upkeep, and waiter hiring.
- Customer capacity and coin calculations.
- Automated unit tests for state transitions and invariants.

### Milestone 3 — Card catalogue and events

- Transcribe and verify all physical card definitions.
- Implement Attraction and Action effects.
- Implement Event and Counter Event response flow.
- Implement hand reset, penalties, bankruptcy, and elimination.

### Milestone 4 — Multiplayer game UI

- Shared game table and player areas.
- Private hand and card interactions.
- Target selection and effect feedback.
- Real-time state synchronization and action log.
- Responsive mobile/tablet layouts.

### Milestone 5 — Recovery, endgame, and hardening

- Reconnect and game-state restoration.
- Final-round and scoring logic.
- Results screen.
- Security, concurrency, and duplicate-action tests.
- Cross-browser and mobile testing.
- Closed playtest with physical-game owners/experienced players.

---

## 17. Definition of done

The first release is done when:

- All P0 requirements are implemented.
- Every physical card included in the release has a verified digital definition and tested effect.
- All rulebook ambiguities that affect implementation have been resolved or explicitly excluded from the release with publisher approval.
- The server maintains all game-state invariants.
- Three to five players can complete a full game from room creation through final scoring.
- Reconnect, hidden-information, duplicate-action, and illegal-action tests pass.
- The experience is usable on desktop and mobile browsers.
- A playtest against the physical game confirms that the digital implementation follows the same rules and produces the same outcomes for equivalent actions.

---

## Appendix A — Official rulebook facts summarized

- Objective: finish with the most customers.
- Setup: players choose characters; Mixed, Event, and Waiter decks are prepared; each player draws five Mixed Deck cards, receives 20 coins, and starts with one waiter.
- Customer pool: 30 for three players, 40 for four, and 50 for five.
- First player is random; play proceeds clockwise.
- Turn phases: pay Attraction upkeep, draw to six cards, play one card, optionally hire waiters.
- Each waiter serves five customers; the listed hiring costs are 5, 10, and 15 coins for the second, third, and fourth waiters.
- Round income equals the player's current customer count.
- Fractions round up.
- Hand reset: once per game, discard the hand and draw five; no card play that turn.
- Action cards cannot be countered. Counter Events respond to global Events.
- Lost customers do not return to the central pool.
- The final round is triggered when the central customer pool is depleted; finish the current round so players receive equal turns.
- Highest customer count wins; remaining coins break a tie.
- A player unable to pay a penalty goes bankrupt and is eliminated.

**Reference:** [Brown Biscuit Games — Chai Dhaba Rulebook](https://brownbiscuitgames.com/pages/chai-dhaba-rulebook)

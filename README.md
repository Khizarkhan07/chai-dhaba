---
title: Chai Dhaba Online
emoji: ☕
colorFrom: yellow
colorTo: green
sdk: docker
app_port: 7860
pinned: false
---

# Chai Dhaba Online

Multiplayer browser version of the Chai Dhaba card game. 3–5 players, private rooms, no accounts.

## Run

```
npm install
npm start            # http://localhost:3000  (PORT=xxxx to change)
npm test             # rules engine tests
```

Create a room, share the invite link or 6-letter code, and the host starts once 3–5 players have joined.
For friends on other networks, host it anywhere that runs Node (or tunnel port 3000).
Rooms and games are saved to `data/rooms.json`, so a server restart or browser refresh resumes the game.

## Code

- `server/cards.js`: every card (text, cost, icons, copies), transcribed from the physical cards
- `server/engine.js`: authoritative rules engine (turns, phases, effects, events, scoring)
- `server/server.js`: HTTP + WebSocket rooms; hides other players' hands and deck order
- `public/`: browser client

## Rule decisions

From the designer:
- A round's income is paid **before** the round's Event card resolves.
- Empty Mixed or Event deck: reshuffle its discard pile and keep going.
- "Keep cards" = Attraction cards (Lockdown removes them all).
- Attractions never bring customers on the turn they are played. Your turn goes: pay upkeep → get customers → draw → play a card → hire waiters. This applies to "(Pay Once)" cards too: they cost their coins once when played, need no upkeep, and their customers arrive from your next turn. An upkeep card is paid when played and its upkeep is paid again at the start of your next turn, before its first customers arrive.
- Waiters come from a shared supply of 15.
- Bankruptcy: the player's customers are discarded (not returned to the pool); their cards go to the discard pile and can be reshuffled.
- Juma Hai Aaj event added. Its text is inferred from the Yahoudi Card: *no fighting (Phadda!) or stealing cards this round*.

Interpretations made while implementing (change in `server/engine.js` if needed):
- One Event is revealed at the end of each round (after everyone has had a turn). Timed effects (Network Error, Staff Raise, Road, Resignation, Juma, Milk) apply to the following round.
- Counter Event: the protected player draws 2 cards (not above 6).
- Steal: stolen customers that don't fit in the thief's seats leave the game.
- Forced coin losses (Police Bhata, Snatching, Food Poisoning, Unauthorized fine, Child Protection fine, Bhikari gang) cause bankruptcy if unaffordable. Either/or cards (Chef Slips, Kachra, Pay Bills, Load Shedding) let the player choose.
- Waiter Resign removes the target's most recently hired waiter if it serves fewer than 4 customers (that can be their only waiter). Re-hiring waiter #1 is free.
- Phadda!: the two players take turns choosing; if both continue, each pays 2 coins and the fight goes on; the first to stop gives the other 2 random cards.
- Broken Eggs bans playing egg recipes and stops active egg recipes producing for the next 2 rounds. Chef Joins Rivals doubles the target's current recipe upkeep; those cards can't be voluntarily discarded until one double upkeep is paid.
- Egg recipes: Omelette, Anda Ghotala, Anday Wala Burger. Milk recipe: Ek Cut Chai.
- Final round: when the pool empties, the round finishes, income and that round's Event resolve, then most customers wins (coins break ties).

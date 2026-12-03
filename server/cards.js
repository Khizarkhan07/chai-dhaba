'use strict';
// Card catalogue transcribed from the physical Chai Dhaba cards.
// Tags (card icons):
//   electric   = lightning triangle
//   government = building square
//   staff      = people triangle
//   recipe     = jug hexagon
//   star       = star diamond (facility upgrade)
//   kid        = Children at Work square
// `copies` = number of physical copies of that card in the deck.

const ATTRACTIONS = [
  { id: 'ludo_star', name: 'Ludo Star', sub: 'Game Available', cost: 2, customers: 4, tags: [], color: 'orange', text: 'Get 04 customers.' },
  { id: 'ro_plant', name: 'R.O Plant', sub: 'Install Water Dispensar', cost: 3, customers: 2, tags: ['star', 'kid'], color: 'teal', text: 'Get 02 customers.' },
  { id: 'digital_payment', name: 'Digital', sub: 'Payment System', cost: 3, customers: 2, tags: ['electric'], color: 'blue', text: 'Get 02 customers.' },
  { id: 'charging_station', name: 'Charging', sub: 'Station for Phones', cost: 8, customers: 6, tags: ['electric'], color: 'blue', text: 'Get 06 customers.' },
  { id: 'family_area', name: 'Family Area', sub: 'Pardey ka Intezam Hai', cost: 6, customers: 2, tags: [], color: 'orange', text: 'Get 02 customers.' },
  { id: 'cars_clean', name: 'Cars Clean', sub: 'Cham Chamati Gadi', cost: 4, customers: 3, tags: ['star', 'kid'], color: 'teal', text: 'Get 03 customers.' },
  { id: 'fairy_lights', name: 'Fairy', sub: 'Lights Installation', cost: 2, customers: 1, tags: ['electric'], color: 'blue', text: 'Get 01 customers.' },
  { id: 'clean_toilet', name: 'Clean Toilet', sub: 'Facility', cost: 3, customers: 2, tags: ['star', 'kid'], color: 'teal', text: 'Get 02 customers.' },
  { id: 'allow_udhar', name: 'Allow Udhar', sub: 'Kal Dedena Bhai', cost: 6, payOnce: true, everyRound: true, customers: 2, tags: [], color: 'orange', copies: 2, text: 'Get 02 customers every round without paying upkeeps.' },
  { id: 'student_discount', name: 'Student', sub: 'Discount', cost: 5, customers: 3, tags: [], color: 'orange', text: 'Get 03 customers.' },
  { id: 'omelette', name: 'Omelette', sub: 'Special', cost: 2, customers: 1, tags: ['recipe'], egg: true, color: 'red', text: 'Get 01 customers.' },
  { id: 'pan_cabin', name: 'Pan Cabin', sub: 'Install Pan & Cigarette Cabin', cost: 7, customers: 5, tags: ['star', 'kid'], color: 'teal', text: 'Get 05 customers.' },
  { id: 'anda_ghotala', name: 'Anda', sub: 'Ghotala', cost: 4, customers: 6, tags: ['recipe'], egg: true, color: 'red', text: 'Get 06 customers.' },
  { id: 'chana_salan', name: 'Chana', sub: 'Salan', cost: 2, customers: 2, tags: ['recipe'], color: 'red', text: 'Get 02 customers.' },
  { id: 'french_fries', name: 'French Fries', sub: 'Introduce a Stall', cost: 4, customers: 3, halfUpkeep: true, tags: ['recipe'], color: 'red', text: 'Get 03 customers and only pay half the Coins in the upcoming rounds.' },
  { id: 'free_wifi', name: 'Free WiFi', sub: 'Installation', cost: 10, payOnce: true, customers: 0, stealEach: 1, tags: ['electric'], color: 'blue', text: 'Steal 01 customer from each player.' },
  { id: 'chicken_cheese_paratha', name: 'Chicken', sub: 'Cheese Paratha', cost: 3, customers: 2, tags: ['recipe'], color: 'red', text: 'Get 02 customers.' },
  { id: 'kahwa', name: 'Kahwa', sub: 'With Gudh', cost: 4, customers: 4, tags: ['recipe'], color: 'red', text: 'Get 04 customers.' },
  { id: 'influencer', name: 'Influencer', sub: 'Meetup', cost: 10, customers: 7, tags: [], color: 'orange', copies: 2, text: 'Get 07 customers.' },
  { id: 'anday_wala_burger', name: 'Anday Wala', sub: 'Burger', cost: 3, customers: 2, tags: ['recipe'], egg: true, color: 'red', text: 'Get 02 customers.' },
  { id: 'malish_wala', name: 'Malish Wala', sub: 'Thakan Door', cost: 3, customers: 3, tags: [], color: 'orange', text: 'Get 03 customers.' },
  { id: 'ek_cut', name: 'Ek Cut', sub: 'Chai', cost: 2, payOnce: true, everyRound: true, customers: 1, tags: ['recipe'], milk: true, color: 'red', copies: 2, text: 'Get 01 customer every round.' },
  { id: 'tv_cricket', name: 'TV For', sub: 'A Cricket Match', cost: 6, customers: 7, tags: ['electric'], color: 'blue', text: 'Get 07 customers.' },
  { id: 'billboard', name: 'Billboard', sub: 'Advertisement', cost: 3, payOnce: true, everyRound: true, customers: 2, tags: [], color: 'orange', text: 'Get 02 customers every round without paying upkeeps.' },
  { id: 'lacha_paratha', name: 'Lacha', sub: 'Paratha', cost: 2, customers: 1, tags: ['recipe'], color: 'red', text: 'Get 01 customers.' },
].map(c => ({ ...c, type: 'attraction' }));

// target kinds:
//   opponent          - one other active player
//   opponentRecipe    - one other player with an active recipe card
//   opponentRecipeCard- one other player + one of their active recipe cards
//   opponentRecipeCards2 - one other player + up to two of their active recipe cards
//   twoPlayers        - any two different active players (may include yourself)
//   twoOpponentsCard  - two other players + one active card of each
//   opponentWaiter    - one other player whose last waiter serves fewer than 4 customers
const ACTIONS = [
  { id: 'gas_cylinder', name: 'Gas Cylinder', sub: 'Leakage', tags: [], color: 'blue', target: 'opponent', text: 'Your opponent lose 02 customers.' },
  { id: 'chef_slips', name: 'Chef Slips', sub: 'In the Kitchen', tags: [], color: 'blue', target: 'opponent', text: 'Your opponent lose a turn OR pay 04 Coins for the treatment.' },
  { id: 'pay_bills', name: 'Pay Bills', sub: 'Electricity Bill', tags: ['electric'], color: 'lightblue', target: 'opponent', text: 'Your opponent pay electricity bill (05 Coins) OR they discard every active card with ⚡.' },
  { id: 'wrong_order', name: 'Wrong', sub: 'Order', tags: ['recipe'], color: 'red', target: 'opponent', text: 'Your opponent lose half the customers if gained through any recipe card in this or previous round.' },
  { id: 'broken_eggs', name: 'Broken', sub: 'Eggs in a Crate', tags: ['recipe'], color: 'red', target: 'opponentRecipeCard', text: 'Dismiss one recipe card of your opponent and restrict using any recipe card which has egg, for the next 02 rounds.' },
  { id: 'baal_nikla', name: 'Baal Nikla', sub: 'Khany Mai Se', tags: ['recipe'], steal: true, color: 'red', target: 'opponentRecipe', text: 'Steal 01 Customer from anyone who has an active recipe card.' },
  { id: 'chef_joins_rivals', name: 'Chef', sub: 'Joins Rivals', tags: ['recipe'], color: 'red', target: 'opponentRecipe', text: "Active recipe cards will cost double. Customers stay the same. A recipe card can't be discarded until double upkeeps are paid." },
  { id: 'snatching', name: 'Snatching', sub: 'Nikalo Sab Pyary Bhai', tags: [], color: 'blue', copies: 2, target: 'opponent', text: 'Your opponent lose 04 coins & 02 customers.' },
  { id: 'police_bhata', name: 'Police Bhata', sub: 'Kharcha Pani', tags: [], color: 'blue', target: 'opponent', text: 'Pay 04 Coins to the police.' },
  { id: 'rats', name: 'Rats', sub: 'In the Kitchen', tags: ['recipe'], color: 'red', target: 'opponentRecipeCards2', text: 'Dismiss two active recipe cards of any one player.' },
  { id: 'unauthorized', name: 'Unauthorized', sub: 'Sitting Area Extension', tags: [], color: 'blue', target: 'opponent', text: 'Choose a rival to make them pay the fine for the number of customers sitting. You get half of the fine money (Coins) for reporting.' },
  { id: 'phadda', name: 'Phadda!', sub: 'Ladna Tu Padega', tags: [], fight: true, color: 'blue', copies: 2, target: 'twoPlayers', text: 'Place this card between two players to start a fight. They can continue by each paying 2 Coins, or end it if one player gives the other player 2 random cards.' },
  { id: 'hartaal', name: 'Hartaal', sub: 'Shutter Down', tags: [], color: 'blue', target: 'twoOpponentsCard', text: 'Attack any two players to make them lose one active card each.' },
  { id: 'child_protection', name: 'Child', sub: 'Protection Authority', tags: ['star'], color: 'teal', copies: 2, target: 'opponent', text: 'Fine a player 3 Coins and discard their Children at Work card if it is active.' },
  { id: 'no_parking', name: 'No Parking', sub: 'Park Somewhere Else', tags: [], color: 'blue', target: 'opponent', text: 'Your opponent can get no customers in this or next round.' },
  { id: 'kachra', name: 'Kachra', sub: 'In Front of Dhaba', tags: [], color: 'blue', target: 'opponent', text: 'Spend 03 Coins to clean the trash or lose 01 customer.' },
  { id: 'disconnected', name: 'Disconnected', sub: 'Connection Cut', tags: ['electric'], color: 'lightblue', target: 'opponent', text: 'Your opponent lose every active card with ⚡, immediately.' },
  { id: 'waiter_resign', name: 'Waiter Resign', sub: 'Mid Service', tags: [], color: 'blue', target: 'opponentWaiter', text: 'Choose an opponent to dismiss their waiter with less than 4 customers.' },
  { id: 'charsi', name: 'Charsi', sub: 'Creates a Scene', tags: [], color: 'blue', target: 'opponent', text: 'Your opponent lose 03 customers.' },
  { id: 'bad_review', name: 'Bad Review', sub: 'By a Food Vlogger', tags: [], steal: true, color: 'blue', target: 'opponent', text: 'Steal 03 customers from any one player.' },
  { id: 'food_poisoning', name: 'Food', sub: 'Poisoning', tags: [], color: 'blue', target: 'opponent', text: 'Your opponent lose 01 customer and 01 coin.' },
].map(c => ({ ...c, type: 'action' }));

// `counters`: a tag (government/electric/staff) or a specific event id.
const COUNTERS = [
  { id: 'bribe', name: 'Bribe', sub: 'Chai Pani', counters: 'government', tags: ['government'], copies: 3, text: 'Counter any event card that involves the goverment instantly.' },
  { id: 'choki_daar', name: 'Choki Daar', sub: 'Bhikari Bhagao', counters: 'attacked', tags: [], text: 'Counter "Bhikari Gang Attack" instantly with no effect.' },
  { id: 'generator_on', name: 'Generator On', sub: 'Backup Hai', counters: 'electric', tags: ['electric'], copies: 2, text: 'Counter any Electical event card instantly and get no effect.' },
  { id: 'yahoudi_card', name: 'Yahoudi Card', sub: 'Me Tu Yahoudi Hon', counters: 'juma', tags: [], text: 'Counter "Juma Hai Aaj" event and you will be free to fight and steal.' },
  { id: 'new_staff', name: 'New Staff', sub: 'Naya Waiter Naya Chef', counters: 'staff', tags: ['staff'], copies: 2, text: 'Counter any event in which the staff causes trouble.' },
].map(c => ({ ...c, type: 'counter' }));

const EVENTS = [
  { id: 'on_leave', name: 'On Leave', sub: 'Waiter Chuti Per Hai', tags: ['staff'], text: 'Waiter hired in the prev. round goes on a leave for two rounds.' },
  { id: 'network_error', name: 'Network', sub: 'Error', tags: ['electric'], text: 'All active or non active cards with ⚡ will have no effect but Coins will still due.' },
  { id: 'attacked', name: 'Attacked!', sub: 'By the Bhikari Gang', tags: [], text: 'Pay 04 Coins to get rid of the Bhikari gang.' },
  { id: 'load_shedding', name: 'Load', sub: 'Shedding', tags: ['electric'], text: 'Lose a turn or pay 05 Coins to turn on the generator.' },
  { id: 'milk_contamination', name: 'Milk', sub: 'Contamination', tags: ['government'], text: 'Recipe cards which has "milk" cannot be played, and active ones will be discarded.' },
  { id: 'lockdown', name: 'Lockdown', sub: 'By the Goverment', tags: ['government'], copies: 2, text: 'Remove all keep cards.' },
  { id: 'staff_raise', name: 'Staff', sub: 'Demands a Raise', tags: ['staff'], text: 'Price of a waiter is 3x in this round for anyone who is hiring.' },
  { id: 'road_construction', name: 'Road', sub: 'Under-Construction', tags: ['government'], text: 'Customers are stuck! Only 02 can be gained in this round.' },
  { id: 'resignation', name: 'Resignation', sub: 'Letter From the Chef', tags: ['staff'], text: 'No recipe cards can be played except the ones active already.' },
  // Added at the designer's request. Its text is inferred from the Yahoudi Card
  // ("Counter 'Juma Hai Aaj' event and you will be free to fight and steal").
  { id: 'juma', name: 'Juma Hai Aaj', sub: 'Jumma Mubarak', tags: [], text: 'No fighting or stealing this round: Phadda! and cards that steal customers cannot be played.' },
].map(c => ({ ...c, type: 'event' }));

const CARDS = {};
for (const c of [...ATTRACTIONS, ...ACTIONS, ...COUNTERS, ...EVENTS]) CARDS[c.id] = c;

function expand(list) {
  const out = [];
  for (const c of list) for (let i = 0; i < (c.copies || 1); i++) out.push(c.id);
  return out;
}

const MIXED_DECK = expand([...ATTRACTIONS, ...ACTIONS, ...COUNTERS]);
const EVENT_DECK = expand(EVENTS);

module.exports = { CARDS, ATTRACTIONS, ACTIONS, COUNTERS, EVENTS, MIXED_DECK, EVENT_DECK };

const SHOE_DECKS = 6;
const SHUFFLE_AT = 78;
const MAX_HANDS = 4;
const STARTING_BANKROLL = 1000;
const MIN_BET = 25;
const MAX_BET = 1000;
const DEAL_DELAY_MS = 160;
let nextCardId = 1;
const seenCardIds = new Set();

const suits = [
  { symbol: "S", color: "black" },
  { symbol: "H", color: "red" },
  { symbol: "D", color: "red" },
  { symbol: "C", color: "black" },
];
const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

const aiTemplates = [
  {
    name: "Maya",
    style: "By the book",
    bet: (bankroll) => Math.min(50, bankroll),
    move: (hand, dealer, legal) => basicStrategyMove(hand, dealer, legal),
  },
  {
    name: "Graham",
    style: "Cautious grinder",
    bet: (bankroll) => Math.min(25, bankroll),
    move: cautiousMove,
  },
  {
    name: "Rico",
    style: "Action hunter",
    bet: (bankroll) => Math.min(bankroll, bankroll >= 300 ? 100 : 25),
    move: aggressiveMove,
  },
  {
    name: "June",
    style: "Pattern chaser",
    bet: (bankroll) => Math.min(bankroll, Math.random() < 0.25 ? 100 : 25),
    move: mixedMove,
  },
];

const state = {
  mode: "trainer",
  bettingEnabled: false,
  aiEnabled: false,
  shoe: [],
  dealer: [],
  hands: [],
  activeHandIndex: 0,
  roundActive: false,
  isDealing: false,
  dealerRevealed: false,
  bankroll: STARTING_BANKROLL,
  currentBet: 0,
  aiPlayers: [],
  stats: {
    wins: 0,
    losses: 0,
    pushes: 0,
    correct: 0,
    incorrect: 0,
  },
};

const el = {
  modeScreen: document.querySelector("#mode-screen"),
  modeButtons: document.querySelectorAll("[data-mode]"),
  modeLabel: document.querySelector("#mode-label"),
  bettingPanel: document.querySelector("#betting-panel"),
  bankrollCount: document.querySelector("#bankroll-count"),
  currentBetCount: document.querySelector("#current-bet-count"),
  chipButtons: document.querySelectorAll("[data-chip]"),
  clearBet: document.querySelector("#clear-bet-button"),
  aiArea: document.querySelector("#ai-area"),
  aiPlayers: document.querySelector("#ai-players"),
  shoeCount: document.querySelector("#shoe-count"),
  winsCount: document.querySelector("#wins-count"),
  lossesCount: document.querySelector("#losses-count"),
  pushesCount: document.querySelector("#pushes-count"),
  correctCount: document.querySelector("#correct-count"),
  incorrectCount: document.querySelector("#incorrect-count"),
  accuracyCount: document.querySelector("#accuracy-count"),
  dealerTotal: document.querySelector("#dealer-total"),
  dealerCards: document.querySelector("#dealer-cards"),
  playerHands: document.querySelector("#player-hands"),
  activeHandLabel: document.querySelector("#active-hand-label"),
  feedback: document.querySelector("#feedback"),
  deal: document.querySelector("#deal-button"),
  hit: document.querySelector("#hit-button"),
  stand: document.querySelector("#stand-button"),
  double: document.querySelector("#double-button"),
  split: document.querySelector("#split-button"),
};

el.modeButtons.forEach((button) => {
  button.addEventListener("click", () => selectMode(button.dataset.mode));
});
el.chipButtons.forEach((button) => {
  button.addEventListener("click", () => addChip(Number(button.dataset.chip)));
});
el.clearBet.addEventListener("click", clearBet);
el.deal.addEventListener("click", dealRound);
el.hit.addEventListener("click", () => takeAction("H"));
el.stand.addEventListener("click", () => takeAction("S"));
el.double.addEventListener("click", () => takeAction("D"));
el.split.addEventListener("click", () => takeAction("P"));

function selectMode(mode) {
  state.mode = mode;
  state.bettingEnabled = mode !== "trainer";
  state.aiEnabled = mode === "table";
  state.bankroll = STARTING_BANKROLL;
  state.currentBet = state.bettingEnabled ? MIN_BET : 0;
  state.aiPlayers = state.aiEnabled ? createAiPlayers() : [];
  state.hands = [];
  state.dealer = [];
  state.roundActive = false;
  state.isDealing = false;
  state.dealerRevealed = false;
  resetStats();

  document.body.dataset.mode = mode;
  el.modeScreen.classList.add("hidden");
  el.bettingPanel.hidden = !state.bettingEnabled;
  el.aiArea.hidden = !state.aiEnabled;
  el.modeLabel.textContent = modeLabel(mode);
  setFeedback(openingMessage(), "neutral");
  render();
}

function resetStats() {
  state.stats = {
    wins: 0,
    losses: 0,
    pushes: 0,
    correct: 0,
    incorrect: 0,
  };
}

function modeLabel(mode) {
  if (mode === "betting") return "Mode 2: Betting Trainer";
  if (mode === "table") return "Mode 3: Full Table";
  return "Mode 1: Strategy Trainer";
}

function openingMessage() {
  if (state.mode === "betting") return "Pick a bet, then deal. Minimum bet is $25.";
  if (state.mode === "table") return "Pick a bet, then deal into a full table with four AI players.";
  return "Start a hand to practice casino-style basic strategy.";
}

function createAiPlayers() {
  return aiTemplates.map((template) => ({
    ...template,
    bankroll: STARTING_BANKROLL,
    currentBet: 0,
    hands: [],
  }));
}

function addChip(amount) {
  if (!state.bettingEnabled || state.roundActive) return;
  const nextBet = state.currentBet + amount;
  state.currentBet = Math.min(nextBet, MAX_BET, state.bankroll);
  render();
}

function clearBet() {
  if (!state.bettingEnabled || state.roundActive) return;
  state.currentBet = 0;
  render();
}

function createShoe() {
  const shoe = [];
  for (let deck = 0; deck < SHOE_DECKS; deck += 1) {
    for (const suit of suits) {
      for (const rank of ranks) {
        shoe.push({ id: nextCardId, rank, suit: suit.symbol, color: suit.color });
        nextCardId += 1;
      }
    }
  }
  return shuffle(shoe);
}

function shuffle(cards) {
  const shuffled = [...cards];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function draw() {
  if (state.shoe.length === 0) {
    state.shoe = createShoe();
  }
  return state.shoe.pop();
}

function makeHand(cards = [], fromSplit = false, bet = 0) {
  return {
    cards,
    fromSplit,
    bet,
    doubled: false,
    done: false,
    busted: false,
    result: null,
  };
}

async function dealRound() {
  if (state.isDealing) return;

  if (state.bettingEnabled && !canDealBet()) {
    setFeedback("Place a bet between $25 and $1,000 before dealing.", "incorrect");
    return;
  }

  if (state.shoe.length < SHUFFLE_AT) {
    state.shoe = createShoe();
  }

  state.dealer = [];
  state.hands = [makeHand([], false, state.bettingEnabled ? state.currentBet : 0)];
  state.activeHandIndex = 0;
  state.roundActive = true;
  state.isDealing = true;
  state.dealerRevealed = false;
  setFeedback("Dealing...", "neutral");

  if (state.bettingEnabled) {
    state.bankroll -= state.currentBet;
    prepareAiBets();
  }

  render();

  const participants = tableParticipants();
  for (const participant of participants) {
    await dealCard(() => participant.hands[0].cards.push(draw()));
  }
  await dealCard(() => state.dealer.push(draw()));
  for (const participant of participants) {
    await dealCard(() => participant.hands[0].cards.push(draw()));
  }
  await dealCard(() => state.dealer.push(draw()));

  state.isDealing = false;

  const playerBlackjack = isBlackjack(state.hands[0].cards);
  const dealerBlackjack = isBlackjack(state.dealer);

  if (dealerBlackjack || (playerBlackjack && !state.aiEnabled)) {
    state.dealerRevealed = true;
    state.hands[0].done = true;
    state.roundActive = false;
    settleRound();
    setFeedback(`Initial hand: player ${handValue(state.hands[0].cards).best}, dealer shows ${state.dealer[0].rank}. ${roundSummary()}`, "neutral");
  } else if (playerBlackjack) {
    state.hands[0].done = true;
    finishTableRound();
    setFeedback(`Blackjack. ${roundSummary()}`, "correct");
  } else {
    setFeedback(`Dealer shows ${state.dealer[0].rank}. Choose the best basic-strategy move.`, "neutral");
  }

  render();
}

async function dealCard(placeCard) {
  placeCard();
  render();
  await sleep(DEAL_DELAY_MS);
}

function sleep(ms) {
  return new Promise((resolve) => globalThis.setTimeout(resolve, ms));
}

function canDealBet() {
  return state.currentBet >= MIN_BET && state.currentBet <= MAX_BET && state.currentBet <= state.bankroll;
}

function prepareAiBets() {
  state.aiPlayers.forEach((player) => {
    const bet = Math.max(0, Math.min(player.bet(player.bankroll), MAX_BET, player.bankroll));
    player.currentBet = bet >= MIN_BET ? bet : 0;
    player.bankroll -= player.currentBet;
    player.hands = [makeHand([], false, player.currentBet)];
  });
}

function tableParticipants() {
  const aiParticipants = state.aiEnabled
    ? state.aiPlayers.filter((player) => player.currentBet >= MIN_BET)
    : [];
  return [...aiParticipants, { hands: state.hands }];
}

function takeAction(action) {
  if (!state.roundActive) return;

  const hand = activeHand();
  const legal = legalActions(hand);
  if (!legal.includes(action)) {
    setFeedback(`${actionName(action)} is not available on this hand.`, "incorrect");
    return;
  }

  const bestMove = basicStrategyMove(hand, state.dealer[0], legal);
  const didCorrectMove = action === bestMove;
  if (didCorrectMove) {
    state.stats.correct += 1;
  } else {
    state.stats.incorrect += 1;
  }

  const message = didCorrectMove
    ? `Correct: ${actionName(action)} is the basic-strategy play.`
    : `Incorrect: basic strategy says ${actionName(bestMove)}, not ${actionName(action)}.`;

  if (action === "H") hit(hand);
  if (action === "S") stand(hand);
  if (action === "D") double(hand, "player");
  if (action === "P") splitPlayerHand();

  if (hand.busted) {
    advanceHand();
  } else if (action === "S" || action === "D") {
    advanceHand();
  }

  if (state.roundActive && allPlayerHandsDone()) {
    finishTableRound();
  }

  setFeedback(state.roundActive ? message : `${message} ${roundSummary()}`, didCorrectMove ? "correct" : "incorrect");
  render();
}

function hit(hand) {
  hand.cards.push(draw());
  const value = handValue(hand.cards);
  if (value.best > 21) {
    hand.busted = true;
    hand.done = true;
  }
}

function stand(hand) {
  hand.done = true;
}

function double(hand, owner) {
  if (state.bettingEnabled && owner === "player") {
    state.bankroll -= hand.bet;
  }
  if (state.bettingEnabled && owner && owner !== "player") {
    owner.bankroll -= hand.bet;
  }
  hand.bet *= 2;
  hand.cards.push(draw());
  hand.doubled = true;
  hand.done = true;
  if (handValue(hand.cards).best > 21) {
    hand.busted = true;
  }
}

function splitPlayerHand() {
  if (state.bettingEnabled) {
    state.bankroll -= activeHand().bet;
  }
  splitHand(state.hands, state.activeHandIndex);
}

function splitHand(hands, index) {
  const hand = hands[index];
  const [first, second] = hand.cards;
  hands.splice(
    index,
    1,
    makeHand([first, draw()], true, hand.bet),
    makeHand([second, draw()], true, hand.bet),
  );
}

function advanceHand() {
  const nextIndex = state.hands.findIndex((hand, index) => index > state.activeHandIndex && !hand.done);
  state.activeHandIndex = nextIndex === -1 ? state.hands.length - 1 : nextIndex;
}

function finishTableRound() {
  playAiPlayers();
  finishDealer();
}

function playAiPlayers() {
  if (!state.aiEnabled) return;

  state.aiPlayers.forEach((player) => {
    for (let index = 0; index < player.hands.length; index += 1) {
      let hand = player.hands[index];
      while (!hand.done) {
        const legal = legalActions(hand, player, player.hands);
        const action = player.move(hand, state.dealer[0], legal);
        if (action === "P" && legal.includes("P")) {
          player.bankroll -= hand.bet;
          splitHand(player.hands, index);
          hand = player.hands[index];
        } else if (action === "D" && legal.includes("D")) {
          double(hand, player);
        } else if (action === "S") {
          stand(hand);
        } else {
          hit(hand);
        }
      }
    }
  });
}

function finishDealer() {
  state.dealerRevealed = true;

  if (anyLiveHand()) {
    while (dealerShouldHit(state.dealer)) {
      state.dealer.push(draw());
    }
  }

  state.roundActive = false;
  settleRound();
}

function anyLiveHand() {
  const playerLive = state.hands.some((hand) => !hand.busted);
  const aiLive = state.aiEnabled && state.aiPlayers.some((player) => player.hands.some((hand) => !hand.busted));
  return playerLive || aiLive;
}

function settleRound() {
  settleHands(state.hands, "player");
  if (state.aiEnabled) {
    state.aiPlayers.forEach((player) => settleHands(player.hands, player));
  }
}

function settleHands(hands, owner) {
  const dealerTotal = handValue(state.dealer).best;
  const dealerBust = dealerTotal > 21;
  const dealerBlackjack = isBlackjack(state.dealer);

  hands.forEach((hand) => {
    if (hand.result) return;

    const result = handResult(hand, dealerTotal, dealerBust, dealerBlackjack);
    hand.result = result;

    if (owner === "player") {
      if (result === "win") state.stats.wins += 1;
      if (result === "loss") state.stats.losses += 1;
      if (result === "push") state.stats.pushes += 1;
      payHand(hand, state);
    } else {
      payHand(hand, owner);
    }
  });
}

function handResult(hand, dealerTotal, dealerBust, dealerBlackjack) {
  const playerTotal = handValue(hand.cards).best;
  const playerBlackjack = isBlackjack(hand.cards) && !hand.fromSplit;

  if (hand.busted || playerTotal > 21) return "loss";
  if (playerBlackjack && !dealerBlackjack) return "win";
  if (dealerBlackjack && !playerBlackjack) return "loss";
  if (dealerBust) return "win";
  if (playerTotal > dealerTotal) return "win";
  if (playerTotal < dealerTotal) return "loss";
  return "push";
}

function payHand(hand, owner) {
  if (!state.bettingEnabled || !hand.bet) return;

  if (hand.result === "push") {
    owner.bankroll += hand.bet;
  } else if (hand.result === "win") {
    const blackjackPayout = isBlackjack(hand.cards) && !hand.fromSplit ? 2.5 : 2;
    owner.bankroll += hand.bet * blackjackPayout;
  }
}

function roundSummary() {
  const counts = state.hands.reduce(
    (summary, hand) => {
      if (hand.result === "win") summary.wins += 1;
      if (hand.result === "loss") summary.losses += 1;
      if (hand.result === "push") summary.pushes += 1;
      return summary;
    },
    { wins: 0, losses: 0, pushes: 0 },
  );
  return `Round result: ${counts.wins} win${plural(counts.wins)}, ${counts.losses} ${lossWord(counts.losses)}, ${counts.pushes} ${pushWord(counts.pushes)}.`;
}

function allPlayerHandsDone() {
  return state.hands.every((hand) => hand.done);
}

function activeHand() {
  return state.hands[state.activeHandIndex];
}

function legalActions(hand, owner = "player", hands = state.hands) {
  if (!state.roundActive || hand.done) return [];

  const actions = ["H", "S"];
  if (hand.cards.length === 2 && canAfford(owner, hand.bet)) actions.push("D");
  if (canSplit(hand, owner, hands)) actions.push("P");
  return actions;
}

function canAfford(owner, amount) {
  if (!state.bettingEnabled) return true;
  if (owner === "player") return state.bankroll >= amount;
  return owner.bankroll >= amount;
}

function canSplit(hand, owner = "player", hands = state.hands) {
  return (
    hand.cards.length === 2 &&
    hands.length < MAX_HANDS &&
    pairRank(hand.cards[0]) === pairRank(hand.cards[1]) &&
    canAfford(owner, hand.bet)
  );
}

function basicStrategyMove(hand, dealerUpCard, legal) {
  const dealer = dealerValue(dealerUpCard);

  if (legal.includes("P")) {
    const splitMove = pairStrategy(pairRank(hand.cards[0]), dealer);
    if (splitMove === "P") return "P";
  }

  const value = handValue(hand.cards);
  const move = value.soft && hand.cards.some((card) => card.rank === "A")
    ? softStrategy(value.best, dealer)
    : hardStrategy(value.best, dealer);

  if (move === "D" && !legal.includes("D")) return "H";
  return move;
}

function cautiousMove(hand, dealerUpCard, legal) {
  const dealer = dealerValue(dealerUpCard);
  const value = handValue(hand.cards);
  if (legal.includes("P") && ["A", "8"].includes(pairRank(hand.cards[0]))) return "P";
  if (legal.includes("D") && value.best === 11 && dealer !== 11) return "D";
  if (!value.soft && value.best >= 15) return "S";
  if (!value.soft && value.best >= 12 && dealer >= 2 && dealer <= 6) return "S";
  return "H";
}

function aggressiveMove(hand, dealerUpCard, legal) {
  const dealer = dealerValue(dealerUpCard);
  const value = handValue(hand.cards);
  if (legal.includes("P") && ["A", "8", "9", "7", "3", "2"].includes(pairRank(hand.cards[0]))) return "P";
  if (legal.includes("D") && !value.soft && value.best >= 8 && value.best <= 11 && dealer <= 10) return "D";
  if (value.soft && value.best <= 18) return "H";
  if (!value.soft && value.best <= 16) return "H";
  return "S";
}

function mixedMove(hand, dealerUpCard, legal) {
  if (Math.random() < 0.75) return basicStrategyMove(hand, dealerUpCard, legal);
  return legal[Math.floor(Math.random() * legal.length)];
}

function pairStrategy(pair, dealer) {
  if (pair === "A" || pair === "8") return "P";
  if (pair === "10" || pair === "5") return null;
  if (pair === "9") return [2, 3, 4, 5, 6, 8, 9].includes(dealer) ? "P" : null;
  if (pair === "7") return dealer >= 2 && dealer <= 7 ? "P" : null;
  if (pair === "6") return dealer >= 2 && dealer <= 6 ? "P" : null;
  if (pair === "4") return dealer === 5 || dealer === 6 ? "P" : null;
  if (pair === "3" || pair === "2") return dealer >= 2 && dealer <= 7 ? "P" : null;
  return null;
}

function softStrategy(total, dealer) {
  if (total >= 19) return "S";
  if (total === 18) {
    if (dealer >= 3 && dealer <= 6) return "D";
    if (dealer === 2 || dealer === 7 || dealer === 8) return "S";
    return "H";
  }
  if (total === 17) return dealer >= 3 && dealer <= 6 ? "D" : "H";
  if (total === 16 || total === 15) return dealer >= 4 && dealer <= 6 ? "D" : "H";
  if (total === 14 || total === 13) return dealer === 5 || dealer === 6 ? "D" : "H";
  return "H";
}

function hardStrategy(total, dealer) {
  if (total >= 17) return "S";
  if (total >= 13 && total <= 16) return dealer >= 2 && dealer <= 6 ? "S" : "H";
  if (total === 12) return dealer >= 4 && dealer <= 6 ? "S" : "H";
  if (total === 11) return "D";
  if (total === 10) return dealer >= 2 && dealer <= 9 ? "D" : "H";
  if (total === 9) return dealer >= 3 && dealer <= 6 ? "D" : "H";
  return "H";
}

function handValue(cards) {
  let total = cards.reduce((sum, card) => sum + cardValue(card), 0);
  let aces = cards.filter((card) => card.rank === "A").length;
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return { best: total, soft: aces > 0 };
}

function cardValue(card) {
  if (card.rank === "A") return 11;
  if (["K", "Q", "J"].includes(card.rank)) return 10;
  return Number(card.rank);
}

function dealerValue(card) {
  if (card.rank === "A") return 11;
  return Math.min(cardValue(card), 10);
}

function pairRank(card) {
  return card.rank === "J" || card.rank === "Q" || card.rank === "K" ? "10" : card.rank;
}

function isBlackjack(cards) {
  return cards.length === 2 && handValue(cards).best === 21;
}

function dealerShouldHit(cards) {
  const value = handValue(cards);
  return value.best < 17;
}

function actionName(action) {
  return {
    H: "hit",
    S: "stand",
    D: "double",
    P: "split",
  }[action];
}

function setFeedback(message, type) {
  el.feedback.textContent = message;
  el.feedback.className = `feedback ${type}`;
}

function render() {
  renderStats();
  renderDealer();
  renderAiPlayers();
  renderHands();
  renderButtons();
}

function renderStats() {
  el.shoeCount.textContent = state.shoe.length;
  el.winsCount.textContent = state.stats.wins;
  el.lossesCount.textContent = state.stats.losses;
  el.pushesCount.textContent = state.stats.pushes;
  el.correctCount.textContent = state.stats.correct;
  el.incorrectCount.textContent = state.stats.incorrect;
  el.accuracyCount.textContent = `${accuracyPercent()}%`;
  el.bankrollCount.textContent = formatMoney(state.bankroll);
  el.currentBetCount.textContent = formatMoney(state.currentBet);
}

function renderDealer() {
  el.dealerCards.innerHTML = "";
  state.dealer.forEach((card, index) => {
    const hidden = index === 1 && !state.dealerRevealed;
    el.dealerCards.appendChild(renderCard(card, hidden));
  });

  if (state.dealer.length === 0) {
    el.dealerTotal.textContent = "";
  } else if (state.dealerRevealed) {
    el.dealerTotal.textContent = `Total ${handValue(state.dealer).best}`;
  } else {
    el.dealerTotal.textContent = `Showing ${displayCard(state.dealer[0])}`;
  }
}

function renderAiPlayers() {
  el.aiPlayers.innerHTML = "";
  if (!state.aiEnabled) return;

  state.aiPlayers.forEach((player) => {
    const playerEl = document.createElement("article");
    playerEl.className = "ai-player";
    playerEl.innerHTML = `
      <div class="ai-meta">
        <span>${player.name}</span>
        <span>${formatMoney(player.bankroll)}</span>
      </div>
      <div class="ai-meta">
        <span>${player.style}</span>
        <span>Bet ${formatMoney(player.currentBet)}</span>
      </div>
    `;

    player.hands.forEach((hand, index) => {
      const handEl = document.createElement("div");
      const status = hand.result ? resultLabel(hand.result) : hand.busted ? "Bust" : hand.done ? "Done" : `Total ${handValue(hand.cards).best}`;
      handEl.className = "ai-hand";
      handEl.innerHTML = `<div class="ai-meta"><span>Hand ${index + 1}</span><span>${status}</span></div>`;
      const cardsEl = document.createElement("div");
      cardsEl.className = "cards";
      hand.cards.forEach((card) => cardsEl.appendChild(renderCard(card)));
      handEl.appendChild(cardsEl);
      playerEl.appendChild(handEl);
    });

    el.aiPlayers.appendChild(playerEl);
  });
}

function renderHands() {
  el.playerHands.innerHTML = "";
  state.hands.forEach((hand, index) => {
    const handEl = document.createElement("article");
    handEl.className = [
      "hand",
      index === state.activeHandIndex && state.roundActive ? "active" : "",
      hand.done ? "done" : "",
    ].join(" ");

    const total = handValue(hand.cards).best;
    const betText = state.bettingEnabled ? ` | ${formatMoney(hand.bet)}` : "";
    const status = hand.result ? resultLabel(hand.result) : hand.busted ? "Bust" : hand.doubled ? "Doubled" : hand.done ? "Done" : `Total ${total}`;
    handEl.innerHTML = `
      <div class="hand-header">
        <span>Hand ${index + 1}${betText}</span>
        <span>${status}</span>
      </div>
    `;

    const cardsEl = document.createElement("div");
    cardsEl.className = "cards";
    hand.cards.forEach((card) => cardsEl.appendChild(renderCard(card)));
    handEl.appendChild(cardsEl);
    el.playerHands.appendChild(handEl);
  });

  if (!state.roundActive) {
    el.activeHandLabel.textContent = state.hands.length ? "Round complete" : "";
  } else {
    el.activeHandLabel.textContent = `Playing hand ${state.activeHandIndex + 1}`;
  }
}

function renderCard(card, hidden = false) {
  const cardEl = document.createElement("div");
  cardEl.className = hidden ? "card back" : `card ${card.color}`;
  if (hidden) return cardEl;
  if (!seenCardIds.has(card.id)) {
    cardEl.classList.add("dealt");
    seenCardIds.add(card.id);
  }

  cardEl.innerHTML = `
    <span class="rank">${card.rank}</span>
    <span class="pip">${card.suit}</span>
    <span class="suit">${card.suit}</span>
  `;
  return cardEl;
}

function renderButtons() {
  const legal = state.roundActive ? legalActions(activeHand()) : [];
  el.deal.disabled = state.isDealing || state.roundActive || (state.bettingEnabled && !canDealBet());
  el.hit.disabled = state.isDealing || !legal.includes("H");
  el.stand.disabled = state.isDealing || !legal.includes("S");
  el.double.disabled = state.isDealing || !legal.includes("D");
  el.split.disabled = state.isDealing || !legal.includes("P");
  el.chipButtons.forEach((button) => {
    button.disabled = state.isDealing || state.roundActive || !state.bettingEnabled || state.bankroll <= 0;
  });
  el.clearBet.disabled = state.isDealing || state.roundActive || !state.bettingEnabled;
}

function displayCard(card) {
  return `${card.rank}${card.suit}`;
}

function resultLabel(result) {
  return {
    win: "Win",
    loss: "Loss",
    push: "Push",
  }[result];
}

function plural(count) {
  return count === 1 ? "" : "s";
}

function pushWord(count) {
  return count === 1 ? "push" : "pushes";
}

function lossWord(count) {
  return count === 1 ? "loss" : "losses";
}

function accuracyPercent() {
  const total = state.stats.correct + state.stats.incorrect;
  if (total === 0) return 0;
  return Math.round((state.stats.correct / total) * 100);
}

function formatMoney(amount) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

state.shoe = createShoe();
render();

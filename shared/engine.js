/* Skalamala – Spiel-Engine (läuft im Browser und in Node.js) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Skalamala = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- Karten ----------
  const SUITS = ['S', 'H', 'D', 'C'];
  const SUIT_SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const SUIT_NAME = { S: 'Pik', H: 'Herz', D: 'Karo', C: 'Kreuz' };
  const RANK_LABEL = { 11: 'B', 12: 'D', 13: 'K', 14: 'A' };
  const isRed = (c) => c.suit === 'H' || c.suit === 'D';
  const normPos = (r) => (r >= 1 && r <= 14 ? r : ((((r - 1) % 13) + 13) % 13) + 1); // Rundherum-Positionen → 1…14
  const rankLabel = (r) => { r = normPos(r); return RANK_LABEL[r] || String(r === 1 ? 'A' : r); };
  const cardLabel = (c) => (c.joker ? 'Joker' : SUIT_SYM[c.suit] + rankLabel(c.rank));

  // Punkte: 2–9 = 5, 10–König = 10, Ass = 20, Joker = 50
  function cardPoints(c) {
    if (c.joker) return 50;
    if (c.rank === 14) return 20;
    if (c.rank >= 10) return 10;
    return 5;
  }
  const handPoints = (cards) => cards.reduce((s, c) => s + cardPoints(c), 0);

  function makeDeck() {
    // 2 Blätter à 55 Karten (52 + 3 Joker) = 110 Karten
    const deck = [];
    let id = 0;
    for (let d = 0; d < 2; d++) {
      for (const s of SUITS) for (let r = 2; r <= 14; r++) deck.push({ id: id++, suit: s, rank: r, joker: false });
      for (let j = 0; j < 3; j++) deck.push({ id: id++, suit: null, rank: 0, joker: true });
    }
    return deck;
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---------- Runden ----------
  // exact: beim ersten Auslegen genau so viele Karten (ohne „mind.“)
  const G = (min, exact) => ({ t: 'G', min, exact: !!exact });
  const S = (min, exact) => ({ t: 'S', min, exact: !!exact });
  const ROUNDS = [
    { n: 1, title: '1 Gruppe + 1 Sequenz', detail: 'Gruppe (3 Karten) und Sequenz (4 Karten)', slots: [G(3, 1), S(4, 1)], knock: true, fromHand: false },
    { n: 2, title: '3 Gruppen', detail: '3 Gruppen à 3 Karten', slots: [G(3, 1), G(3, 1), G(3, 1)], knock: true, fromHand: false },
    { n: 3, title: '2 Sequenzen', detail: '2 Sequenzen, mind. 4 Karten', slots: [S(4), S(4)], knock: true, fromHand: false },
    { n: 4, title: '2 Gruppen à 5', detail: '2 Gruppen à 5 Karten', slots: [G(5, 1), G(5, 1)], knock: true, fromHand: false },
    { n: 5, title: 'Skalamala', detail: '10er-Sequenz abwechselnd rot – schwarz', slots: [{ t: 'A', min: 10, exact: true }], knock: true, fromHand: false },
    { n: 6, title: '5 Gruppen à 2', detail: '5 Paare – OHNE KLOPFEN!', slots: [G(2, 1), G(2, 1), G(2, 1), G(2, 1), G(2, 1)], knock: false, fromHand: false },
    { n: 7, title: '2 Gruppen + 1 Sequenz', detail: 'aus der Hand ausmachen', slots: [G(3), G(3), S(4)], knock: true, fromHand: true },
    { n: 8, title: '1 Gruppe + 2 Sequenzen', detail: 'aus der Hand ausmachen – Finale!', slots: [G(3), S(4), S(4)], knock: true, fromHand: true },
  ];
  const TYPE_NAME = { G: 'Gruppe', S: 'Sequenz', A: 'Skalamala' };
  const slotLabel = (sl) => `${TYPE_NAME[sl.t]} (${sl.exact ? '' : 'mind. '}${sl.min})`;
  const fitsSlot = (cards, sl) => (!sl.exact || cards.length === sl.min) && !!validMeld(cards, sl.t, sl.min);

  // ---------- Kombinationen prüfen ----------
  // Ordnet eine Sequenz. alt=true: Farben abwechselnd rot/schwarz, beliebige Farben (Pik/Herz…)
  function arrangeRun(cards, alt, pref) {
    if (pref === 'wrap') return arrangeRunWrap(cards, alt);
    if (typeof pref === 'string' && /^w\d+$/.test(pref)) return arrangeRunWrap(cards, alt, +pref.slice(1));
    const jokers = cards.filter((c) => c.joker);
    const nat = cards.filter((c) => !c.joker);
    // Joker sind beliebig einsetzbar – auch eine Sequenz nur aus Jokern ist erlaubt
    if (!nat.length) return cards.length <= 14 ? cards.map((c) => ({ card: c, rank: 0 })) : null;
    if (!alt && nat.some((c) => c.suit !== nat[0].suit)) return null;
    const aces = nat.filter((c) => c.rank === 14);
    if (aces.length > 2) return null;
    const combos = 1 << aces.length;
    for (let m = combos - 1; m >= 0; m--) {
      // Bit gesetzt = Ass hoch (14), sonst niedrig (1)
      const pos = new Map();
      let ok = true;
      for (const c of nat) {
        let p = c.rank;
        if (c.rank === 14) {
          const k = aces.indexOf(c);
          p = m & (1 << k) ? 14 : 1;
        }
        if (pos.has(p)) { ok = false; break; }
        pos.set(p, c);
      }
      if (!ok) continue;
      const ps = [...pos.keys()].sort((a, b) => a - b);
      if (alt) {
        const key = (p) => ((isRed(pos.get(p)) ? 1 : 0) + p) % 2;
        const k0 = key(ps[0]);
        if (ps.some((p) => key(p) !== k0)) continue;
      }
      let lo = ps[0], hi = ps[ps.length - 1];
      const gaps = hi - lo + 1 - ps.length;
      if (gaps > jokers.length) continue;
      let extra = jokers.length - gaps;
      // übrige Joker: an das gewünschte Ende (pref 'low' = vorne), sonst hinten
      if (pref === 'low') { while (extra > 0 && lo > 1) { lo--; extra--; } }
      // Zahl = so viele übrige Joker gezielt nach vorne (vom Spieler gewählt)
      if (typeof pref === 'number') { let w = pref; while (w > 0 && extra > 0 && lo > 1) { lo--; extra--; w--; } }
      while (extra > 0 && hi < 14) { hi++; extra--; }
      while (extra > 0 && lo > 1) { lo--; extra--; }
      if (extra > 0) continue;
      const out = [];
      let ji = 0;
      for (let p = lo; p <= hi; p++) {
        if (pos.has(p)) out.push({ card: pos.get(p), rank: p });
        else out.push({ card: jokers[ji++], rank: p });
      }
      return out;
    }
    return arrangeRunWrap(cards, alt);
  }

  // Sequenz „rundherum“: König darf vor das Ass, z. B. D-K-A-2-3 (höchstens 13 Karten)
  function arrangeRunWrap(cards, alt, lowN) {
    const jokers = cards.filter((c) => c.joker);
    const nat = cards.filter((c) => !c.joker);
    if (!nat.length || cards.length > 13) return null;
    if (!alt && nat.some((c) => c.suit !== nat[0].suit)) return null;
    const r13 = (c) => (c.rank === 14 ? 1 : c.rank); // Ass = 1 … König = 13
    for (let st = 1; st <= 13; st++) {
      const pos = new Map();
      let ok = true;
      for (const c of nat) {
        const p = ((r13(c) - st + 13) % 13) + st; // st … st+12
        if (pos.has(p)) { ok = false; break; }
        pos.set(p, c);
      }
      if (!ok) continue;
      const ps = [...pos.keys()].sort((a, b) => a - b);
      if (alt) {
        const key = (p) => ((isRed(pos.get(p)) ? 1 : 0) + p) % 2;
        if (ps.some((p) => key(p) !== key(ps[0]))) continue;
      }
      let lo = ps[0], hi = ps[ps.length - 1];
      if (hi - lo + 1 > 13) continue;
      const gaps = hi - lo + 1 - ps.length;
      if (gaps > jokers.length) continue;
      let extra = jokers.length - gaps;
      let want = lowN || 0; // so viele übrige Joker vorne (vom Spieler gewählt)
      while (want > 0 && extra > 0 && lo > 1 && hi - lo + 1 < 13) { lo--; extra--; want--; }
      while (extra > 0 && hi - lo + 1 < 13) { hi++; extra--; }
      while (extra > 0 && lo > 1 && hi - lo + 1 < 13) { lo--; extra--; }
      if (extra > 0) continue;
      // nur „echte“ Rundherum-Folgen hier (lineare wurden oben schon geprüft)
      const out = [];
      let ji = 0;
      for (let p = lo; p <= hi; p++) {
        // fortlaufende Plätze (über 14 hinaus = rundherum), Anzeige über normPos
        if (pos.has(p)) out.push({ card: pos.get(p), rank: p });
        else out.push({ card: jokers[ji++], rank: p });
      }
      return out;
    }
    return null;
  }

  function validMeld(cards, t, min, pref) {
    min = min || 0;
    if (cards.length < Math.max(min, 1)) return null;
    // Immer mindestens eine echte Karte mehr als Joker (2 Karten + 1 Joker, 3 Karten + 2 Joker …)
    const nj = cards.filter((c) => c.joker).length;
    if (nj && cards.length - nj <= nj) return null;
    if (t === 'G') {
      const nat = cards.filter((c) => !c.joker);
      if (nat.some((c) => c.rank !== nat[0].rank)) return null;
      const r = nat.length ? nat[0].rank : 0; // nur Joker: Wert noch offen
      return nat.concat(cards.filter((c) => c.joker)).map((c) => ({ card: c, rank: r }));
    }
    if (t === 'S' || t === 'A') {
      // In Sequenzen höchstens 2 Joker direkt nebeneinander – sonst eine andere Verteilung der Joker suchen
      const alt = t === 'A';
      const first = arrangeRun(cards, alt, pref);
      if (first && jRunOk(first)) return first;
      const prefs = [];
      for (let k = 0; k <= nj; k++) prefs.push(k);
      for (let k = 0; k <= nj; k++) prefs.push('w' + k);
      for (const p of prefs) { const a = arrangeRun(cards, alt, p); if (a && jRunOk(a)) return a; }
      return null;
    }
    return null;
  }
  // höchstens 2 Joker direkt hintereinander
  function jRunOk(arr) {
    let n = 0;
    for (const x of arr) { n = x.card.joker ? n + 1 : 0; if (n > 2) return false; }
    return true;
  }

  // Wofür können die Joker einer Sequenz stehen? Liefert die verschiedenen Möglichkeiten (je Anzahl Joker vorne)
  function runChoices(cards, t) {
    if (t !== 'S' && t !== 'A') return [];
    const nj = cards.filter((c) => c.joker).length;
    if (!nj || nj === cards.length) return [];
    const out = [], seen = new Set();
    for (let k = 0; k <= nj; k++) {
      const arr = arrangeRun(cards, t === 'A', k);
      if (!arr || !jRunOk(arr)) continue;
      const key = arr.map((x) => x.rank).join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ pref: k, arr });
    }
    for (let k = 0; k <= nj; k++) {
      const w = arrangeRunWrap(cards, t === 'A', k);
      if (!w || !jRunOk(w)) continue;
      const key = w.map((x) => normPos(x.rank)).join(',');
      if (seen.has(key) || seen.has(w.map((x) => x.rank).join(','))) continue;
      seen.add(key);
      out.push({ pref: 'w' + k, arr: w });
    }
    return out;
  }
  const meldPref = (a, i, mc) => (a && Array.isArray(a.jpref) && (a.jpref[i] === 'wrap' || /^w\d$/.test(a.jpref[i])) ? a.jpref[i] : a && Array.isArray(a.jpref) && typeof a.jpref[i] === 'number' ? Math.max(0, Math.min(10, a.jpref[i] | 0)) : (mc[0].joker && !mc[mc.length - 1].joker ? 'low' : undefined));

  // Anlegen an eine Kombination. Eine einzelne Karte, die genau den Platz eines Jokers trifft,
  // ersetzt den Joker – der Joker geht zurück auf die Hand.
  const r13 = (x) => { x = normPos(x); return x === 14 ? 1 : x; };
  const sameRank = (a, b) => r13(a) === r13(b);
  // Eine Karte an ein Ende einer Sequenz legen – die vorhandenen Karten (auch Joker) behalten ihren Platz
  function extendRun(m, c, pos) {
    const n = m.cards.length, lo = m.ranks[0], hi = m.ranks[n - 1];
    const nat = m.cards.map((x, i) => ({ x, p: m.ranks[i] })).filter((o) => !o.x.joker);
    if (!nat.length) return null;
    const nj = m.cards.filter((x) => x.joker).length + (c.joker ? 1 : 0);
    if (n + 1 - nj <= nj) return null;
    const ends = pos === 'start' ? ['start', 'end'] : ['end', 'start'];
    for (const e of ends) {
      const p = e === 'start' ? lo - 1 : hi + 1;
      const nlo = Math.min(lo, p), nhi = Math.max(hi, p);
      if (nhi - nlo + 1 > 26) continue; // rundherum weiterlegen erlaubt (2 Decks: höchstens zwei volle Runden)
      if (!c.joker) {
        if (!sameRank(c.rank, p)) continue;
        if (m.t === 'S' && c.suit !== nat[0].x.suit) continue;
        if (m.t === 'A' && (isRed(c) === isRed(nat[0].x)) !== (Math.abs(p - nat[0].p) % 2 === 0)) continue;
      }
      const cardsN = e === 'start' ? [c].concat(m.cards) : m.cards.concat([c]);
      const ranksN = e === 'start' ? [p].concat(m.ranks) : m.ranks.concat([p]);
      return cardsN.map((x, i) => ({ card: x, rank: ranksN[i] }));
    }
    return null;
  }
  // Prüft eine liegende Kombination mit ihren festen Plätzen (auch lange Rundherum-Sequenzen)
  function checkMeld(m) {
    const nj = m.cards.filter((c) => c.joker).length;
    if (m.cards.length - nj <= nj) return false;
    if (m.t === 'G') return !!validMeld(m.cards, 'G');
    for (let i = 1; i < m.ranks.length; i++) if (m.ranks[i] !== m.ranks[i - 1] + 1) return false;
    const nat = m.cards.map((c, i) => ({ c, p: m.ranks[i] })).filter((o) => !o.c.joker);
    return nat.every((o) => sameRank(o.c.rank, o.p) && (m.t === 'S' ? o.c.suit === nat[0].c.suit : (isRed(o.c) === isRed(nat[0].c)) === (Math.abs(o.p - nat[0].p) % 2 === 0)));
  }
  function layOffResult(m, cards, pos) {
    const r = layOffRaw(m, cards, pos);
    if (!r || (m.t !== 'S' && m.t !== 'A') || jRunOk(r.arr)) return r;
    // drei Joker nebeneinander? dann am anderen Ende versuchen
    const o = layOffRaw(m, cards, pos === 'start' ? 'end' : 'start');
    return o && jRunOk(o.arr) ? o : null;
  }
  function layOffRaw(m, cards, pos) {
    if (cards.length === 1 && !cards[0].joker) {
      const c = cards[0];
      for (let i = 0; i < m.cards.length; i++) {
        if (!m.cards[i].joker) continue;
        if (m.t === 'G' ? c.rank !== m.ranks.find((r, k) => !m.cards[k].joker) : !sameRank(c.rank, m.ranks[i])) continue;
        const nc = m.cards.slice(); nc[i] = c;
        if (m.t === 'S' || m.t === 'A') {
          // Platz bleibt gleich – nur Farbe prüfen
          const ref = m.cards.map((x, k) => ({ x, p: m.ranks[k] })).find((o) => !o.x.joker);
          if (ref && m.t === 'S' && c.suit !== ref.x.suit) continue;
          if (ref && m.t === 'A' && (isRed(c) === isRed(ref.x)) !== (Math.abs(m.ranks[i] - ref.p) % 2 === 0)) continue;
          return { arr: nc.map((x, k) => ({ card: x, rank: m.ranks[k] })), joker: m.cards[i] };
        }
        // Gruppe: den Joker gibt es erst, wenn alle vier Farben (♥ ♦ ♣ ♠) echt in der Gruppe liegen – sonst wird die Karte einfach angelegt
        if (m.t === 'G' && new Set(nc.filter((x) => !x.joker).map((x) => x.suit)).size < 4) continue;
        const arr = validMeld(nc, m.t);
        if (arr) return { arr, joker: m.cards[i] };
      }
    }
    if ((m.t === 'S' || m.t === 'A') && cards.length === 1) {
      const arr = extendRun(m, cards[0], pos);
      return arr ? { arr, joker: null } : null;
    }
    const arr = validMeld(m.cards.concat(cards), m.t, 0, typeof pos === 'number' ? pos : pos === 'start' ? 'low' : undefined);
    return arr ? { arr, joker: null } : null;
  }

  // Ordnet Kombinationen den Vorgaben der Runde zu (Reihenfolge egal)
  function matchContract(meldCards, slots) {
    if (meldCards.length !== slots.length) return null;
    const used = new Array(slots.length).fill(false);
    const res = new Array(meldCards.length);
    function bt(i) {
      if (i === meldCards.length) return true;
      for (let k = 0; k < slots.length; k++) {
        if (used[k]) continue;
        if (fitsSlot(meldCards[i], slots[k])) {
          used[k] = true; res[i] = slots[k].t;
          if (bt(i + 1)) return true;
          used[k] = false;
        }
      }
      return false;
    }
    return bt(0) ? res : null;
  }

  // ---------- Spielzustand ----------
  function newGame(players, opts) {
    const s = {
      players: players.map((p) => ({ name: p.name, bot: !!p.bot, hand: [], down: false, scores: [], total: 0 })),
      round: -1,
      dealer: Math.floor(Math.random() * players.length),
      phase: 'init',
      current: 0,
      stock: [], discard: [], discardBy: null,
      melds: [], meldSeq: 0,
      knock: null,
      log: [], seq: 0,
      lastRound: null,
      opts: Object.assign({ knockMs: 7000, jokerMust: false }, opts || {}),
      started: Date.now(),
    };
    startRound(s);
    return s;
  }

  function log(s, msg) {
    s.log.push({ t: Date.now(), msg });
    if (s.log.length > 80) s.log.splice(0, s.log.length - 80);
  }

  function startRound(s) {
    s.mustPlay = [];
    s.round++;
    if (s.round > 0) s.dealer = (s.dealer + 1) % s.players.length;
    const deck = shuffle(makeDeck());
    s.players.forEach((p) => { p.hand = []; p.down = false; p.downTurn = -1; });
    const n = s.players.length;
    for (let k = 0; k < 11; k++) for (let i = 1; i <= n; i++) s.players[(s.dealer + i) % n].hand.push(deck.pop());
    s.stock = deck;
    s.discard = [s.stock.pop()];
    s.discardBy = null;
    s.reshuffles = 0;
    s.turn = 0;
    s.turnAt = Date.now();
    s.taken = {};
    s.melds = [];
    s.current = (s.dealer + 1) % n;
    // Erst wenn alle bereit sind, wird die erste Karte aufgedeckt
    s.phase = 'ready';
    s.readyOk = s.players.map((p) => !!p.bot);
    if (s.readyOk.every(Boolean)) s.phase = 'draw';
    s.knock = { responses: {}, deadline: 0, order: [] };
    s.lastRound = null;
    log(s, `Runde ${s.round + 1}: ${ROUNDS[s.round].title} – ${s.players[s.dealer].name} gibt, ${s.players[s.current].name} beginnt.`);
    s.seq++;
  }

  function drawFromStock(s) {
    if (!s.stock.length) {
      // Der Stapel wird höchstens einmal pro Runde neu gemischt
      if (s.discard.length <= 1 || s.reshuffles >= 1) return null;
      s.reshuffles++;
      const top = s.discard.pop();
      s.stock = shuffle(s.discard);
      s.discard = [top];
      log(s, 'Der Stapel ist leer – die Ablage wird neu gemischt (letztes Mal in dieser Runde).');
    }
    return s.stock.pop() || null;
  }
  const available = (s) => s.stock.length + (s.reshuffles ? 0 : Math.max(0, s.discard.length - 1));

  // Darf seat jetzt klopfen?
  function canKnock(s, seat) {
    if (seat == null || seat === s.current) return false;
    if (s.phase !== 'draw' && s.phase !== 'knock') return false;
    if (!ROUNDS[s.round].knock) return false;
    if (s.knock && s.knock.rejected) return false;
    const p = s.players[seat];
    if (!p || p.down) return false;
    if (!s.discard.length || seat === s.discardBy) return false;
    if (available(s) < 2) return false;
    return true;
  }
  const knockEligible = (s) => s.players.map((_, i) => i).filter((i) => canKnock(s, i));
  function knockOrder(s) {
    const n = s.players.length, out = [];
    for (let k = 1; k < n; k++) out.push((s.current + k) % n);
    return out;
  }
  function knockPending(s) {
    return knockEligible(s).filter((i) => s.knock.responses[i] === undefined);
  }
  // Wer zuerst klopft, bekommt die Karte (der Spieler am Zug hat aber immer Vorrang).
  // Entschieden ist es, sobald jemand geklopft hat oder alle gepasst haben.
  function firstKnocker(s) {
    const elig = new Set(knockEligible(s));
    return (s.knock.order || []).find((i) => elig.has(i));
  }
  function knockDecided(s) {
    if (firstKnocker(s) !== undefined) return true;
    return knockPending(s).length === 0;
  }

  // Merkt, welche Karten ein Spieler zuletzt bekommen hat (für die NEU-Markierung)
  function gave(s, seat, ids) {
    s.got = s.got || {}; s.gotSeq = s.gotSeq || {};
    s.got[seat] = ids.slice(); s.gotSeq[seat] = (s.gotSeq[seat] || 0) + 1;
  }
  function resolveKnock(s) {
    const winner = firstKnocker(s);
    if (winner !== undefined) {
      const p = s.players[winner];
      const c = s.discard.pop();
      p.hand.push(c);
      const pen = drawFromStock(s);
      if (pen) p.hand.push(pen);
      gave(s, winner, pen ? [c.id, pen.id] : [c.id]);
      log(s, `👊 ${p.name} klopft und nimmt ${cardLabel(c)} + 1 verdeckte Karte.`);
      // Ein Mensch am Zug entscheidet danach selbst: Stapel oder (neue) oberste Karte der Ablage
      const curAuto = s.autoSeats ? s.autoSeats[s.current] : s.players[s.current].bot;
      if (!curAuto) {
        s.knock = { responses: {}, deadline: 0, order: [], rejected: true, after: true };
        s.phase = 'draw';
        return;
      }
    }
    const c = drawFromStock(s);
    s.knock = { responses: {}, deadline: 0, order: [] };
    if (!c) return endRound(s, null);
    s.players[s.current].hand.push(c);
    gave(s, s.current, [c.id]);
    s.phase = 'play';
    s.lastDrawn = c.id;
    log(s, `${s.players[s.current].name} zieht vom Stapel.`);
  }

  // Jemand macht aus: Wer noch nicht ausgelegt hat, darf jetzt noch genau die Vorgabe auslegen (nichts anlegen)
  function endRound(s, winner) {
    if (winner != null) {
      // Wer die Vorgabe noch auf der Hand hat, legt sie automatisch aus – für alle sichtbar, kurz vor der Abrechnung
      const late = [];
      for (let i = 0; i < s.players.length; i++) {
        const p = s.players[i];
        if (i === winner || p.down || !p.hand.length) continue;
        const a = botLastLay(s, i);
        if (a.type === 'layDown' && lateLay(s, i, a.melds)) late.push(i);
      }
      if (late.length) {
        log(s, `🎉 ${s.players[winner].name} macht aus!`);
        s.phase = 'lastLay';
        s.lastLay = { winner, pending: [], late, deadline: Date.now() + (s.opts.lastLayMs || 4500) };
        return;
      }
    }
    finishRound(s, winner);
  }
  // Nach dem Ausmachen eines anderen: genau die Vorgabe noch auslegen (nichts anlegen)
  function lateLay(s, seat, melds) {
    const R = ROUNDS[s.round], p = s.players[seat];
    if (!Array.isArray(melds) || melds.length !== R.slots.length) return false;
    const cards = takeFromHand(p, [].concat(...melds));
    if (!cards) return false;
    const meldCards = melds.map((ids) => ids.map((id) => cards.find((c) => c.id === id)));
    const types = matchContract(meldCards, R.slots);
    if (!types) return false;
    removeFromHand(p, cards);
    meldCards.forEach((mc, i) => {
      const arr = validMeld(mc, types[i], 0, meldPref(null, i, mc));
      s.melds.push({ id: ++s.meldSeq, owner: seat, t: types[i], cards: arr.map((x) => x.card), ranks: arr.map((x) => x.rank), late: true });
    });
    p.down = true;
    log(s, `✋ ${p.name} legt noch die Vorgabe aus: ${types.map((t) => TYPE_NAME[t]).join(', ')}.`);
    return true;
  }
  function finishRound(s, winner) {
    const late = s.lastLay ? s.lastLay.late || [] : [];
    s.lastLay = null;
    const pts = s.players.map((p, i) => (i === winner ? 0 : handPoints(p.hand)));
    s.players.forEach((p, i) => { p.scores.push(pts[i]); p.total += pts[i]; });
    s.lastRound = {
      round: s.round, winner,
      points: pts,
      late,
      hands: s.players.map((p) => p.hand.slice()),
    };
    if (winner != null) log(s, `🎉 ${s.players[winner].name} hat die Runde gewonnen!`);
    else log(s, 'Der Stapel ist aufgebraucht – Runde beendet, alle zählen ihre Handkarten.');
    s.phase = s.round >= ROUNDS.length - 1 ? 'gameEnd' : 'roundEnd';
    if (s.phase === 'gameEnd') s.ended = Date.now();
  }

  function nextTurn(s) {
    s.mustPlay = [];
    s.current = (s.current + 1) % s.players.length;
    s.turn = (s.turn || 0) + 1;
    s.turnAt = Date.now();
    s.phase = 'draw';
    s.knock = { responses: {}, deadline: 0, order: [] };
    s.lastDrawn = null;
    s.lastTaken = null;
  }

  function takeFromHand(p, ids) {
    const cards = [];
    for (const id of ids) {
      const c = p.hand.find((h) => h.id === id);
      if (!c || cards.includes(c)) return null;
      cards.push(c);
    }
    return cards;
  }
  const removeFromHand = (p, cards) => { p.hand = p.hand.filter((c) => !cards.includes(c)); };

  // ---------- Aktionen ----------
  // gibt null (ok) oder eine Fehlermeldung zurück
  function act(s, seat, a) {
    const r = _act(s, seat, a);
    if (!r) s.seq++;
    return r;
  }
  function _act(s, seat, a) {
    if (!a || !a.type) return 'Ungültige Aktion';
    const R = ROUNDS[s.round];
    const p = seat != null ? s.players[seat] : null;

    if (a.type === 'nextRound') {
      if (s.phase !== 'roundEnd') return 'Runde läuft noch';
      startRound(s);
      return null;
    }
    if (s.phase === 'ready') {
      // Rundenbeginn: jeder bestätigt „Bereit“ – dann wird die erste Karte der Ablage aufgedeckt
      if (a.type === 'ready') {
        if (seat == null) return 'Ungültig';
        s.readyOk[seat] = true;
      } else if (a.type !== 'readyGo') return 'Warte, bis alle bereit sind.';
      const auto = s.autoSeats || [];
      if (a.type === 'readyGo' || s.players.every((pl, i) => s.readyOk[i] || pl.bot || auto[i])) {
        s.phase = 'draw';
        s.turnAt = Date.now();
        log(s, `✅ Alle bereit – die erste Karte wird aufgedeckt: ${cardLabel(s.discard[s.discard.length - 1])}. ${s.players[s.current].name} beginnt.`);
      }
      return null;
    }
    if (s.phase === 'lastLay') {
      const L = s.lastLay;
      if (a.type === 'lastLayTimeout') { L.pending = []; finishRound(s, L.winner); return null; }
      if (seat == null || !L.pending.includes(seat)) return 'Die Runde ist vorbei – du darfst nichts mehr auslegen.';
      if (a.type === 'lastPass') {
        L.pending = L.pending.filter((i) => i !== seat);
        log(s, `${p.name} legt nichts mehr aus.`);
      } else if (a.type === 'layDown') {
        if (!Array.isArray(a.melds) || a.melds.length !== R.slots.length) return `Nur genau die Vorgabe auslegen: ${R.slots.map(slotLabel).join(' + ')}.`;
        const cards = takeFromHand(p, [].concat(...a.melds));
        if (!cards) return 'Karten nicht auf der Hand';
        const meldCards = a.melds.map((ids) => ids.map((id) => cards.find((c) => c.id === id)));
        const types = matchContract(meldCards, R.slots);
        if (!types) return `Nur genau die Vorgabe auslegen: ${R.slots.map(slotLabel).join(' + ')}.`;
        removeFromHand(p, cards);
        meldCards.forEach((mc, i) => {
          const arr = validMeld(mc, types[i], 0, meldPref(a, i, mc)) || validMeld(mc, types[i], 0);
          s.melds.push({ id: ++s.meldSeq, owner: seat, t: types[i], cards: arr.map((x) => x.card), ranks: arr.map((x) => x.rank) });
        });
        p.down = true;
        L.pending = L.pending.filter((i) => i !== seat);
        log(s, `${p.name} legt noch schnell aus: ${types.map((t) => TYPE_NAME[t]).join(', ')}.`);
      } else return 'Jetzt darfst du nur noch die Vorgabe auslegen oder passen.';
      if (!L.pending.length) finishRound(s, L.winner);
      return null;
    }
    if (a.type === 'knockTimeout') {
      if (s.phase !== 'knock') return 'Kein Klopfen offen';
      for (const i of knockPending(s)) s.knock.responses[i] = 'pass';
      resolveKnock(s);
      return null;
    }
    if (a.type === 'knock' || a.type === 'pass') {
      if (seat == null || !p) return 'Ungültiger Spieler';
      if (a.type === 'knock' && !canKnock(s, seat)) return 'Klopfen ist gerade nicht möglich';
      if (a.type === 'pass' && (s.phase !== 'draw' && s.phase !== 'knock')) return 'Nichts zu passen';
      if (s.knock.responses[seat] !== undefined) return 'Du hast schon entschieden';
      s.knock.responses[seat] = a.type;
      if (a.type === 'knock') {
        s.knock.order = s.knock.order || [];
        s.knock.order.push(seat);
        // Spieler am Zug muss zustimmen (👍), ablehnen (👎) oder selbst nehmen – ohne Antwort wird automatisch zugestimmt
        if (s.knock.order.length === 1) {
          const curAuto = s.autoSeats ? s.autoSeats[s.current] : s.players[s.current].bot;
          // Klopfen während des Klopf-Fensters: ein Mensch am Zug wird trotzdem gefragt (👍/👎)
          if (s.phase === 'knock' && !curAuto) s.phase = 'draw';
          // Entscheidung (👍/👎) bleibt stehen, bis der Spieler am Zug antwortet – online nur mit großzügigem Sicherheits-Zeitlimit
          if (s.phase === 'draw') s.knock.approveDeadline = s.opts.approveMs ? Date.now() + s.opts.approveMs : 0;
        }
        log(s, s.knock.order.length === 1 ? `👊 ${p.name} klopft als Erste(r)!` : `👊 ${p.name} klopft – zu spät.`);
      }
      if (s.phase === 'knock' && knockDecided(s)) resolveKnock(s);
      return null;
    }

    if (seat !== s.current) return 'Du bist nicht dran';

    if (s.phase === 'draw') {
      if (a.type === 'takeDiscard') {
        if (!s.discard.length) return 'Die Ablage ist leer';
        const c = s.discard.pop();
        p.hand.push(c);
        gave(s, seat, [c.id]);
        s.lastDrawn = c.id;
        s.lastTaken = c.id;
        s.taken[c.id] = (s.taken[c.id] || 0) + 1;
        s.knock = { responses: {}, deadline: 0, order: [] };
        s.phase = 'play';
        log(s, `${p.name} nimmt ${cardLabel(c)} von der Ablage.`);
        return null;
      }
      if (a.type === 'rejectKnock') {
        if (!(s.knock.order || []).length) return 'Niemand hat geklopft';
        // 👎 abgelehnt: der Spieler am Zug nimmt die offene Karte selbst – ohne Strafkarte
        log(s, `👎 ${p.name} lehnt das Klopfen ab und nimmt die Karte selbst.`);
        s.knock = { responses: {}, deadline: 0, order: [], rejected: true };
        return act(s, seat, { type: 'takeDiscard' });
      }
      if (a.type === 'drawStock') {
        if (R.knock && !s.knock.rejected && knockEligible(s).length) {
          s.phase = 'knock';
          s.knock.deadline = Date.now() + s.opts.knockMs;
          if (knockDecided(s)) resolveKnock(s);
          return null;
        }
        const c = drawFromStock(s);
        if (!c) { endRound(s, null); return null; }
        p.hand.push(c);
        gave(s, seat, [c.id]);
        s.lastDrawn = c.id;
        s.phase = 'play';
        log(s, `${p.name} zieht vom Stapel.`);
        return null;
      }
      return 'Zuerst eine Karte ziehen';
    }

    if (s.phase !== 'play') return 'Gerade nicht möglich';

    if (a.type === 'layDown') {
      if (p.down) return 'Du hast schon ausgelegt';
      if (!Array.isArray(a.melds)) return 'Ungültig';
      if (a.melds.length !== R.slots.length) return `In dieser Runde werden genau ${R.slots.length} Kombination${R.slots.length === 1 ? '' : 'en'} ausgelegt: ${R.slots.map(slotLabel).join(' + ')}. Weitere Karten danach anlegen.`;
      const all = [].concat(...a.melds);
      const cards = takeFromHand(p, all);
      if (!cards) return 'Karten nicht auf der Hand';
      const meldCards = a.melds.map((ids) => ids.map((id) => cards.find((c) => c.id === id)));
      const types = matchContract(meldCards, R.slots);
      if (!types) return `Beim Auslegen genau die Vorgabe: ${R.slots.map(slotLabel).join(' + ')}. Danach darfst du bei den Gegenspielern anlegen, bei dir erst ab deinem nächsten Zug.`;
      const left = p.hand.length - cards.length;
      if (R.fromHand && left > 1) return 'In dieser Runde muss komplett aus der Hand ausgemacht werden (höchstens 1 Karte zum Abwerfen übrig).';
      removeFromHand(p, cards);
      meldCards.forEach((mc, i) => {
        const arr = validMeld(mc, types[i], 0, meldPref(a, i, mc)) || validMeld(mc, types[i], 0);
        s.melds.push({ id: ++s.meldSeq, owner: seat, t: types[i], cards: arr.map((x) => x.card), ranks: arr.map((x) => x.rank), touch: { turn: s.turn, seat } });
      });
      p.down = true;
      p.downTurn = s.turn;
      log(s, `${p.name} legt aus: ${types.map((t) => TYPE_NAME[t]).join(', ')}.`);
      if (R.fromHand) {
        if (p.hand.length === 1) {
          const c = p.hand.pop();
          s.discard.push(c); s.discardBy = seat;
          log(s, `${p.name} wirft ${cardLabel(c)} ab.`);
        }
        endRound(s, seat);
        return null;
      }
      if (!p.hand.length) endRound(s, seat);
      return null;
    }

    if (a.type === 'layOff') {
      if (!p.down) return 'Erst die Vorgabe auslegen, dann anlegen';
      const m = s.melds.find((x) => x.id === a.meldId);
      if (!m) return 'Kombination nicht gefunden';
      if (m.owner === seat && p.downTurn === s.turn) return 'An deine eigenen Kombinationen darfst du erst ab deinem nächsten Zug anlegen – bei den Gegenspielern sofort.';
      const ids = a.cardIds || (a.cardId != null ? [a.cardId] : []);
      const cards = takeFromHand(p, ids);
      if (!cards || !cards.length) return 'Karten nicht auf der Hand';
      const res = layOffResult(m, cards, a.pos);
      if (!res) {
        const nj = m.cards.concat(cards).filter((c) => c.joker).length;
        if (nj && m.cards.length + cards.length - nj <= nj) return 'Zu viele Joker: In jeder Kombination muss mindestens eine echte Karte mehr liegen als Joker.';
        return 'Passt nicht an diese Kombination';
      }
      removeFromHand(p, cards);
      m.cards = res.arr.map((x) => x.card);
      m.ranks = res.arr.map((x) => x.rank);
      if (cards.some((c) => c.joker)) m.touch = { turn: s.turn, seat };
      s.mustPlay = (s.mustPlay || []).filter((id) => !cards.some((c) => c.id === id));
      if (res.joker) {
        p.hand.push(res.joker);
        gave(s, seat, [res.joker.id]);
        s.lastDrawn = res.joker.id;
        if (s.opts.jokerMust) {
          s.mustPlay.push(res.joker.id);
          log(s, `🔄 ${p.name} tauscht ${cardLabel(cards[0])} gegen den Joker – der Joker muss in diesem Zug wieder angelegt werden.`);
        } else log(s, `🔄 ${p.name} tauscht ${cardLabel(cards[0])} gegen den Joker und nimmt ihn auf die Hand.`);
        return null;
      }
      log(s, `${p.name} legt ${cards.map(cardLabel).join(' ')} an.`);
      if (!p.hand.length) endRound(s, seat);
      return null;
    }

    if (a.type === 'rearrange') {
      // Solange man am Zug ist: Joker in einer gerade gelegten Sequenz noch umsetzen (z. B. von vorne nach hinten)
      const m = s.melds.find((x) => x.id === a.meldId);
      if (!m) return 'Kombination nicht gefunden';
      if (!m.touch || m.touch.turn !== s.turn || m.touch.seat !== seat) return 'Umlegen geht nur bei Karten, die du in diesem Zug ausgelegt hast.';
      if (m.t !== 'S' && m.t !== 'A') return 'Nur bei Sequenzen kann der Joker umgesetzt werden.';
      const pref = a.pref === 'wrap' || /^w\d$/.test(a.pref) ? a.pref : typeof a.pref === 'number' ? Math.max(0, Math.min(10, a.pref | 0)) : null;
      if (pref == null) return 'Ungültig';
      const arr = validMeld(m.cards, m.t, 0, pref);
      if (!arr) return 'So passt der Joker nicht.';
      m.cards = arr.map((x) => x.card);
      m.ranks = arr.map((x) => x.rank);
      log(s, `🔀 ${p.name} setzt den Joker in der ${TYPE_NAME[m.t]} um.`);
      return null;
    }

    if (a.type === 'discard') {
      const c = p.hand.find((h) => h.id === a.cardId);
      if (!c) return 'Karte nicht auf der Hand';
      const owed = p.hand.filter((h) => (s.mustPlay || []).includes(h.id));
      if (owed.length && owed.some((j) => canLayOffAny(s, j, seat))) return 'Den eingetauschten Joker musst du erst wieder anlegen – an eine beliebige Kombination.';
      removeFromHand(p, [c]);
      s.discard.push(c);
      s.discardBy = seat;
      log(s, `${p.name} wirft ${cardLabel(c)} ab.`);
      if (!p.hand.length) { endRound(s, seat); return null; }
      nextTurn(s);
      return null;
    }
    return 'Unbekannte Aktion';
  }

  // Sicht eines Spielers (versteckt fremde Karten)
  function view(s, seat) {
    const reveal = s.phase === 'roundEnd' || s.phase === 'gameEnd';
    return {
      seat,
      round: s.round,
      roundInfo: ROUNDS[s.round],
      phase: s.phase,
      current: s.current,
      dealer: s.dealer,
      players: s.players.map((p) => ({ name: p.name, bot: p.bot, down: p.down, handCount: p.hand.length, total: p.total, scores: p.scores.slice() })),
      hand: seat != null && s.players[seat] ? s.players[seat].hand.slice() : [],
      melds: s.melds.map((m) => ({ id: m.id, owner: m.owner, t: m.t, cards: m.cards.slice(), ranks: m.ranks.slice(), late: !!m.late, movable: seat != null && seat === s.current && s.phase === 'play' && !!m.touch && m.touch.turn === s.turn && m.touch.seat === seat && runChoices(m.cards, m.t).length > 1 })),
      discardTop: s.discard.length && s.phase !== 'ready' ? s.discard[s.discard.length - 1] : null,
      discardHidden: s.phase === 'ready',
      readyOk: s.phase === 'ready' ? s.players.map((pl, i) => !!(s.readyOk[i] || pl.bot || (s.autoSeats && s.autoSeats[i]))) : null,
      discardCount: s.discard.length,
      discardBy: s.discardBy,
      stockCount: s.stock.length,
      reshuffles: s.reshuffles,
      lastDrawn: seat === s.current ? s.lastDrawn : null,
      mustPlay: seat === s.current ? (s.mustPlay || []).slice() : [],
      got: seat != null && s.got && s.got[seat] ? s.got[seat].slice() : [],
      gotSeq: seat != null && s.gotSeq ? s.gotSeq[seat] || 0 : 0,
      idle: s.idleFrom && s.opts.idleMs ? { ms: Date.now() - s.idleFrom, limit: s.opts.idleMs, seat: s.current } : null,
      clock: { game: (s.ended || Date.now()) - (s.started || Date.now()), turn: Date.now() - (s.turnAt || Date.now()) },
      ownLocked: seat != null && s.players[seat] ? (s.players[seat].down && s.players[seat].downTurn === s.turn) : false,
      knock: {
        responses: Object.assign({}, s.knock.responses),
        first: firstKnocker(s),
        approveDeadline: s.knock.approveDeadline || 0,
        after: !!s.knock.after,
        deadline: s.knock.deadline,
        canKnock: canKnock(s, seat),
        pending: s.phase === 'knock' ? knockPending(s) : [],
      },
      lastLay: s.phase === 'lastLay' && s.lastLay ? { winner: s.lastLay.winner, pending: s.lastLay.pending.slice(), late: (s.lastLay.late || []).slice(), deadline: s.lastLay.deadline } : null,
      log: s.log.slice(-25),
      // Am Rundenende nur Punkte zeigen – fremde Karten bleiben verdeckt, nur die eigenen Restkarten sind sichtbar
      lastRound: reveal && s.lastRound ? {
        round: s.lastRound.round, winner: s.lastRound.winner, points: s.lastRound.points.slice(),
        hands: s.lastRound.hands.map((h, i) => (i === seat ? h.slice() : [])),
        counts: s.lastRound.hands.map((h) => h.length),
        late: (s.lastRound.late || []).slice(),
      } : null,
      seq: s.seq,
    };
  }

  // ---------- Bot ----------
  function dist(a, b) {
    // Abstand zweier Ränge, Ass zählt als 1 oder 14
    const ra = a === 14 ? [1, 14] : [a], rb = b === 14 ? [1, 14] : [b];
    let d = 99;
    for (const x of ra) for (const y of rb) d = Math.min(d, Math.abs(x - y));
    return d;
  }
  function usefulness(c, others, R) {
    if (c.joker) return 100;
    const types = new Set(R.slots.map((x) => x.t));
    let u = 0;
    if (types.has('G')) {
      const same = others.filter((o) => !o.joker && o.rank === c.rank).length;
      const pairs = R.slots.every((x) => x.min === 2);
      if (same) u += pairs ? 7 : same === 1 ? 3.5 : 5 + same;
    }
    if (types.has('S')) {
      const seen = new Set();
      for (const o of others) {
        if (o.joker || o.suit !== c.suit || seen.has(o.rank)) continue;
        const d = dist(c.rank, o.rank);
        if (d >= 1 && d <= 3) { u += 4 - d; seen.add(o.rank); }
      }
    }
    if (types.has('A')) {
      const seen = new Set();
      for (const o of others) {
        if (o.joker || seen.has(o.rank)) continue;
        const d = dist(c.rank, o.rank);
        if (d >= 1 && d <= 4 && (isRed(c) !== isRed(o)) === (d % 2 === 1)) { u += (5 - d) * 0.8; seen.add(o.rank); }
      }
    }
    return u;
  }

  function candidates(cards, slot) {
    const jokers = cards.filter((c) => c.joker);
    const nat = cards.filter((c) => !c.joker);
    const out = [];
    if (slot.t === 'G') {
      const by = {};
      for (const c of nat) (by[c.rank] = by[c.rank] || []).push(c);
      for (const r in by) {
        const arr = by[r];
        const t = Math.min(arr.length, slot.min);
        const need = slot.min - t;
        if (need <= jokers.length && t > need) out.push({ cards: arr.slice(0, t).concat(jokers.slice(0, need)), cost: need, val: +r });
      }
    } else {
      const span = slot.min;
      const variants = slot.t === 'S' ? SUITS.map((su) => ({ su })) : [{ par: 0 }, { par: 1 }];
      for (const v of variants) {
        for (let lo = 1; lo + span - 1 <= 14; lo++) {
          const chosen = [];
          let missing = 0;
          for (let p = lo; p < lo + span; p++) {
            const rk = p === 1 ? 14 : p;
            const c = nat.find((x) => x.rank === rk && !chosen.includes(x) &&
              (slot.t === 'S' ? x.suit === v.su : (isRed(x) ? 1 : 0) === (p + v.par) % 2));
            if (c) chosen.push(c); else missing++;
          }
          if (missing <= jokers.length && chosen.length > missing) {
            const cs = chosen.concat(jokers.slice(0, missing));
            if (missing < 3 || validMeld(cs, slot.t)) out.push({ cards: cs, cost: missing, val: lo }); // keine 3 Joker nebeneinander
          }
        }
      }
    }
    out.sort((a, b) => a.cost - b.cost || b.val - a.val);
    return out.slice(0, 30);
  }

  // Sucht eine Auslage für die Vorgabe. extend=true: Restkarten werden noch angelegt.
  function findContract(hand, R, extend, maxNodes) {
    maxNodes = maxNodes || 4000;
    const order = R.slots.map((sl, i) => ({ sl, i })).sort((a, b) => {
      const w = (x) => (x.sl.t === 'A' ? 0 : x.sl.t === 'S' ? 1 : 2);
      return w(a) - w(b) || b.sl.min - a.sl.min;
    });
    let best = null, nodes = 0;
    function finish(acc, rem) {
      let melds = acc.map((m) => ({ t: m.t, cards: m.cards.slice() }));
      let left = rem.slice();
      if (extend) {
        let changed = true;
        while (changed) {
          changed = false;
          for (const c of left.slice()) {
            for (const m of melds) {
              if (validMeld(m.cards.concat([c]), m.t)) { m.cards.push(c); left = left.filter((x) => x !== c); changed = true; break; }
            }
          }
        }
      }
      const score = left.length * 1000 + handPoints(left);
      if (!best || score < best.score) best = { score, melds, left };
    }
    function bt(k, rem, acc) {
      if (++nodes > maxNodes) return;
      if (best && !extend) return;
      if (best && best.left.length === 0) return;
      if (k === order.length) return finish(acc, rem);
      const sl = order[k].sl;
      for (const cand of candidates(rem, sl)) {
        bt(k + 1, rem.filter((c) => !cand.cards.includes(c)), acc.concat([{ t: sl.t, cards: cand.cards }]));
        if (nodes > maxNodes) return;
      }
    }
    bt(0, hand.slice(), []);
    return best;
  }

  // Wie weit ist die Hand von der Vorgabe entfernt? (kleiner = besser)
  const VJ = [0, 1, 2, 3].map((k) => ({ id: -100 - k, suit: null, rank: 0, joker: true, virtual: true }));
  function progress(hand, R) {
    for (let k = 0; k <= 3; k++) {
      const f = findContract(hand.concat(VJ.slice(0, k)), R, true, 1200);
      if (f) {
        const left = f.left.filter((c) => !c.virtual);
        return k * 20 + left.length * 3 + handPoints(left) / 60;
      }
    }
    return 80 - Math.min(10, hand.reduce((t, c) => t + usefulness(c, hand.filter((x) => x !== c), R), 0) / 10);
  }
  function bestDiscard(hand, R, lastDrawn, avoid) {
    let best = null, bestScore = Infinity;
    for (const c of hand) {
      if (c.id === avoid && hand.length > 1) continue;
      if (c.joker && hand.some((x) => !x.joker)) continue;
      const sc = progress(hand.filter((x) => x !== c), R) - cardPoints(c) / 200 + (c.id === lastDrawn ? 0.01 : 0);
      if (sc < bestScore) { bestScore = sc; best = c; }
    }
    return { card: best || hand[0], score: bestScore };
  }

  function canLayOffAny(s, c, seat) {
    const p = seat != null ? s.players[seat] : null;
    const locked = p && p.downTurn === s.turn;
    return s.melds.find((m) => !(locked && m.owner === seat) && layOffResult(m, [c]));
  }

  // Nach dem Ausmachen eines anderen: Vorgabe noch auslegen, wenn möglich
  function botLastLay(s, i) {
    const R = ROUNDS[s.round];
    const f = findContract(s.players[i].hand, R, false);
    return f && f.melds && f.melds.length === R.slots.length ? { type: 'layDown', melds: f.melds.map((m) => m.cards.map((c) => c.id)) } : { type: 'lastPass' };
  }

  // Will der Bot um die offene Karte klopfen?
  function botWantsKnock(s, seat) {
    const R = ROUNDS[s.round];
    const p = s.players[seat];
      const c = s.discard[s.discard.length - 1];
      let want = false;
      // In "aus der Hand"-Runden macht jede Strafkarte das Ausmachen schwerer
      const maxHand = R.fromHand ? 11 : 13;
      if (c && !p.down && p.hand.length <= maxHand) {
        if (c.joker) want = true;
        else if (R.fromHand) {
          const f = findContract(p.hand.concat([c]), R, true);
          want = !!(f && f.left.length <= 2);
        } else {
          const u = usefulness(c, p.hand, R);
          if (u >= 6) want = true;
        }
      }
      return want;
  }

  function botAction(s, seat) {
    const R = ROUNDS[s.round];
    const p = s.players[seat];
    if (s.phase === 'knock') {
      if (!knockPending(s).includes(seat)) return null;
      return { type: botWantsKnock(s, seat) ? 'knock' : 'pass' };
    }
    if (seat !== s.current) return null;
    if (s.phase === 'draw') {
      const c = s.discard[s.discard.length - 1];
      if (!c) return { type: 'drawStock' };
      if ((s.taken[c.id] || 0) >= 2) return { type: 'drawStock' };
      if (c.joker) return { type: 'takeDiscard' };
      if (p.down) return canLayOffAny(s, c, seat) ? { type: 'takeDiscard' } : { type: 'drawStock' };
      const before = findContract(p.hand, R, R.fromHand);
      const okBefore = before && (!R.fromHand || before.left.length <= 1);
      if (!okBefore) {
        const after = findContract(p.hand.concat([c]), R, R.fromHand);
        if (after && (!R.fromHand || after.left.length <= 1)) return { type: 'takeDiscard' };
      }
      if (R.fromHand || R.slots[0].t === 'A') {
        const now = progress(p.hand, R);
        const withC = bestDiscard(p.hand.concat([c]), R).score;
        return withC < now - 0.5 ? { type: 'takeDiscard' } : { type: 'drawStock' };
      }
      const uNew = usefulness(c, p.hand, R);
      const minU = Math.min(...p.hand.map((h) => usefulness(h, p.hand.filter((x) => x !== h), R)));
      if (uNew >= 3 && uNew > minU + 1) return { type: 'takeDiscard' };
      return { type: 'drawStock' };
    }
    if (s.phase === 'play') {
      if (!p.down) {
        const f = findContract(p.hand, R, R.fromHand);
        if (f && (!R.fromHand || f.left.length <= 1)) return { type: 'layDown', melds: f.melds.map((m) => m.cards.map((c) => c.id)) };
      } else {
        const owedFirst = p.hand.slice().sort((a, b) => ((s.mustPlay || []).includes(b.id) ? 1 : 0) - ((s.mustPlay || []).includes(a.id) ? 1 : 0));
        for (const c of owedFirst) {
          const m = canLayOffAny(s, c, seat);
          if (m) return { type: 'layOff', cardIds: [c.id], meldId: m.id };
        }
      }
      // Abwerfen
      if (!p.down && (R.fromHand || R.slots[0].t === 'A')) return { type: 'discard', cardId: bestDiscard(p.hand, R, s.lastDrawn, s.lastTaken).card.id };
      let best = null, bestKey = Infinity;
      for (const c of p.hand) {
        if (c.joker && p.hand.some((x) => !x.joker)) continue;
        if (c.id === s.lastTaken && p.hand.length > 1) continue;
        const key = p.down ? -cardPoints(c) : usefulness(c, p.hand.filter((x) => x !== c), R) - cardPoints(c) / 25 + (c.id === s.lastDrawn ? 0.5 : 0);
        if (key < bestKey) { bestKey = key; best = c; }
      }
      return { type: 'discard', cardId: (best || p.hand[0]).id };
    }
    return null;
  }

  // ---------- Tipp-Modus: Vorschlag für den eigenen Zug (aus der Spielersicht berechnet) ----------
  function suggest(v) {
    const seat = v.seat, R = v.roundInfo;
    if (seat == null || !v.players[seat]) return null;
    const players = v.players.map((p, i) => ({ name: p.name, hand: i === seat ? v.hand.slice() : [], down: p.down, downTurn: i === seat && v.ownLocked ? 0 : -1 }));
    const s = {
      round: v.round, phase: v.phase, current: v.current, players, turn: 0,
      discard: v.discardTop ? [v.discardTop] : [], discardBy: v.discardBy, stock: new Array(v.stockCount || 0), reshuffles: v.reshuffles,
      melds: v.melds, taken: {}, lastDrawn: v.lastDrawn, lastTaken: null, mustPlay: v.mustPlay || [],
      knock: { responses: Object.assign({}, v.knock.responses), order: [], deadline: 0 }, opts: {},
    };
    const me = players[seat], top = v.discardTop, L = (c) => cardLabel(c);
    if (v.phase === 'lastLay') {
      if (!v.lastLay || !v.lastLay.pending.includes(seat)) return null;
      const f = findContract(me.hand, R, false);
      if (f && f.melds && f.melds.length === R.slots.length) {
        const melds = f.melds.map((m) => m.cards.map((c) => c.id));
        return { text: 'Du kannst die Vorgabe noch auslegen – das spart Punkte! Vorschlag in die Sammelstapel legen?', ids: [].concat(...melds), melds };
      }
      return { text: 'Die Vorgabe hast du leider nicht zusammen – tippe auf „Nichts auslegen“.', ids: [] };
    }
    if (v.phase === 'knock') {
      if (!(v.knock.pending || []).includes(seat)) return null;
      return botWantsKnock(s, seat)
        ? { text: `Klopfen lohnt sich – ${L(top)} bringt dich deiner Vorgabe näher.`, ids: [] }
        : { text: `Lieber passen – ${L(top)} hilft dir kaum, und die Strafkarte kostet Punkte.`, ids: [] };
    }
    if (v.current !== seat) return null;
    if (v.phase === 'draw') {
      const a = botAction(s, seat) || { type: 'drawStock' };
      const take = a.type === 'takeDiscard';
      if (v.knock.first != null) {
        return take ? { text: `👎 ablehnen und ${L(top)} selbst von der Ablage nehmen – die Karte passt zu dir.`, ids: [] }
          : { text: `👍 zustimmen – ${L(top)} brauchst du nicht.`, ids: [] };
      }
      return take ? { text: `Nimm ${L(top)} von der Ablage – sie passt zu deinen Karten.`, ids: [], act: 'takeDiscard' }
        : { text: top ? `Zieh vom Stapel – ${L(top)} bringt dir wenig.` : 'Zieh vom Stapel.', ids: [], act: 'drawStock' };
    }
    if (v.phase !== 'play') return null;
    const a = botAction(s, seat);
    if (!a) return null;
    if (a.type === 'layDown') {
      return { text: R.fromHand ? 'Du kannst ausmachen! Vorschlag in die Sammelstapel legen?' : 'Du kannst die Vorgabe auslegen! Vorschlag in die Sammelstapel legen?', ids: [].concat(...a.melds), melds: a.melds };
    }
    if (a.type === 'layOff') {
      const c = me.hand.find((x) => x.id === a.cardIds[0]);
      const m = v.melds.find((x) => x.id === a.meldId);
      const swap = m && layOffResult(m, [c]).joker;
      return { text: swap ? `${L(c)} ersetzt einen Joker in der markierten Kombination – du bekommst den Joker zurück.` : `${L(c)} passt an die markierte Kombination.`, ids: [c.id], meldId: a.meldId };
    }
    if (a.type === 'discard') {
      const c = me.hand.find((x) => x.id === a.cardId);
      if (!c) return null;
      if (!me.down) {
        const near = progress(me.hand.filter((x) => x !== c), R);
        return { text: `Wirf ${L(c)} ab${near < 20 ? ' – dir fehlt nicht mehr viel' : ''}.`, ids: [c.id] };
      }
      return { text: `Nichts mehr anzulegen – wirf ${L(c)} ab (${cardPoints(c)} Punkte weniger auf der Hand).`, ids: [c.id] };
    }
    return null;
  }

  // ---------- Spielleitung mit Timern (Browser & Server) ----------
  class GameHost {
    constructor(players, opts) {
      this.opts = Object.assign({ botDelay: 900, knockMs: 7000, onChange: () => {}, isAuto: null }, opts || {});
      this.s = newGame(players, { knockMs: this.opts.knockMs, approveMs: this.opts.approveMs || 0, jokerMust: !!this.opts.jokerMust, idleMs: this.opts.idleMs || 0 });
      this.timers = [];
      this._tick();
    }
    isAuto(seat) { return this.opts.isAuto ? this.opts.isAuto(seat, this.s) : this.s.players[seat].bot; }
    view(seat) { return view(this.s, seat); }
    act(seat, a) {
      const wasCur = seat != null && seat === this.s.current;
      const err = act(this.s, seat, a);
      if (!err && wasCur) this.s.idleFrom = Date.now(); // der Spieler am Zug hat reagiert
      if (!err) { this.opts.onChange(); this._tick(); }
      return err;
    }
    _clear() { this.timers.forEach(clearTimeout); this.timers = []; }
    _later(ms, fn) { this.timers.push(setTimeout(fn, ms)); }
    refresh() { this._tick(); }
    destroy() { this._clear(); this.dead = true; }
    _tick() {
      this._clear();
      if (this.dead) return;
      const s = this.s, seq = s.seq;
      s.autoSeats = s.players.map((_, i) => !!this.isAuto(i));
      if (s.phase === 'ready') {
        // Abgemeldete/automatische Spieler zählen als bereit; online nach idleMs automatisch los
        if (s.players.every((pl, i) => s.readyOk[i] || pl.bot || s.autoSeats[i])) { this._later(300, () => { if (s.seq === seq && s.phase === 'ready') { act(s, null, { type: 'readyGo' }); this.opts.onChange(); this._tick(); } }); return; }
        if (s.opts.idleMs > 0) this._later(s.opts.idleMs, () => { if (s.seq === seq && s.phase === 'ready') { log(s, '⏰ Nicht alle haben „Bereit“ gedrückt – die Runde startet automatisch.'); act(s, null, { type: 'readyGo' }); this.opts.onChange(); this._tick(); } });
        return;
      }
      // Online: reagiert der Spieler am Zug nicht, spielt das Spiel nach idleMs für ihn weiter (Erinnerung im Client nach der Hälfte)
      const idleAuto = s.idleAutoTurn === s.turn;
      const idleCounts = s.opts.idleMs > 0 && (s.phase === 'draw' || s.phase === 'play') && !this.isAuto(s.current) && !idleAuto;
      if (!idleCounts) s.idleFrom = 0;
      else {
        if (s.idleTurn !== s.turn || !s.idleFrom) { s.idleTurn = s.turn; s.idleFrom = Date.now(); }
        const ms = Math.max(0, s.idleFrom + s.opts.idleMs - Date.now());
        this._later(ms + 50, () => {
          if (s.seq !== seq || s.idleAutoTurn === s.turn) return;
          s.idleAutoTurn = s.turn;
          log(s, `⏰ ${s.players[s.current].name} hat ${Math.round(s.opts.idleMs / 1000)} Sekunden nicht reagiert – der Zug wird automatisch gespielt.`);
          this.opts.onChange(); this._tick();
        });
      }
      if (s.phase === 'lastLay' && s.lastLay) {
        // Bots legen ihre Vorgabe aus, wenn sie können; Menschen haben bis zum Zeitlimit
        for (const i of s.lastLay.pending.filter((i) => this.isAuto(i))) {
          this._later(700 + Math.random() * 900, () => {
            if (s.phase !== 'lastLay' || !s.lastLay.pending.includes(i)) return;
            const a = botLastLay(s, i);
            if (act(s, i, a) && a.type === 'layDown') act(s, i, { type: 'lastPass' });
            this.opts.onChange(); this._tick();
          });
        }
        const ms = Math.max(0, s.lastLay.deadline - Date.now());
        this._later(ms + 50, () => { if (s.seq === seq && s.phase === 'lastLay') { act(s, null, { type: 'lastLayTimeout' }); this.opts.onChange(); this._tick(); } });
        return;
      }
      if (s.phase === 'knock') {
        const pend = knockPending(s);
        const autos = pend.filter((i) => this.isAuto(i));
        const left = Math.max(200, s.knock.deadline - Date.now() - 400);
        for (const i of autos) {
          // Bots überlegen kurz – so haben Menschen eine faire Chance, zuerst zu klopfen
          const a = botAction(s, i) || { type: 'pass' };
          const d = a.type === 'knock' ? 900 + Math.random() * 1800 : 300 + Math.random() * 600;
          this._later(Math.min(d, left), () => {
            if (s.phase !== 'knock' || s.knock.responses[i] !== undefined) return;
            if (!act(s, i, a)) { this.opts.onChange(); this._tick(); }
          });
        }
        const ms = Math.max(0, s.knock.deadline - Date.now());
        this._later(ms + 50, () => { if (s.seq === seq && s.phase === 'knock') this.act(null, { type: 'knockTimeout' }); });
        return;
      }
      if (s.phase === 'draw' && !this.isAuto(s.current) && s.knock.order.length && s.knock.approveDeadline) {
        // keine Antwort vom Spieler am Zug → automatisch zustimmen
        const ms = Math.max(0, s.knock.approveDeadline - Date.now());
        this._later(ms + 50, () => {
          if (s.seq !== seq || s.phase !== 'draw') return;
          if (!act(s, s.current, { type: 'drawStock' })) { this.opts.onChange(); this._tick(); }
        });
      }
      if (s.phase === 'draw' && !this.isAuto(s.current) && !s.knock.order.length) {
        // Bots klopfen, solange der Mensch am Zug noch überlegt – dann wird er gefragt (genehmigen / selbst nehmen)
        const cands = s.players.map((_, i) => i).filter((i) => i !== s.current && this.isAuto(i) && canKnock(s, i) && s.knock.responses[i] === undefined);
        for (const i of cands) {
          if (!botWantsKnock(s, i)) continue;
          this._later(1200 + Math.random() * 1600, () => {
            if (s.seq !== seq || s.phase !== 'draw' || (s.knock.order || []).length) return;
            if (!act(s, i, { type: 'knock' })) { this.opts.onChange(); this._tick(); }
          });
        }
      }
      if ((s.phase === 'draw' || s.phase === 'play') && (this.isAuto(s.current) || idleAuto)) {
        let delay = s.phase === 'draw' ? this.opts.botDelay * 1.2 : this.opts.botDelay;
        // Können Menschen um die offene Karte klopfen, überlegt der Bot länger – damit „Klopfen“ lange genug zu sehen ist
        if (!idleAuto && s.phase === 'draw' && !s.knock.order.length && s.players.some((_, i) => i !== s.current && !this.isAuto(i) && canKnock(s, i))) delay = Math.max(delay, 5000);
        this._later(delay, () => {
          if (s.seq !== seq) return;
          const cur = s.current;
          let a = botAction(s, cur);
          let err = a ? act(s, cur, a) : 'none';
          if (err) {
            // Sicherheitsnetz: niemals hängen bleiben
            if (s.phase === 'draw') err = act(s, cur, { type: 'drawStock' });
            else if (s.phase === 'play') err = act(s, cur, { type: 'discard', cardId: s.players[cur].hand[0].id });
          }
          this.opts.onChange(); this._tick();
        });
      }
    }
  }

  return {
    SUITS, SUIT_SYM, SUIT_NAME, ROUNDS, TYPE_NAME, RANK_LABEL, isRed, rankLabel, normPos, cardLabel, cardPoints, handPoints,
    validMeld, runChoices, layOffResult, checkMeld, suggest, matchContract, slotLabel, fitsSlot, newGame, act, view, botAction, findContract, GameHost, canKnock, botLastLay,
  };
});

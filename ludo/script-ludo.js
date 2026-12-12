/* Ludo. Board is a 15x15 grid. Each token has a "rel" position:
   -1 = in base, 0..50 = on the shared 52-cell track (relative to its colour's start),
   51..55 = coloured home column, 56 = home (centre). */
const NAMES = ['Red', 'Green', 'Yellow', 'Blue']
const START = [0, 13, 26, 39]
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47])
const DICE = '⚀⚁⚂⚃⚄⚅'

const TRACK = []
;[[6,1,0,1,5],[5,6,-1,0,6],[0,7,0,1,2],[1,8,1,0,5],[6,9,0,1,6],[7,14,1,0,2],
  [8,13,0,-1,5],[9,8,1,0,6],[14,7,0,-1,2],[13,6,-1,0,5],[8,5,0,-1,6],[7,0,-1,0,2]]
  .forEach(([r, c, dr, dc, n]) => { for (let k = 0; k < n; k++) TRACK.push([r + dr * k, c + dc * k]) })
const HOME = [
  [1, 2, 3, 4, 5].map(c => [7, c]),
  [1, 2, 3, 4, 5].map(r => [r, 7]),
  [13, 12, 11, 10, 9].map(c => [7, c]),
  [13, 12, 11, 10, 9].map(r => [r, 7]),
]
const BASE = [
  [[2,2],[2,4],[4,2],[4,4]], [[2,10],[2,12],[4,10],[4,12]],
  [[10,10],[10,12],[12,10],[12,12]], [[10,2],[10,4],[12,2],[12,4]],
]
const QUAD = [[0, 0], [0, 9], [9, 9], [9, 0]] // top-left corner of each colour's 6x6 base

const $ = id => document.getElementById(id)
const key = (r, c) => r + ',' + c
let started = false // online host: has the game begun (room locked)?
const textEsc = t => String(t).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]))
let G

const absOf = (color, rel) => (START[color] + rel) % 52
function cellOf(color, rel, i) {
  if (rel === -1) return BASE[color][i]
  if (rel <= 50) return TRACK[absOf(color, rel)]
  if (rel <= 55) return HOME[color][rel - 51]
  return null
}
const cur = () => G.seats[G.turn]
const role = () => Online.role()
const isCpu = () => !G.human[G.turn]
// Is it the local player's turn to act? (offline: any human seat; online: only my own seat)
const isMine = () => G.human[G.turn] && (!role() || G.turn === (role() === 'host' ? 0 : Online.seat()))
const nameOfSeat = i => G.names && G.names[i] ? G.names[i] : NAMES[G.seats[i]]
const legal = (color, roll) => G.tokens[color].map((rel, i) => (rel === -1 ? (roll === 6 ? i : -1) : rel + roll <= 56 ? i : -1)).filter(i => i >= 0)
const target = (color, i, roll) => (G.tokens[color][i] === -1 ? 0 : G.tokens[color][i] + roll)

function enemiesAt(color, nr) {
  if (nr > 50 || SAFE.has(absOf(color, nr))) return 0
  let n = 0
  for (const o of G.seats) if (o !== color) for (const r of G.tokens[o]) if (r >= 0 && r <= 50 && absOf(o, r) === absOf(color, nr)) n++
  return n
}

function newGame() {
  if (role() === 'guest') return
  if (G) clearTimeout(G.timer)
  const n = +$('players').value
  // Online: a seat is human if someone (host = seat 0, guests = 1..3) sits in it; the rest are computer players.
  const h = Math.min(+$('humans').value, n)
  const seats = n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3]
  const human = seats.map((_, i) => (role() === 'host' ? !!Online.nameOf(i) : i < h))
  const names = seats.map((s, i) => (role() === 'host' && human[i] ? Online.nameOf(i) : human[i] ? NAMES[s] : 'Computer'))
  const lobby = role() === 'host' && !started
  G = {seats, human, names, tokens: {}, turn: 0, roll: null, sixes: 0, over: false, msg: lobby ? `Lobby — ${human.filter(Boolean).length} player(s) so far. Press New Game to start (computers fill the other seats).` : '', timer: null, busy: false, lobby}
  seats.forEach(s => (G.tokens[s] = [-1, -1, -1, -1]))
  buildBoard()
  render()
  if (!lobby) startTurn()
}

function buildBoard() {
  const el = $('board')
  el.innerHTML = ''
  const trackIdx = new Map(TRACK.map((p, i) => [key(...p), i]))
  const homeOf = new Map()
  HOME.forEach((h, c) => h.forEach(p => homeOf.set(key(...p), c)))
  const spots = new Set(BASE.flat().map(p => key(...p)))
  G.cells = new Map()
  for (let r = 0; r < 15; r++) for (let c = 0; c < 15; c++) {
    if (r >= 6 && r <= 8 && c >= 6 && c <= 8) continue
    const d = document.createElement('div')
    d.className = 'cell'
    const k = key(r, c)
    if (trackIdx.has(k)) {
      const i = trackIdx.get(k)
      d.classList.add('track')
      const sc = START.indexOf(i)
      if (sc >= 0) d.classList.add('start', 'c' + sc)
      else if (SAFE.has(i)) d.classList.add('star')
    } else if (homeOf.has(k)) d.classList.add('home', 'c' + homeOf.get(k))
    else {
      const q = QUAD.findIndex(([qr, qc]) => r >= qr && r < qr + 6 && c >= qc && c < qc + 6)
      d.classList.add('q' + q)
      const [qr, qc] = QUAD[q]
      if (r > qr && r < qr + 5 && c > qc && c < qc + 5) d.classList.add('inner')
      if (spots.has(k)) d.classList.add('spot')
    }
    d.style.gridRow = r + 1
    d.style.gridColumn = c + 1
    G.cells.set(k, d)
    el.appendChild(d)
  }
  G.center = document.createElement('div')
  G.center.className = 'center'
  el.appendChild(G.center)
}

function render() {
  G.cells.forEach(d => { d.querySelectorAll('.tok').forEach(t => t.remove()); d.classList.remove('multi') })
  G.center.innerHTML = ''
  const can = G.roll && isMine() && !G.over ? new Set(legal(cur(), G.roll)) : new Set()
  for (const color of G.seats) G.tokens[color].forEach((rel, i) => {
    const t = document.createElement('div')
    t.className = 'tok c' + color
    t.dataset.color = color
    t.dataset.i = i
    if (color === cur() && can.has(i)) t.classList.add('can')
    if (rel === 56) return G.center.appendChild(t)
    const [r, c] = cellOf(color, rel, i)
    const d = G.cells.get(key(r, c))
    d.appendChild(t)
    if (d.querySelectorAll('.tok').length > 1) d.classList.add('multi')
  })
  $('dice').textContent = G.roll ? DICE[G.roll - 1] : '⚀'
  $('dice').classList.toggle('rolling', !!G.busy)
  $('roll').disabled = G.over || G.lobby || !isMine() || G.roll !== null || G.busy
  $('new-game').disabled = role() === 'guest'
  $('players').disabled = $('humans').disabled = !!role()
  $('scores').innerHTML = G.seats.map((s, i) => {
    const home = G.tokens[s].filter(r => r === 56).length
    return `<div class="pl ${i === G.turn && !G.over ? 'active' : ''}"><span class="dot" style="background:var(--c${s})"></span>${G.names && G.names[i] ? textEsc(G.names[i]) : NAMES[s]} (${NAMES[s]}) · home ${home}/4</div>`
  }).join('')
  $('status').textContent = G.msg || (G.over ? '' : `${nameOfSeat(G.turn)}'s turn — ${isMine() ? 'roll the dice' : G.human[G.turn] ? 'waiting…' : 'computer playing…'}`)
  sync()
}

function later(fn, ms) { const g = G; G.timer = setTimeout(() => { if (g === G) fn() }, ms) }

function startTurn() {
  if (G.over) return
  G.msg = ''
  render()
  if (isCpu()) later(roll, 800)
}

function roll() {
  if (G.over || G.lobby || G.roll !== null) return
  G.busy = true
  render()
  const g = G
  later(() => {
    if (g !== G) return
    G.busy = false
    G.roll = 1 + Math.floor(Math.random() * 6)
    if (G.roll === 6) G.sixes++
    if (G.sixes >= 3) {
      G.msg = `${nameOfSeat(G.turn)} rolled three 6s in a row — turn forfeited.`
      render()
      return later(() => endTurn(), 1300)
    }
    const moves = legal(cur(), G.roll)
    if (!moves.length) {
      G.msg = `${nameOfSeat(G.turn)} rolled ${G.roll} — no move possible.`
      render()
      return later(() => endTurn(), 1100)
    }
    G.msg = `${nameOfSeat(G.turn)} rolled ${G.roll}${!isCpu() && moves.length > 1 ? ' — pick a token' : ''}`
    render()
    if (isCpu()) later(() => move(cpuPick(moves)), 800)
    else if (moves.length === 1) later(() => move(moves[0]), 700)
  }, 450)
}

function cpuPick(moves) {
  const color = cur(), roll = G.roll
  let best = -1, bi = moves[0]
  for (const i of moves) {
    const rel = G.tokens[color][i], nr = target(color, i, roll)
    let s = nr * 0.3 + Math.random()
    s += enemiesAt(color, nr) * 100
    if (nr === 56) s += 80
    if (rel === -1) s += 60
    if (nr > 50 && rel <= 50) s += 40
    if (nr <= 50 && SAFE.has(absOf(color, nr))) s += 25
    if (rel <= 50 && rel >= 0 && !SAFE.has(absOf(color, rel))) s += 8
    if (s > best) { best = s; bi = i }
  }
  return bi
}

function move(i) {
  if (G.over || G.roll === null) return
  const color = cur(), roll = G.roll, nr = target(color, i, roll)
  let captured = 0
  if (nr <= 50 && !SAFE.has(absOf(color, nr))) {
    for (const o of G.seats) if (o !== color) G.tokens[o] = G.tokens[o].map(r => {
      if (r >= 0 && r <= 50 && absOf(o, r) === absOf(color, nr)) { captured++; return -1 }
      return r
    })
  }
  G.tokens[color][i] = nr
  if (G.tokens[color].every(r => r === 56)) {
    G.over = true
    if (role() === 'host') Online.setLocked(false)
    G.msg = `🎉 ${nameOfSeat(G.turn)} wins!`
    G.roll = null
    return render()
  }
  const extra = roll === 6 || captured > 0 || nr === 56
  G.msg = captured ? `${nameOfSeat(G.turn)} captured ${captured} token${captured > 1 ? 's' : ''}!` : nr === 56 ? `${nameOfSeat(G.turn)} got a token home!` : ''
  G.roll = null
  if (extra) { render(); later(startTurn, captured || nr === 56 ? 700 : 100) } else endTurn()
}

function endTurn() {
  G.roll = null
  G.sixes = 0
  G.turn = (G.turn + 1) % G.seats.length
  startTurn()
}

$('board').addEventListener('click', e => {
  const t = e.target.closest('.tok')
  if (!t || !t.classList.contains('can') || !G.roll || !isMine()) return
  if (role() === 'guest') Online.send({a: 'move', i: +t.dataset.i})
  else move(+t.dataset.i)
})
$('roll').addEventListener('click', () => { if (role() === 'guest') Online.send({a: 'roll'}); else roll() })
function resetGame() {
  if (role() === 'guest') return
  clearTimeout(G && G.timer)
  newGame()
}
function startOnline() { started = true; Online.setLocked(true); resetGame() }
$('new-game').addEventListener('click', () => (role() === 'host' ? startOnline() : resetGame()))
$('players').addEventListener('change', () => {
  const n = +$('players').value
  ;[...$('humans').options].forEach(o => (o.disabled = +o.value > n))
  if (+$('humans').value > n) $('humans').value = n
})
/* ---------- Online: host runs the game and broadcasts snapshots; guests send roll/move requests ---------- */
function sync() {
  if (role() !== 'host' || !G) return
  Online.broadcast({s: {seats: G.seats, human: G.human, names: G.names, tokens: G.tokens, turn: G.turn, roll: G.roll,
    sixes: G.sixes, over: G.over, msg: G.msg, busy: G.busy, lobby: !!G.lobby}})
}
function validSnap(x) {
  if (!x || !Array.isArray(x.seats) || x.seats.length < 2 || x.seats.length > 4 || !x.seats.every(s => [0, 1, 2, 3].includes(s))) return false
  const n = x.seats.length
  return Array.isArray(x.human) && x.human.length === n && Array.isArray(x.names) && x.names.length === n &&
    x.tokens && x.seats.every(s => Array.isArray(x.tokens[s]) && x.tokens[s].length === 4 && x.tokens[s].every(r => Number.isInteger(r) && r >= -1 && r <= 56)) &&
    Number.isInteger(x.turn) && x.turn >= 0 && x.turn < n && (x.roll === null || (Number.isInteger(x.roll) && x.roll >= 1 && x.roll <= 6)) &&
    typeof x.over === 'boolean' && typeof x.msg === 'string'
}
function applySnap(x) {
  const same = G && G.cells && G.seats && G.seats.join() === x.seats.join()
  const keep = same ? {cells: G.cells, center: G.center} : null
  G = {seats: x.seats, human: x.human.map(Boolean), names: x.names.map(n => String(n).slice(0, 16)), tokens: x.tokens, turn: x.turn, roll: x.roll,
    sixes: x.sixes | 0, over: x.over, msg: x.msg.slice(0, 160), busy: !!x.busy, lobby: !!x.lobby, timer: null}
  if (keep) Object.assign(G, keep); else buildBoard()
  render()
}
Online.init({
  game: 'ludo', maxGuests: 3, mount: $('online-mount'),
  onHosting: () => { started = false; resetGame() },
  onJoin: () => { if (!started || G.over) { if (!started) resetGame(); else render() } },
  onLeave: seat => {
    if (!started) return resetGame()
    if (seat < G.human.length && G.human[seat]) { // a player dropped: a computer takes over their seat
      G.human[seat] = false; G.names[seat] = 'Computer'
      if (G.turn === seat && !G.over) { clearTimeout(G.timer); G.roll = null; G.busy = false; startTurn() } else render()
    }
  },
  onRoster: () => {},
  onConnected: () => { G = {seats: [0, 2], human: [true, true], names: ['…', '…'], tokens: {0: [-1, -1, -1, -1], 2: [-1, -1, -1, -1]}, turn: 0, roll: null, sixes: 0, over: false, msg: 'Waiting for the host…', busy: false}; buildBoard(); render() },
  onReset: () => { started = false; resetGame() },
  onData: (a, b) => {
    if (role() === 'host') {
      const seat = a
      if (!b || G.over || G.lobby || !G.human[G.turn] || G.turn !== seat) return
      if (b.a === 'roll' && G.roll === null && !G.busy) roll()
      else if (b.a === 'move' && Number.isInteger(b.i) && G.roll !== null && legal(cur(), G.roll).includes(b.i)) move(b.i)
    } else if (a && a.s && validSnap(a.s)) applySnap(a.s)
  },
})
newGame()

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
let G

const absOf = (color, rel) => (START[color] + rel) % 52
function cellOf(color, rel, i) {
  if (rel === -1) return BASE[color][i]
  if (rel <= 50) return TRACK[absOf(color, rel)]
  if (rel <= 55) return HOME[color][rel - 51]
  return null
}
const cur = () => G.seats[G.turn]
const isHuman = () => G.human[G.turn]
const legal = (color, roll) => G.tokens[color].map((rel, i) => (rel === -1 ? (roll === 6 ? i : -1) : rel + roll <= 56 ? i : -1)).filter(i => i >= 0)
const target = (color, i, roll) => (G.tokens[color][i] === -1 ? 0 : G.tokens[color][i] + roll)

function enemiesAt(color, nr) {
  if (nr > 50 || SAFE.has(absOf(color, nr))) return 0
  let n = 0
  for (const o of G.seats) if (o !== color) for (const r of G.tokens[o]) if (r >= 0 && r <= 50 && absOf(o, r) === absOf(color, nr)) n++
  return n
}

function newGame() {
  const n = +$('players').value, h = Math.min(+$('humans').value, n)
  const seats = n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3]
  G = {seats, human: seats.map((_, i) => i < h), tokens: {}, turn: 0, roll: null, sixes: 0, over: false, msg: '', timer: null}
  seats.forEach(s => (G.tokens[s] = [-1, -1, -1, -1]))
  buildBoard()
  render()
  startTurn()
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
  const can = G.roll && isHuman() && !G.over ? new Set(legal(cur(), G.roll)) : new Set()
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
  $('roll').disabled = G.over || !isHuman() || G.roll !== null || G.busy
  $('scores').innerHTML = G.seats.map((s, i) => {
    const home = G.tokens[s].filter(r => r === 56).length
    return `<div class="pl ${i === G.turn && !G.over ? 'active' : ''}"><span class="dot" style="background:var(--c${s})"></span>${NAMES[s]} — ${G.human[i] ? 'Human' : 'Computer'} · home ${home}/4</div>`
  }).join('')
  $('status').textContent = G.msg || (G.over ? '' : `${NAMES[cur()]}'s turn — ${isHuman() ? 'roll the dice' : 'computer playing…'}`)
}

function later(fn, ms) { const g = G; G.timer = setTimeout(() => { if (g === G) fn() }, ms) }

function startTurn() {
  if (G.over) return
  G.msg = ''
  render()
  if (!isHuman()) later(roll, 800)
}

function roll() {
  if (G.over || G.roll !== null) return
  G.busy = true
  $('dice').classList.add('rolling')
  render()
  const g = G
  later(() => {
    if (g !== G) return
    $('dice').classList.remove('rolling')
    G.busy = false
    G.roll = 1 + Math.floor(Math.random() * 6)
    if (G.roll === 6) G.sixes++
    if (G.sixes >= 3) {
      G.msg = `${NAMES[cur()]} rolled three 6s in a row — turn forfeited.`
      render()
      return later(() => endTurn(), 1300)
    }
    const moves = legal(cur(), G.roll)
    if (!moves.length) {
      G.msg = `${NAMES[cur()]} rolled ${G.roll} — no move possible.`
      render()
      return later(() => endTurn(), 1100)
    }
    G.msg = `${NAMES[cur()]} rolled ${G.roll}${isHuman() && moves.length > 1 ? ' — pick a token' : ''}`
    render()
    if (!isHuman()) later(() => move(cpuPick(moves)), 800)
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
    G.msg = `🎉 ${NAMES[color]} wins!`
    G.roll = null
    return render()
  }
  const extra = roll === 6 || captured > 0 || nr === 56
  G.msg = captured ? `${NAMES[color]} captured ${captured} token${captured > 1 ? 's' : ''}!` : nr === 56 ? `${NAMES[color]} got a token home!` : ''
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
  if (!t || !t.classList.contains('can') || !G.roll || !isHuman()) return
  move(+t.dataset.i)
})
$('roll').addEventListener('click', roll)
function resetGame() { clearTimeout(G && G.timer); newGame() }
$('new-game').addEventListener('click', resetGame)
$('players').addEventListener('change', () => {
  const n = +$('players').value
  ;[...$('humans').options].forEach(o => (o.disabled = +o.value > n))
  if (+$('humans').value > n) $('humans').value = n
})
newGame()

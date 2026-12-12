/* Checkers (English draughts). Board: 64 squares, index = row*8+col, row 0 at top.
   'r'/'R' red man/king (moves up), 'w'/'W' white man/king (moves down). */
const opp = c => (c === 'r' ? 'w' : 'r')
const colorOf = p => (p ? p.toLowerCase() : null)
const isKing = p => !!p && p === p.toUpperCase()
const NAME = {r: 'Red', w: 'White'}

function newState() {
  const board = Array(64).fill(null)
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    if ((r + c) % 2 === 1) { if (r < 3) board[r * 8 + c] = 'w'; else if (r > 4) board[r * 8 + c] = 'r' }
  }
  return {board, turn: 'r', quiet: 0}
}

function dirs(color, king) {
  const f = color === 'r' ? -1 : 1
  return king ? [[f, -1], [f, 1], [-f, -1], [-f, 1]] : [[f, -1], [f, 1]]
}

function jumpsFrom(board, from, out) {
  const p = board[from], color = colorOf(p), b = board.slice()
  b[from] = null
  const dfs = (pos, king, path, caps) => {
    let any = false
    for (const [dr, dc] of dirs(color, king)) {
      const r = (pos >> 3) + dr, c = (pos & 7) + dc, r2 = r + dr, c2 = c + dc
      if (r2 < 0 || r2 > 7 || c2 < 0 || c2 > 7) continue
      const mid = r * 8 + c, land = r2 * 8 + c2
      if (b[mid] && colorOf(b[mid]) !== color && !b[land]) {
        any = true
        const saved = b[mid]
        b[mid] = null
        if (!king && r2 === (color === 'r' ? 0 : 7)) out.push({path: [...path, land], caps: [...caps, mid]})
        else dfs(land, king, [...path, land], [...caps, mid])
        b[mid] = saved
      }
    }
    if (!any && path.length > 1) out.push({path, caps})
  }
  dfs(from, isKing(p), [from], [])
}

function genMoves(s) {
  const jumps = [], steps = []
  for (let i = 0; i < 64; i++) {
    const p = s.board[i]
    if (!p || colorOf(p) !== s.turn) continue
    jumpsFrom(s.board, i, jumps)
    for (const [dr, dc] of dirs(s.turn, isKing(p))) {
      const r = (i >> 3) + dr, c = (i & 7) + dc
      if (r >= 0 && r < 8 && c >= 0 && c < 8 && !s.board[r * 8 + c]) steps.push({path: [i, r * 8 + c], caps: []})
    }
  }
  return jumps.length ? jumps : steps
}

function applyMove(s, m) {
  const b = s.board.slice(), from = m.path[0], to = m.path[m.path.length - 1]
  let p = b[from]
  const wasMan = !isKing(p)
  b[from] = null
  m.caps.forEach(i => (b[i] = null))
  if (wasMan && (to >> 3) === (colorOf(p) === 'r' ? 0 : 7)) p = p.toUpperCase()
  b[to] = p
  return {board: b, turn: opp(s.turn), quiet: m.caps.length || wasMan ? 0 : s.quiet + 1}
}

/* ---------- AI ---------- */
function evalFor(s, color) {
  let v = 0
  for (let i = 0; i < 64; i++) {
    const p = s.board[i]
    if (!p) continue
    const c = colorOf(p), r = i >> 3, col = i & 7
    let x = isKing(p) ? 170 : 100
    if (!isKing(p)) x += (c === 'r' ? 7 - r : r) * 4
    else x += 6 - Math.abs(3.5 - r) - Math.abs(3.5 - col)
    if (!isKing(p) && (c === 'r' ? r === 7 : r === 0)) x += 6
    v += c === color ? x : -x
  }
  return v
}

function negamax(s, d, a, b, ply) {
  const ms = genMoves(s)
  if (!ms.length) return -100000 + ply
  if (s.quiet >= 80) return 0
  if (d <= 0 && !ms[0].caps.length) return evalFor(s, s.turn)
  let best = -Infinity
  for (const m of ms) {
    const v = -negamax(applyMove(s, m), d - 1, -b, -a, ply + 1)
    if (v > best) best = v
    if (best > a) a = best
    if (a >= b) break
  }
  return best
}

function pickMove(s, level) {
  const ms = genMoves(s)
  if (ms.length === 1) return ms[0]
  if (level === 0 && Math.random() < 0.3) return ms[Math.floor(Math.random() * ms.length)]
  const depth = [2, 5, 8][level]
  let best = -Infinity, pool = []
  for (const m of ms) {
    const v = -negamax(applyMove(s, m), depth - 1, -Infinity, Infinity, 1) + Math.random() * 0.5
    if (v > best) { best = v; pool = [m] } else if (v === best) pool.push(m)
  }
  return pool[Math.floor(Math.random() * pool.length)]
}

/* ---------- UI ---------- */
const $ = id => document.getElementById(id)
let state, history, sel, last, over, flipped, thinking

const role = () => Online.role()
const nameOf = c => (role() && Online.nameOf(c === 'r' ? 0 : 1)) || NAME[c]
function humanColors() {
  if (role()) return [role() === 'host' ? 'r' : 'w']
  return $('opponent').value === 'friend' ? ['r', 'w'] : [$('color').value]
}
const waitingForGuest = () => role() === 'host' && Online.roster().length < 2
function validSnap(s) {
  const st = s.state
  return st && Array.isArray(st.board) && st.board.length === 64 && st.board.every(p => p === null || 'rwRW'.includes(p) && p.length === 1) &&
    (st.turn === 'r' || st.turn === 'w') && Array.isArray(s.last) && [null, 'r', 'w', 'draw'].includes(s.over)
}
function sync() { if (role() === 'host') Online.broadcast({s: {state, last, over: over || null}}) }
const isHumanTurn = () => !over && !thinking && humanColors().includes(state.turn)

function newGame() {
  if (role() === 'guest') return
  state = newState(); history = []; sel = null; last = []; over = null; thinking = false
  flipped = !role() && $('opponent').value === 'computer' && $('color').value === 'w'
  render()
  sync()
  maybeComputer()
}

function render() {
  const moves = over ? [] : genMoves(state)
  const mustFrom = new Set(isHumanTurn() && moves.length && moves[0].caps.length ? moves.map(m => m.path[0]) : [])
  let targets = new Set()
  if (sel) {
    const n = sel.length
    moves.filter(m => m.path.length > n && sel.every((x, i) => m.path[i] === x)).forEach(m => targets.add(m.path[n]))
  }
  const el = $('board')
  el.innerHTML = ''
  for (let k = 0; k < 64; k++) {
    const i = flipped ? 63 - k : k
    const d = document.createElement('div')
    const dark = ((i >> 3) + (i & 7)) % 2 === 1
    d.className = 'sq ' + (dark ? 'dark' : 'light')
    d.dataset.i = i
    if (dark) d.classList.add('playable')
    if (last.includes(i)) d.classList.add('last')
    if (sel && sel.includes(i)) d.classList.add('selected')
    if (targets.has(i)) d.classList.add('target')
    if (mustFrom.has(i) && !sel) d.classList.add('must')
    const p = state.board[i]
    if (p) {
      const pc = document.createElement('div')
      pc.className = 'pc ' + colorOf(p)
      if (isKing(p)) pc.textContent = '♛'
      d.appendChild(pc)
    }
    el.appendChild(d)
  }
  const cnt = {r: 0, w: 0}
  state.board.forEach(p => p && cnt[colorOf(p)]++)
  $('count').innerHTML = ['r', 'w'].map(c => `<div><span class="dot ${c}"></span>${nameOf(c)}: ${cnt[c]}</div>`).join('')
  let msg
  if (over) msg = over === 'draw' ? 'Draw — 40 moves without progress.' : `${nameOf(over)} wins!`
  else if (waitingForGuest()) msg = 'Waiting for a player to join…'
  else if (thinking) msg = `${NAME[state.turn]} (computer) is thinking…`
  else {
    const hint = moves.length && moves[0].caps.length ? ' — you must capture' : ''
    msg = `${nameOf(state.turn)} to move${hint}`
  }
  $('status').textContent = msg
  $('undo').disabled = !history.length || thinking || !!role()
  $('new-game').disabled = role() === 'guest'
  const hideOpts = role() || $('opponent').value === 'friend' ? 'none' : ''
  $('color-wrap').style.display = hideOpts
  $('level-wrap').style.display = hideOpts
  $('opponent').disabled = !!role()
}

function commit(m) {
  history.push({state, last})
  state = applyMove(state, m)
  last = [m.path[0], m.path[m.path.length - 1]]
  sel = null
  if (!genMoves(state).length) over = opp(state.turn)
  else if (state.quiet >= 80) over = 'draw'
  render()
  sync()
  maybeComputer()
}

function maybeComputer() {
  if (role() || over || humanColors().includes(state.turn)) return
  thinking = true
  render()
  setTimeout(() => {
    const m = pickMove(state, +$('level').value)
    thinking = false
    commit(m)
  }, 350)
}

$('board').addEventListener('click', e => {
  const d = e.target.closest('.sq')
  if (!d || !isHumanTurn()) return
  const i = +d.dataset.i, moves = genMoves(state)
  if (sel) {
    const n = sel.length
    const cands = moves.filter(m => m.path.length > n && sel.every((x, k) => m.path[k] === x))
    if (cands.some(m => m.path[n] === i)) {
      const path = [...sel, i]
      const done = cands.find(m => m.path.length === path.length && path.every((x, k) => m.path[k] === x))
      if (done && role() === 'guest') { Online.send({a: 'move', path: done.path}); sel = null; render() }
      else if (done) commit(done)
      else { sel = path; render() }
      return
    }
  }
  const own = state.board[i] && colorOf(state.board[i]) === state.turn
  sel = own && moves.some(m => m.path[0] === i) && !(sel && sel.length > 1) ? [i] : (sel && sel.length > 1 ? sel : null)
  render()
})

$('undo').addEventListener('click', () => {
  if (!history.length || thinking || role()) return
  do {
    const h = history.pop()
    state = h.state; last = h.last
  } while (history.length && !humanColors().includes(state.turn))
  over = null; sel = null
  render()
})
$('flip').addEventListener('click', () => { flipped = !flipped; render() })
$('new-game').addEventListener('click', newGame)
$('opponent').addEventListener('change', newGame)
$('color').addEventListener('change', newGame)

Online.init({
  game: 'checkers', maxGuests: 1, mount: $('online-mount'),
  onHosting: () => newGame(),
  onJoin: () => newGame(),
  onLeave: () => { newGame() },
  onRoster: () => render(),
  onConnected: () => { flipped = true; state = newState(); last = []; over = null; sel = null; history = []; render() },
  onReset: () => newGame(),
  onData: (a, b) => {
    if (role() === 'host') { // a = seat, b = message from guest
      const d = b
      if (a !== 1 || !d || d.a !== 'move' || !Array.isArray(d.path) || over || state.turn !== 'w') return
      const m = genMoves(state).find(x => x.path.length === d.path.length && x.path.every((v, i) => v === d.path[i]))
      if (m) commit(m)
    } else if (a && a.s && validSnap(a.s)) { // guest: a = snapshot message
      state = {board: a.s.state.board, turn: a.s.state.turn, quiet: +a.s.state.quiet || 0}
      last = a.s.last.filter(Number.isInteger); over = a.s.over; sel = null
      render()
    }
  },
})
newGame()

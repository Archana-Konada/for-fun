/* ===================== Chess engine ===================== */
// Board: array of 64, index 0 = a8 ... 63 = h1. Uppercase = white, lowercase = black.
const FILES = 'abcdefgh'
const VAL = {p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000}
const NAMES = {p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king'}
const KN = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]
const KG = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]
const DIAG = [[-1,-1],[-1,1],[1,-1],[1,1]]
const ORTH = [[-1,0],[1,0],[0,-1],[0,1]]
const MATE = 100000

const sqName = i => FILES[i & 7] + (8 - (i >> 3))
const isW = p => p < 'a'
const colorOf = p => (p ? (isW(p) ? 'w' : 'b') : null)
const other = c => (c === 'w' ? 'b' : 'w')

function newState() {
  const board = []
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'.split('/').forEach(row => {
    for (const ch of row) {
      if (/\d/.test(ch)) for (let k = 0; k < +ch; k++) board.push(null)
      else board.push(ch)
    }
  })
  return {board, turn: 'w', castle: {K: true, Q: true, k: true, q: true}, ep: -1, half: 0, full: 1}
}

// Returns list of attacker piece values (or just [1] / [] when firstOnly) attacking sq by colour `by`
function scan(b, sq, by, firstOnly) {
  const r = sq >> 3, c = sq & 7, out = [], W = by === 'w'
  const at = (rr, cc) => (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 ? b[rr * 8 + cc] : null)
  const pr = W ? r + 1 : r - 1, pp = W ? 'P' : 'p'
  for (const dc of [-1, 1]) if (at(pr, c + dc) === pp) { out.push(VAL.p); if (firstOnly) return out }
  const N = W ? 'N' : 'n', K = W ? 'K' : 'k'
  for (const [dr, dc] of KN) if (at(r + dr, c + dc) === N) { out.push(VAL.n); if (firstOnly) return out }
  for (const [dr, dc] of KG) if (at(r + dr, c + dc) === K) { out.push(VAL.k); if (firstOnly) return out }
  const slide = (dirs, a, q, v) => {
    for (const [dr, dc] of dirs) {
      let rr = r + dr, cc = c + dc
      while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
        const p = b[rr * 8 + cc]
        if (p) {
          if (p === a || p === q) out.push(p === q ? VAL.q : v)
          break
        }
        rr += dr; cc += dc
      }
      if (firstOnly && out.length) return
    }
  }
  slide(DIAG, W ? 'B' : 'b', W ? 'Q' : 'q', VAL.b)
  if (firstOnly && out.length) return out
  slide(ORTH, W ? 'R' : 'r', W ? 'Q' : 'q', VAL.r)
  return out
}
const attacked = (b, sq, by) => scan(b, sq, by, true).length > 0

function kingSq(b, color) { return b.indexOf(color === 'w' ? 'K' : 'k') }
function inCheck(s, color) { return attacked(s.board, kingSq(s.board, color), other(color)) }

function pseudoMoves(s) {
  const b = s.board, color = s.turn, W = color === 'w', out = []
  const add = (from, to, extra) => out.push(Object.assign({from, to, piece: b[from], capture: b[to] || null}, extra))
  for (let i = 0; i < 64; i++) {
    const p = b[i]
    if (!p || colorOf(p) !== color) continue
    const t = p.toLowerCase(), r = i >> 3, c = i & 7
    if (t === 'p') {
      const dir = W ? -1 : 1, startRow = W ? 6 : 1, promoRow = W ? 0 : 7
      const push = (to, extra) => {
        if ((to >> 3) === promoRow) for (const pr of ['q', 'r', 'b', 'n']) add(i, to, Object.assign({promo: pr}, extra))
        else add(i, to, extra)
      }
      const one = (r + dir) * 8 + c
      if (!b[one]) {
        push(one)
        if (r === startRow && !b[one + dir * 8]) add(i, one + dir * 8, {double: true})
      }
      for (const dc of [-1, 1]) {
        const cc = c + dc
        if (cc < 0 || cc > 7) continue
        const to = (r + dir) * 8 + cc
        if (b[to] && colorOf(b[to]) !== color) push(to)
        else if (to === s.ep) add(i, to, {ep: true, capture: W ? 'p' : 'P'})
      }
    } else if (t === 'n' || t === 'k') {
      for (const [dr, dc] of (t === 'n' ? KN : KG)) {
        const rr = r + dr, cc = c + dc
        if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue
        const to = rr * 8 + cc
        if (!b[to] || colorOf(b[to]) !== color) add(i, to)
      }
      if (t === 'k') {
        const home = W ? 60 : 4, enemy = other(color)
        if (i === home && !attacked(b, home, enemy)) {
          if (s.castle[W ? 'K' : 'k'] && !b[home + 1] && !b[home + 2] && b[home + 3] === (W ? 'R' : 'r') &&
              !attacked(b, home + 1, enemy) && !attacked(b, home + 2, enemy)) add(i, home + 2, {castle: true})
          if (s.castle[W ? 'Q' : 'q'] && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === (W ? 'R' : 'r') &&
              !attacked(b, home - 1, enemy) && !attacked(b, home - 2, enemy)) add(i, home - 2, {castle: true})
        }
      }
    } else {
      const dirs = t === 'b' ? DIAG : t === 'r' ? ORTH : DIAG.concat(ORTH)
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const to = rr * 8 + cc
          if (b[to]) { if (colorOf(b[to]) !== color) add(i, to); break }
          add(i, to)
          rr += dr; cc += dc
        }
      }
    }
  }
  return out
}

function applyMove(s, m) {
  const b = s.board.slice(), W = s.turn === 'w'
  const p = b[m.from]
  b[m.from] = null
  b[m.to] = m.promo ? (W ? m.promo.toUpperCase() : m.promo) : p
  if (m.ep) b[m.to + (W ? 8 : -8)] = null
  if (m.castle) {
    if (m.to > m.from) { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = null }
    else { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = null }
  }
  const castle = Object.assign({}, s.castle)
  if (p === 'K') { castle.K = false; castle.Q = false }
  if (p === 'k') { castle.k = false; castle.q = false }
  for (const sq of [m.from, m.to]) {
    if (sq === 63) castle.K = false
    if (sq === 56) castle.Q = false
    if (sq === 7) castle.k = false
    if (sq === 0) castle.q = false
  }
  return {
    board: b, turn: other(s.turn), castle,
    ep: m.double ? (m.from + m.to) / 2 : -1,
    half: (p.toLowerCase() === 'p' || m.capture) ? 0 : s.half + 1,
    full: s.full + (W ? 0 : 1)
  }
}

function legalMoves(s) {
  return pseudoMoves(s).filter(m => !inCheck(applyMove(s, m), s.turn))
}

function sanOf(s, m, legal) {
  if (m.castle) return (m.to > m.from ? 'O-O' : 'O-O-O') + suffix(s, m)
  const t = m.piece.toLowerCase()
  let str = ''
  if (t === 'p') {
    if (m.capture) str += FILES[m.from & 7] + 'x'
    str += sqName(m.to)
    if (m.promo) str += '=' + m.promo.toUpperCase()
  } else {
    str += t.toUpperCase()
    const rivals = (legal || legalMoves(s)).filter(o => o.piece === m.piece && o.to === m.to && o.from !== m.from)
    if (rivals.length) {
      if (!rivals.some(o => (o.from & 7) === (m.from & 7))) str += FILES[m.from & 7]
      else if (!rivals.some(o => (o.from >> 3) === (m.from >> 3))) str += 8 - (m.from >> 3)
      else str += sqName(m.from)
    }
    if (m.capture) str += 'x'
    str += sqName(m.to)
  }
  return str + suffix(s, m)
}
function suffix(s, m) {
  const n = applyMove(s, m)
  if (!inCheck(n, n.turn)) return ''
  return legalMoves(n).length ? '+' : '#'
}

function plainOf(s, m, short) {
  if (m.castle) return m.to > m.from ? 'Castle kingside' : 'Castle queenside'
  const name = NAMES[m.piece.toLowerCase()]
  const N = name[0].toUpperCase() + name.slice(1)
  let str
  if (short) str = `${N} ${sqName(m.from)}${m.capture ? '×' : '→'}${sqName(m.to)}`
  else if (m.capture) str = `${N} ${sqName(m.from)} captures the ${NAMES[m.capture.toLowerCase()]} on ${sqName(m.to)}`
  else str = `${N} ${sqName(m.from)} to ${sqName(m.to)}`
  if (m.promo) str += short ? '=' + m.promo.toUpperCase() : ` and promotes to a ${NAMES[m.promo]}`
  const x = suffix(s, m)
  if (x === '+') str += short ? '+' : ' (check)'
  if (x === '#') str += short ? '#' : ' (checkmate)'
  return str
}

function insufficient(b) {
  const rest = b.filter(p => p && p.toLowerCase() !== 'k').map(p => p.toLowerCase())
  if (!rest.length) return true
  return rest.length === 1 && (rest[0] === 'b' || rest[0] === 'n')
}
const posKey = s => s.board.map(p => p || '.').join('') + s.turn + JSON.stringify(s.castle) + s.ep

/* ---------- Evaluation & search ---------- */
function pst(t, r, c, w) {
  const cent = 3 - Math.max(Math.abs(r - 3.5), Math.abs(c - 3.5)) + 0.5
  if (t === 'n') return 12 * cent
  if (t === 'b') return 6 * cent
  if (t === 'q') return 2 * cent
  if (t === 'p') {
    const adv = w ? 6 - r : r - 1
    return adv * 6 + (c === 3 || c === 4 ? adv * 4 : 0)
  }
  if (t === 'k') {
    const home = w ? 7 : 0
    return (r === home ? (c <= 2 || c >= 6 ? 20 : 0) : -25 * Math.abs(r - home))
  }
  return 0
}
function evaluate(s) {
  let sc = 0
  for (let i = 0; i < 64; i++) {
    const p = s.board[i]
    if (!p) continue
    const w = isW(p), t = p.toLowerCase()
    const v = VAL[t] + pst(t, i >> 3, i & 7, w)
    sc += w ? v : -v
  }
  return sc
}
function orderMoves(moves) {
  const sc = m => (m.capture ? 10 * VAL[m.capture.toLowerCase()] - VAL[m.piece.toLowerCase()] : 0) + (m.promo ? 800 : 0)
  return moves.sort((a, b) => sc(b) - sc(a))
}
function nega(s, d, alpha, beta, ply) {
  let moves = legalMoves(s)
  if (!moves.length) return inCheck(s, s.turn) ? -MATE + ply : 0
  if (s.half >= 100) return 0
  const sign = s.turn === 'w' ? 1 : -1
  if (d <= 0) {
    const stand = sign * evaluate(s)
    if (ply > 8 || stand >= beta) return stand
    if (stand > alpha) alpha = stand
    moves = moves.filter(m => m.capture || m.promo)
  }
  let best = d <= 0 ? alpha : -Infinity
  for (const m of orderMoves(moves)) {
    const v = -nega(applyMove(s, m), d - 1, -beta, -alpha, ply + 1)
    if (v > best) best = v
    if (v > alpha) alpha = v
    if (alpha >= beta) break
  }
  return best
}
// Score of every legal move from the mover's point of view.
function rootScores(s, depth) {
  return legalMoves(s).map(m => ({m, score: -nega(applyMove(s, m), depth - 1, -Infinity, Infinity, 1)}))
    .sort((a, b) => b.score - a.score)
}
function bestMove(s, level) {
  if (level === 0) {
    const sc = rootScores(s, 1).map(x => ({m: x.m, score: x.score + (Math.random() - 0.5) * 220}))
    return sc.sort((a, b) => b.score - a.score)[0].m
  }
  const depth = level === 1 ? 2 : 3
  let alpha = -Infinity, best = null
  for (const m of orderMoves(legalMoves(s))) {
    const v = -nega(applyMove(s, m), depth - 1, -Infinity, -alpha, 1)
    if (best === null || v > alpha) { alpha = v; best = m }
  }
  return best
}

/* ===================== UI ===================== */
const $ = id => document.getElementById(id)
const GLYPH = {K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟︎'}
const HOLLOW = {K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙'}
const IMG_SETS = ['fantasy', 'celtic', 'spatial', 'chessnut', 'rhosgfx']
const START_COUNT = {p: 8, n: 2, b: 2, r: 2, q: 1}
const LESSON = {
  p: 'Pawns move forward one square (two from their starting square) and capture diagonally. At the far end they promote.',
  n: 'Knights move in an L (2+1) and are the only pieces that jump over others. Best near the centre.',
  b: 'Bishops slide any distance diagonally and stay on one colour for the whole game.',
  r: 'Rooks slide any distance along ranks and files. They shine on open files and when connected.',
  q: 'The queen combines rook and bishop. Powerful, but do not bring her out too early.',
  k: 'The king moves one square in any direction but can never step into check. Keep it safe — castle early.'
}

let settings = Object.assign({mode: 'play', opponent: 'computer', color: 'w', level: '1', threats: true, notation: false, theme: 'classic', pieces: 'fantasy'}, loadSettings())
let state, history, sanList, seen, sel, legal, busy, over, orient, lastMove, hintMove, aiToken = 0, humanColor

// Fill `el` with a piece drawn in the chosen style
function drawPiece(el, p) {
  const T = p.toUpperCase(), white = isW(p), style = settings.pieces
  el.classList.add('piece', white ? 'w' : 'b', 'style-' + style, 't-' + T.toLowerCase())
  if (IMG_SETS.includes(style)) {
    el.classList.add('img')
    el.textContent = ''
    el.style.backgroundImage = `url(pieces/${style}/${white ? 'w' : 'b'}${T}.svg)`
    return
  }
  el.textContent = style === 'letters' ? T
    : style === 'hollow' && white ? HOLLOW[T] : GLYPH[T]
}

function loadSettings() { try { return JSON.parse(localStorage.getItem('chess-settings')) || {} } catch (e) { return {} } }
function saveSettings() { try { localStorage.setItem('chess-settings', JSON.stringify(settings)) } catch (e) {} }

function readControls() {
  settings.mode = $('mode').value
  settings.opponent = $('opponent').value
  settings.color = $('color').value
  settings.level = $('level').value
  settings.threats = $('threats').checked
  saveSettings()
}
function applyControls() {
  $('mode').value = settings.mode
  $('opponent').value = settings.opponent
  $('color').value = settings.color
  $('level').value = settings.level
  $('threats').checked = settings.threats
  $('notation').checked = settings.notation
  $('board-theme').value = settings.theme
  $('piece-style').value = settings.pieces
  applyTheme()
  syncVisibility()
}
function applyTheme() { document.querySelector('.board-area').dataset.theme = settings.theme }
function syncVisibility() {
  document.body.classList.toggle('play', $('mode').value === 'play' || !!role())
  $('mode').disabled = $('opponent').disabled = !!role()
  const comp = $('opponent').value === 'computer' && !role()
  $('color-wrap').classList.toggle('hidden', !comp)
  $('level-wrap').classList.toggle('hidden', !comp)
}

const role = () => Online.role()
const seatOf = side => (side === 'w' ? 0 : 1)
const nameOf = side => (role() && Online.nameOf(seatOf(side))) || (side === 'w' ? 'White' : 'Black')
const isTeach = () => settings.mode === 'teach' && !role()
const vsComputer = () => settings.opponent === 'computer' && !role()
const isHumanTurn = () => (role() ? state.turn === humanColor : !vsComputer() || state.turn === humanColor)
const waitingForGuest = () => role() === 'host' && Online.roster().length < 2
function snapshot() {
  return {state, sanList, lastMove: lastMove ? {from: lastMove.from, to: lastMove.to} : null, over: over || false}
}
function sync() { if (role() === 'host') Online.broadcast({s: snapshot()}) }
function validSnap(x) {
  const st = x && x.state
  return st && Array.isArray(st.board) && st.board.length === 64 && st.board.every(p => p === null || (typeof p === 'string' && 'KQRBNPkqrbnp'.includes(p) && p.length === 1)) &&
    st.board.includes('K') && st.board.includes('k') && (st.turn === 'w' || st.turn === 'b') && st.castle && typeof st.castle === 'object' &&
    Number.isInteger(st.ep) && Number.isInteger(st.half) && Number.isInteger(st.full) &&
    Array.isArray(x.sanList) && x.sanList.every(e => e && typeof e.san === 'string' && typeof e.plain === 'string') &&
    (x.lastMove === null || (Number.isInteger(x.lastMove.from) && Number.isInteger(x.lastMove.to))) && (x.over === false || typeof x.over === 'string')
}

function newGame() {
  if (role() === 'guest') return
  readControls()
  aiToken++
  state = newState()
  history = []; sanList = []; seen = {}; seen[posKey(state)] = 1
  sel = -1; legal = []; busy = false; over = false; lastMove = null; hintMove = null
  humanColor = role() ? 'w' : vsComputer() ? settings.color : 'w'
  orient = humanColor === 'b' ? 'b' : 'w'
  $('promo').classList.add('hidden')
  $('coach-main').innerHTML = 'Select a piece to see how it moves. Red rings mark your pieces in danger; green rings mark enemy pieces you can win.'
  $('coach-reply').textContent = ''
  render()
  sync()
  if (!role() && !isHumanTurn()) scheduleAI()
}

function render() {
  const boardEl = $('board')
  boardEl.innerHTML = ''
  const b = state.board
  const threats = computeThreats()
  const checkSq = inCheck(state, state.turn) ? kingSq(b, state.turn) : -1
  for (let i = 0; i < 64; i++) {
    const sq = orient === 'w' ? i : 63 - i
    const r = sq >> 3, c = sq & 7
    const el = document.createElement('div')
    el.className = 'sq ' + ((r + c) % 2 === 0 ? 'light' : 'dark')
    el.setAttribute('role', 'gridcell')
    el.setAttribute('aria-label', sqName(sq) + (b[sq] ? ' ' + NAMES[b[sq].toLowerCase()] : ''))
    if (lastMove && (sq === lastMove.from || sq === lastMove.to)) el.classList.add('last')
    if (sq === sel) el.classList.add('selected')
    if (sq === checkSq) el.classList.add('check')
    if (hintMove && (sq === hintMove.from || sq === hintMove.to)) el.classList.add('hint')
    const mv = legal.find(m => m.to === sq)
    if (mv) { el.classList.add('target'); if (mv.capture) el.classList.add('capture') }
    if (threats.danger.has(sq)) el.classList.add('danger')
    if (threats.winnable.has(sq)) el.classList.add('winnable')
    if (b[sq]) {
      const span = document.createElement('span')
      drawPiece(span, b[sq])
      el.appendChild(span)
    }
    el.addEventListener('click', () => onSquare(sq))
    boardEl.appendChild(el)
  }
  renderLabels()
  renderMoves()
  renderBars()
  renderStatus()
  $('undo').disabled = !!role() || history.length === 0 || (busy && vsComputer())
  $('hint').disabled = !!role() || over || busy || !isHumanTurn()
  $('new-game').disabled = role() === 'guest'
}
function renderLabels() {
  const ranks = $('ranks'), files = $('files')
  ranks.innerHTML = ''; files.innerHTML = ''
  for (let i = 0; i < 8; i++) {
    const r = document.createElement('span'); r.textContent = orient === 'w' ? 8 - i : i + 1
    const f = document.createElement('span'); f.textContent = FILES[orient === 'w' ? i : 7 - i]
    ranks.appendChild(r); files.appendChild(f)
  }
}

function computeThreats() {
  const danger = new Set(), winnable = new Set()
  if (!isTeach() || !settings.threats || over || !isHumanTurn()) return {danger, winnable}
  const b = state.board, me = state.turn, foe = other(me)
  for (let i = 0; i < 64; i++) {
    const p = b[i]
    if (!p || p.toLowerCase() === 'k') continue
    const v = VAL[p.toLowerCase()]
    if (colorOf(p) === me) {
      const att = scan(b, i, foe)
      if (att.length && (scan(b, i, me).length === 0 || Math.min(...att) < v)) danger.add(i)
    } else {
      const att = scan(b, i, me)
      if (att.length && (scan(b, i, foe).length === 0 || Math.min(...att) < v)) winnable.add(i)
    }
  }
  return {danger, winnable}
}

const moveLabel = e => (settings.notation ? e.san : e.plain)
// Long plain-English move text for the coach, with standard notation appended if enabled
const coachMove = (s, m, legalNow) => plainOf(s, m) + (settings.notation ? ` (${sanOf(s, m, legalNow)})` : '')

function renderMoves() {
  const ol = $('moves')
  ol.innerHTML = ''
  for (let i = 0; i < sanList.length; i += 2) {
    const n = document.createElement('li'); n.className = 'n'; n.textContent = (i / 2 + 1) + '.'
    const w = document.createElement('li'); w.textContent = moveLabel(sanList[i])
    const k = document.createElement('li'); k.textContent = sanList[i + 1] ? moveLabel(sanList[i + 1]) : ''
    ol.append(n, w, k)
  }
  ol.scrollTop = ol.scrollHeight
}

function renderBars() {
  const counts = {w: {}, b: {}}
  for (const p of state.board) if (p) counts[colorOf(p)][p.toLowerCase()] = (counts[colorOf(p)][p.toLowerCase()] || 0) + 1
  const capturedBy = side => { // pieces of the other colour missing from the board
    const foe = other(side); let str = '', pts = 0
    for (const t of ['q', 'r', 'b', 'n', 'p']) {
      const missing = Math.max(0, START_COUNT[t] - (counts[foe][t] || 0))
      pts += missing * VAL[t] / 100
      str += (foe === 'w' ? GLYPH[t.toUpperCase()] : GLYPH[t.toUpperCase()]).repeat(missing)
    }
    return {str, pts}
  }
  const w = capturedBy('w'), bl = capturedBy('b')
  const diff = w.pts - bl.pts
  const label = (side, cap, d) => {
    const who = role() ? nameOf(side) : vsComputer() ? (side === humanColor ? 'You' : 'Computer') : (side === 'w' ? 'White' : 'Black')
    return `<span>${who} (${side === 'w' ? 'White' : 'Black'})</span><span class="cap">${cap.str}${d > 0 ? ' +' + d : ''}</span>`
  }
  const bottom = orient, top = other(orient)
  $('player-bottom').innerHTML = label(bottom, bottom === 'w' ? w : bl, bottom === 'w' ? diff : -diff)
  $('player-top').innerHTML = label(top, top === 'w' ? w : bl, top === 'w' ? diff : -diff)
}

function renderStatus() {
  const side = role() ? nameOf(state.turn) : state.turn === 'w' ? 'White' : 'Black'
  let text
  const chk = inCheck(state, state.turn)
  if (over) text = role() ? over.replace(/(White|Black) wins/, (m, c) => nameOf(c === 'White' ? 'w' : 'b') + ' wins') : over
  else if (waitingForGuest()) text = 'Waiting for a player to join…'
  else if (busy) text = `${side} (computer) is thinking…`
  else text = `${side} to move${chk ? ' — CHECK!' : ''}`
  $('status').textContent = text
}

/* ---------- Interaction ---------- */
function onSquare(sq) {
  if (busy || over || !isHumanTurn()) return
  if (sel >= 0) {
    const cands = legal.filter(m => m.to === sq)
    if (cands.length) {
      if (cands.length > 1) return askPromotion(cands)
      return humanMove(cands[0])
    }
  }
  const p = state.board[sq]
  if (p && colorOf(p) === state.turn && sq !== sel) selectSq(sq)
  else { sel = -1; legal = []; render() }
}

function selectSq(sq) {
  sel = sq
  hintMove = null
  const all = legalMoves(state)
  legal = all.filter(m => m.from === sq)
  if (isTeach()) {
    const t = state.board[sq].toLowerCase()
    let msg = `<b>${cap(NAMES[t])}</b> — ${LESSON[t]}`
    if (!legal.length) {
      if (inCheck(state, state.turn)) msg += '<br><span class="warn">Your king is in check, and this piece cannot fix it. Capture the attacker, block, or move the king.</span>'
      else if (pseudoMoves(state).some(m => m.from === sq)) msg += '<br><span class="warn">This piece is pinned: moving it would expose your king to check.</span>'
      else msg += '<br><span class="warn">No moves available right now — it is blocked.</span>'
    } else {
      msg += `<br>${legal.length} legal move${legal.length > 1 ? 's' : ''} shown with dots.`
      if (legal.some(m => m.castle)) msg += ' <b>Castling</b> is available (click the king\'s two-square target).'
      if (legal.some(m => m.ep)) msg += ' <b>En passant</b> capture available.'
      if (legal.some(m => m.promo)) msg += ' Reaching the last rank <b>promotes</b> this pawn.'
    }
    $('coach-main').innerHTML = msg
  }
  render()
}
const cap = s => s[0].toUpperCase() + s.slice(1)

function askPromotion(cands) {
  const box = $('promo')
  box.innerHTML = ''
  const white = state.turn === 'w'
  for (const m of cands) {
    const btn = document.createElement('button')
    const pc = document.createElement('span')
    drawPiece(pc, white ? m.promo.toUpperCase() : m.promo)
    btn.appendChild(pc)
    btn.setAttribute('aria-label', 'Promote to ' + NAMES[m.promo])
    btn.addEventListener('click', () => { box.classList.add('hidden'); humanMove(m) })
    box.appendChild(btn)
  }
  box.classList.remove('hidden')
}

function humanMove(m) {
  if (role() === 'guest') {
    Online.send({a: 'move', from: m.from, to: m.to, promo: m.promo || null})
    sel = -1; legal = []; render()
    return
  }
  const before = state
  const wasBefore = legalMoves(before)
  play(m)
  if (isTeach()) setTimeout(() => giveFeedback(before, wasBefore, m), 30)
  afterMove()
}

function play(m) {
  const legalNow = legalMoves(state)
  sanList.push({san: sanOf(state, m, legalNow), plain: plainOf(state, m, true)})
  history.push({state, m})
  state = applyMove(state, m)
  lastMove = m; sel = -1; legal = []; hintMove = null
  const k = posKey(state)
  seen[k] = (seen[k] || 0) + 1
  checkEnd()
  sync()
}

function checkEnd() {
  const moves = legalMoves(state)
  if (!moves.length) over = inCheck(state, state.turn)
    ? `Checkmate! ${state.turn === 'w' ? 'Black' : 'White'} wins.` : 'Stalemate — draw.'
  else if (state.half >= 100) over = 'Draw by the 50-move rule.'
  else if (insufficient(state.board)) over = 'Draw — insufficient material.'
  else if (seen[posKey(state)] >= 3) over = 'Draw by threefold repetition.'
  else over = false
}

function afterMove() {
  render()
  if (!role() && !over && !isHumanTurn()) scheduleAI()
}

function scheduleAI() {
  busy = true
  const token = ++aiToken
  renderStatus()
  setTimeout(() => {
    if (token !== aiToken) return
    const m = bestMove(state, +settings.level)
    const text = plainOf(state, m)
    busy = false
    play(m)
    if (isTeach()) $('coach-reply').textContent = 'Computer played: ' + text + '.'
    render()
  }, 350)
}

/* ---------- Teach mode ---------- */
function describe(s, m, legalNow) {
  const n = applyMove(s, m), t = m.piece.toLowerCase(), me = s.turn
  const bits = []
  if (m.castle) bits.push('Castles: tucks your king away and brings a rook into play.')
  if (m.capture) bits.push(`Captures the ${NAMES[m.capture.toLowerCase()]} on ${sqName(m.to)}.`)
  if (m.promo) bits.push(`Promotes the pawn to a ${NAMES[m.promo]}.`)
  if (inCheck(n, n.turn)) bits.push('Gives check.')
  const wasHit = scan(s.board, m.from, other(me)).length > 0
  if (wasHit && !attacked(n.board, m.to, other(me))) bits.push(`Moves your ${NAMES[t]} out of danger.`)
  const backRow = me === 'w' ? 7 : 0
  if ((t === 'n' || t === 'b') && (m.from >> 3) === backRow) bits.push('Develops a minor piece — get them out early.')
  if (t === 'p' && [27, 28, 35, 36].includes(m.to)) bits.push('Claims a central square.')
  if (!bits.length) bits.push(`Improves the position of your ${NAMES[t]}.`)
  return bits.join(' ')
}

function giveFeedback(before, legalBefore, played) {
  const scores = rootScores(before, 2)
  const best = scores[0]
  const mine = scores.find(x => x.m.from === played.from && x.m.to === played.to && x.m.promo === played.promo)
  const diff = best.score - mine.score
  const bestSan = coachMove(before, best.m, legalBefore)
  const mySan = coachMove(before, played, legalBefore)
  let html
  if (diff <= 30) html = `<span class="good">Excellent: ${mySan}.</span> ${describe(before, played)}`
  else if (diff <= 120) html = `<span class="good">Good: ${mySan}.</span> ${describe(before, played)} <br>A bit stronger was <b>${bestSan}</b>.`
  else {
    const after = applyMove(before, played)
    const reply = rootScores(after, 2)[0]
    let why = ''
    if (reply && reply.m.capture) why = ` It allows: ${plainOf(after, reply.m)}.`
    const label = diff > 300 ? 'Blunder' : 'Mistake'
    html = `<span class="${diff > 300 ? 'bad' : 'warn'}">${label}: ${mySan}.</span>${why}<br>Better was <b>${bestSan}</b> — ${describe(before, best.m)}<br>You can press Undo and try again.`
  }
  $('coach-main').innerHTML = html
}

function showHint() {
  if (over || busy || !isHumanTurn()) return
  $('coach-main').textContent = 'Thinking…'
  setTimeout(() => {
    const legalNow = legalMoves(state)
    const m = bestMove(state, 2)
    hintMove = m; sel = -1; legal = []
    $('coach-main').innerHTML = `<b>Hint: ${coachMove(state, m, legalNow)}</b> (highlighted in green).<br>${describe(state, m)}`
    render()
  }, 20)
}

/* ---------- Controls ---------- */
function undo() {
  if (role() || !history.length) return
  aiToken++; busy = false; over = false
  $('promo').classList.add('hidden')
  const pop = () => { const h = history.pop(); const k = posKey(state); seen[k]--; state = h.state; sanList.pop() }
  pop()
  while (history.length && !isHumanTurn()) pop()
  lastMove = history.length ? history[history.length - 1].m : null
  sel = -1; legal = []; hintMove = null
  $('coach-reply').textContent = ''
  checkEnd()
  render()
  if (!over && !isHumanTurn()) scheduleAI()
}

$('new-game').addEventListener('click', newGame)
$('undo').addEventListener('click', undo)
$('flip').addEventListener('click', () => { orient = other(orient); render() })
$('hint').addEventListener('click', showHint)
$('mode').addEventListener('change', () => { settings.mode = $('mode').value; saveSettings(); syncVisibility(); render() })
$('board-theme').addEventListener('change', () => { settings.theme = $('board-theme').value; saveSettings(); applyTheme() })
$('piece-style').addEventListener('change', () => { settings.pieces = $('piece-style').value; saveSettings(); render() })
$('opponent').addEventListener('change', syncVisibility)
$('notation').addEventListener('change', () => { settings.notation = $('notation').checked; saveSettings(); render() })
$('threats').addEventListener('change', () => { settings.threats = $('threats').checked; saveSettings(); render() })

applyControls()
Online.init({
  game: 'chess', maxGuests: 1, mount: $('online-mount'),
  onHosting: () => { syncVisibility(); newGame() },
  onJoin: () => newGame(),
  onLeave: () => newGame(),
  onRoster: () => render(),
  onConnected: () => {
    syncVisibility()
    state = newState(); history = []; sanList = []; seen = {}; sel = -1; legal = []; busy = false; over = false; lastMove = null; hintMove = null
    humanColor = 'b'; orient = 'b'
    render()
  },
  onReset: () => { syncVisibility(); newGame() },
  onData: (a, b) => {
    if (role() === 'host') { // a = seat, b = guest message
      if (a !== 1 || !b || b.a !== 'move' || over || state.turn !== 'b') return
      const m = legalMoves(state).find(x => x.from === b.from && x.to === b.to && (x.promo || null) === (b.promo || null))
      if (m) { play(m); render() }
    } else if (a && a.s && validSnap(a.s)) { // guest: a = snapshot message
      state = a.s.state; sanList = a.s.sanList; lastMove = a.s.lastMove; over = a.s.over
      sel = -1; legal = []; hintMove = null
      $('promo').classList.add('hidden')
      render()
    }
  },
})
newGame()

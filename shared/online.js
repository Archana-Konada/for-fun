/* Online play over WebRTC (PeerJS). The host's browser is authoritative; guests send requests.
   - Rooms use a 10-char random code (50 bits, crypto RNG) in a namespaced peer id.
   - Host approves every joiner; wrong game / full / locked rooms are rejected.
   - Names are sanitised and only ever rendered via textContent. */
const Online = (() => {
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const PEER_SRC = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'
  // STUN finds a direct route; the public TURN relay is a fallback for networks that block direct connections.
  const PEER_OPTS = {debug: 0, config: {iceServers: [
    {urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478']},
    {urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject'},
  ]}}
  const CODE_RE = /^[A-HJ-NP-Z2-9]{10}$/
  let cfg, role = null, mySeat = 0, myName = 'Player', peer = null, hostConn = null, code = '', locked = false
  let conns = [], roster = [], pendingSeats = new Set(), pendingEls = new Set(), joinTimer = null
  const ui = {}

  // Names are locked at join time (never re-sent) and limited to 16 chars of letters/digits/space . _ ' - so they can't carry messages.
  const sanitize = s => String(s == null ? '' : s).replace(/[^\p{L}\p{N} ._'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player'
  const genCode = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => ALPHA[b % 32]).join('')
  const normCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const peerId = c => `fun-${cfg.game}-${c}`
  const pubRoster = () => roster.filter(Boolean).map(r => ({seat: r.seat, name: r.name}))
  const loadPeer = () => new Promise((res, rej) => {
    if (window.Peer) return res()
    const s = document.createElement('script')
    s.src = PEER_SRC
    s.onload = () => res()
    s.onerror = () => rej(new Error('Could not load the networking library (offline?).'))
    document.head.appendChild(s)
  })

  const baseTitle = document.title
  function notify(t) { document.title = t ? t + ' · ' + baseTitle : baseTitle }
  function msg(text, err) { ui.msg.textContent = text; ui.msg.classList.toggle('err', !!err) }
  function showRoster() {
    ui.list.innerHTML = ''
    pubRoster().forEach(r => {
      const li = document.createElement('li')
      li.textContent = `${r.name}${r.seat === mySeat ? ' (you)' : ''}${r.seat === 0 ? ' — host' : ''}`
      ui.list.appendChild(li)
    })
  }
  function setIdle() {
    ui.idle.classList.remove('ol-hide'); ui.active.classList.add('ol-hide'); ui.link.classList.add('ol-hide')
    ui.list.innerHTML = ''
  }
  function setActive(linkText) {
    ui.name.disabled = true // name is locked for the whole session
    ui.idle.classList.add('ol-hide'); ui.active.classList.remove('ol-hide')
    ui.link.classList.toggle('ol-hide', !linkText)
    if (linkText) ui.linkInput.value = linkText
  }

  function reset(note, err) {
    clearTimeout(joinTimer)
    try { peer && peer.destroy() } catch (e) {}
    pendingEls.forEach(e => e.remove()); pendingEls.clear(); pendingSeats.clear()
    peer = null; hostConn = null; conns = []; roster = []; role = null; mySeat = 0; locked = false; code = ''
    setIdle()
    ui.name.disabled = false
    msg(note || '', err)
    cfg.onReset && cfg.onReset()
  }

  /* ----- host ----- */
  async function host() {
    myName = sanitize(ui.name.value); saveName()
    msg('Creating room…')
    try { await loadPeer() } catch (e) { return msg(e.message, true) }
    code = genCode()
    peer = new Peer(peerId(code), PEER_OPTS)
    role = 'host'; mySeat = 0
    roster[0] = {seat: 0, name: myName}
    peer.on('open', () => {
      const url = location.href.split('#')[0] + '#room=' + code
      setActive(url)
      ui.codeText.textContent = code.slice(0, 5) + '-' + code.slice(5)
      msg('Share the link or code. You approve each player who joins.')
      showRoster()
      cfg.onHosting && cfg.onHosting()
    })
    peer.on('connection', incoming)
    peer.on('error', e => {
      if (e.type === 'unavailable-id') { try { peer.destroy() } catch (x) {} return host() }
      reset('Connection problem: ' + e.type, true)
    })
    peer.on('disconnected', () => { try { peer.reconnect() } catch (e) {} })
  }

  function incoming(conn) {
    let seat = null, settled = false, closed = false, reqEl = null
    const timer = setTimeout(() => { if (!settled) conn.close() }, 10000)
    const reject = why => { try { conn.send({t: 'reject', why}) } catch (e) {} setTimeout(() => conn.close(), 300) }
    conn.on('data', d => {
      if (!d || typeof d !== 'object') return
      if (seat === null) {
        if (d.t !== 'hello' || settled) return
        settled = true; clearTimeout(timer)
        const name = sanitize(d.name)
        if (d.game !== cfg.game) return reject('This room is for a different game.')
        if (locked) return reject('The game has already started.')
        let free = null
        for (let s = 1; s <= cfg.maxGuests; s++) if (!conns[s] && !pendingSeats.has(s)) { free = s; break }
        if (free === null) return reject('The room is full.')
        pendingSeats.add(free)
        reqEl = document.createElement('div')
        reqEl.className = 'ol-req'
        const label = document.createElement('span')
        label.textContent = `${name} wants to join`
        const yes = document.createElement('button'), no = document.createElement('button')
        yes.textContent = 'Accept'; yes.className = 'ol-primary'; no.textContent = 'Decline'
        reqEl.append(label, yes, no)
        ui.requests.appendChild(reqEl); pendingEls.add(reqEl)
        ui.root.open = true
        msg(`${name} wants to join — click Accept below.`)
        notify(`🔔 ${name} wants to join`)
        const done = ok => {
          reqEl.remove(); pendingEls.delete(reqEl); pendingSeats.delete(free); notify(null)
          if (!ok) return reject('The host declined.')
          if (closed || locked || !conn.open) return
          seat = free; conns[seat] = conn; roster[seat] = {seat, name}
          conn.send({t: 'welcome', seat, roster: pubRoster()})
          pushRoster(); showRoster()
          cfg.onJoin && cfg.onJoin(seat, name)
        }
        yes.onclick = () => done(true); no.onclick = () => done(false)
      } else if (d.t === 'msg') cfg.onData && cfg.onData(seat, d.d)
    })
    conn.on('close', () => {
      closed = true; clearTimeout(timer)
      if (seat !== null && conns[seat] === conn) {
        conns[seat] = null; delete roster[seat]
        pushRoster(); showRoster()
        cfg.onLeave && cfg.onLeave(seat)
      } else if (reqEl) { reqEl.remove(); pendingEls.delete(reqEl) }
    })
  }
  function pushRoster() {
    const t = {t: 'roster', roster: pubRoster()}
    conns.forEach(c => c && c.open && c.send(t))
    cfg.onRoster && cfg.onRoster(pubRoster())
  }

  /* ----- guest ----- */
  async function join() {
    const c = normCode(ui.code.value)
    if (!CODE_RE.test(c)) return msg('That code doesn’t look right (10 letters/numbers).', true)
    myName = sanitize(ui.name.value); saveName()
    msg('Connecting to the room…')
    try { await loadPeer() } catch (e) { return msg(e.message, true) }
    peer = new Peer(undefined, PEER_OPTS)
    peer.on('connection', x => x.close())
    peer.on('error', e => reset(e.type === 'peer-unavailable' ? 'Room not found. Check the code.' : 'Connection problem: ' + e.type, true))
    peer.on('open', () => {
      hostConn = peer.connect(peerId(c), {reliable: true})
      const pc = hostConn.peerConnection
      if (pc) pc.addEventListener('iceconnectionstatechange', () => {
        if (pc.iceConnectionState === 'failed' && role === null) reset('Could not make a connection — your network or firewall may be blocking it. Try a different network (e.g. phone hotspot).', true)
      })
      hostConn.on('open', () => { hostConn.send({t: 'hello', game: cfg.game, name: myName}); msg('Connected — waiting for the host to accept you…') })
      hostConn.on('data', d => {
        if (!d || typeof d !== 'object') return
        if (d.t === 'welcome' && role === null) {
          clearTimeout(joinTimer)
          role = 'guest'; mySeat = +d.seat || 1; roster = (d.roster || []).map(r => ({seat: r.seat, name: sanitize(r.name)}))
          setActive(null); ui.codeText.textContent = ''
          msg('Connected. Waiting for the host…'); showRoster()
          cfg.onConnected && cfg.onConnected(mySeat)
          cfg.onRoster && cfg.onRoster(pubRoster())
        } else if (d.t === 'reject') reset(String(d.why || 'Could not join.'), true)
        else if (d.t === 'roster' && role === 'guest') {
          roster = (d.roster || []).map(r => ({seat: r.seat, name: sanitize(r.name)})); showRoster()
          cfg.onRoster && cfg.onRoster(pubRoster())
        } else if (d.t === 'msg' && role === 'guest') cfg.onData && cfg.onData(d.d)
      })
      hostConn.on('close', () => { if (role === 'guest') { cfg.onClosed && cfg.onClosed(); reset('Disconnected from the host.', true) } })
      joinTimer = setTimeout(() => { if (role === null) reset('Timed out. The host may have closed the room, not clicked Accept yet, or your network blocks the connection.', true) }, 60000)
    })
  }

  function saveName() { try { localStorage.setItem('fun-online-name', myName) } catch (e) {} }

  function init(config) {
    cfg = config
    const root = document.createElement('details')
    root.className = 'online-panel'
    root.innerHTML = `<summary>🌐 Play online (different devices)</summary>
      <div class="ol-body">
        <label>Your name <input class="ol-name" maxlength="16" autocomplete="off"></label>
        <div class="ol-idle">
          <div class="ol-row"><button class="ol-primary ol-host">Host a game</button></div>
          <div class="ol-row" style="margin-top:8px"><input class="ol-code" placeholder="Room code" maxlength="14" autocomplete="off" spellcheck="false"><button class="ol-join">Join</button></div>
        </div>
        <div class="ol-active ol-hide">
          <div class="ol-msg">Room code: <b class="ol-codetext"></b></div>
          <div class="ol-row ol-linkrow"><input class="ol-linkinput" readonly><button class="ol-copy">Copy link</button></div>
          <ul class="ol-list"></ul>
          <div class="ol-row" style="margin-top:8px"><button class="ol-leave">Leave / close room</button></div>
        </div>
        <div class="ol-requests"></div>
        <div class="ol-msg"></div>
      </div>`
    const q = s => root.querySelector(s)
    Object.assign(ui, {
      root,
      name: q('.ol-name'), code: q('.ol-code'), idle: q('.ol-idle'), active: q('.ol-active'), link: q('.ol-linkrow'),
      linkInput: q('.ol-linkinput'), codeText: q('.ol-codetext'), list: q('.ol-list'), requests: q('.ol-requests'),
      msg: root.querySelector('.ol-body > .ol-msg'),
    })
    try { ui.name.value = localStorage.getItem('fun-online-name') || '' } catch (e) {}
    q('.ol-host').onclick = host
    q('.ol-join').onclick = join
    q('.ol-leave').onclick = () => reset('Left the room.')
    q('.ol-copy').onclick = async () => {
      try { await navigator.clipboard.writeText(ui.linkInput.value); msg('Link copied.') } catch (e) { ui.linkInput.select(); msg('Press Ctrl+C to copy.') }
    }
    ui.code.addEventListener('keydown', e => { if (e.key === 'Enter') join() })
    config.mount.appendChild(root)
    const m = /[#&]room=([A-Za-z0-9-]+)/.exec(location.hash)
    if (m) {
      ui.code.value = normCode(m[1])
      root.open = true
      try { history.replaceState(null, '', location.pathname + location.search) } catch (e) {}
      msg('Enter your name and press Join.')
      ui.name.focus()
    }
  }

  const sendRaw = (c, d) => { if (c && c.open) c.send({t: 'msg', d}) }
  return {
    init,
    role: () => role,
    seat: () => mySeat,
    roster: pubRoster,
    nameOf: s => (roster[s] ? roster[s].name : null),
    setLocked: b => { locked = !!b },
    send: d => role === 'guest' && sendRaw(hostConn, d),
    sendTo: (s, d) => role === 'host' && sendRaw(conns[s], d),
    broadcast: d => role === 'host' && conns.forEach(c => sendRaw(c, d)),
    leave: () => reset(''),
  }
})()

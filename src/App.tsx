import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useStore } from 'zustand'
import { ThemeGenerator } from './ai/wordBank'
import type { WordBank } from './ai/wordBank'
import { Modal } from './components/Modal'
import { Room } from './components/Room'
import { WordBankDialog } from './components/WordBankDialog'
import { RoomSession } from './game/roomSession'
import { drawLobbyIllustration } from './illustration'

type ActiveModal = 'join' | 'words' | 'leave' | null

function Intro() {
  const art = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = art.current
    const context = canvas?.getContext('2d')
    if (context && canvas) {
      context.clearRect(0, 0, canvas.width, canvas.height)
      drawLobbyIllustration(context)
    }
  }, [])
  return (
    <div className="intro card">
      <h1 id="home-title">你画我猜</h1>
      <p>和朋友轮流画图，猜得又快又准。</p>
      <canvas ref={art} className="art" width={640} height={275} aria-hidden="true" />
    </div>
  )
}

export function App() {
  const [session] = useState(() => new RoomSession())
  const [generator] = useState(() => new ThemeGenerator())
  const state = useStore(session.store)
  const [name, setName] = useState('')
  const [roomInput, setRoomInput] = useState('')
  const [modal, setModal] = useState<ActiveModal>(null)
  const [wordBank, setWordBank] = useState<WordBank | null>(null)

  useEffect(() => () => {
    generator.cancel()
    session.leave(false)
  }, [generator, session])

  useEffect(() => {
    if (state.role === 'guest') setModal((value) => value === 'join' ? null : value)
    if (!state.role) setModal((value) => value === 'leave' || value === 'words' ? null : value)
  }, [state.role])

  function showJoin() {
    session.clearJoin()
    setRoomInput('')
    setModal('join')
  }
  function closeJoin() {
    session.cancelJoin()
    setModal(null)
  }
  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    session.join(name, roomInput)
  }
  function leave() {
    setModal(null)
    setWordBank(null)
    generator.cancel()
    session.leave()
  }

  return (
    <>
      <header className="bar">
        <div className="shell">
          <div className="brand"><span className="mark" aria-hidden="true" />你画我猜</div>
          {state.role && <button className="btn quiet small" type="button" onClick={() => setModal('leave')}>离开房间</button>}
        </div>
      </header>
      <main className="shell">
        {state.notice && <p className="notice error" role="status">{state.notice}</p>}
        {state.view ? (
          <Room view={state.view} host={state.role === 'host'} roomCode={state.roomCode} signalStatus={state.signalStatus}
            session={session} bank={wordBank} openWordBank={() => setModal('words')} />
        ) : (
          <section className="home" aria-labelledby="home-title">
            <Intro />
            <div className="enter card">
              <h2>和朋友开始一局</h2>
              <label htmlFor="name">游戏昵称</label>
              <input id="name" maxLength={18} placeholder="玩家" autoComplete="nickname"
                value={name} onChange={(event) => setName(event.target.value)} />
              <button className="btn primary" type="button" disabled={state.pending !== null} onClick={() => session.create(name)}>
                {state.pending === 'host' ? '正在创建…' : '创建房间'}
              </button>
              <button className="btn" type="button" disabled={state.pending !== null} onClick={showJoin}>输入房间码</button>
              <p className="detail">支持 2–8 人。创建和加入房间需要联网，游戏时请保持页面打开。</p>
            </div>
          </section>
        )}
      </main>
      {modal === 'join' && !state.role && (
        <Modal title="加入朋友的房间" close={closeJoin}>
          <form className="connect-form" onSubmit={join}>
            <label htmlFor="join-code">房间码</label>
            <input id="join-code" className="code-input" maxLength={16} autoCapitalize="characters" spellCheck={false}
              autoComplete="off" required autoFocus placeholder="输入房主发来的 8 位房间码"
              value={roomInput} onChange={(event) => setRoomInput(event.target.value)} readOnly={state.pending === 'guest'} />
            <button className="btn primary" type="submit" disabled={state.pending === 'guest'}>
              {state.pending === 'guest' ? '正在加入…' : '加入房间'}
            </button>
          </form>
          <p className={'connect-status detail' + (state.joinError ? ' error' : '')} role="status">{state.joinStatus}</p>
        </Modal>
      )}
      {modal === 'words' && state.role === 'host' && (
        <WordBankDialog bank={wordBank} generator={generator} close={() => setModal(null)} apply={setWordBank} />
      )}
      {modal === 'leave' && state.role && (
        <Modal title="离开房间" close={() => setModal(null)}>
          <p className="detail">
            {state.role === 'host' ? '房主离开后，所有玩家都会返回首页。' : '离开后可以用房间码重新加入房间。'}
          </p>
          <div className="actions" style={{ marginTop: '1rem' }}>
            <button className="btn" type="button" autoFocus onClick={() => setModal(null)}>继续玩</button>
            <button className="btn primary" type="button" onClick={leave}>离开房间</button>
          </div>
        </Modal>
      )}
    </>
  )
}

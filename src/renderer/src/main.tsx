import { RewardPanel } from './components/RewardPanel'
import {
  Component,
  useEffect,
  useMemo,
  useReducer,
  useState,
  type ReactNode,
} from 'react'
import { createRoot } from 'react-dom/client'
import { advise } from '../../advisor'
import { hydra } from '../../advisor/hydra'
import {
  snakePlan,
  snakeWarnings,
  type SnakeTemplatePlan,
} from '../../advisor/snake'
import { queenEntrance, queenGate, queenRoute } from '../../advisor/queen'
import {
  foyerCell,
  placementIsAvailable,
  placementLabel,
} from '../../advisor/placements'
import {
  planHand,
  quipolatlTarget,
  missingExit,
  tierAt,
} from '../../advisor/engine'
import type { TempleApi } from '../../shared/ipc'
import {
  initial,
  schemaVersion,
  type Board,
  type Playbook,
  type Room,
  type RecordedPlacement,
} from '../../shared/model'
import {
  adjacent,
  displayName,
  addedRoomSummary,
  uromoti,
  hasMedallion,
  isCellInBounds,
  roomKind,
  withoutCard,
} from '../../shared/rooms'
import { medallionCatalog } from '../../shared/poe2db'
import {
  medallionLabel,
  otherCells,
  spendMedallion,
} from '../../advisor/medallions'
import {
  CURRENT_GAME_VERSION,
  isSupportedVersion,
  normalizeVersion,
} from '../../shared/version'
import { AdvicePanel } from './components/AdvicePanel'
import { BoardView } from './components/BoardView'
import { BonusPanel } from './components/BonusPanel'
import { CardsPanel } from './components/CardsPanel'
import { HistoryPanel, type Replay } from './components/HistoryPanel'
import { PricesPanel } from './components/PricesPanel'
import {
  altarOf,
  isSacrificeCard,
  sacrificeChoices,
  sacrificed,
  worthSacrificing,
} from '../../advisor/sacrifice'
import { NextStep, type Step } from './components/NextStep'
import { QueenPanel } from './components/QueenPanel'
import { RoomEditor } from './components/RoomEditor'
import { UpdateControl } from './components/UpdateControl'
import { useUnsaved } from './unsaved'
import { useSessionPersistence } from './persistence'
import {
  archivableRounds,
  earlyLosses,
  earlyLossRound,
  roundNumber,
  reopenableRound,
  roundSnapshotVersion,
  roundVersionMatches,
  withCurrentVersion,
  sessionReducer,
  validGridSize,
  type SessionAction,
} from './session'
import { withStepLog } from '../../research/steps'
import './style.css'

const loggedReducer = withStepLog(sessionReducer)

declare global {
  interface Window {
    temple: TempleApi
  }
}

class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return (
        <main>
          <h1>Temple Copilot</h1>
          <p role="alert">界面出现错误，请关闭窗口后重新启动。</p>
        </main>
      )
    }
    return this.props.children
  }
}

function formatMedallions(board: Board): string {
  const counts = medallionCatalog
    .filter(({ names }) => (board.medallions?.[names[0]] ?? 0) > 0)
    .map(({ names }) =>
      names[0] === uromoti
        ? names[1] + '（' + addedRoomSummary(board) + '）'
        : `${names[1]} ×${board.medallions?.[names[0]]}`,
    )
  return [...counts, board.badges.trim()].filter(Boolean).join('、')
}

function App({
  loaded,
  packs,
  warnings,
}: {
  loaded: typeof initial
  packs: Playbook[]
  warnings: string[]
}) {
  const [session, send] = useReducer(loggedReducer, loaded, withCurrentVersion)
  const [selected, setSelected] = useState('')
  const [linking, setLinking] = useState(false)
  const [markingAccess, setMarkingAccess] = useState(false)
  const [accessCells, setAccessCells] = useState<string[]>([])
  const [selectedPlacement, setSelectedPlacement] =
    useState<RecordedPlacement>()
  const [gridDraft, setGridDraft] = useState(String(loaded.board.size))
  const [editorMessage, setEditorMessage] = useState('')
  const [skipped, setSkipped] = useState<string[]>([])
  /** The room the player really used the medallion on. */
  const [usedOn, setUsedOn] = useState('')
  /** The round in which the player wants the Sacrifice Room card first. */
  const [sacrificeFirst, setSacrificeFirst] = useState('')
  const [replay, setReplay] = useState<Replay>()
  const { closing, saveError, retrySave } = useSessionPersistence(session)

  const board = session.board
  const room = board.rooms.find(({ id }) => id === selected)
  const active = session.history.find(({ id }) => id === session.activeRoundId)
  const losses = new Map(
    (active?.afterPlacement ? active.roomRemovals : [])
      .filter(({ kind }) => kind === 'collapse')
      .map((loss) => [loss.room.id, loss]),
  )
  // Things a restart would lose or disturb: a hand being placed, choices kept only on screen, or
  // changes that could not be saved.
  useUnsaved(
    (!!active && !active.afterPlacement) ||
      (!!active && skipped.some((key) => key.startsWith(active.id))) ||
      linking ||
      markingAccess ||
      !!replay ||
      !!saveError ||
      gridDraft !== String(board.size),
  )
  const replayBoard =
    replay && session.history.find(({ id }) => id === replay.id)?.[replay.stage]
  const pack = packs.find(({ id }) => id === board.strategy)
  const roundVersion = roundSnapshotVersion(active)
  const canMarkRound = !active || roundVersionMatches(active, board)
  const canPlace = canMarkRound && !active?.afterPlacement
  const queenPlan =
    pack?.queen && canMarkRound
      ? queenRoute(board, pack, { canPlace, accessCells })
      : undefined
  const recommendations = advise(board, packs, canPlace)
  // Rule-engine plan for the whole hand, for the farming strategies only.
  const planReady =
    canPlace &&
    !!(pack?.hydra || pack?.snake) &&
    isSupportedVersion(board.version)
  const handPlan = useMemo(() => {
    if (!planReady) return undefined
    // The Sacrifice Room card is not placed; it has its own step after the others.
    const placeable = {
      ...board,
      cards: board.cards.filter((card) => !isSacrificeCard(card)),
    }
    return pack?.snake
      ? snakePlan(placeable, pack, active?.before)
      : planHand(placeable, pack)
  }, [planReady, board, pack, active?.before])
  // The snake template plan already holds its fodder steps.
  const candidates = pack?.snake ? [] : hydra(board, packs, canPlace)
  const snakeReport =
    handPlan && 'status' in handPlan
      ? (handPlan as SnakeTemplatePlan)
      : undefined
  const road = snakeReport?.road
  const medallions = snakeReport?.medallions
  const phase =
    snakeReport &&
    {
      architect: '刷新建築師',
      chains: '铺双链',
      fodder: '补消耗房与合链',
      expand: '维护与扩建',
    }[snakeReport.stage]
  const snakeNotes =
    canPlace && pack?.snake
      ? [...(snakeReport?.problems ?? []), ...snakeWarnings(board, pack)]
      : []
  const guide = pack?.hydra ?? pack?.snake
  const activePlacements = [
    ...recommendations.flatMap(({ placement }) =>
      placement ? [placement] : [],
    ),
    ...candidates,
    ...(queenPlan?.candidates ?? []),
    ...(handPlan?.steps.slice(0, 1) ?? []),
  ]
  const usableVersion = isSupportedVersion(board.version)
  const validVersion =
    usableVersion &&
    (!!pack?.rules.some(
      (rule) =>
        rule.enabled &&
        rule.evidence === 'verified' &&
        isSupportedVersion(rule.version),
    ) ||
      !!(guide || pack?.queen))
  const canStart = !!normalizeVersion(board.version)

  // Advice shown right now, attached to each logged step so a wrong strategy call can be traced.
  const shownAdvice = [
    ...(road ? [road.title] : []),
    ...recommendations.map(({ text }) => text),
    ...(handPlan?.steps ?? []).map(
      (step, index) => `计划${index + 1}：${placementLabel(step)}`,
    ),
    ...[...candidates, ...(queenPlan?.candidates ?? [])].map(
      (placement) => `候选：${placementLabel(placement)}`,
    ),
  ].slice(0, 12)

  function dispatch(action: SessionAction) {
    send({ ...action, advice: shownAdvice })
  }

  function patch(change: Partial<Board>) {
    dispatch({ type: 'board', patch: change })
  }

  function commitGrid() {
    const size = validGridSize(gridDraft, board)
    if (size === undefined) {
      setGridDraft(String(board.size))
      setEditorMessage('请输入 5 到 11 的整数，并保留所有已记录房间。')
      return
    }
    setGridDraft(String(size))
    if (!isCellInBounds(selected, size)) {
      setSelected('')
      setSelectedPlacement(undefined)
      setLinking(false)
    }
    if (size !== board.size) {
      clearAccessCells()
      patch({
        size,
        ...(board.queen && { queen: { goal: board.queen.goal } }),
        ...(board.reservedCells && {
          reservedCells: board.reservedCells.filter((id) =>
            isCellInBounds(id, size),
          ),
        }),
      })
    }
    setEditorMessage('')
  }

  function clearAccessCells() {
    setMarkingAccess(false)
    setAccessCells([])
  }

  /**
   * Right-click on a placed room. After the temple was opened this records it as destabilised
   * (the collapse research needs that), otherwise it is a manual removal.
   */
  function removeAt(id: string) {
    const target = board.rooms.find((item) => item.id === id)
    if (!target) return
    const collapse = !!active?.afterPlacement && canMarkRound
    setLinking(false)
    setSelected(id)
    dispatch({
      type: 'removeRoom',
      id,
      kind: collapse ? 'collapse' : 'manual',
    })
    setEditorMessage(
      collapse
        ? `已把 ${id} ${displayName(target.type)} 记为不穩定后消失。若它变成了路徑，在房间编辑里改用「不穩定后变成路徑」。`
        : `已删除 ${id} ${displayName(target.type)}。`,
    )
  }

  /** One click records a loss, the next makes it a Path, the third takes it back. */
  function markLoss(id: string): boolean {
    const target = board.rooms.find((item) => item.id === id)
    const loss = losses.get(id)
    const fixed = ['architect', 'entrance', "atziri's chamber"]
    if (
      !loss &&
      (!target ||
        id === foyerCell(board.size) ||
        fixed.includes(roomKind(target.type)))
    )
      return false
    // The Architect may land on a cleared cell; that is no longer this room's cell.
    if (loss && target && fixed.includes(roomKind(target.type))) return false
    const name = `${id} ${displayName((loss?.room ?? target!).type)}`
    setSelected(id)
    setSelectedPlacement(undefined)
    if (!loss) {
      dispatch({ type: 'removeRoom', id, kind: 'collapse' })
      setEditorMessage(
        `已记 ${name} 塌了。${roomKind(target!.type) === 'path' ? '再点一次恢复。' : '再点一次改成变路徑，点第三次恢复。'}`,
      )
      return true
    }
    dispatch({ type: 'restoreRoom', id })
    if (loss.becamePath || roomKind(loss.room.type) === 'path')
      setEditorMessage(`已恢复 ${name}。`)
    else {
      dispatch({ type: 'removeRoom', id, kind: 'collapse', becamePath: true })
      setEditorMessage(`已记 ${name} 变成路徑。再点一次恢复。`)
    }
    return true
  }

  function recordArchitect(id: string) {
    if (!isCellInBounds(id, board.size) || board.rooms.some((r) => r.id === id))
      return
    const old = board.rooms
      .filter((r) => roomKind(r.type) === 'architect')
      .map((r) => r.id)
    patch({
      rooms: [
        ...board.rooms.filter((r) => !old.includes(r.id)),
        { id, type: 'Architect', tier: 1, locked: false },
      ],
      edges: board.edges.filter((e) => !e.some((c) => old.includes(c))),
      reservedCells: board.reservedCells?.filter((c) => c !== id),
    })
    setSelectedPlacement(undefined)
    setEditorMessage('建築師已更新至 ' + id + '，请核对新位置连线。')
  }
  function selectCell(id: string) {
    if (markingAccess && pack?.queen) {
      if (
        !board.rooms.some((item) => item.id === id) &&
        !board.reservedCells?.includes(id)
      ) {
        setAccessCells((cells) =>
          cells.includes(id)
            ? cells.filter((cell) => cell !== id)
            : [...cells, id],
        )
      }
      return
    }
    if (!linking && active?.afterPlacement && canMarkRound && markLoss(id))
      return
    if (linking) {
      setLinking(false)
      if (
        room &&
        id !== selected &&
        adjacent(id, selected) &&
        board.rooms.some((item) => item.id === id)
      ) {
        const isLink = (edge: string[]) =>
          edge.includes(id) && edge.includes(selected)
        patch({
          edges: board.edges.some(isLink)
            ? board.edges.filter((edge) => !isLink(edge))
            : [...board.edges, [selected, id]],
        })
        setEditorMessage('')
      } else {
        setEditorMessage('连接编辑已取消。请选择相邻的已记录房间。')
      }
    } else {
      setEditorMessage('')
    }
    setSelected(id)
    setSelectedPlacement(undefined)
  }

  function pickCandidate(placement: RecordedPlacement) {
    setLinking(false)
    setSelected(placement.cell)
    setSelectedPlacement(placement)
    setEditorMessage('')
  }

  function recordRoom(value: Room) {
    if (!isCellInBounds(value.id, board.size)) return
    if (selectedPlacement) {
      if (!active) {
        setEditorMessage(
          '请先在历史记录中开始新一轮，再确认攻略摆放，这样摆放来源会写入本轮。也可以改为手动记录。',
        )
        return
      }
      const { anchor, card, cell, source, evidence, timestamp, ruleId, stage } =
        selectedPlacement
      const current = activePlacements.some(
        (item) =>
          item.cell === cell &&
          item.anchor === anchor &&
          roomKind(item.card) === roomKind(card) &&
          item.source === source &&
          item.evidence === evidence &&
          item.timestamp === timestamp &&
          item.ruleId === ruleId,
      )
      if (!current || roomKind(value.type) !== roomKind(card)) {
        setEditorMessage(
          '此建议已失效或房间类型不符，请重新选择建议或改为手动记录。',
        )
        return
      }
      dispatch({
        type: 'place',
        placement: {
          cell,
          card,
          anchor,
          source,
          evidence,
          timestamp,
          ruleId,
          stage,
        },
        room: value,
      })
      if (anchor === 'unlinked') clearAccessCells()
      setSelectedPlacement(undefined)
      setEditorMessage('')
      return
    }
    const typeChanged = room && roomKind(room.type) !== roomKind(value.type)
    patch({
      rooms: [
        ...board.rooms.filter(({ id }) => id !== value.id),
        {
          ...value,
          // A tier entered by hand counts as seen in game, so it replaces the medallion's.
          ...(room?.upgraded &&
            !typeChanged &&
            value.tier === tierAt(board, value.id) && { upgraded: true }),
        },
      ],
      ...(typeChanged &&
        board.refreshPaths && {
          refreshPaths: board.refreshPaths.filter((id) => id !== value.id),
        }),
      ...(typeChanged &&
        board.queen && {
          queen: {
            ...board.queen,
            ...(value.id === queenEntrance && { foyerLinked: false }),
            ...(value.id === queenGate && { queenLinked: false }),
            ...(value.id === board.queen.accessDone && {
              accessDone: undefined,
            }),
          },
        }),
      ...(board.reservedCells && {
        reservedCells: board.reservedCells.filter((id) => id !== value.id),
      }),
    })
    const missing = missingExit(board, value.type, value.id)
    setEditorMessage(
      missing
        ? `游戏里能放在 ${value.id}，说明 ${missing.path} 的路徑可能少记了开口。看一眼游戏，是 ${missing.shape.replace('Path ', '')} 就点 ${missing.path} 改过来，不然连接和供电会算错。`
        : '',
    )
  }

  function startRound() {
    dispatch({
      type: 'start',
      round: {
        id: crypto.randomUUID(),
        schemaVersion,
        createdAt: new Date().toISOString(),
        gameVersion: normalizeVersion(board.version) || null,
        before: board,
        availableCards: board.cards,
        recommendations: [
          ...(road ? [road.title] : []),
          ...recommendations.map(({ text }) => text),
          ...[...candidates, ...(queenPlan?.candidates ?? [])].map(
            (placement) => `${placementLabel(placement)}（未实测候选）`,
          ),
        ],
        actualActions: [],
        actionDraft: '',
        placements: [],
        roomRemovals: [],
        strategyVersion: pack?.version ?? 'none',
        userFeedback: '',
      },
    })
  }

  function placementStep(): Step | undefined {
    const step = handPlan?.steps[0]
    if (!active || active.afterPlacement || !step) return
    const total = (handPlan?.steps.length ?? 0) + active.placements.length
    return {
      stage: `${phase ?? '摆放'} 第 ${active.placements.length + 1} 步 / 共 ${total} 步`,
      title: `${step.ruleId === 'snake-refresh-medallion' ? '使用烏爾摩堤聖徽，把' : '把'}「${displayName(step.card)}」摆到 ${step.cell}（棋盘上的 ①）`,
      detail: `${step.reason}。游戏里这一格不亮时，点这格，在下方选「保留此空格」，会重新算。`,
      action: {
        label:
          step.ruleId === 'snake-refresh-medallion'
            ? '已使用聖徽并摆好'
            : '我已在游戏里摆好',
        run: () => {
          const bonus = step.ruleId === 'snake-refresh-medallion'
          // Never swallow the click: say so when the step cannot be recorded.
          if (
            !placementIsAvailable(
              bonus ? { ...board, cards: [step.card] } : board,
              step,
            )
          ) {
            setEditorMessage(
              `这一步没能记下来。请左键选 ${step.cell}，在房间编辑里手动加上房间，再从手牌删掉这张牌。`,
            )
            return
          }
          setEditorMessage('')
          dispatch({
            type: 'place',
            placement: {
              cell: step.cell,
              card: step.card,
              anchor: step.anchor,
              source: step.source,
              evidence: step.evidence,
              timestamp: step.timestamp,
              ruleId: step.ruleId,
              stage: step.stage,
            },
            room: {
              id: step.cell,
              type: step.card,
              tier: step.tier,
              locked: false,
            },
          })
        },
      },
    }
  }

  /** The Sacrifice Room card, once every other card is placed. */
  function sacrificeStep(): Step | undefined {
    if (!active || !planReady || !board.cards.some(isSacrificeCard)) return
    const key = `${active.id}sacrifice`
    if (skipped.includes(key) && sacrificeFirst !== active.id) return
    const stage = `${phase ?? '摆放'} 獻祭室`
    const leave = {
      label: '不献，继续',
      run: () => {
        setUsedOn('')
        setSacrificeFirst('')
        setSkipped([...skipped, key])
      },
    }
    const altar = altarOf(board)
    if (!altar)
      return {
        stage,
        title: '棋盘上没有獻祭之室，獻祭室牌先不用',
        detail: '游戏里已经有的话，先在棋盘上补上它的位置和階级。',
        skip: leave,
      }
    const choices = sacrificeChoices(board, snakeReport?.roads).filter(
      ({ cell }) => !skipped.includes(key + cell),
    )
    const best = choices[0]
    if (!best)
      return {
        stage,
        title: '獻祭室牌这轮不用',
        detail:
          (tierAt(board, altar.id) ?? 1) >= 3
            ? `${altar.id} 獻祭之室已经 3 階。`
            : '没有可以献的分支末端。',
        skip: leave,
      }
    const name = (id: string) =>
      `${id} ${displayName(board.rooms.find((r) => r.id === id)!.type)}`
    const good = worthSacrificing(best)
    const cell = choices.some((choice) => choice.cell === usedOn)
      ? usedOn
      : best.cell
    const tier = tierAt(board, altar.id) ?? 1
    return {
      stage,
      title: good
        ? `用獻祭室献掉 ${name(best.cell)}`
        : '獻祭室牌这轮不用：能献的都比升階值钱',
      detail: `献掉后 ${altar.id} 獻祭之室 ${tier} 階升到 ${tier + 1} 階。只能献分支末端，后面还接着东西的格选不了。${
        good ? '这格丢了损失最小。' : '献了会少一间有用的房，所以建议不献。'
      }`,
      choice:
        choices.length > 1
          ? {
              label: '实际献掉',
              value: cell,
              options: choices.map((choice) => ({
                value: choice.cell,
                label: `${name(choice.cell)}${good && choice === best ? '（推荐）' : ''}`,
              })),
              change: setUsedOn,
            }
          : undefined,
      action: {
        label: good ? '已在游戏里献掉' : '我还是献了这格',
        run: () => {
          const { rooms } = sacrificed(board, cell)
          setUsedOn('')
          setSacrificeFirst('')
          dispatch({ type: 'removeRoom', id: cell, kind: 'manual' })
          patch({
            rooms,
            cards: withoutCard(board.cards, board.cards.find(isSacrificeCard)!),
          })
        },
      },
      skip: good
        ? {
            label: `游戏里选不了 ${cell}，换一格`,
            run: () => {
              setUsedOn('')
              setSkipped([...skipped, key + cell])
            },
          }
        : leave,
    }
  }

  // The single next action, so the player can follow the tool without reading the panels.
  function nextStep(): Step {
    const step: Step = {
      ...roundStep(),
      back: backStep(),
      also: earlyLossStep(),
    }
    if (step.also) return step
    if (!road) return step
    const roadAction = road.blocked
      ? { label: '查看冲突格', run: () => selectCell(road.cell) }
      : {
          label: road.cell + ' 已在游戏中消失',
          run: () => removeAt(road.cell),
        }
    // The game has no way to remove a road by hand, so this never leads: the round's own step
    // (place cards, start the temple, end the round) always shows, the road rides along.
    return { ...step, also: { text: road.title, action: roadAction } }
  }

  /** For rooms deleted before the temple was marked open, which the round does not count as lost. */
  function earlyLossStep(): Step['also'] {
    const round = earlyLossRound(session)
    if (!round) return
    const cells = earlyLosses(round).map(({ room }) => room.id)
    return {
      text: `第 ${roundNumber(session, round)} 轮开启神廟前删掉了 ${cells.join('、')}，没算进塌房。`,
      action: {
        label: '是塌掉的，记成塌房',
        run: () => dispatch({ type: 'earlyLosses' }),
      },
    }
  }

  /** For a round ended by a wrong click, before its losses were recorded. */
  function backStep(): Step['back'] {
    const last = reopenableRound(session)
    if (!last) return
    const number = roundNumber(session, last)
    return {
      label: `第 ${number} 轮塌房没记完？回去补填`,
      run: () => {
        setLinking(false)
        setSelected('')
        setSelectedPlacement(undefined)
        clearAccessCells()
        dispatch({ type: 'reopen' })
        setEditorMessage(
          `已回到第 ${number} 轮。结束后你手动删掉的房间已算作塌掉，继续点还没记的就行。`,
        )
      },
    }
  }

  function roundStep(): Step {
    if (
      !active &&
      !board.cards.length &&
      !handPlan?.steps.length &&
      (snakeReport?.stage !== 'architect' ||
        !board.rooms.some((r) => roomKind(r.type) === 'architect'))
    )
      return {
        stage: phase ?? '本轮开始前',
        title:
          snakeReport?.stage === 'architect' &&
          !board.rooms.some((r) => roomKind(r.type) === 'architect')
            ? '点棋盘空格，记录建築師当前位置'
            : '在下方「本轮房间牌」点「+ 添加」，选出控制台给的牌',
        detail:
          '路徑按牌面开口选形状；同一种牌有几张就点几次。点错了点牌上的 ×。',
      }
    if (!active)
      return {
        stage: phase ?? '本轮开始前',
        detail:
          snakeReport?.stage === 'architect' && !handPlan?.steps.length
            ? snakeReport.status[1]
            : snakeReport?.status[0],
        title:
          snakeReport?.stage === 'architect' && !handPlan?.steps.length
            ? snakeReport.status[0]
            : `手上 ${board.cards.length} 张牌，开始本轮`,
        action: canStart ? { label: '开始本轮', run: startRound } : undefined,
      }
    if (!active.afterPlacement) {
      const sacrifice = sacrificeStep()
      if (sacrifice && sacrificeFirst === active.id) return sacrifice
      const next = placementStep()
      if (next) return next
      // Before the medallions: rerolling the hand may take this card away.
      if (sacrifice) return sacrifice
      const medallion = medallions?.find(
        ({ name, use, discard }) =>
          (use || discard) && !skipped.includes(active.id + name),
      )
      if (medallion) {
        const advised = medallion.use?.cell
        const cells = medallion.discard ? [] : otherCells(board, medallion)
        const cell = cells.includes(usedOn) ? usedOn : advised
        return {
          stage: `${phase ?? '摆放'} 聖徽`,
          title: `${medallion.discard ? '丢掉' : '使用'}${medallionLabel(medallion)}`,
          detail: `${medallion.text}。${medallion.discard ? '' : '开启神廟后就不能对房间用了。'}`,
          choice:
            cell && cells.length > 1
              ? {
                  label: '实际用在',
                  value: cell,
                  options: cells.map((id) => ({
                    value: id,
                    label: `${id} ${displayName(board.rooms.find((r) => r.id === id)!.type)}，现在 ${tierAt(board, id)} 階${id === advised ? '（推荐）' : ''}`,
                  })),
                  change: setUsedOn,
                }
              : undefined,
          action: {
            label: medallion.discard ? '已在游戏里丢掉' : '已在游戏里用掉',
            run: () => {
              patch(
                spendMedallion(board, {
                  ...medallion,
                  ...(cell && { use: { cell } }),
                }),
              )
              setUsedOn('')
            },
          },
          skip: {
            label: medallion.discard ? '不丢，留着' : '游戏里用不了，跳过',
            run: () => setSkipped([...skipped, active.id + medallion.name]),
          },
        }
      }
      return {
        stage: phase ?? '摆放',
        detail: snakeReport?.status.at(-1),
        title:
          snakeReport?.stage === 'architect'
            ? snakeReport.status[0]
            : queenPlan
              ? '按右侧阿茲里短线面板摆放，摆完点下面按钮'
              : board.cards.length
                ? `剩下的牌不用摆（${board.cards.map(displayName).join('、')}），去开启神廟`
                : '牌都摆完了，去开启神廟',
        action: canMarkRound
          ? {
              label: '已开启神廟',
              run: () => {
                setSelectedPlacement(undefined)
                dispatch({ type: 'mark', stage: 'afterPlacement' })
              },
            }
          : undefined,
      }
    }
    return {
      stage: active.reopened
        ? `补填第 ${roundNumber(session, active)} 轮塌房`
        : '打完神廟后',
      title: pack?.snake
        ? '在棋盘上点塌掉的房。建築師换位时点新格，再点「记录建築師新位置」'
        : '在棋盘上点每个塌掉的房间',
      detail:
        '点一次记为消失，再点一次改成变路徑，点第三次恢复。记完点下面按钮结束本轮，没塌也直接点。下一轮的牌可以先输入，会留着。',
      action: canMarkRound
        ? {
            label: active.reopened ? '补填完成' : '本轮结束',
            run: () => {
              setSelectedPlacement(undefined)
              clearAccessCells()
              setEditorMessage('')
              dispatch({ type: 'mark', stage: 'afterCollapse' })
            },
          }
        : undefined,
    }
  }

  return (
    <main inert={closing}>
      {warnings.map((warning) => (
        <p key={warning} className="warn" role="status">
          {warning}
        </p>
      ))}
      {saveError && (
        <p className="warn" role="alert">
          {saveError} <button onClick={retrySave}>重试保存</button>
        </p>
      )}
      {replayBoard ? (
        <header className="appbar">
          <h1>
            Temple Copilot <small>开发预览</small>
          </h1>
          <span className="chip">
            历史回放 · 游戏版本 {replayBoard.version || '未记录'}
          </span>
        </header>
      ) : (
        <header className="appbar">
          <h1>
            Temple Copilot <small>开发预览</small>
          </h1>
          <span
            className="chip"
            title="1.0 没有改动神廟规则，0.5 起的攻略都可用"
          >
            PoE2 {normalizeVersion(board.version) || CURRENT_GAME_VERSION}
          </span>
          <span className="appbar-spacer" />
          <UpdateControl />
          <label>
            攻略{' '}
            <select
              value={board.strategy}
              onChange={(event) => {
                clearAccessCells()
                setSelectedPlacement(undefined)
                patch({ strategy: event.target.value })
              }}
            >
              <option value="smithy-hydra">鑄造師 Hydra</option>
              <option value="road-snake">
                铁匠链（Fubgun、Fearless 的外圈，要重盖）
              </option>
              <option value="monster-snake">蛇链（就地升鑄造師）</option>
              <option value="queen-rush">阿茲里短线</option>
              {packs
                .filter(
                  ({ id }) =>
                    ![
                      'smithy-hydra',
                      'monster-snake',
                      'road-snake',
                      'queen-rush',
                    ].includes(id),
                )
                .map(({ id }) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              {![
                'smithy-hydra',
                'monster-snake',
                'road-snake',
                'queen-rush',
              ].includes(board.strategy) &&
                !pack && (
                  <option value={board.strategy}>{board.strategy}</option>
                )}
            </select>
          </label>
          <label>
            网格{' '}
            <input
              type="number"
              min="5"
              max="11"
              step="1"
              value={gridDraft}
              onChange={(event) => setGridDraft(event.target.value)}
              onBlur={commitGrid}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
            />
          </label>
          {!canMarkRound && (
            <p className="warn" role="status">
              当前棋盘的版本与本轮记录不同。
              <button onClick={() => patch({ version: roundVersion })}>
                恢复本轮版本 {roundVersion}
              </button>
            </p>
          )}
          {!validVersion && (
            <p className="warn">
              {usableVersion
                ? '此攻略没有已验证规则或候选。'
                : `${normalizeVersion(board.version) || board.version || '未记录的版本'} 早于 0.5，不提供攻略建议。`}
            </p>
          )}
        </header>
      )}
      <section className="workspace">
        <div className="col-main">
          <div className="board">
            {replayBoard ? (
              <BoardView board={replayBoard} />
            ) : (
              <>
                {editorMessage && (
                  <p className="warn" role="status">
                    {editorMessage}
                  </p>
                )}
                <BoardView
                  board={board}
                  selected={selected}
                  highlighted={
                    new Set(
                      markingAccess
                        ? accessCells
                        : activePlacements.map(({ cell }) => cell),
                    )
                  }
                  marks={
                    new Map(
                      (handPlan?.steps ?? []).map(({ cell }, index) => [
                        cell,
                        String(index + 1),
                      ]),
                    )
                  }
                  ghosts={
                    new Map(
                      (handPlan?.steps ?? []).map(({ cell, card }) => [
                        cell,
                        card,
                      ]),
                    )
                  }
                  current={handPlan?.steps[0]?.cell}
                  lost={new Set(losses.keys())}
                  onSelect={selectCell}
                  onRemove={removeAt}
                />
                <p className="board-hint">
                  {active?.afterPlacement
                    ? '左键点塌掉的房 · 再点变路徑 · 第三次恢复'
                    : '左键选格 · 右键删除房间 · 金框是会出灌注器的鑄造師'}
                </p>
              </>
            )}
          </div>
          {!replayBoard && (
            <div className="panel">
              <CardsPanel
                board={board}
                plan={handPlan?.steps}
                onChange={(change) => {
                  if (change.cards) clearAccessCells()
                  patch(change)
                }}
                onCommitCards={() => dispatch({ type: 'observeCards' })}
                onSacrifice={
                  active && canPlace && planReady
                    ? () => setSacrificeFirst(active.id)
                    : undefined
                }
              />
            </div>
          )}
          <div className="panel">
            <BonusPanel board={replayBoard ?? board} />
          </div>
        </div>
        <div className="col-side">
          <div className="panel advice">
            {!replayBoard &&
              canMarkRound &&
              board.size === 9 &&
              pack &&
              (pack.queen || pack.snake?.layout) && (
                <RewardPanel
                  key={board.strategy}
                  board={board}
                  pack={pack}
                  save={(label, change) => {
                    setSelectedPlacement(undefined)
                    clearAccessCells()
                    dispatch({ type: 'queenAction', label, patch: change })
                  }}
                />
              )}
            {!replayBoard && <NextStep step={nextStep()} />}
            {replayBoard && (
              <p>
                <strong>回放中</strong> · 房间牌{' '}
                {replayBoard.cards.map(displayName).join('、') || '无'} · 聖徽{' '}
                {formatMedallions(replayBoard) || '无'}
              </p>
            )}
            {!replayBoard && (
              <>
                {queenPlan && pack ? (
                  <QueenPanel
                    board={board}
                    pack={pack}
                    plan={queenPlan}
                    recording={markingAccess}
                    accessCells={accessCells}
                    onMarkCells={() => {
                      setLinking(false)
                      setSelectedPlacement(undefined)
                      setMarkingAccess(!markingAccess)
                    }}
                    onClearCells={clearAccessCells}
                    onPick={pickCandidate}
                    onPatch={patch}
                    onAction={(label, change) =>
                      dispatch({ type: 'queenAction', label, patch: change })
                    }
                  />
                ) : (
                  <AdvicePanel
                    recommendations={recommendations}
                    candidates={candidates}
                    handPlan={handPlan}
                    medallions={medallions}
                    quipolatl={
                      handPlan &&
                      !medallions &&
                      hasMedallion(board, "Quipolatl's Medallion")
                        ? quipolatlTarget(board, pack)
                        : undefined
                    }
                    onPick={pickCandidate}
                    canPlace={canPlace}
                    guide={guide}
                    hasPuhuarte={hasMedallion(board, "Puhuarte's Medallion")}
                    snakeStage={pack?.snake ? board.snakeStage : undefined}
                    autoStage={snakeReport?.stage}
                    snakeWarnings={snakeNotes}
                    snakeStatus={snakeReport?.status}
                    notes={snakeReport?.notes}
                    infuserForges={snakeReport?.infuserForges}
                    onSnakeStage={
                      pack?.snake
                        ? (value) => {
                            setSelectedPlacement(undefined)
                            patch({ snakeStage: value })
                          }
                        : undefined
                    }
                    gameVersion={board.version}
                  />
                )}
              </>
            )}
          </div>
          {!replayBoard && (
            <div className="panel">
              {pack?.snake &&
                selected &&
                !room &&
                isCellInBounds(selected, board.size) && (
                  <button onClick={() => recordArchitect(selected)}>
                    记录建築師新位置 {selected}
                  </button>
                )}
              <RoomEditor
                key={JSON.stringify([
                  selected,
                  selectedPlacement?.card,
                  selectedPlacement?.anchor,
                  room?.id,
                  room?.tier,
                  room?.upgraded,
                ])}
                selected={selected}
                room={room}
                roomTier={room && tierAt(board, room.id)}
                placement={selectedPlacement}
                onCancelPlacement={() => setSelectedPlacement(undefined)}
                linking={linking}
                canCollapse={!!active?.afterPlacement && canMarkRound}
                onRecord={recordRoom}
                onToggleLock={() =>
                  patch({
                    rooms: board.rooms.map((item) =>
                      item === room ? { ...item, locked: !item.locked } : item,
                    ),
                  })
                }
                onToggleRaised={() =>
                  patch({
                    rooms: board.rooms.map((item) => {
                      if (item !== room) return item
                      const { upgraded, ...plain } = item
                      const tier = tierAt(board, item.id) ?? item.tier
                      return upgraded
                        ? { ...plain, tier: 1 }
                        : {
                            ...item,
                            tier: Math.min(4, tier + 1),
                            upgraded: true,
                          }
                    }),
                  })
                }
                onToggleLink={() => {
                  setLinking(!linking)
                  setEditorMessage('')
                }}
                onRemove={(kind, becamePath) => {
                  setLinking(false)
                  dispatch({
                    type: 'removeRoom',
                    id: selected,
                    kind,
                    becamePath,
                  })
                }}
              />
              {selected && !room && (
                <button
                  aria-pressed={
                    board.reservedCells?.includes(selected) ?? false
                  }
                  onClick={() => {
                    const reserved = board.reservedCells ?? []
                    patch({
                      reservedCells: reserved.includes(selected)
                        ? reserved.filter((id) => id !== selected)
                        : [...reserved, selected],
                    })
                    setSelectedPlacement(undefined)
                  }}
                >
                  {board.reservedCells?.includes(selected)
                    ? '取消保留此格'
                    : '保留此空格'}
                </button>
              )}
            </div>
          )}
          <div className="panel">
            <HistoryPanel
              history={session.history}
              archived={session.archivedRounds ?? 0}
              archivable={archivableRounds(session)}
              onArchive={(ids) => {
                setReplay(undefined)
                dispatch({ type: 'archive', ids })
              }}
              active={active}
              replay={replay}
              onReplay={(value) => {
                if (value) clearAccessCells()
                setLinking(false)
                setReplay(value)
              }}
              onStart={startRound}
              canStart={canStart}
              canMark={canMarkRound}
              onMark={(stage) => {
                setSelectedPlacement(undefined)
                if (stage === 'afterCollapse') clearAccessCells()
                dispatch({ type: 'mark', stage })
              }}
              onDraft={(id, note) => dispatch({ type: 'draft', id, note })}
              onImport={(rounds) => dispatch({ type: 'import', rounds })}
              onDelete={(id) => {
                setReplay(undefined)
                dispatch({ type: 'delete', id })
              }}
              onNote={(id, note) => dispatch({ type: 'note', id, note })}
              onStepNote={(note) => dispatch({ type: 'stepNote', note })}
            />
          </div>
        </div>
      </section>
      <section className="panel">
        <PricesPanel />
      </section>
    </main>
  )
}

function Loader() {
  const [data, setData] = useState<{
    session: typeof initial
    packs: Playbook[]
    warnings: string[]
  }>()
  const [error, setError] = useState('')

  useEffect(() => {
    void Promise.all([window.temple.load(), window.temple.strategies()]).then(
      ([{ session, warnings }, strategies]) =>
        setData({
          session,
          packs: strategies.packs,
          warnings: [...warnings, ...strategies.warnings],
        }),
      (error: unknown) => setError(`无法读取本地数据：${String(error)}`),
    )
  }, [])

  return data ? (
    <App loaded={data.session} packs={data.packs} warnings={data.warnings} />
  ) : (
    <main>
      <h1>Temple Copilot</h1>
      {error ? (
        <p className="warn" role="alert">
          {error}
        </p>
      ) : (
        <p>读取本地数据…</p>
      )}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <Loader />
  </ErrorBoundary>,
)

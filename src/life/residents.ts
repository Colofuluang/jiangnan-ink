import * as THREE from 'three';
import {
  createPeopleBatchRenderer,
  MAX_RESIDENT_COUNT,
  PeopleBatchController,
  PeopleBatchStats,
  ResidentDescriptor,
  ResidentPropFlags,
  ResidentRole,
} from '../models/people';
import { STAGE_LAYOUT } from '../scene/layout';
import { TimeOfDay, WeatherType } from '../style/palette';
import { JiangnanWorld } from '../world/grid';
import {
  buildWalkGraph,
  ResolvedJiangnanTown,
  WalkActivitySpot,
  WalkGraph,
  WalkHotspotInput,
} from '../world/resolver';

export const RESIDENT_LOGIC_HZ = 10;
export const RESIDENT_LOGIC_INTERVAL = 1 / RESIDENT_LOGIC_HZ;

export interface PickedResident {
  readonly id: string;
  readonly role: ResidentRole;
  readonly seed: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ResidentSimulationStats {
  readonly residentCount: number;
  readonly activeVisibleCount: number;
  readonly logicTicks: number;
  readonly walkNodeCount: number;
  readonly walkEdgeCount: number;
  readonly lanternHaloCount: number;
  readonly externalHotspotCount: number;
  readonly gatheringResidentCount: number;
  readonly isDisposed: boolean;
  readonly batchStats: PeopleBatchStats;
}

export interface ResidentSystemController {
  readonly rootGroup: THREE.Group;
  readonly lanternHaloMesh: THREE.InstancedMesh;
  setWorld: (
    world: JiangnanWorld,
    resolved?: ResolvedJiangnanTown,
    externalHotspots?: readonly WalkHotspotInput[],
  ) => void;
  setExternalHotspots: (hotspots: readonly WalkHotspotInput[]) => void;
  setEnvironment: (timeOfDay: TimeOfDay, weather: WeatherType) => void;
  setFocusState: (active: boolean, progress: number) => void;
  setBoatGroup: (boatGroup: THREE.Group | null) => void;
  update: (
    dt: number,
    elapsed: number,
    cameraQuaternion?: THREE.Quaternion,
  ) => void;
  pickResident: (raycaster: THREE.Raycaster) => PickedResident | null;
  getResidentWorldPosition: (id: string) => THREE.Vector3 | null;
  getWalkGraph: () => WalkGraph;
  getStats: () => ResidentSimulationStats;
  dispose: () => void;
}

type AgentKind = 'walker' | 'stationary' | 'boatman';

interface ResidentAgent {
  id: string;
  role: ResidentRole;
  seed: number;
  kind: AgentKind;
  /** Priority rank (0..N-1) used for smooth focusGrowth & night population scaling. */
  priority: number;
  /** Stationary activity anchor key (for demolition detection). */
  activitySpotId?: string;
  anchorKey?: string;
  activityKind?: WalkActivitySpot['kind'];
  /** Boatman slot index synced to watercraft.group.children[boatSlot]. */
  boatSlot?: number;

  // Logical state updated at 10Hz
  logicX: number;
  logicY: number;
  logicZ: number;
  logicYaw: number;
  avoidX: number;
  avoidZ: number;
  speed: number;
  currentNode: number;
  path: number[];
  pathCursor: number;
  dwellRemaining: number;
  isMoving: boolean;
  onBridge: boolean;
  onZigzagBridge: boolean;

  // Smooth per-frame rendered state
  renderX: number;
  renderY: number;
  renderZ: number;
  renderYaw: number;
  walkPhase: number;
  /** Smooth 0..1 visibility scale for fade-in/fade-out (demolition, night, focus). */
  fadeScale: number;
  /** Marked true when anchor/ground disappeared due to demolition -> smoothly fade out & remove. */
  fadingOut: boolean;
  /** Whether this walker prefers carrying a lantern at night. */
  nightLanternBearer: boolean;
  /** Whether this umbrellaWalker carries a sunshade even in clear daytime. */
  dayUmbrellaBearer: boolean;
  /** Optional active scenery hotspot ID this walker is heading to or admiring (Step 24). */
  gatheringHotspotId?: string;
  /** Optional target viewing yaw when arriving at a scenery hotspot. */
  gatheringFaceYaw?: number;
}

function hashUint(n: number): number {
  let h = (n ^ 0x811c9dc5) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x01000193) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0x01000193) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function seededUnit(seed: number, salt: number): number {
  return hashUint(seed + salt * 2654435761) / 4294967296;
}

function normalizeAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function lerpAngle(current: number, target: number, alpha: number): number {
  return current + normalizeAngleDiff(target, current) * alpha;
}

/**
 * Lightweight A* shortest path on WalkGraph (node count <= ~800; runs at 10Hz only on repath).
 */
function findWalkPath(
  graph: WalkGraph,
  startIdx: number,
  goalIdx: number,
  maxVisited = 420,
): number[] {
  if (
    startIdx < 0 ||
    goalIdx < 0 ||
    startIdx >= graph.nodes.length ||
    goalIdx >= graph.nodes.length
  ) {
    return [];
  }
  if (startIdx === goalIdx) {
    return [startIdx];
  }

  const goalNode = graph.nodes[goalIdx]!;
  const gScore = new Map<number, number>([[startIdx, 0]]);
  const cameFrom = new Map<number, number>();
  const closed = new Set<number>();
  const open: Array<{ idx: number; f: number }> = [
    {
      idx: startIdx,
      f: Math.hypot(
        goalNode.x - graph.nodes[startIdx]!.x,
        goalNode.z - graph.nodes[startIdx]!.z,
      ),
    },
  ];

  let visited = 0;
  while (open.length > 0 && visited < maxVisited) {
    let bestPos = 0;
    for (let i = 1; i < open.length; i += 1) {
      if (open[i]!.f < open[bestPos]!.f) {
        bestPos = i;
      }
    }
    const current = open[bestPos]!.idx;
    open.splice(bestPos, 1);

    if (current === goalIdx) {
      const path: number[] = [current];
      let cur = current;
      while (cameFrom.has(cur)) {
        cur = cameFrom.get(cur)!;
        path.push(cur);
      }
      path.reverse();
      return path;
    }

    if (closed.has(current)) {
      continue;
    }
    closed.add(current);
    visited += 1;

    const curG = gScore.get(current) ?? Infinity;
    const neighbors = graph.adjacency[current];
    if (!neighbors) {
      continue;
    }

    for (const edge of neighbors) {
      if (closed.has(edge.to)) {
        continue;
      }
      const nextNode = graph.nodes[edge.to]!;
      const tentativeG = curG + edge.length;
      if (tentativeG < (gScore.get(edge.to) ?? Infinity)) {
        cameFrom.set(edge.to, current);
        gScore.set(edge.to, tentativeG);
        const h = Math.hypot(goalNode.x - nextNode.x, goalNode.z - nextNode.z);
        open.push({ idx: edge.to, f: tentativeG + h });
      }
    }
  }

  return [];
}

function findNearestWalkNode(
  graph: WalkGraph,
  x: number,
  z: number,
  maxDist: number,
): number {
  let best = -1;
  let bestSq = maxDist * maxDist;
  for (let i = 0; i < graph.nodes.length; i += 1) {
    const n = graph.nodes[i]!;
    const dx = n.x - x;
    const dz = n.z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestSq) {
      bestSq = dSq;
      best = i;
    }
  }
  return best;
}

export function createResidentSystem(
  initialWorld: JiangnanWorld,
  initialResolved: ResolvedJiangnanTown,
  initialTime: TimeOfDay,
  initialWeather: WeatherType,
): ResidentSystemController {
  const batch: PeopleBatchController = createPeopleBatchRenderer(
    MAX_RESIDENT_COUNT,
    initialTime,
  );

  let currentWorld: JiangnanWorld = initialWorld;
  let currentResolved: ResolvedJiangnanTown = initialResolved;
  let externalHotspots: readonly WalkHotspotInput[] = [];
  let walkGraph: WalkGraph = buildWalkGraph(initialWorld, initialResolved);
  let nodeComponent: Int32Array = new Int32Array(0);
  let componentDestinations = new Map<number, number[]>();
  let componentHotspots = new Map<number, number[]>();
  let timeOfDay: TimeOfDay = initialTime;
  let weather: WeatherType = initialWeather;
  let focusActive = false;
  let focusProgress = 1;
  let boatGroup: THREE.Group | null = null;
  let disposed = false;

  let agents: ResidentAgent[] = [];
  let nextAgentSerial = 1;
  let logicAccumulator = 0;
  let logicTicks = 0;
  let simTime = 0;

  // Scratch vectors for boatman sync & ray picking (zero per-frame allocations)
  const boatDeckLocalOffset = new THREE.Vector3(0, 0.28, 1.38);
  const boatDeckWorldPos = new THREE.Vector3();
  const boatDeckEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const pickPoint = new THREE.Vector3();
  const pickClosest = new THREE.Vector3();

  const MAX_GATHERERS_PER_HOTSPOT = 6;

  interface ResolvedHotspotViewTarget {
    readonly hotspotId: string;
    readonly viewNodeIdx: number;
    readonly faceYaw: number;
    readonly compId: number;
  }

  let hotspotViewTargets: ResolvedHotspotViewTarget[] = [];
  let componentHotspotTargets = new Map<number, ResolvedHotspotViewTarget[]>();

  const rebuildComponentIndex = (graph: WalkGraph): void => {
    const n = graph.nodes.length;
    const comp = new Int32Array(n).fill(-1);
    const destMap = new Map<number, number[]>();
    const hsMap = new Map<number, number[]>();
    const hsTargetMap = new Map<number, ResolvedHotspotViewTarget[]>();
    const resolvedTargets: ResolvedHotspotViewTarget[] = [];
    let nextComp = 0;

    for (let i = 0; i < n; i += 1) {
      if (comp[i] !== -1) continue;
      const cid = nextComp++;
      const queue: number[] = [i];
      comp[i] = cid;
      let head = 0;
      while (head < queue.length) {
        const u = queue[head++]!;
        const edges = graph.adjacency[u];
        if (!edges) continue;
        for (const e of edges) {
          if (comp[e.to] === -1) {
            comp[e.to] = cid;
            queue.push(e.to);
          }
        }
      }
    }

    for (const d of graph.destinations) {
      const node = graph.nodes[d];
      // Never route walkers directly onto a sceneryHotspot center (may sit inside building/water)
      if (!node || node.kind === 'sceneryHotspot') continue;
      const cid = comp[d] ?? -1;
      if (cid < 0) continue;
      let list = destMap.get(cid);
      if (!list) {
        list = [];
        destMap.set(cid, list);
      }
      list.push(d);
    }
    for (const h of graph.hotspotNodeIndices) {
      const hsNode = graph.nodes[h];
      const edges = graph.adjacency[h];
      // Require an actual connected walkable street/bridge neighbor so isolated islets never cross water
      if (!hsNode || !edges || edges.length === 0) continue;
      const viewNodeIdx = edges[0]!.to;
      const viewNode = graph.nodes[viewNodeIdx];
      if (!viewNode || viewNode.kind === 'sceneryHotspot') continue;
      const cid = comp[viewNodeIdx] ?? -1;
      if (cid < 0) continue;
      const hotspotId = hsNode.id.startsWith('hotspot:')
        ? hsNode.id.slice('hotspot:'.length)
        : hsNode.id;
      const faceYaw = Math.atan2(hsNode.x - viewNode.x, hsNode.z - viewNode.z);
      const target: ResolvedHotspotViewTarget = {
        hotspotId,
        viewNodeIdx,
        faceYaw,
        compId: cid,
      };
      resolvedTargets.push(target);
      let list = hsMap.get(cid);
      if (!list) {
        list = [];
        hsMap.set(cid, list);
      }
      list.push(viewNodeIdx);
      let tList = hsTargetMap.get(cid);
      if (!tList) {
        tList = [];
        hsTargetMap.set(cid, tList);
      }
      tList.push(target);
    }
    nodeComponent = comp;
    componentDestinations = destMap;
    componentHotspots = hsMap;
    hotspotViewTargets = resolvedTargets;
    componentHotspotTargets = hsTargetMap;
  };
  rebuildComponentIndex(walkGraph);

  const countGatherersForHotspot = (hotspotId: string): number => {
    let total = 0;
    for (const a of agents) {
      if (a.kind === 'walker' && !a.fadingOut && a.gatheringHotspotId === hotspotId) {
        total += 1;
      }
    }
    return total;
  };

  const assignNearbyWalkersToHotspots = (newlyAddedIds: ReadonlySet<string>): void => {
    if (newlyAddedIds.size === 0 || hotspotViewTargets.length === 0) {
      return;
    }
    for (const target of hotspotViewTargets) {
      if (!newlyAddedIds.has(target.hotspotId)) {
        continue;
      }
      const viewNode = walkGraph.nodes[target.viewNodeIdx];
      if (!viewNode) continue;

      const existingCount = countGatherersForHotspot(target.hotspotId);
      const slots = Math.max(0, MAX_GATHERERS_PER_HOTSPOT - existingCount);
      if (slots === 0) continue;

      // Only pick nearby walkers in the EXACT same connected component (zero water crossing)
      const candidates: Array<{ agent: ResidentAgent; dist: number }> = [];
      for (const a of agents) {
        if (
          a.kind !== 'walker' ||
          a.fadingOut ||
          a.fadeScale <= 0.1 ||
          a.gatheringHotspotId !== undefined
        ) {
          continue;
        }
        if (a.currentNode < 0 || a.currentNode >= walkGraph.nodes.length) {
          continue;
        }
        if ((nodeComponent[a.currentNode] ?? -1) !== target.compId) {
          continue;
        }
        const dist = Math.hypot(viewNode.x - a.logicX, viewNode.z - a.logicZ);
        if (dist <= 66.0) {
          candidates.push({ agent: a, dist });
        }
      }

      candidates.sort((a, b) => a.dist - b.dist);
      let assigned = 0;
      for (const { agent } of candidates) {
        if (assigned >= slots) break;
        if (agent.currentNode === target.viewNodeIdx) {
          agent.gatheringHotspotId = target.hotspotId;
          agent.gatheringFaceYaw = target.faceYaw;
          agent.logicYaw = target.faceYaw;
          agent.path = [target.viewNodeIdx];
          agent.pathCursor = 0;
          agent.isMoving = false;
          agent.dwellRemaining = 5.5;
          assigned += 1;
          continue;
        }
        const path = findWalkPath(walkGraph, agent.currentNode, target.viewNodeIdx);
        if (path.length >= 2) {
          agent.gatheringHotspotId = target.hotspotId;
          agent.gatheringFaceYaw = target.faceYaw;
          agent.path = path;
          agent.pathCursor = 0;
          agent.dwellRemaining = 0;
          agent.isMoving = true;
          assigned += 1;
        }
      }
    }
  };

  const pickDestinationForAgent = (agent: ResidentAgent, salt: number): number => {
    const cid = nodeComponent[agent.currentNode] ?? -1;
    const compTargets = cid >= 0 ? componentHotspotTargets.get(cid) : undefined;
    // Prefer external scenery hotspots in same connected component (capped per hotspot to avoid town pileup)
    if (compTargets && compTargets.length > 0 && seededUnit(agent.seed, salt + 17) < 0.45) {
      const target = compTargets[hashUint(agent.seed + salt * 31) % compTargets.length]!;
      if (
        target.viewNodeIdx !== agent.currentNode &&
        countGatherersForHotspot(target.hotspotId) < MAX_GATHERERS_PER_HOTSPOT
      ) {
        agent.gatheringHotspotId = target.hotspotId;
        agent.gatheringFaceYaw = target.faceYaw;
        return target.viewNodeIdx;
      }
    }
    agent.gatheringHotspotId = undefined;
    agent.gatheringFaceYaw = undefined;
    const dests = (cid >= 0 ? componentDestinations.get(cid) : undefined) ?? walkGraph.destinations;
    if (dests.length === 0) {
      return agent.currentNode;
    }
    // Try up to 6 candidates to pick a reachable destination at a pleasant strolling distance (>= 8m)
    const curNode = walkGraph.nodes[agent.currentNode];
    let fallback = dests[hashUint(agent.seed + salt * 73) % dests.length]!;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const cand = dests[hashUint(agent.seed + (salt + attempt) * 131) % dests.length]!;
      if (cand === agent.currentNode) {
        continue;
      }
      fallback = cand;
      if (curNode) {
        const cn = walkGraph.nodes[cand]!;
        const dist = Math.hypot(cn.x - curNode.x, cn.z - curNode.z);
        if (dist >= 8.0 && dist <= 58.0) {
          return cand;
        }
      }
    }
    return fallback;
  };

  const syncBatchDescriptors = (): void => {
    const descriptors: ResidentDescriptor[] = [];
    const cap = Math.min(MAX_RESIDENT_COUNT, agents.length);
    for (let i = 0; i < cap; i += 1) {
      const a = agents[i]!;
      descriptors.push({
        id: a.id,
        role: a.role,
        seed: a.seed,
        boatSlot: a.boatSlot,
        pose: {
          x: a.renderX,
          y: a.renderY,
          z: a.renderZ,
          yaw: a.renderYaw,
          scale: a.fadeScale,
          visible: a.fadeScale > 0.02,
        },
      });
    }
    batch.setResidents(descriptors);
  };

  /**
   * Computes whether an agent should be active under current focusGrowth & night rules.
   * Normal mode (focusActive=false) keeps full lively town; focus mode scales smoothly
   * from a tranquil handful (3 residents at 0..0.10) up to full town life.
   */
  const computeTargetFade = (agent: ResidentAgent): number => {
    if (agent.fadingOut) {
      return 0;
    }
    if (agent.kind === 'boatman') {
      if (!boatGroup) {
        return 0;
      }
      const boatObj =
        agent.boatSlot !== undefined ? boatGroup.children[agent.boatSlot] : null;
      return boatObj && boatObj.visible ? 1 : 0;
    }

    // Focus growth gating
    if (focusActive) {
      const p = Math.max(0, Math.min(1, focusProgress));
      // Tranquil start: only 3 quiet residents visible
      const allowedCount =
        p <= 0.12
          ? 3
          : Math.round(3 + ((p - 0.12) / 0.88) * Math.max(1, agents.length - 3));
      if (agent.priority >= allowedCount) {
        return 0;
      }
    }

    // Nighttime population reduction: fewer pedestrians on streets, washerwomen/fishermen retire
    if (timeOfDay === 'night') {
      if (
        agent.kind === 'stationary' &&
        (agent.activityKind === 'washerwoman' || agent.activityKind === 'fisherman')
      ) {
        return 0;
      }
      if (agent.kind === 'walker' && agent.priority % 2 === 1 && agent.priority >= 6) {
        return 0;
      }
    }

    return 1;
  };

  /**
   * Populates or incrementally reconciles resident agents after world/walkGraph changes.
   * Affected stationary & walking residents smoothly reroute or fade out (never clip/sink).
   */
  const reconcileAgentsWithGraph = (isInitial: boolean): void => {
    const newGraph = walkGraph;
    const spotById = new Map<string, WalkActivitySpot>();
    for (const spot of newGraph.activitySpots) {
      spotById.set(spot.id, spot);
    }

    if (!isInitial) {
      // 1. Validate existing agents against the new walkGraph
      const kept: ResidentAgent[] = [];
      for (const a of agents) {
        if (a.fadingOut && a.fadeScale <= 0.03) {
          continue;
        }
        if (a.kind === 'boatman') {
          const validSlot =
            a.boatSlot !== undefined &&
            a.boatSlot < currentResolved.waterRoutes.awningRoutes.length;
          if (!validSlot) {
            a.fadingOut = true;
          }
          kept.push(a);
          continue;
        }
        if (a.kind === 'stationary') {
          const spot = a.activitySpotId ? spotById.get(a.activitySpotId) : undefined;
          if (!spot) {
            // Anchor structure/stair/bank was demolished -> smoothly fade out
            a.fadingOut = true;
          } else {
            a.currentNode = spot.nodeIndex;
            a.logicX = spot.x;
            a.logicY = spot.y;
            a.logicZ = spot.z;
            a.logicYaw = spot.faceYaw;
          }
          kept.push(a);
          continue;
        }

        // Walker: check if current position is still near a valid node in the new graph
        const nearest = findNearestWalkNode(newGraph, a.logicX, a.logicZ, 3.6);
        const curCol = Math.floor((a.logicX - currentWorld.originX) / currentWorld.cellSize);
        const curRow = Math.floor((a.logicZ - currentWorld.originZ) / currentWorld.cellSize);
        const curCellKey = `${curCol},${curRow}`;
        const nearNode = nearest >= 0 ? newGraph.nodes[nearest]! : null;
        const stillOnValidGround =
          nearNode !== null &&
          (newGraph.walkableCellKeys.has(curCellKey) || nearNode.isBridge === true);

        if (!stillOnValidGround) {
          // Ground became water or newly built solid structure -> fade out smoothly
          a.fadingOut = true;
          a.path = [];
          a.isMoving = false;
        } else {
          // Smoothly reroute from nearest valid node
          a.currentNode = nearest;
          a.logicY = nearNode.y;
          const nextDest = pickDestinationForAgent(a, logicTicks + 11);
          const newPath = findWalkPath(newGraph, nearest, nextDest);
          a.path = newPath.length >= 2 ? newPath : [nearest];
          a.pathCursor = 0;
          a.dwellRemaining = 0.2;
        }
        kept.push(a);
      }
      agents = kept;
    } else {
      agents = [];
    }

    // Track which stationary spots & boat slots already have active (non-fading) agents
    const activeSpotCounts = new Map<string, number>();
    const activeBoatSlots = new Set<number>();
    let activeWalkerCount = 0;
    for (const a of agents) {
      if (a.fadingOut) continue;
      if (a.kind === 'stationary' && a.activitySpotId) {
        activeSpotCounts.set(
          a.activitySpotId,
          (activeSpotCounts.get(a.activitySpotId) ?? 0) + 1,
        );
      } else if (a.kind === 'boatman' && a.boatSlot !== undefined) {
        activeBoatSlots.add(a.boatSlot);
      } else if (a.kind === 'walker') {
        activeWalkerCount += 1;
      }
    }

    const canAddMore = (): boolean => agents.length < MAX_RESIDENT_COUNT;

    // 2. Spawn stationary activity specialists for teahouse, operaStage, washerwoman, fisherman, dock
    const washerSpots = newGraph.activitySpots.filter((s) => s.kind === 'washerwoman').slice(0, 6);
    const fisherSpots = newGraph.activitySpots.filter((s) => s.kind === 'fisherman').slice(0, 6);
    const teahouseSpots = newGraph.activitySpots.filter((s) => s.kind === 'teahouse').slice(0, 6);
    const stageSpots = newGraph.activitySpots.filter((s) => s.kind === 'operaStage').slice(0, 4);
    const dockSpots = newGraph.activitySpots.filter((s) => s.kind === 'dock').slice(0, 4);

    const addStationary = (
      spot: WalkActivitySpot,
      role: ResidentRole,
      offsetSide: number,
      seedBase: number,
    ): void => {
      if (!canAddMore()) return;
      const sx = spot.x - Math.cos(spot.faceYaw) * offsetSide;
      const sz = spot.z + Math.sin(spot.faceYaw) * offsetSide;
      const id = `res-spot-${nextAgentSerial++}`;
      const seed = seedBase + hashUint(spot.col * 97 + spot.row * 193 + Math.round(offsetSide * 100));
      const initialFade = isInitial ? 1 : 0.05;
      agents.push({
        id,
        role,
        seed,
        kind: 'stationary',
        priority: agents.length,
        activitySpotId: spot.id,
        anchorKey: spot.anchorKey,
        activityKind: spot.kind,
        logicX: sx,
        logicY: spot.y,
        logicZ: sz,
        logicYaw: spot.faceYaw,
        avoidX: 0,
        avoidZ: 0,
        speed: 0,
        currentNode: spot.nodeIndex,
        path: [],
        pathCursor: 0,
        dwellRemaining: 0,
        isMoving: false,
        onBridge: false,
        onZigzagBridge: false,
        renderX: sx,
        renderY: spot.y,
        renderZ: sz,
        renderYaw: spot.faceYaw,
        walkPhase: seededUnit(seed, 3) * Math.PI * 2,
        fadeScale: initialFade,
        fadingOut: false,
        nightLanternBearer: spot.kind === 'teahouse' || spot.kind === 'dock',
        dayUmbrellaBearer: false,
      });
    };

    for (const spot of teahouseSpots) {
      const existing = activeSpotCounts.get(spot.id) ?? 0;
      if (existing < 1) addStationary(spot, 'teaGuest', -0.45, 4100);
      if (existing < 2 && canAddMore()) addStationary(spot, 'teaGuest', 0.45, 4150);
    }
    for (const spot of stageSpots) {
      if ((activeSpotCounts.get(spot.id) ?? 0) < 1) {
        addStationary(spot, 'operaActor', 0, 4200);
      }
    }
    for (const spot of washerSpots) {
      if ((activeSpotCounts.get(spot.id) ?? 0) < 1) {
        addStationary(spot, 'washerwoman', 0, 4300);
      }
    }
    for (const spot of fisherSpots) {
      if ((activeSpotCounts.get(spot.id) ?? 0) < 1) {
        addStationary(spot, 'fisherman', 0, 4400);
      }
    }
    for (const spot of dockSpots) {
      if ((activeSpotCounts.get(spot.id) ?? 0) < 1) {
        addStationary(spot, 'peddler', 0.2, 4500);
      }
    }

    // 3. Spawn boatmen synced to live awning boats
    const boatCount = Math.min(4, currentResolved.waterRoutes.awningRoutes.length);
    for (let slot = 0; slot < boatCount; slot += 1) {
      if (activeBoatSlots.has(slot) || !canAddMore()) {
        continue;
      }
      const route = currentResolved.waterRoutes.awningRoutes[slot];
      const p0 = route?.points[0];
      if (!p0) continue;
      const seed = 4900 + slot * 67;
      agents.push({
        id: `res-boat-${slot}-${nextAgentSerial++}`,
        role: 'boatman',
        seed,
        kind: 'boatman',
        priority: 4 + slot,
        boatSlot: slot,
        logicX: p0.x,
        logicY: STAGE_LAYOUT.waterY + 0.28,
        logicZ: p0.z,
        logicYaw: 0,
        avoidX: 0,
        avoidZ: 0,
        speed: 0,
        currentNode: -1,
        path: [],
        pathCursor: 0,
        dwellRemaining: 0,
        isMoving: false,
        onBridge: false,
        onZigzagBridge: false,
        renderX: p0.x,
        renderY: STAGE_LAYOUT.waterY + 0.28,
        renderZ: p0.z,
        renderYaw: 0,
        walkPhase: slot * 1.3,
        fadeScale: isInitial ? 1 : 0.05,
        fadingOut: false,
        nightLanternBearer: false,
        dayUmbrellaBearer: false,
      });
    }

    // 4. Spawn wandering street & bridge pedestrians
    const spawnPool = newGraph.nodes
      .map((n, idx) => ({ n, idx }))
      .filter(({ n }) => n.kind === 'stonePath' || n.kind === 'gravelPath' || n.isBridge);
    const targetWalkers =
      spawnPool.length < 4
        ? 0
        : Math.min(44, Math.max(8, Math.floor(newGraph.walkableCellKeys.size * 0.24)));

    const walkerRoles: readonly ResidentRole[] = [
      'umbrellaWalker',
      'peddler',
      'teaGuest',
      'umbrellaWalker',
      'washerwoman',
      'umbrellaWalker',
      'peddler',
      'teaGuest',
    ];

    let spawnIdx = 0;
    while (activeWalkerCount < targetWalkers && canAddMore() && spawnPool.length > 0) {
      // Spread initial walkers evenly across street & bridge nodes (first few near arch bridge!)
      const bridgePool = spawnPool.filter((p) => p.n.kind === 'archBridge' || p.n.kind === 'zigzagBridge');
      const pickItem =
        isInitial && spawnIdx < 4 && bridgePool.length > 0
          ? bridgePool[(spawnIdx * 3) % bridgePool.length]!
          : spawnPool[hashUint(spawnIdx * 197 + 71) % spawnPool.length]!;
      const node = pickItem.n;
      const role = walkerRoles[spawnIdx % walkerRoles.length]!;
      const seed = 5100 + nextAgentSerial * 83;
      const agent: ResidentAgent = {
        id: `res-walk-${nextAgentSerial++}`,
        role,
        seed,
        kind: 'walker',
        priority: spawnIdx,
        logicX: node.x,
        logicY: node.y,
        logicZ: node.z,
        logicYaw: seededUnit(seed, 5) * Math.PI * 2,
        avoidX: 0,
        avoidZ: 0,
        speed: 1.08 + seededUnit(seed, 7) * 0.36,
        currentNode: pickItem.idx,
        path: [],
        pathCursor: 0,
        dwellRemaining: seededUnit(seed, 9) * 1.2,
        isMoving: false,
        onBridge: node.isBridge === true,
        onZigzagBridge: node.kind === 'zigzagBridge',
        renderX: node.x,
        renderY: node.y,
        renderZ: node.z,
        renderYaw: seededUnit(seed, 5) * Math.PI * 2,
        walkPhase: seededUnit(seed, 11) * Math.PI * 2,
        fadeScale: isInitial ? 1 : 0.05,
        fadingOut: false,
        nightLanternBearer: spawnIdx % 2 === 0 || spawnIdx < 6,
        dayUmbrellaBearer: role === 'umbrellaWalker' && spawnIdx % 3 === 0,
      };
      const dest = pickDestinationForAgent(agent, spawnIdx + 3);
      const path = findWalkPath(newGraph, pickItem.idx, dest);
      if (path.length >= 2) {
        agent.path = path;
        agent.pathCursor = 0;
        agent.dwellRemaining = 0;
        agent.isMoving = true;
      }
      agents.push(agent);
      activeWalkerCount += 1;
      spawnIdx += 1;
    }

    // Re-assign clean sequential priority ranks (putting a few central walkers first for focus start)
    let prio = 0;
    for (const a of agents) {
      if (a.kind === 'walker' && !a.fadingOut) {
        a.priority = prio++;
      }
    }
    for (const a of agents) {
      if (a.kind !== 'walker' && !a.fadingOut) {
        a.priority = prio++;
      }
    }

    // Initialize fadeScale immediately on initial build so day/night/focus start frame is exact
    if (isInitial) {
      for (const a of agents) {
        a.fadeScale = computeTargetFade(a);
      }
    }

    syncBatchDescriptors();
  };

  /**
   * 10Hz logical simulation step: path following, destination selection, lightweight avoidance,
   * and demolition fade-out pruning.
   */
  const stepLogic = (stepDt: number): void => {
    logicTicks += 1;
    const nodes = walkGraph.nodes;
    let removedAny = false;

    // 1. Advance walkers & fade states
    for (let i = agents.length - 1; i >= 0; i -= 1) {
      const a = agents[i]!;
      const targetFade = computeTargetFade(a);
      const fadeRate = a.fadingOut ? 2.4 : 1.8;
      if (a.fadeScale < targetFade) {
        a.fadeScale = Math.min(targetFade, a.fadeScale + stepDt * fadeRate);
      } else if (a.fadeScale > targetFade) {
        a.fadeScale = Math.max(targetFade, a.fadeScale - stepDt * fadeRate);
      }

      if (a.fadingOut && a.fadeScale <= 0.01) {
        agents.splice(i, 1);
        removedAny = true;
        continue;
      }

      if (a.kind !== 'walker' || a.fadingOut || targetFade <= 0.01) {
        a.isMoving = false;
        continue;
      }

      if (a.dwellRemaining > 0) {
        a.dwellRemaining = Math.max(0, a.dwellRemaining - stepDt);
        a.isMoving = false;
        continue;
      }

      if (a.path.length < 2 || a.pathCursor >= a.path.length - 1) {
        const nextDest = pickDestinationForAgent(a, logicTicks + i * 7);
        const newPath = findWalkPath(walkGraph, a.currentNode, nextDest);
        if (newPath.length >= 2) {
          a.path = newPath;
          a.pathCursor = 0;
        } else {
          a.dwellRemaining = 1.6;
          a.isMoving = false;
          continue;
        }
      }

      const nextNodeIdx = a.path[a.pathCursor + 1];
      const nextNode = nextNodeIdx !== undefined ? nodes[nextNodeIdx] : undefined;
      if (!nextNode) {
        a.path = [];
        a.isMoving = false;
        continue;
      }

      const dx = nextNode.x - a.logicX;
      const dy = nextNode.y - a.logicY;
      const dz = nextNode.z - a.logicZ;
      const distXZ = Math.hypot(dx, dz);
      const stepDist = a.speed * stepDt;

      if (distXZ <= stepDist + 0.06) {
        a.logicX = nextNode.x;
        a.logicY = nextNode.y;
        a.logicZ = nextNode.z;
        a.currentNode = nextNodeIdx!;
        a.pathCursor += 1;
        a.onBridge = nextNode.isBridge === true;
        a.onZigzagBridge = nextNode.kind === 'zigzagBridge';

        if (a.pathCursor >= a.path.length - 1) {
          a.isMoving = false;
          if (a.gatheringHotspotId !== undefined) {
            a.dwellRemaining =
              4.8 + seededUnit(a.seed, logicTicks + a.pathCursor) * 3.2;
            if (a.gatheringFaceYaw !== undefined) {
              a.logicYaw = a.gatheringFaceYaw;
            }
          } else {
            a.dwellRemaining =
              nextNode.isBridge
                ? 0
                : 1.8 + seededUnit(a.seed, logicTicks + a.pathCursor) * 3.4;
            if (nextNode.faceYaw !== undefined) {
              a.logicYaw = nextNode.faceYaw;
            }
          }
        }
      } else {
        const frac = stepDist / distXZ;
        a.logicX += dx * frac;
        a.logicY += dy * frac;
        a.logicZ += dz * frac;
        a.logicYaw = Math.atan2(dx, dz);
        a.isMoving = true;
        const curNode = nodes[a.currentNode];
        a.onBridge = curNode?.isBridge === true || nextNode.isBridge === true;
        a.onZigzagBridge =
          curNode?.kind === 'zigzagBridge' || nextNode.kind === 'zigzagBridge';
      }
    }

    // 2. Lightweight neighbor avoidance among active onshore walkers (never push off narrow bridges!)
    const activeWalkers: ResidentAgent[] = [];
    for (const a of agents) {
      if (a.kind === 'walker' && !a.fadingOut && a.fadeScale > 0.1) {
        activeWalkers.push(a);
      } else {
        a.avoidX = 0;
        a.avoidZ = 0;
      }
    }

    const avoidRadius = 1.15;
    for (let i = 0; i < activeWalkers.length; i += 1) {
      const a = activeWalkers[i]!;
      let pushX = 0;
      let pushZ = 0;

      if (!a.onZigzagBridge) {
        for (let j = 0; j < activeWalkers.length; j += 1) {
          if (i === j) continue;
          const b = activeWalkers[j]!;
          const dx = a.logicX - b.logicX;
          const dz = a.logicZ - b.logicZ;
          const distSq = dx * dx + dz * dz;
          if (distSq > 0.0004 && distSq < avoidRadius * avoidRadius) {
            const dist = Math.sqrt(distSq);
            const strength = (avoidRadius - dist) / avoidRadius;
            pushX += (dx / dist) * strength * 0.48;
            pushZ += (dz / dist) * strength * 0.48;
          }
        }
      }

      const maxPush = a.onBridge ? 0.24 : 0.42;
      const pushLen = Math.hypot(pushX, pushZ);
      if (pushLen > maxPush) {
        pushX = (pushX / pushLen) * maxPush;
        pushZ = (pushZ / pushLen) * maxPush;
      }
      a.avoidX += (pushX - a.avoidX) * 0.45;
      a.avoidZ += (pushZ - a.avoidZ) * 0.45;
    }

    if (removedAny) {
      syncBatchDescriptors();
    }
  };

  /**
   * Computes weather & time-of-day aware props for an agent.
   * Ensures strictly 0 hand lanterns during day or tranquil focus (focusProgress < 0.15).
   */
  const computeAgentProps = (agent: ResidentAgent): ResidentPropFlags => {
    const isRain = weather === 'rain';
    const isNight = timeOfDay === 'night';
    const allowNightLantern =
      isNight && !(focusActive && focusProgress < 0.15) && agent.nightLanternBearer;

    if (agent.kind === 'boatman') {
      return { boatOar: true, umbrella: false, lantern: false };
    }
    if (agent.kind === 'stationary') {
      if (agent.activityKind === 'teahouse') {
        return {
          foldingFan: !isRain,
          teacup: true,
          umbrella: false,
          lantern: allowNightLantern,
        };
      }
      if (agent.activityKind === 'operaStage') {
        return { waterSleeves: true, umbrella: false, lantern: false };
      }
      if (agent.activityKind === 'washerwoman') {
        return { washTub: true, umbrella: false, lantern: false };
      }
      if (agent.activityKind === 'fisherman') {
        return { fishingRod: true, umbrella: false, lantern: false };
      }
      if (agent.activityKind === 'dock') {
        return {
          carryingPole: !isRain,
          umbrella: isRain,
          lantern: allowNightLantern,
        };
      }
    }

    // Wandering pedestrians
    const carryUmbrella =
      isRain || (agent.role === 'umbrellaWalker' && agent.dayUmbrellaBearer && !isNight);
    if (agent.role === 'umbrellaWalker') {
      return { umbrella: carryUmbrella, lantern: allowNightLantern };
    }
    if (agent.role === 'peddler') {
      return {
        carryingPole: !carryUmbrella,
        umbrella: carryUmbrella,
        lantern: allowNightLantern,
      };
    }
    if (agent.role === 'teaGuest') {
      return {
        foldingFan: !carryUmbrella,
        teacup: false,
        umbrella: carryUmbrella,
        lantern: allowNightLantern,
      };
    }
    if (agent.role === 'washerwoman') {
      return {
        washTub: false,
        umbrella: carryUmbrella,
        lantern: allowNightLantern,
      };
    }
    return { umbrella: carryUmbrella, lantern: allowNightLantern };
  };

  /**
   * Per-frame smooth interpolation, limb animation, boatman sync, and single InstancedMesh flush.
   */
  const update = (
    dt: number,
    elapsed: number,
    cameraQuaternion?: THREE.Quaternion,
  ): void => {
    if (disposed) {
      return;
    }
    const clampedDt = Math.min(0.1, Math.max(0, dt));
    simTime += clampedDt;
    logicAccumulator += clampedDt;

    // 10Hz throttled logic updates (at most 2 catch-up steps per frame)
    let steps = 0;
    while (logicAccumulator >= RESIDENT_LOGIC_INTERVAL && steps < 2) {
      logicAccumulator -= RESIDENT_LOGIC_INTERVAL;
      stepLogic(RESIDENT_LOGIC_INTERVAL);
      steps += 1;
    }
    if (logicAccumulator > RESIDENT_LOGIC_INTERVAL * 2) {
      logicAccumulator = 0;
    }

    const posAlpha = 1 - Math.exp(-12 * Math.max(0.001, clampedDt));
    const yawAlpha = 1 - Math.exp(-10 * Math.max(0.001, clampedDt));
    const count = Math.min(MAX_RESIDENT_COUNT, agents.length);

    for (let i = 0; i < count; i += 1) {
      const a = agents[i]!;

      // Boatmen sync directly to watercraft stern deck every frame (independent of onshore avoidance)
      if (a.kind === 'boatman' && a.boatSlot !== undefined && boatGroup) {
        const boatObj = boatGroup.children[a.boatSlot];
        if (boatObj && boatObj.visible && !a.fadingOut) {
          boatObj.updateMatrixWorld();
          boatDeckWorldPos.copy(boatDeckLocalOffset).applyMatrix4(boatObj.matrixWorld);
          boatDeckEuler.setFromQuaternion(boatObj.quaternion, 'YXZ');
          a.logicX = boatDeckWorldPos.x;
          a.logicY = boatDeckWorldPos.y;
          a.logicZ = boatDeckWorldPos.z;
          a.logicYaw = boatDeckEuler.y + Math.PI;
          a.renderX = a.logicX;
          a.renderY = a.logicY;
          a.renderZ = a.logicZ;
          a.renderYaw = a.logicYaw;
          a.fadeScale = 1;
        } else {
          a.fadeScale = 0;
        }
      } else {
        const tx = a.logicX + a.avoidX;
        const ty = a.logicY;
        const tz = a.logicZ + a.avoidZ;
        a.renderX += (tx - a.renderX) * posAlpha;
        a.renderY += (ty - a.renderY) * posAlpha;
        a.renderZ += (tz - a.renderZ) * posAlpha;
        a.renderYaw = lerpAngle(a.renderYaw, a.logicYaw, yawAlpha);
      }

      const visible = a.fadeScale > 0.02;
      if (!visible) {
        batch.updatePoseDeferred(i, {
          x: a.renderX,
          y: a.renderY,
          z: a.renderZ,
          yaw: a.renderYaw,
          scale: 0,
          visible: false,
          props: { lantern: false, umbrella: false },
        });
        continue;
      }

      const props = computeAgentProps(a);
      let bobY = 0;
      let torsoPitch = 0;
      let headYaw = 0;
      let leftLegSwing = 0;
      let rightLegSwing = 0;
      let leftArmSwing: number | undefined;
      let rightArmSwing: number | undefined;
      let leftArmOut: number | undefined;
      let rightArmOut: number | undefined;

      const phaseOffset = seededUnit(a.seed, 19) * Math.PI * 2;
      const t = elapsed + phaseOffset;

      if (a.kind === 'walker' && a.isMoving) {
        a.walkPhase += clampedDt * a.speed * 5.6;
        const s = Math.sin(a.walkPhase);
        bobY = Math.abs(s) * 0.045;
        leftLegSwing = s * 0.44;
        rightLegSwing = -s * 0.44;
        torsoPitch = 0.04;
        if (!props.lantern) {
          leftArmSwing = -s * 0.36;
        }
        if (!props.umbrella && !props.carryingPole) {
          rightArmSwing = s * 0.36;
        }
      } else if (a.kind === 'stationary') {
        if (a.activityKind === 'teahouse') {
          bobY = Math.sin(t * 1.4) * 0.012;
          headYaw = Math.sin(t * 0.85) * 0.22;
          rightArmSwing = -0.82 + Math.sin(t * 2.6) * 0.14;
          leftArmSwing = -0.76 + Math.sin(t * 0.9) * 0.1;
        } else if (a.activityKind === 'operaStage') {
          bobY = Math.abs(Math.sin(t * 2.2)) * 0.03;
          torsoPitch = Math.sin(t * 1.5) * 0.09;
          headYaw = Math.sin(t * 1.1) * 0.28;
          leftArmSwing = -0.78 + Math.sin(t * 2.3) * 0.35;
          rightArmSwing = -0.96 + Math.cos(t * 2.3) * 0.35;
          leftArmOut = -0.45 - Math.sin(t * 1.8) * 0.22;
          rightArmOut = 0.45 + Math.cos(t * 1.8) * 0.22;
        } else if (a.activityKind === 'washerwoman') {
          torsoPitch = 0.24 + Math.sin(t * 3.1) * 0.08;
          leftArmSwing = -0.78 + Math.sin(t * 3.1) * 0.2;
          rightArmSwing = -0.82 - Math.sin(t * 3.1) * 0.2;
        } else if (a.activityKind === 'fisherman') {
          torsoPitch = 0.09 + Math.sin(t * 0.9) * 0.025;
          rightArmSwing = -0.9 + Math.sin(t * 1.2) * 0.07;
          headYaw = Math.sin(t * 0.55) * 0.12;
        } else {
          headYaw = Math.sin(t * 0.7) * 0.18;
        }
      } else if (a.kind === 'boatman') {
        torsoPitch = 0.06 + Math.sin(t * 2.2) * 0.05;
        rightArmSwing = -0.82 + Math.sin(t * 2.4) * 0.18;
        leftArmSwing = -0.68 - Math.sin(t * 2.4) * 0.14;
      } else {
        // Dwelling walker
        headYaw = Math.sin(t * 0.9) * 0.24;
      }

      batch.updatePoseDeferred(i, {
        x: a.renderX,
        y: a.renderY,
        z: a.renderZ,
        yaw: a.renderYaw,
        bobY,
        torsoPitch,
        headYaw,
        leftLegSwing,
        rightLegSwing,
        leftArmSwing,
        rightArmSwing,
        leftArmOut,
        rightArmOut,
        scale: a.fadeScale,
        visible: true,
        props,
      });
    }

    batch.flush(cameraQuaternion);
  };

  /**
   * Ray-capsule picking against active visible residents (works identically in ortho & perspective).
   */
  const pickResident = (raycaster: THREE.Raycaster): PickedResident | null => {
    if (disposed) {
      return null;
    }
    const ray = raycaster.ray;
    let best: PickedResident | null = null;
    let bestDistSq = Infinity;
    const hitRadius = 0.62;
    const hitRadiusSq = hitRadius * hitRadius;

    for (const a of agents) {
      if (a.fadingOut || a.fadeScale < 0.25) {
        continue;
      }
      // Test center of torso (~0.82m above feet)
      pickPoint.set(a.renderX, a.renderY + 0.82, a.renderZ);
      ray.closestPointToPoint(pickPoint, pickClosest);
      const dy = pickClosest.y - pickPoint.y;
      if (Math.abs(dy) > 0.95) {
        continue;
      }
      const dx = pickClosest.x - pickPoint.x;
      const dz = pickClosest.z - pickPoint.z;
      const radialSq = dx * dx + dz * dz;
      if (radialSq <= hitRadiusSq) {
        const camDistSq = ray.origin.distanceToSquared(pickClosest);
        if (camDistSq < bestDistSq) {
          bestDistSq = camDistSq;
          best = {
            id: a.id,
            role: a.role,
            seed: a.seed,
            x: a.renderX,
            y: a.renderY,
            z: a.renderZ,
          };
        }
      }
    }

    return best;
  };

  const getResidentWorldPosition = (id: string): THREE.Vector3 | null => {
    const found = agents.find((a) => a.id === id && a.fadeScale > 0.05);
    if (!found) {
      return null;
    }
    return new THREE.Vector3(found.renderX, found.renderY + 1.65, found.renderZ);
  };

  reconcileAgentsWithGraph(true);
  // Run initial flush so initial render frame already shows accurate poses & props
  update(0, 0);

  return {
    rootGroup: batch.rootGroup,
    lanternHaloMesh: batch.lanternHaloMesh,
    setWorld: (world, resolved, nextHotspots) => {
      if (disposed) return;
      currentWorld = world;
      currentResolved = resolved ?? currentResolved;
      if (nextHotspots !== undefined) {
        externalHotspots = nextHotspots;
      }
      walkGraph = buildWalkGraph(world, resolved, externalHotspots);
      rebuildComponentIndex(walkGraph);
      reconcileAgentsWithGraph(false);
      update(0, simTime);
    },
    setExternalHotspots: (hotspots) => {
      if (disposed) return;
      const prevIds = new Set(externalHotspots.map((h) => h.id));
      const nextIds = new Set(hotspots.map((h) => h.id));
      const newlyAddedIds = new Set<string>();
      for (const hs of hotspots) {
        if (!prevIds.has(hs.id)) {
          newlyAddedIds.add(hs.id);
        }
      }
      externalHotspots = hotspots;
      walkGraph = buildWalkGraph(currentWorld, currentResolved, externalHotspots);
      rebuildComponentIndex(walkGraph);
      // Sanitize walkers whose hotspot expired or whose node/path went out of bounds
      for (const a of agents) {
        if (a.kind !== 'walker' || a.fadingOut) continue;
        if (a.gatheringHotspotId && !nextIds.has(a.gatheringHotspotId)) {
          a.gatheringHotspotId = undefined;
          a.gatheringFaceYaw = undefined;
          a.dwellRemaining = Math.min(a.dwellRemaining, 0.4);
        }
        const nodeOutOfBounds = a.currentNode >= walkGraph.nodes.length;
        const pathOutOfBounds = a.path.some((idx) => idx >= walkGraph.nodes.length);
        if (nodeOutOfBounds || pathOutOfBounds) {
          const nearest = findNearestWalkNode(walkGraph, a.logicX, a.logicZ, 6.0);
          if (nearest >= 0) {
            a.currentNode = nearest;
            a.path = [];
            a.pathCursor = 0;
            a.isMoving = false;
          }
        }
      }
      if (newlyAddedIds.size > 0) {
        assignNearbyWalkersToHotspots(newlyAddedIds);
      }
    },
    setEnvironment: (nextTime, nextWeather) => {
      if (disposed) return;
      const timeChanged = nextTime !== timeOfDay;
      timeOfDay = nextTime;
      weather = nextWeather;
      if (timeChanged) {
        batch.setTimeOfDay(nextTime);
      }
      // Immediately align fadeScale for night/day switch & refresh props (umbrellas/lanterns)
      for (const a of agents) {
        if (!a.fadingOut) {
          a.fadeScale = computeTargetFade(a);
        }
      }
      update(0, simTime);
    },
    setFocusState: (active, progress) => {
      if (disposed) return;
      focusActive = active;
      focusProgress = Math.max(0, Math.min(1, progress));
      for (const a of agents) {
        if (!a.fadingOut) {
          a.fadeScale = computeTargetFade(a);
        }
      }
      update(0, simTime);
    },
    setBoatGroup: (group) => {
      boatGroup = group;
    },
    update,
    pickResident,
    getResidentWorldPosition,
    getWalkGraph: () => walkGraph,
    getStats: () => {
      let activeVisibleCount = 0;
      let gatheringResidentCount = 0;
      for (const a of agents) {
        if (a.fadeScale > 0.02) {
          activeVisibleCount += 1;
          if (a.kind === 'walker' && !a.fadingOut && a.gatheringHotspotId !== undefined) {
            gatheringResidentCount += 1;
          }
        }
      }
      void componentHotspots;
      return {
        residentCount: agents.length,
        activeVisibleCount,
        logicTicks,
        walkNodeCount: walkGraph.nodes.length,
        walkEdgeCount: walkGraph.edges.length,
        lanternHaloCount: batch.getLanternHaloCount(),
        externalHotspotCount: externalHotspots.length,
        gatheringResidentCount,
        isDisposed: disposed,
        batchStats: batch.getStats(),
      };
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      externalHotspots = [];
      hotspotViewTargets = [];
      componentHotspotTargets.clear();
      agents = [];
      boatGroup = null;
      batch.dispose();
    },
  };
}

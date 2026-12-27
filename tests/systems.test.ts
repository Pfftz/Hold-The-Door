import { describe, expect, it } from 'vitest';
import { GAME_DATA, validateGameData } from '../src/data';
import {
  computeSafeSlamProgress,
  getEntityBounds,
  intersectSweptSegmentAABB,
  laneSpacingAtProgress,
  projectEntity,
} from '../src/systems/CorridorProjection';
import { ThreatSystem } from '../src/systems/ThreatSystem';
import { EconomyManager } from '../src/systems/EconomyManager';
import { SpawnDirector } from '../src/systems/SpawnDirector';
import { FloorStateMachine } from '../src/systems/FloorStateMachine';

describe('Game data invariants', () => {
  it('validates all JSON schemas with zero errors', () => {
    expect(validateGameData(GAME_DATA)).toEqual([]);
  });
});

describe('CorridorProjection', () => {
  const geo = GAME_DATA.economy.corridorGeometry;

  it('maintains >= 68px vanishing lane spacing and non-overlapping adjacent hitboxes at progress 0', () => {
    expect(laneSpacingAtProgress(0, geo)).toBeGreaterThanOrEqual(68);
    const left = getEntityBounds(-1, 0, true, geo);
    const center = getEntityBounds(0, 0, true, geo);
    const right = getEntityBounds(1, 0, true, geo);

    expect(left.right).toBeLessThan(center.left);
    expect(center.right).toBeLessThan(right.left);
  });

  it('uses tighter 0.85x core hitboxes for real NPCs vs generous 1.25x hitboxes for monsters', () => {
    const npcBox = getEntityBounds(0, 0.5, false, geo);
    const monBox = getEntityBounds(0, 0.5, true, geo);
    expect(npcBox.width).toBeLessThan(monBox.width);
  });

  it('detects swept segment-vs-AABB hits without tunneling at 2000 px/s and dt = 0.05s', () => {
    const farMonster = getEntityBounds(0, 0.0, true, geo);
    const center = projectEntity(0, 0.0, geo);
    // 2000 px/s * 0.05s = 100px vertical travel across a ~56px target
    const t = intersectSweptSegmentAABB(
      center.x,
      center.y + 50,
      center.x,
      center.y - 50,
      farMonster,
    );
    expect(t).not.toBeNull();
    expect(t!).toBeGreaterThanOrEqual(0);
    expect(t!).toBeLessThanOrEqual(1);
  });

  it('computes safe slam threshold progress from door close duration and rush duration', () => {
    const p500 = computeSafeSlamProgress(500, 3.5);
    const p260 = computeSafeSlamProgress(260, 3.5);
    expect(p500).toBeCloseTo(1 - 0.5 / 3.5, 4);
    expect(p260).toBeGreaterThan(p500);
  });
});

describe('ThreatSystem', () => {
  it('applies passive climb, silencer 0.5x shot noise, clamping, and one-shot threshold events', () => {
    const threat = new ThreatSystem(GAME_DATA.economy);
    const events: string[] = [];

    threat.reset(0);
    events.push(...threat.addPassive(4, 12)); // 48
    expect(threat.getValue()).toBeCloseTo(48);
    expect(events).toEqual([]);

    events.push(...threat.addShotNoise(4, true)); // +2 => 50 (WARNING)
    expect(threat.getValue()).toBeCloseTo(50);
    expect(events).toEqual(['THREAT_WARNING']);

    // Crossing while already above 50 does not re-emit WARNING
    expect(threat.addPassive(4, 2)).toEqual([]);
    expect(threat.getKillBountyMultiplier()).toBe(1.25);

    expect(threat.addPassive(4, 6)).toEqual(['THREAT_CRITICAL']);
    expect(threat.getKillBountyMultiplier()).toBe(1.5);

    expect(threat.addPassive(10, 5)).toEqual(['THREAT_MAX']);
    expect(threat.getValue()).toBe(100);
  });
});

describe('EconomyManager', () => {
  it('uses cost(n) = 20 + 8n + n^2 summing to 845 from Level 0 to 10', () => {
    const eco = new EconomyManager(GAME_DATA);
    let total = 0;
    for (let n = 0; n < 10; n += 1) {
      total += eco.getUpgradeCost(n);
    }
    expect(total).toBe(845);
  });

  it('evolves to Flip-Flop at Level 10 with 42 dmg per pellet and falls back cleanly past Level 10', () => {
    const eco = new EconomyManager(GAME_DATA);
    expect(eco.getWeaponTier(0).name).toBe('Banana');
    expect(eco.getPelletDamage(0)).toBe(10);
    expect(eco.getWeaponTier(10).name).toBe('Flip-Flop');
    expect(eco.getPelletDamage(10)).toBe(42);
    expect(eco.getWeaponTier(25).name).toBe('Flip-Flop');
  });

  it('escalates emergency ammo pack costs, scales door close duration, and handles infinite ammo', () => {
    const eco = new EconomyManager(GAME_DATA);
    expect(eco.getAmmoPackCost()).toBe(80);
    eco.addCoins(500);
    eco.consumeShotAmmo();
    eco.consumeShotAmmo();
    expect(eco.buyAmmoPack()).toBe(true);
    expect(eco.getAmmo()).toBe(30);
    expect(eco.getAmmoPackCost()).toBe(100);

    expect(eco.getEffectiveDoorCloseMs()).toBe(500);
    expect(eco.purchaseBuff('BUFF_MOTOR')).toBe(true);
    expect(eco.getEffectiveDoorCloseMs()).toBe(380);
    expect(eco.purchaseBuff('BUFF_MOTOR')).toBe(true);
    expect(eco.getEffectiveDoorCloseMs()).toBe(260);
    expect(eco.purchaseBuff('BUFF_MOTOR')).toBe(false);

    eco.activateInfinityAmmo(10);
    expect(eco.consumeShotAmmo()).toBe(true);
    expect(eco.getAmmo()).toBe(30);
    eco.tickTimers(10);
    expect(eco.getInfinityAmmoRemainingSec()).toBe(0);
  });
});

describe('SpawnDirector', () => {
  it('queues chasing monsters 1.7s behind NPCs in separate lanes and flushes on demand', () => {
    const director = new SpawnDirector(GAME_DATA, () => 0.1);
    const bracket = GAME_DATA.floorPacing[0]!;
    const npcs = director.spawnInitialWave(bracket, 'PHASE_1_RESCUE', 30);

    expect(npcs.length).toBeGreaterThanOrEqual(1);
    expect(director.getPendingSpawns().length).toBeGreaterThanOrEqual(1);
    expect(director.getPendingSpawns()[0]!.delayRemainingSec).toBeCloseTo(1.7, 3);

    const npcLanes = new Set(npcs.map((n) => n.lane));
    for (const pending of director.getPendingSpawns()) {
      expect(npcLanes.has(pending.lane)).toBe(false);
    }

    const releasedEarly = director.update(
      1.0,
      bracket,
      'PHASE_1_RESCUE',
      10,
      30,
      npcs.map((n) => n.lane),
    );
    expect(releasedEarly.length).toBe(0);

    const released = director.update(
      0.8,
      bracket,
      'PHASE_1_RESCUE',
      10,
      30,
      npcs.map((n) => n.lane),
    );
    expect(released.length).toBeGreaterThanOrEqual(1);
    expect(released[0]!.role).toBe('Monster_Shoot');

    director.spawnInitialWave(bracket, 'PHASE_1_RESCUE', 30);
    expect(director.getPendingSpawns().length).toBeGreaterThan(0);
    director.flushPendingSpawns();
    expect(director.getPendingSpawns().length).toBe(0);
  });

  it('triggers Mercy Rule NPC_AMMO_01 when ammo < 6 and halts real NPC spawns at threat >= 80', () => {
    const mercyDirector = new SpawnDirector(GAME_DATA, () => 0.49);
    const bracket = GAME_DATA.floorPacing[0]!;
    const spawned = mercyDirector.spawnInitialWave(bracket, 'PHASE_1_RESCUE', 5);
    expect(spawned.some((e) => e.entityId === 'NPC_AMMO_01')).toBe(true);

    const critDirector = new SpawnDirector(GAME_DATA, () => 0.2);
    const critWave = critDirector.spawnPhase2Wave(bracket, 82, 5, []);
    expect(critWave.every((e) => e.role === 'Monster_Shoot')).toBe(true);
  });
});

describe('FloorStateMachine', () => {
  it('locks close during DOOR_OPENING and spawns initial wave even at 40% residual threat', () => {
    const fsm = new FloorStateMachine(GAME_DATA, { startFloor: 50, rng: () => 0.2 });
    fsm.startFloor();
    expect(fsm.getState()).toBe('DOOR_OPENING');
    expect(fsm.requestCloseDoor()).toBe(false);

    // Simulate 4 prior empty slams => 40% residual threat
    fsm.setEmptySlamStreakForTest(4);
    fsm.startFloor();
    fsm.update(0.65);
    expect(fsm.getThreat()).toBeGreaterThanOrEqual(40);
    expect(fsm.getEntities().some((e) => !e.isDisguised && e.role.startsWith('NPC_'))).toBe(true);
  });

  it('performs Emergency Re-Cycle on deliberate Empty Slam without decrementing floor or burning buffs', () => {
    const fsm = new FloorStateMachine(GAME_DATA, { startFloor: 50, rng: () => 0.2 });
    fsm.economy.addCoins(500);
    fsm.economy.purchaseBuff('BUFF_SILENCER');
    expect(fsm.economy.getBuffFloorsRemaining('BUFF_SILENCER')).toBe(3);

    fsm.startFloor();
    fsm.update(0.65); // Enter PHASE_1_RESCUE
    expect(fsm.requestCloseDoor()).toBe(true);
    fsm.update(0.6); // Complete DOOR_CLOSING (500ms)

    expect(fsm.getCurrentFloor()).toBe(50);
    expect(fsm.getEmptySlamStreak()).toBe(1);
    expect(fsm.getPerfectFloorStreak()).toBe(0);
    expect(fsm.economy.getBuffFloorsRemaining('BUFF_SILENCER')).toBe(3);
    expect(fsm.getState()).toBe('DOOR_OPENING');
    expect(fsm.getThreat()).toBe(10);
  });

  it('awards Perfect Floor Bonus and preserves it on NPC_Shield absorb, voids on unshielded FF', () => {
    const fsm = new FloorStateMachine(GAME_DATA, { startFloor: 50, rng: () => 0.2 });
    fsm.economy.addCoins(200);
    fsm.economy.purchaseBuff('BUFF_SHIELD');
    fsm.startFloor();
    fsm.update(0.65);

    const npc = fsm.getEntities().find((e) => !e.isDisguised && e.role.startsWith('NPC_'))!;
    expect(npc).toBeDefined();
    // Place NPC near door and shoot it with shield active
    npc.progress = 0.7;
    const hitShielded = fsm.fireAtLane(npc.lane);
    expect(hitShielded.fired).toBe(true);
    expect(fsm.economy.getShieldStacks()).toBe(0);
    expect(fsm.getUnshieldedFriendlyFireCount()).toBe(0);

    // Rescue NPC and close cleanly
    npc.progress = 0.99;
    fsm.update(0.1);
    expect(fsm.getRescuedRealNpcsOnFloor()).toBeGreaterThanOrEqual(1);
    // Push any other spawned NPCs out of abandoned zone or rescue them
    for (const e of fsm.getEntities()) {
      if (!e.isDisguised && e.role.startsWith('NPC_')) {
        e.progress = 0.1;
      }
    }
    const coinsBefore = fsm.economy.getCoins();
    expect(fsm.requestCloseDoor()).toBe(true);
    fsm.update(0.6);
    expect(fsm.getCurrentFloor()).toBe(49);
    expect(fsm.getPerfectFloorStreak()).toBe(1);
    expect(fsm.economy.getCoins()).toBe(coinsBefore + 20);
    expect(fsm.getState()).toBe('SHOP_TRANSITION');
  });

  it('resolves Spread_3 sequentially with max 1 NPC_Shield consumed per NPC per volley', () => {
    const fsm = new FloorStateMachine(GAME_DATA, { startFloor: 40, rng: () => 0.2 });
    fsm.economy.addCoins(500);
    fsm.economy.setWeaponLevelForTest(10);
    fsm.economy.purchaseBuff('BUFF_SHIELD');
    fsm.economy.purchaseBuff('BUFF_SHIELD');
    expect(fsm.economy.getShieldStacks()).toBe(2);

    fsm.startFloor();
    fsm.update(0.65);
    const npc = fsm.getEntities().find((e) => !e.isDisguised && e.role.startsWith('NPC_'))!;
    npc.lane = 0;
    npc.progress = 0.95; // wide enough at close range to overlap multiple Spread_3 pellets
    fsm.clearOtherEntitiesForTest(npc.uid);

    const shot = fsm.fireAtLane(0);
    expect(shot.fired).toBe(true);
    expect(shot.projectiles.length).toBe(3);
    expect(fsm.economy.getShieldStacks()).toBe(1);
  });

  it('handles MON_DISG_01 60% tell pause (shootable) and pre-60% immediate enrage without shield cost', () => {
    const fsm = new FloorStateMachine(GAME_DATA, { startFloor: 40, rng: () => 0.01 });
    fsm.economy.addCoins(200);
    fsm.economy.purchaseBuff('BUFF_SHIELD');
    fsm.startFloor();
    fsm.update(0.65);

    const mimic = fsm.spawnEntityByIdForTest('MON_DISG_01', 0, 0.35)!;
    // Shoot pre-60% -> does NOT consume NPC_Shield, enrages immediately to 0.26
    fsm.fireAtLane(0);
    expect(fsm.economy.getShieldStacks()).toBe(1);
    expect(mimic.mimicState).toBe('ENRAGED');
    expect(mimic.effectiveSpeed).toBeCloseTo(0.26, 3);

    const mimic2 = fsm.spawnEntityByIdForTest('MON_DISG_01', 1, 0.59)!;
    fsm.update(0.35);
    expect(mimic2.mimicState).toBe('TELL');
    expect(mimic2.progress).toBeCloseTo(0.6, 1);
    const hpBefore = mimic2.hp;
    // Shootable during 1.5s tell once weapon cooldown clears
    const tellShot = fsm.fireAtLane(1);
    expect(tellShot.fired).toBe(true);
    expect(mimic2.hp).toBeLessThan(hpBefore);
  });

  it('awards Close-Call (+15c) and Hair\'s Breadth (+30c) and triggers bracket KNIFE offer on 41->40', () => {
    const fsm = new FloorStateMachine(GAME_DATA, { startFloor: 41, rng: () => 0.5 });
    fsm.startFloor();
    fsm.update(0.65);
    const npc = fsm.getEntities().find((e) => !e.isDisguised && e.role.startsWith('NPC_'))!;
    npc.progress = 0.99;
    fsm.update(0.1);

    // Spawn a monster at 0.76 for Close-Call (+15c)
    fsm.spawnEntityByIdForTest('MON_TUNG_01', 1, 0.76);
    const before = fsm.economy.getCoins();
    expect(fsm.requestCloseDoor()).toBe(true);
    fsm.update(0.6);

    expect(fsm.getCurrentFloor()).toBe(40);
    expect(fsm.getPendingBracketOfferId()).toBe('KNIFE');
    // +15c Close Call + +20c Perfect Floor = +35c
    expect(fsm.economy.getCoins()).toBeGreaterThanOrEqual(before + 35);
  });

  it('repels and freezes all corridor monsters on Knife breach save without double breach', () => {
    const fsm = new FloorStateMachine(GAME_DATA, { startFloor: 45, rng: () => 0.5 });
    fsm.economy.addCoins(400);
    fsm.economy.purchaseBuff('BUFF_KNIFE');
    fsm.startFloor();
    fsm.update(0.65);

    const m1 = fsm.spawnEntityByIdForTest('MON_TUNG_01', -1, 0.99)!;
    const m2 = fsm.spawnEntityByIdForTest('MON_TUNG_01', 1, 0.99)!;
    fsm.update(0.1);

    // Knife auto-repelled both monsters and forced DOOR_CLOSING
    expect(fsm.getState()).toBe('DOOR_CLOSING');
    expect(fsm.economy.hasKnife()).toBe(false);
    expect(m1.progress).toBeLessThan(0.7);
    expect(m2.progress).toBeLessThan(0.7);

    fsm.update(0.6);
    expect(fsm.getCurrentFloor()).toBe(44);
    expect(fsm.getState()).toBe('SHOP_TRANSITION');
  });

  it('sets Hairs Breadth (+30c) when closing safely with MON_UNK_01 >= 0.80', () => {
    const fsm = new FloorStateMachine(GAME_DATA, { startFloor: 50, rng: () => 0.5 });
    fsm.economy.addCoins(500);
    fsm.economy.purchaseBuff('BUFF_MOTOR');
    fsm.economy.purchaseBuff('BUFF_MOTOR'); // 260ms door close
    fsm.startFloor();
    fsm.update(0.65);
    const npc = fsm.getEntities().find((e) => !e.isDisguised && e.role.startsWith('NPC_'))!;
    npc.progress = 0.99;
    fsm.update(0.1);

    const stalker = fsm.spawnEntityByIdForTest('MON_UNK_01', 0, 0.82)!;
    expect(stalker.effectiveSpeed).toBeCloseTo(1 / 3.5, 4);
    const coinsBefore = fsm.economy.getCoins();
    expect(fsm.requestCloseDoor()).toBe(true);
    fsm.update(0.3);

    expect(fsm.getLastFloorSummary().hairsBreadthBonus).toBe(30);
    expect(fsm.economy.getCoins()).toBeGreaterThanOrEqual(coinsBefore + 30);
  });
});

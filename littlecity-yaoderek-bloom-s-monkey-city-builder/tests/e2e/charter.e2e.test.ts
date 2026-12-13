import type { Page } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { startApp, type App } from '../helpers/browser';

let app: App;
beforeAll(async () => {
  app = await startApp();
});
afterAll(async () => {
  await app?.close();
});

const openPages: Page[] = [];
afterEach(async () => {
  for (const page of openPages.splice(0)) {
    await page.context().close().catch(() => {});
  }
});

interface CharterWindow {
  __lc?: {
    ui: { sync(): void; debug?(): { readonly recentring: boolean } } | null;
    view?: {
      getCamera(): { yaw: number; pitch: number; zoom: number; target: [number, number, number] };
      setCamera(p: { yaw: number; pitch: number; zoom: number; target: [number, number, number] }): void;
    };
    keeper?: { readonly current: string | null };
    autosave?: { flush(): void };
    terrain(): { readonly height: ArrayLike<number> };
    world(): {
      readonly seed: number;
      readonly blocks: ReadonlyMap<number, { readonly kind?: string }>;
      readonly floors: ReadonlyMap<number, string>;
    };
    edit?(e: unknown): boolean;
    charter?: {
      blueprint: {
        readonly dirty: boolean;
        stage(edit: unknown): { readonly ok: boolean };
      };
    };
    raids?: {
      current: unknown;
      summon(s: { at: null }): string | null;
    };
  };
  __lcCharter?: {
    getState(): {
      readonly mode: string;
      readonly provisions: number;
      readonly materials: number;
      readonly florins: number;
      readonly prosperity: number;
      readonly speed: number;
      readonly chapter: number;
      readonly day: number;
      readonly upgrades: {
        readonly district: number;
        readonly workshop: number;
        readonly artillery: number;
      };
      readonly raidClearedWaves?: number;
      readonly blessings?: readonly string[];
      readonly pendingBlessings?: ReadonlyArray<readonly string[]>;
      readonly triggeredBlessingTiers?: readonly number[];
    };
    loadLedger(next: Record<string, unknown>): void;
    getBlessingsStatus?(): {
      readonly owned: readonly string[];
      readonly pendingOffer: readonly string[] | null;
      readonly pendingCount: number;
      readonly triggeredTiers: readonly number[];
    };
    chooseBlessing?(id: string): boolean;
    getDefenseStatus(): {
      readonly level: string;
      readonly hasWatchtower: boolean;
      readonly raidActive: boolean;
      readonly raidRepelled: boolean;
      readonly wave?: number;
      readonly nextWave?: number;
      readonly clearedWaves?: number;
      readonly countdownSec?: number;
      readonly earlyBonusActive?: boolean;
      readonly canRingBell?: boolean;
      readonly predictedLanding?: readonly [number, number, number] | null;
      readonly killsTotal?: number;
      readonly sunkTotal?: number;
    };
    getStewardStatus(): {
      readonly unlocked: boolean;
      readonly config: {
        readonly autoFeed: boolean;
        readonly autoRepair: boolean;
        readonly autoRepel: boolean;
      };
      readonly advice: string;
    };
    getTierStatus(): {
      readonly tier: number;
      readonly population: number;
      readonly foodMultiplier: number;
      readonly moraleCap: number;
      readonly taxMultiplier: number;
      readonly blockResidentialGrowth: boolean;
      readonly needsMet: boolean;
    };
    getMonuments(): {
      readonly castle: { readonly active: boolean; readonly blocks: number; readonly height: number; readonly multiplier: number };
      readonly cathedral: { readonly active: boolean; readonly blocks: number; readonly height: number; readonly multiplier: number };
      readonly market: { readonly active: boolean; readonly blocks: number; readonly height: number; readonly multiplier: number };
    };
    getUpgradesStatus(): {
      readonly paidToday: boolean;
      readonly totalDailyUpkeep: number;
    };
    getZones(): {
      readonly residential: readonly number[];
      readonly agro: readonly number[];
    };
    getZoneGrowthStatus?(): {
      readonly active: boolean;
      readonly hasZones: boolean;
      readonly countdownSec: number;
      readonly blockReason: string | null;
      readonly lastGrowthDay: number;
      readonly lastGrowthHouses: number;
      readonly lastGrowthAgro: number;
    };
    getSummary(): {
      readonly shutInCount: number;
      readonly hasWell?: boolean;
    };
    getSeaChart?(): {
      readonly seed: number;
      readonly maxGeneratedRing: number;
      readonly exploredIds: readonly string[];
      readonly nodes: ReadonlyArray<{
        readonly id: string;
        readonly ring: number;
        readonly kind: string;
        readonly explored: boolean;
      }>;
    };
    getEmpireState?(): {
      readonly activeIslandId: string;
      readonly nodeStates: Readonly<Record<string, string>>;
      readonly islands: Readonly<Record<string, { readonly seed: number; readonly townCode: string }>>;
    };
    getEmpirePower?(): {
      readonly fleetPower: number;
      readonly diplomacy: number;
      readonly raidSuppression: number;
      readonly allyEscortReduction: number;
      readonly clearedPirateLairs: number;
      readonly vassalCityStates: number;
      readonly alliedCityStates: number;
      readonly colonizedIslands: number;
      readonly dailyTribute: { readonly florins: number; readonly materials: number };
      readonly dailyAllianceTrade: { readonly florins: number; readonly provisions: number };
    };
    getEmpireSummary?(): {
      readonly activeIslandId: string;
      readonly islandCount: number;
      readonly islands: ReadonlyArray<{
        readonly nodeId: string;
        readonly dailyNet: { readonly foodNet: number; readonly timberNet: number; readonly florinsNet: number };
      }>;
      readonly empireTotalNet: { readonly foodNet: number; readonly timberNet: number; readonly florinsNet: number };
    };
  };
}

async function openCharterPage(url: string): Promise<{ page: Page; errors: string[] }> {
  const opened = await app.open(url, { width: 1280, height: 800 });
  openPages.push(opened.page);
  await opened.page.waitForFunction(
    () => {
      const w = window as unknown as CharterWindow;
      return w.__lc !== undefined && w.__lc.ui !== null && w.__lcCharter !== undefined;
    },
  );
  return opened;
}

describe('Little Harbor Charter E2E', () => {
  test('draft build, commit deduction, speed toggle, and localStorage reload persistence', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    // Charter top bar & scroll visible; 4-Act scroll expanded by default; Sandbox time button hidden
    await page.waitForSelector('[data-ui="charter-top"]', { state: 'visible' });
    await page.waitForSelector('[data-ui="charter-scroll"]', { state: 'visible' });
    await page.waitForSelector('[data-charter-scroll-body="true"]', { state: 'visible' });
    expect(await page.locator('[data-ui="time"]').isVisible()).toBe(false);

    // Tray items show Charter material/florin cost badges
    expect(await page.textContent('[data-item="house"] [data-cost-badge]')).toBe('3');
    expect(await page.textContent('[data-item="marble"] [data-cost-badge]')).toBe('8+5');

    const initialMaterials = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      return w.__lcCharter!.getState().materials;
    });

    // Stage a valid house block onto empty land via BlueprintSession (materials stay untouched until commit)
    const staged = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      const lc = w.__lc!;
      const terrain = lc.terrain();
      const blocks = lc.world().blocks;
      for (let z = 12; z < 36; z++) {
        for (let x = 12; x < 36; x++) {
          const h = terrain.height[x + z * 48] ?? 0;
          if (h < 1 || h >= 10) continue;
          const cell = x | (z << 6) | (h << 12);
          if (blocks.has(cell)) continue;
          const verdict = lc.charter!.blueprint.stage({
            type: 'placeBlock',
            cell,
            kind: 'house',
            color: 0,
            from: null,
          });
          if (verdict.ok) {
            lc.ui!.sync();
            return true;
          }
        }
      }
      return false;
    });
    expect(staged).toBe(true);
    await page.waitForSelector('[data-ui="charter-draft"]', { state: 'visible' });

    const beforeCommitMaterials = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      return w.__lcCharter!.getState().materials;
    });
    expect(beforeCommitMaterials).toBe(initialMaterials);

    // Commit draft: materials deducted & draft bar hides
    await page.click('[data-charter-commit="true"]');
    await page.waitForSelector('[data-ui="charter-draft"]', { state: 'hidden' });

    const afterCommitMaterials = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      return w.__lcCharter!.getState().materials;
    });
    expect(afterCommitMaterials).toBeLessThan(initialMaterials);

    // Toggle speed to 2x
    await page.click('[data-charter-speed="2"]');
    expect(await page.getAttribute('[data-charter-speed="2"]', 'aria-pressed')).toBe('true');

    // Reload page and confirm persisted materials & speed survive via dual-track localStorage
    await page.reload();
    await page.waitForFunction(() => {
      const w = window as unknown as CharterWindow;
      return w.__lc !== undefined && w.__lc.ui !== null && w.__lcCharter !== undefined;
    });

    const restored = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      return w.__lcCharter!.getState();
    });
    expect(restored.mode).toBe('charter');
    expect(restored.materials).toBe(afterCommitMaterials);
    expect(restored.speed).toBe(2);
    expect(errors).toEqual([]);
  });

  test('?mode=charter&chapter=4 jumps to Act 4 and menu mode-switch cleanly enters Sandbox', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&chapter=4&season=spring');

    const initial = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      return w.__lcCharter!.getState();
    });
    expect(initial.chapter).toBe(4);
    expect(await page.textContent('[data-charter-scroll-toggle="true"]')).toContain('4/4');

    // Stage an uncommitted draft so we verify mode switching clears uncommitted draft state
    const staged = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      const lc = w.__lc!;
      const terrain = lc.terrain();
      const blocks = lc.world().blocks;
      for (let z = 12; z < 36; z++) {
        for (let x = 12; x < 36; x++) {
          const h = terrain.height[x + z * 48] ?? 0;
          if (h < 1 || h >= 10) continue;
          const cell = x | (z << 6) | (h << 12);
          if (blocks.has(cell)) continue;
          if (lc.charter!.blueprint.stage({ type: 'placeBlock', cell, kind: 'house', color: 0, from: null }).ok) {
            lc.ui!.sync();
            return true;
          }
        }
      }
      return false;
    });
    expect(staged).toBe(true);

    // Switch to Sandbox Mode via Menu
    await page.click('[data-ui="menu-button"]');
    await page.click('[data-menu="charter-mode"]');

    await page.waitForSelector('[data-ui="charter-top"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="charter-scroll"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="time"]', { state: 'visible' });

    const afterSwitch = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      return {
        mode: w.__lcCharter!.getState().mode,
        dirty: w.__lc!.charter!.blueprint.dirty,
      };
    });
    expect(afterSwitch.mode).toBe('sandbox');
    expect(afterSwitch.dirty).toBe(false);
    expect(await page.locator('[data-item="house"] [data-cost-badge]').count()).toBe(0);
    expect(errors).toEqual([]);
  });

  test('?mode=charter ignores prior Sandbox save and starts a blank Spring island while keeping Sandbox town in My towns', async () => {
    const { page, errors } = await openCharterPage('/?season=spring');

    // Build a house in Sandbox mode & wait for autosave to file it
    const placedSandboxHouse = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      const lc = w.__lc!;
      const terrain = lc.terrain();
      const blocks = lc.world().blocks;
      for (let z = 12; z < 36; z++) {
        for (let x = 12; x < 36; x++) {
          const h = terrain.height[x + z * 48] ?? 0;
          if (h < 1 || h >= 10) continue;
          const cell = x | (z << 6) | (h << 12);
          if (blocks.has(cell)) continue;
          if (lc.edit?.({ type: 'placeBlock', cell, kind: 'house', color: 0, from: null })) {
            lc.autosave?.flush();
            return true;
          }
        }
      }
      return false;
    });
    expect(placedSandboxHouse).toBe(true);
    await page.waitForFunction(() => (window as unknown as CharterWindow).__lc?.keeper?.current !== null);
    const sandboxKeeperId = await page.evaluate(
      () => (window as unknown as CharterWindow).__lc!.keeper!.current!,
    );

    // Open ?mode=charter in the same browser context: must launch a blank island, NOT the Sandbox town
    await page.goto(`${app.url}/?mode=charter&season=spring`);
    await page.waitForFunction(() => {
      const w = window as unknown as CharterWindow;
      return w.__lc !== undefined && w.__lc.ui !== null && w.__lcCharter !== undefined;
    });

    const charterCheck = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      const nonTreeBlocks = Array.from(w.__lc!.world().blocks.values()).filter(
        (b) => b.kind !== 'tree',
      ).length;
      return {
        mode: w.__lcCharter!.getState().mode,
        chapter: w.__lcCharter!.getState().chapter,
        day: w.__lcCharter!.getState().day,
        nonTreeBlocks,
        keeperCurrent: w.__lc!.keeper!.current,
      };
    });
    expect(charterCheck.mode).toBe('charter');
    expect(charterCheck.chapter).toBe(1);
    expect(charterCheck.day).toBe(1);
    expect(charterCheck.nonTreeBlocks).toBe(0);
    expect(charterCheck.keeperCurrent).toBeNull();

    // Confirm the original Sandbox town stays safely preserved in My towns
    await page.click('[data-ui="menu-button"]');
    await page.click('[data-menu="towns"]');
    await page.waitForSelector(`[data-ui="towns"]:not([hidden]) [data-town="${sandboxKeeperId}"]`);
    expect(errors).toEqual([]);
  });

  test('resource encyclopedia cards and clicking goals select piece, glide camera, and place non-blocking pin', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    // Click Timber pill -> encyclopedia card opens -> Chop Trees switches to Erase + shows banner
    await page.click('[data-charter-res="materials"]');
    await page.waitForSelector('[data-ui="charter-resource-card"]', { state: 'visible' });
    await page.click('[data-charter-chop="true"]');
    await page.waitForSelector('[data-ui="charter-resource-card"]', { state: 'hidden' });
    expect(await page.getAttribute('[data-item="erase"]', 'aria-pressed')).toBe('true');
    await page.waitForSelector('[data-ui="charter-guide-banner"]', { state: 'visible' });

    // Esc dismisses active guidance pin & banner first
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-ui="charter-guide-banner"]', { state: 'hidden' });

    // Click Act 1 well goal -> selects Fountain (Nature tab), shows non-blocking pin + banner
    await page.click('[data-charter-goal="well"]');
    await page.waitForSelector('[data-item="fountain"][aria-pressed="true"]');
    await page.waitForSelector('[data-ui="charter-guide-banner"]', { state: 'visible' });
    await page.waitForSelector('[data-ui="charter-pin"]', { state: 'visible' });
    const pinPointer = await page.evaluate(
      () => getComputedStyle(document.querySelector('[data-ui="charter-pin"]')!).pointerEvents,
    );
    expect(pinPointer).toBe('none');

    // Esc clears pin & banner
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-ui="charter-pin"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="charter-guide-banner"]', { state: 'hidden' });
    expect(errors).toEqual([]);
  });

  test('top metrics dashboard fits 1280px cleanly, watchtower upgrades defense, and raid alert repels raiders', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    await page.waitForSelector('[data-charter-res="population"]', { state: 'visible' });
    await page.waitForSelector('[data-charter-rate="provisions"]', { state: 'visible' });
    await page.waitForSelector('[data-charter-rate="materials"]', { state: 'visible' });
    await page.waitForSelector('[data-charter-rate="florins"]', { state: 'visible' });
    await page.waitForSelector('[data-charter-res="defense"]', { state: 'visible' });
    expect(await page.getAttribute('[data-charter-res="defense"]', 'data-charter-defense-level')).toBe('none');

    // Verify single-row top Charter bar, independent top-left currency dock (charter-left-dock / charter-currency),
    // bottom zone bar, tray, corner buttons, and right scroll have zero overlap at 1280×800
    const checkZeroOverlap = async (extraVisibleSelector?: string) =>
      page.evaluate((extraSel) => {
        const rectsOverlap = (a: DOMRect, b: DOMRect) =>
          a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
        const rect = (sel: string) => {
          const el = document.querySelector(sel);
          if (!el || el.hasAttribute('hidden')) return null;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 ? r : null;
        };
        const top = rect('[data-ui="charter-top"]');
        const leftCorner = rect('.lc-corner-left');
        const guideCorner = rect('.lc-corner-guide');
        const rightCorner = rect('.lc-corner-right');
        const bell = rect('[data-charter-ring-bell="true"]');
        const leftDock = rect('[data-ui="charter-left-dock"]');
        const currency = rect('[data-ui="charter-currency"]');
        const affairsBar = rect('[data-ui="charter-affairs-bar"]');
        const scroll = rect('[data-ui="charter-scroll"]');
        const zonesEl = document.querySelector('[data-ui="charter-zones"]');
        const zones = rect('[data-ui="charter-zones"]');
        const tray = rect('.lc-tray');
        const menu = document.querySelector('[data-ui="menu"]');
        if (
          !top ||
          !leftCorner ||
          !guideCorner ||
          !rightCorner ||
          !bell ||
          !leftDock ||
          !currency ||
          !affairsBar ||
          !scroll ||
          !zonesEl ||
          !zones ||
          !tray ||
          !menu
        ) {
          return 'missing_required_element';
        }
        const menuZ = Number(getComputedStyle(menu).zIndex) || 0;
        const zonesZ = Number(getComputedStyle(zonesEl).zIndex) || 0;
        if (top.height > 46) return 'top_too_tall';
        if (top.left < leftCorner.right || top.left < guideCorner.right || top.right > rightCorner.left) {
          return 'top_hits_corners';
        }
        if (bell.right > top.right + 1) return 'bell_clipped';
        if (zonesZ >= menuZ) return 'zones_above_menu';
        if (zones.bottom > tray.top + 1) return 'zones_hits_tray';
        if (leftDock.top < leftCorner.bottom - 1 || leftDock.top < guideCorner.bottom - 1) {
          return 'left_dock_hits_top_corners';
        }
        const dockNeighbors = [top, leftCorner, guideCorner, scroll, zones, tray];
        if (dockNeighbors.some((n) => rectsOverlap(leftDock, n))) return 'left_dock_overlap';
        if (rectsOverlap(currency, affairsBar)) return 'currency_hits_affairs_bar';
        if (extraSel) {
          const extra = rect(extraSel);
          if (!extra) return `missing_${extraSel}`;
          if (extra.left < leftDock.right - 1) return `${extraSel}_hits_left_dock_x`;
          for (const n of [leftDock, top, leftCorner, guideCorner, scroll, zones, tray]) {
            if (rectsOverlap(extra, n)) return `${extraSel}_overlap`;
          }
        }
        return null;
      }, extraVisibleSelector ?? null);

    expect(await checkZeroOverlap()).toBeNull();

    // Click Population, Florins & Defense pills to verify live guide cards and zero overlap at 1280×800
    await page.click('[data-charter-res="population"]');
    await page.waitForSelector('[data-ui="charter-resource-card"]', { state: 'visible' });
    expect(await checkZeroOverlap('[data-ui="charter-resource-card"]')).toBeNull();
    await page.click('[data-charter-res="defense"]');
    await page.waitForSelector('[data-ui="charter-resource-card"]', { state: 'visible' });
    expect(await checkZeroOverlap('[data-ui="charter-resource-card"]')).toBeNull();
    await page.click('[data-charter-res-close="true"]');
    await page.waitForSelector('[data-ui="charter-resource-card"]', { state: 'hidden' });

    // Open Lord's Affairs 4-in-1 drawer and verify zero overlap at 1280×800
    await page.click('[data-charter-affairs="true"]');
    await page.waitForSelector('[data-ui="charter-affairs-drawer"]', { state: 'visible' });
    expect(await checkZeroOverlap('[data-ui="charter-affairs-drawer"]')).toBeNull();
    await page.click('[data-charter-affairs-close="true"]');
    await page.waitForSelector('[data-ui="charter-affairs-drawer"]', { state: 'hidden' });

    // Build 3 houses + 1 tower at coastal elevation (h <= 3) via BlueprintSession so town qualifies for watchtower & real raid summon
    const built = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      const lc = w.__lc!;
      const terrain = lc.terrain();
      const blocks = lc.world().blocks;
      let count = 0;
      for (const maxH of [3, 9]) {
        for (let z = 8; z < 40 && count < 4; z += 2) {
          for (let x = 8; x < 40 && count < 4; x += 2) {
            const h = terrain.height[x + z * 48] ?? 0;
            if (h < 1 || h > maxH) continue;
            const cell = x | (z << 6) | (h << 12);
            if (blocks.has(cell)) continue;
            const kind = count === 0 ? 'tower' : 'house';
            if (lc.charter!.blueprint.stage({ type: 'placeBlock', cell, kind, color: 0, from: null }).ok) {
              count++;
            }
          }
        }
      }
      lc.ui!.sync();
      return count === 4;
    });
    expect(built).toBe(true);
    await page.click('[data-charter-commit="true"]');
    await page.waitForSelector('[data-ui="charter-draft"]', { state: 'hidden' });

    await page.waitForFunction(() => {
      const w = window as unknown as CharterWindow;
      return w.__lcCharter?.getDefenseStatus().level === 'watch';
    });
    expect(await page.getAttribute('[data-charter-res="defense"]', 'data-charter-defense-level')).toBe('watch');

    // Wait for dressing & summon a raid, then repel it via the alert banner
    await page.waitForFunction(() => {
      const w = window as unknown as CharterWindow;
      const res = w.__lc?.raids?.summon({ at: null });
      return res === null || Boolean(w.__lc?.raids?.current);
    });
    await page.waitForSelector('[data-ui="charter-raid-alert"]', { state: 'visible' });

    const florinsBefore = await page.evaluate(
      () => (window as unknown as CharterWindow).__lcCharter!.getState().florins,
    );
    await page.click('[data-charter-repel="true"]');
    await page.waitForFunction((prev) => {
      const w = window as unknown as CharterWindow;
      return w.__lcCharter!.getState().florins === prev - 15;
    }, florinsBefore);
    expect(await page.isDisabled('[data-charter-repel="true"]')).toBe(true);
    expect(errors).toEqual([]);
  });

  test('clicking goal stages composite preview draft immediately without premature deduction and commits on Enter', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    const initialMaterials = await page.evaluate(
      () => (window as unknown as CharterWindow).__lcCharter!.getState().materials,
    );

    // Click Act 1 well goal -> guide banner + area overlay + confirm button appear while bottom draft bar stays suppressed
    await page.click('[data-charter-goal="well"]');
    await page.waitForSelector('[data-ui="charter-guide-banner"]', { state: 'visible' });
    await page.waitForSelector('[data-ui="charter-guide-overlay"]', { state: 'visible' });
    await page.waitForSelector('[data-charter-confirm-build="true"]', { state: 'visible' });
    await page.waitForSelector('[data-ui="charter-draft"]', { state: 'hidden' });

    const stagedState = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      return {
        dirty: w.__lc?.charter?.blueprint.dirty ?? false,
        materials: w.__lcCharter!.getState().materials,
      };
    });
    expect(stagedState.dirty).toBe(true);
    expect(stagedState.materials).toBe(initialMaterials);

    // Press Enter to confirm auto-build and deduct timber without leaving stale guide/draft bars
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-ui="charter-guide-banner"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="charter-draft"]', { state: 'hidden' });
    await page.waitForFunction(
      (prevMat) => {
        const c = (window as unknown as CharterWindow).__lcCharter!;
        return c.getState().materials < prevMat && Boolean(c.getSummary().hasWell);
      },
      initialMaterials,
    );
    expect(errors).toEqual([]);
  });

  test('clicking right-side population goal auto-zones residential district, previews 3D cluster, and confirms one-click auto-build', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    const initial = await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      return {
        materials: c.getState().materials,
        resZones: c.getZones().residential.length,
      };
    });
    expect(initial.resZones).toBe(0);

    // Click right-side Population goal -> auto-plans residential zone + multi-house street preview without premature deduction
    await page.click('[data-charter-goal="pop"]');
    await page.waitForSelector('[data-ui="charter-guide-banner"]', { state: 'visible' });
    await page.waitForSelector('[data-ui="charter-guide-overlay"]', { state: 'visible' });
    await page.waitForSelector('[data-guide-cell="true"]', { state: 'visible' });
    await page.waitForSelector('[data-charter-confirm-build="true"]', { state: 'visible' });
    await page.waitForSelector('[data-ui="charter-draft"]', { state: 'hidden' });

    const beforeConfirm = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      return {
        dirty: w.__lc?.charter?.blueprint.dirty ?? false,
        materials: w.__lcCharter!.getState().materials,
        guideCells: document.querySelectorAll('[data-guide-cell="true"]').length,
      };
    });
    expect(beforeConfirm.dirty).toBe(true);
    expect(beforeConfirm.materials).toBe(initial.materials);
    expect(beforeConfirm.guideCells).toBeGreaterThanOrEqual(4);

    // Click [Confirm Auto-Build] button -> deducts timber, steps out houses + paths, and paints residential zones
    await page.click('[data-charter-confirm-build="true"]');
    await page.waitForSelector('[data-ui="charter-guide-banner"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="charter-guide-overlay"]', { state: 'hidden' });

    await page.waitForFunction(
      (prevMat) => {
        const w = window as unknown as CharterWindow;
        const c = w.__lcCharter!;
        const blocks = w.__lc!.world().blocks;
        let houses = 0;
        for (const b of blocks.values()) if (b.kind === 'house') houses++;
        return c.getState().materials < prevMat && houses >= 2 && c.getZones().residential.length >= 9;
      },
      initial.materials,
    );
    await page.waitForSelector('[data-ui="charter-zones-overlay"]', { state: 'visible' });

    const built = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      let houses = 0;
      for (const b of w.__lc!.world().blocks.values()) if (b.kind === 'house') houses++;
      let paths = 0;
      for (const f of w.__lc!.world().floors.values()) if (f === 'path') paths++;
      return {
        houses,
        paths,
        resZones: w.__lcCharter!.getZones().residential,
        shutInCount: w.__lcCharter!.getSummary().shutInCount,
        resEdges: document.querySelectorAll('[data-zone-edge="residential"]').length,
      };
    });
    expect(built.houses).toBeGreaterThanOrEqual(2);
    expect(built.paths).toBeGreaterThanOrEqual(1);
    expect(built.resZones.length).toBeGreaterThanOrEqual(9);
    expect(built.shutInCount).toBe(0);
    expect(built.resEdges).toBeGreaterThan(0);

    // Reload and confirm auto-built houses & painted residential zones persist cleanly
    await page.reload();
    await page.waitForFunction(() => {
      const w = window as unknown as CharterWindow;
      return w.__lc !== undefined && w.__lc.ui !== null && w.__lcCharter !== undefined;
    });
    await page.waitForSelector('[data-ui="charter-zones-overlay"]', { state: 'visible' });
    const reloaded = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      let houses = 0;
      for (const b of w.__lc!.world().blocks.values()) if (b.kind === 'house') houses++;
      return {
        houses,
        resZones: w.__lcCharter!.getZones().residential,
      };
    });
    expect(reloaded.houses).toBe(built.houses);
    expect(reloaded.resZones).toEqual(built.resZones);
    expect(errors).toEqual([]);

    // Regression: verify previously problematic coastal/forested seed=481937133 also auto-builds with zero shut-in houses
    const { page: pageSeeded, errors: seededErrors } = await openCharterPage('/?mode=charter&season=spring&seed=481937133');
    await pageSeeded.click('[data-charter-goal="pop"]');
    await pageSeeded.waitForSelector('[data-charter-confirm-build="true"]', { state: 'visible' });
    await pageSeeded.click('[data-charter-confirm-build="true"]');
    await pageSeeded.waitForFunction(() => {
      const w = window as unknown as CharterWindow;
      const c = w.__lcCharter!;
      let houses = 0;
      for (const b of w.__lc!.world().blocks.values()) if (b.kind === 'house') houses++;
      return houses >= 2 && c.getZones().residential.length >= 9;
    });
    const seededShutIn = await pageSeeded.evaluate(
      () => (window as unknown as CharterWindow).__lcCharter!.getSummary().shutInCount,
    );
    expect(seededShutIn).toBe(0);
    expect(seededErrors).toEqual([]);
  });

  test('Trade & Decrees panel executes 10->16 timber ship and daily Festival decree with Esc close', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    const initial = await page.evaluate(
      () => (window as unknown as CharterWindow).__lcCharter!.getState(),
    );

    await page.click('[data-charter-affairs="true"]');
    await page.waitForSelector('[data-ui="charter-affairs-drawer"]', { state: 'visible' });
    await page.waitForSelector('[data-ui="charter-decrees-card"]', { state: 'visible' });

    // Timber Ship: 10 florins -> +16 timber (20 -> 10 florins, 45 -> 61 timber)
    await page.click('[data-charter-decree="timber"]');
    await page.waitForFunction((prevMat) => {
      const st = (window as unknown as CharterWindow).__lcCharter!.getState();
      return st.materials === prevMat + 16;
    }, initial.materials);

    const afterTimber = await page.evaluate(
      () => (window as unknown as CharterWindow).__lcCharter!.getState(),
    );
    expect(afterTimber.florins).toBe(initial.florins - 10);

    // Top up treasury enough to also test daily Market Festival decree (12 florins)
    await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      c.loadLedger({ ...c.getState(), florins: 20 });
    });

    // Market Festival: 12 florins -> +15 morale, disabled for rest of the day
    await page.click('[data-charter-decree="festival"]');
    await page.waitForFunction((prevPros) => {
      const st = (window as unknown as CharterWindow).__lcCharter!.getState();
      return st.prosperity === prevPros + 15;
    }, initial.prosperity);
    expect(await page.isDisabled('[data-charter-decree="festival"]')).toBe(true);

    // Esc closes Lord's Affairs drawer first
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-ui="charter-affairs-drawer"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="charter-decrees-card"]', { state: 'hidden' });
    expect(errors).toEqual([]);
  });

  test('tray piece-card shows hover/selected info with pointer-events none, draft shows projected delta without overlap, and hides in sandbox', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    // Piece card is visible with pointer-events: none in Charter mode
    await page.waitForSelector('[data-ui="charter-piece-card"]', { state: 'visible' });
    const piecePointer = await page.evaluate(
      () => getComputedStyle(document.querySelector('[data-ui="charter-piece-card"]')!).pointerEvents,
    );
    expect(piecePointer).toBe('none');

    // Hovering Garden item updates piece-card to 'garden'
    await page.click('[data-drawer="nature"]');
    await page.hover('[data-item="garden"]');
    await page.waitForFunction(
      () => document.querySelector('[data-ui="charter-piece-card"]')?.getAttribute('data-piece-card-item') === 'garden',
    );

    // Staging 2 garden tiles shows projectedDelta badge on draft bar and keeps piece-card non-overlapping above draft bar
    const staged = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      const lc = w.__lc!;
      const terrain = lc.terrain();
      let placed = 0;
      for (let z = 12; z < 36 && placed < 2; z++) {
        for (let x = 12; x < 36 && placed < 2; x++) {
          const h = terrain.height[x + z * 48] ?? 0;
          if (h < 1 || h >= 10) continue;
          const cell = x | (z << 6) | (h << 12);
          if (lc.charter!.blueprint.stage({ type: 'placeFloor', cell, floor: 'garden' }).ok) {
            placed++;
          }
        }
      }
      lc.ui!.sync();
      return placed === 2;
    });
    expect(staged).toBe(true);
    await page.waitForSelector('[data-ui="charter-draft"]', { state: 'visible' });
    await page.waitForFunction(
      () => (document.querySelector('[data-charter-projected="true"]')?.children.length ?? 0) > 0,
    );

    const overlapCards = await page.evaluate(() => {
      const piece = document.querySelector('[data-ui="charter-piece-card"]')?.getBoundingClientRect();
      const draft = document.querySelector('[data-ui="charter-draft"]')?.getBoundingClientRect();
      const zones = document.querySelector('[data-ui="charter-zones"]')?.getBoundingClientRect();
      if (!piece || !draft || !zones) return true;
      return piece.bottom > draft.top || draft.bottom > zones.top;
    });
    expect(overlapCards).toBe(false);

    // Switch to Sandbox -> piece-card hides cleanly
    await page.click('[data-ui="menu-button"]');
    await page.click('[data-menu="charter-mode"]');
    await page.waitForSelector('[data-ui="charter-piece-card"]', { state: 'hidden' });
    expect(errors).toEqual([]);
  });

  test('Town Steward unlocks at Act 2, persists toggles cleanly, links morning report to guide, and hides in sandbox', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    // Advance to Act 2 via Charter bridge so Steward unlocks while keeping URL free of ?chapter override for reload check
    await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      c.loadLedger({ ...c.getState(), chapter: 2 });
    });

    // Open Lord's Affairs drawer & switch between Decrees and Steward tabs cleanly
    await page.click('[data-charter-affairs="true"]');
    await page.waitForSelector('[data-ui="charter-affairs-drawer"]', { state: 'visible' });
    await page.waitForSelector('[data-ui="charter-decrees-card"]', { state: 'visible' });
    await page.click('[data-charter-affairs-tab="steward"]');
    await page.waitForSelector('[data-ui="charter-steward-card"]', { state: 'visible' });
    await page.waitForSelector('[data-ui="charter-decrees-card"]', { state: 'hidden' });

    // Toggle Auto-Feed and Auto-Repel -> verify aria-pressed & Charter state + reload persistence
    await page.click('[data-charter-steward-toggle="autoFeed"]');
    await page.click('[data-charter-steward-toggle="autoRepel"]');
    await page.waitForFunction(() => {
      const st = (window as unknown as CharterWindow).__lcCharter?.getStewardStatus();
      return Boolean(st?.unlocked && st.config.autoFeed && st.config.autoRepel && !st.config.autoRepair);
    });
    expect(await page.getAttribute('[data-charter-steward-toggle="autoFeed"]', 'aria-pressed')).toBe('true');

    await page.reload();
    await page.waitForFunction(() => {
      const st = (window as unknown as CharterWindow).__lcCharter?.getStewardStatus();
      return Boolean(st?.config.autoFeed && st.config.autoRepel);
    });

    // Reopen Steward tab, click Morning Report Locate & Build -> triggers CharterGuide
    await page.click('[data-charter-affairs="true"]');
    await page.click('[data-charter-affairs-tab="steward"]');
    await page.waitForSelector('[data-ui="charter-steward-card"]', { state: 'visible' });
    await page.click('[data-charter-steward-guide="true"]');
    await page.waitForSelector('[data-ui="charter-affairs-drawer"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="charter-guide-banner"]', { state: 'visible' });

    // Reopen drawer & press Escape -> closes Lord's Affairs drawer cleanly
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-ui="charter-guide-banner"]', { state: 'hidden' });
    await page.click('[data-charter-affairs="true"]');
    await page.waitForSelector('[data-ui="charter-affairs-drawer"]', { state: 'visible' });
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-ui="charter-affairs-drawer"]', { state: 'hidden' });

    // Switch to Sandbox -> Steward controls completely hidden
    await page.click('[data-ui="menu-button"]');
    await page.click('[data-menu="charter-mode"]');
    await page.waitForSelector('[data-ui="charter-top"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="charter-affairs-bar"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="charter-affairs-drawer"]', { state: 'hidden' });
    expect(errors).toEqual([]);
  });

  test('zone brush drag-paints non-draft zones with non-blocking SVG boundary overlay, Esc exit, reload persistence, and sandbox isolation', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    await page.waitForSelector('[data-ui="charter-zones"]', { state: 'visible' });
    await page.click('[data-charter-zone-brush="residential"]');
    expect(
      await page.getAttribute('[data-charter-zone-brush="residential"]', 'aria-pressed'),
    ).toBe('true');

    // Find two pairs of adjacent land tiles projected onto screen coordinates via worldToScreen
    const targets = await page.evaluate(() => {
      const w = window as unknown as CharterWindow & {
        __lc?: CharterWindow['__lc'] & {
          view: { worldToScreen(p: readonly [number, number, number]): [number, number] };
        };
      };
      const lc = w.__lc!;
      const terrain = lc.terrain();
      const hits: Array<[number, number]> = [];
      for (let z = 12; z < 36 && hits.length < 4; z += 2) {
        for (let x = 12; x < 36 && hits.length < 4; x += 2) {
          const h = terrain.height[x + z * 48] ?? 0;
          const hNext = terrain.height[x + 1 + z * 48] ?? 0;
          if (h < 1 || h >= 10 || hNext < 1 || hNext >= 10) continue;
          const p0 = lc.view.worldToScreen([x + 0.5, h * 0.8, z + 0.5]);
          const p1 = lc.view.worldToScreen([x + 1.5, hNext * 0.8, z + 0.5]);
          if (
            p0[0] > 180 &&
            p0[0] < 960 &&
            p0[1] > 120 &&
            p0[1] < 640 &&
            p1[0] > 180 &&
            p1[0] < 960 &&
            p1[1] > 120 &&
            p1[1] < 640
          ) {
            hits.push(p0, p1);
          }
        }
      }
      return hits;
    });
    expect(targets.length).toBeGreaterThanOrEqual(4);

    // Drag across land tiles to paint residential zone without modifying draftWorld
    await page.mouse.move(targets[0]![0], targets[0]![1]);
    await page.mouse.down();
    await page.mouse.move(targets[1]![0], targets[1]![1], { steps: 6 });
    await page.mouse.up();

    await page.waitForFunction(() => {
      const w = window as unknown as CharterWindow;
      return (w.__lcCharter?.getZones().residential.length ?? 0) > 0;
    });

    // Drag-paint an agro patch on the second pair of land tiles
    await page.click('[data-charter-zone-brush="agro"]');
    await page.mouse.move(targets[2]![0], targets[2]![1]);
    await page.mouse.down();
    await page.mouse.move(targets[3]![0], targets[3]![1], { steps: 6 });
    await page.mouse.up();

    await page.waitForFunction(() => {
      const w = window as unknown as CharterWindow;
      return (w.__lcCharter?.getZones().agro.length ?? 0) > 0;
    });

    const painted = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      const overlay = document.querySelector('[data-ui="charter-zones-overlay"]');
      return {
        dirty: w.__lc!.charter!.blueprint.dirty,
        zones: w.__lcCharter!.getZones(),
        pointerEvents: overlay ? getComputedStyle(overlay).pointerEvents : null,
        resEdges: document.querySelectorAll('[data-zone-edge="residential"]').length,
        agroEdges: document.querySelectorAll('[data-zone-edge="agro"]').length,
      };
    });
    expect(painted.dirty).toBe(false);
    expect(painted.pointerEvents).toBe('none');
    expect(painted.resEdges).toBeGreaterThan(0);
    expect(painted.agroEdges).toBeGreaterThan(0);

    // Esc exits active zone brush first
    await page.keyboard.press('Escape');
    expect(await page.getAttribute('[data-charter-zone-brush="agro"]', 'aria-pressed')).toBe('false');

    // Reload page and confirm zones & SVG overlay persist
    await page.reload();
    await page.waitForFunction(() => {
      const w = window as unknown as CharterWindow;
      return w.__lc !== undefined && w.__lc.ui !== null && w.__lcCharter !== undefined;
    });
    await page.waitForSelector('[data-ui="charter-zones-overlay"]', { state: 'visible' });
    const reloaded = await page.evaluate(() => (window as unknown as CharterWindow).__lcCharter!.getZones());
    expect(reloaded).toEqual(painted.zones);

    // Switch to Sandbox mode -> zone brush bar & overlay completely hidden
    await page.click('[data-ui="menu-button"]');
    await page.click('[data-menu="charter-mode"]');
    await page.waitForSelector('[data-ui="charter-zones"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="charter-zones-overlay"]', { state: 'hidden' });
    expect(errors).toEqual([]);
  });

  test('dawn organic zone growth builds shutIn=0 house + path and agro plots while avoiding draftWorld and skipping tidal gifts', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    const setup = await page.evaluate(() => {
      const w = window as unknown as CharterWindow & {
        __lc?: CharterWindow['__lc'] & {
          signals?: { hold(m: string): void; advance(dt: number): number };
        };
        __lcCharter?: CharterWindow['__lcCharter'] & {
          paintZones(cols: readonly number[], brush: string): boolean;
        };
      };
      const lc = w.__lc!;
      const terrain = lc.terrain();
      const blocks = lc.world().blocks;
      const floors = lc.world().floors;
      const findFlatPatch = (wTiles: number, hTiles: number, excludeCols: Set<number>): number[] => {
        for (let z = 10; z < 38 - hTiles; z++) {
          for (let x = 10; x < 38 - wTiles; x++) {
            const baseH = terrain.height[x + z * 48] ?? 0;
            if (baseH < 1 || baseH >= 9) continue;
            const cols: number[] = [];
            let ok = true;
            for (let dz = 0; dz < hTiles && ok; dz++) {
              for (let dx = 0; dx < wTiles; dx++) {
                const col = x + dx + (z + dz) * 48;
                if (excludeCols.has(col)) {
                  ok = false;
                  break;
                }
                const nh = terrain.height[col] ?? 0;
                const cell = (x + dx) | ((z + dz) << 6) | (nh << 12);
                if (nh !== baseH || blocks.has(cell) || floors.has(cell)) {
                  ok = false;
                  break;
                }
                cols.push(col);
              }
            }
            if (ok) return cols;
          }
        }
        return [];
      };
      const resCols = findFlatPatch(3, 2, new Set());
      const agroCols = findFlatPatch(3, 2, new Set(resCols));
      if (resCols.length < 6 || agroCols.length < 6) {
        return {
          ok: false,
          resCols,
          agroCols,
          draftResCell: -1,
          draftAgroCell: -1,
          treesBefore: 0,
          forestTimberExpected: 0,
          materialsBefore: 0,
          florinsBefore: 0,
        };
      }
      const rx = resCols[0]! % 48;
      const rz = Math.floor(resCols[0]! / 48);
      const draftResCell = rx | (rz << 6) | ((terrain.height[resCols[0]!] ?? 1) << 12);
      const ax = agroCols[0]! % 48;
      const az = Math.floor(agroCols[0]! / 48);
      const draftAgroCell = ax | (az << 6) | ((terrain.height[agroCols[0]!] ?? 1) << 12);
      w.__lcCharter!.paintZones(resCols, 'residential');
      w.__lcCharter!.paintZones(agroCols, 'agro');

      // Stage uncommitted draft blocks in one column of each zone to verify organic growth avoids draftWorld
      const s1 = lc.charter!.blueprint.stage({
        type: 'placeBlock',
        cell: draftResCell,
        kind: 'house',
        color: 0,
        from: null,
      });
      const s2 = lc.charter!.blueprint.stage({
        type: 'placeFloor',
        cell: draftAgroCell,
        floor: 'garden',
      });
      lc.ui!.sync();
      let treesBefore = 0;
      for (const b of blocks.values()) {
        if (b.kind === 'tree') treesBefore++;
      }
      const forestTimberExpected = Math.min(4, Math.floor(treesBefore / 3));
      const stateBefore = w.__lcCharter!.getState();
      return {
        ok: s1.ok && s2.ok,
        resCols,
        agroCols,
        draftResCell,
        draftAgroCell,
        treesBefore,
        forestTimberExpected,
        materialsBefore: stateBefore.materials,
        florinsBefore: stateBefore.florins,
      };
    });
    expect(setup.ok).toBe(true);

    // Advance clock to Day 2 dawn
    await page.evaluate(() => {
      const w = window as unknown as {
        __lc?: { signals?: { hold(m: string): void; advance(dt: number): number } };
      };
      w.__lc!.signals!.hold('day');
      w.__lc!.signals!.advance(0.05);
    });
    await page.waitForTimeout(80);
    await page.evaluate(() => {
      const w = window as unknown as {
        __lc?: { signals?: { hold(m: string): void; advance(dt: number): number } };
      };
      w.__lc!.signals!.hold('dawn');
      w.__lc!.signals!.advance(0.05);
    });

    await page.waitForFunction(() => {
      const st = (window as unknown as CharterWindow).__lcCharter?.getState();
      return (st?.day ?? 1) >= 2;
    });

    const after = await page.evaluate(
      ({ draftResCell, draftAgroCell }) => {
        const w = window as unknown as CharterWindow;
        const world = w.__lc!.world();
        let houses = 0;
        let trees = 0;
        let paths = 0;
        let gardens = 0;
        for (const b of world.blocks.values()) {
          if (b.kind === 'house') houses++;
          if (b.kind === 'tree') trees++;
        }
        for (const f of world.floors.values()) {
          if (f === 'path') paths++;
          if (f === 'garden') gardens++;
        }
        return {
          state: w.__lcCharter!.getState(),
          shutInCount: w.__lcCharter!.getSummary().shutInCount,
          houses,
          paths,
          trees,
          gardens,
          committedDraftRes: world.blocks.has(draftResCell),
          committedDraftAgro: world.floors.has(draftAgroCell),
          noticeText: document.querySelector('[data-ui="charter-scroll"] .lc-charter-notice')?.textContent ?? '',
        };
      },
      { draftResCell: setup.draftResCell, draftAgroCell: setup.draftAgroCell },
    );

    // No free tidal driftwood (+8) on Day 2 dawn (only forest timber from starting trees);
    // organic house + path + agro plots grew safely
    expect(after.state.materials).toBe(setup.materialsBefore + setup.forestTimberExpected);
    expect(after.state.florins).toBe(setup.florinsBefore);
    expect(after.houses).toBeGreaterThanOrEqual(1);
    expect(after.paths).toBeGreaterThanOrEqual(1);
    expect(after.trees - setup.treesBefore + after.gardens).toBeGreaterThanOrEqual(1);
    expect(after.shutInCount).toBe(0);
    expect(after.committedDraftRes).toBe(false);
    expect(after.committedDraftAgro).toBe(false);
    expect(after.noticeText.length).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test('intraday zone growth pulse auto-builds shutIn=0 house + path and agro plots on Day 1 while avoiding draftWorld and reporting block reasons', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    const setup = await page.evaluate(() => {
      const w = window as unknown as CharterWindow & {
        __lcCharter?: CharterWindow['__lcCharter'] & {
          paintZones(cols: readonly number[], brush: string): boolean;
        };
      };
      const lc = w.__lc!;
      const terrain = lc.terrain();
      const blocks = lc.world().blocks;
      const floors = lc.world().floors;
      const findFlatPatch = (wTiles: number, hTiles: number, excludeCols: Set<number>): number[] => {
        for (let z = 10; z < 38 - hTiles; z++) {
          for (let x = 10; x < 38 - wTiles; x++) {
            const baseH = terrain.height[x + z * 48] ?? 0;
            if (baseH < 1 || baseH >= 9) continue;
            const cols: number[] = [];
            let ok = true;
            for (let dz = 0; dz < hTiles && ok; dz++) {
              for (let dx = 0; dx < wTiles; dx++) {
                const col = x + dx + (z + dz) * 48;
                if (excludeCols.has(col)) {
                  ok = false;
                  break;
                }
                const nh = terrain.height[col] ?? 0;
                const cell = (x + dx) | ((z + dz) << 6) | (nh << 12);
                if (nh !== baseH || blocks.has(cell) || floors.has(cell)) {
                  ok = false;
                  break;
                }
                cols.push(col);
              }
            }
            if (ok) return cols;
          }
        }
        return [];
      };
      const resCols = findFlatPatch(3, 2, new Set());
      const agroCols = findFlatPatch(3, 2, new Set(resCols));
      if (resCols.length < 6 || agroCols.length < 6) return { ok: false, draftResCell: -1, draftAgroCell: -1, treesBefore: 0, status: null };
      const rx = resCols[0]! % 48;
      const rz = Math.floor(resCols[0]! / 48);
      const draftResCell = rx | (rz << 6) | ((terrain.height[resCols[0]!] ?? 1) << 12);
      const ax = agroCols[0]! % 48;
      const az = Math.floor(agroCols[0]! / 48);
      const draftAgroCell = ax | (az << 6) | ((terrain.height[agroCols[0]!] ?? 1) << 12);
      w.__lcCharter!.paintZones(resCols, 'residential');
      w.__lcCharter!.paintZones(agroCols, 'agro');

      // Stage uncommitted draft blocks in one column of each zone to verify intraday growth avoids draftWorld
      const s1 = lc.charter!.blueprint.stage({
        type: 'placeBlock',
        cell: draftResCell,
        kind: 'house',
        color: 0,
        from: null,
      });
      const s2 = lc.charter!.blueprint.stage({
        type: 'placeFloor',
        cell: draftAgroCell,
        floor: 'garden',
      });
      lc.ui!.sync();

      let treesBefore = 0;
      for (const b of blocks.values()) {
        if (b.kind === 'tree') treesBefore++;
      }
      return {
        ok: s1.ok && s2.ok,
        draftResCell,
        draftAgroCell,
        treesBefore,
        status: w.__lcCharter!.getZoneGrowthStatus?.() ?? null,
      };
    });
    expect(setup.ok).toBe(true);
    expect(setup.status?.active).toBe(true);
    expect(setup.status?.hasZones).toBe(true);
    expect(setup.status?.blockReason).toBeNull();

    // Run normal 4x simulation clock on Day 1 (NO dawn jump) and verify ~2.5s intraday initial pulse fires
    await page.click('[data-charter-speed="4"]');
    await page.waitForFunction(
      () => {
        const st = (window as unknown as CharterWindow).__lcCharter?.getZoneGrowthStatus?.();
        return (st?.lastGrowthHouses ?? 0) >= 1 && (st?.lastGrowthAgro ?? 0) >= 1;
      },
      null,
      { timeout: 45_000 },
    );

    const afterPulse = await page.evaluate(
      ({ draftResCell, draftAgroCell }) => {
        const w = window as unknown as CharterWindow;
        const world = w.__lc!.world();
        let houses = 0;
        let trees = 0;
        let paths = 0;
        let gardens = 0;
        for (const b of world.blocks.values()) {
          if (b.kind === 'house') houses++;
          if (b.kind === 'tree') trees++;
        }
        for (const f of world.floors.values()) {
          if (f === 'path') paths++;
          if (f === 'garden') gardens++;
        }
        return {
          state: w.__lcCharter!.getState(),
          growthStatus: w.__lcCharter!.getZoneGrowthStatus?.(),
          shutInCount: w.__lcCharter!.getSummary().shutInCount,
          houses,
          paths,
          trees,
          gardens,
          committedDraftRes: world.blocks.has(draftResCell),
          committedDraftAgro: world.floors.has(draftAgroCell),
          noticeText: document.querySelector('[data-ui="charter-scroll"] .lc-charter-notice')?.textContent ?? '',
        };
      },
      { draftResCell: setup.draftResCell, draftAgroCell: setup.draftAgroCell },
    );

    expect(afterPulse.state.day).toBe(1);
    expect(afterPulse.houses).toBeGreaterThanOrEqual(1);
    expect(afterPulse.paths).toBeGreaterThanOrEqual(1);
    expect(afterPulse.trees - setup.treesBefore + afterPulse.gardens).toBeGreaterThanOrEqual(1);
    expect(afterPulse.shutInCount).toBe(0);
    expect(afterPulse.committedDraftRes).toBe(false);
    expect(afterPulse.committedDraftAgro).toBe(false);
    expect(afterPulse.noticeText.length).toBeGreaterThan(0);

    // Verify blockReason flips to low_provisions when food runs dry and clears when replenished
    await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      c.loadLedger({ ...c.getState(), provisions: 0 });
    });
    expect(
      await page.evaluate(
        () => (window as unknown as CharterWindow).__lcCharter!.getZoneGrowthStatus?.()?.blockReason,
      ),
    ).toBe('low_provisions');

    await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      c.loadLedger({ ...c.getState(), provisions: 40 });
    });
    expect(
      await page.evaluate(
        () => (window as unknown as CharterWindow).__lcCharter!.getZoneGrowthStatus?.()?.blockReason,
      ),
    ).toBeNull();
    expect(errors).toEqual([]);
  });

  test('4-tier demands cap morale and block Tier 3 growth, Old-Town Upgrades persist across reload, and modular monument multipliers display live', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    // Grant resources & build a 3x3 plaza + 2 stalls (Grand Market monument) + tall houses to reach Tier 3 (26+ pop) without greenery/security
    const setupOk = await page.evaluate(() => {
      const w = window as unknown as CharterWindow & {
        __lc?: CharterWindow['__lc'] & {
          edit?(e: unknown): boolean;
          world(): {
            readonly blocks: ReadonlyMap<number, { readonly kind?: string }>;
            readonly floors: ReadonlyMap<number, string>;
          };
        };
        __lcCharter?: CharterWindow['__lcCharter'] & {
          paintZones(cols: readonly number[], brush: string): boolean;
        };
      };
      const lc = w.__lc!;
      const terrain = lc.terrain();
      // Find a flat 3x3 land patch at x=10..36, z=10..36 with flat outer-edge cells for 2 stalls
      let plazaX = -1;
      let plazaZ = -1;
      let plazaH = 1;
      for (let z = 10; z < 36 && plazaX < 0; z++) {
        for (let x = 10; x < 36 && plazaX < 0; x++) {
          const h = terrain.height[x + z * 48] ?? 0;
          if (h < 1 || h >= 10) continue;
          let flat = true;
          for (let dz = 0; dz < 3 && flat; dz++) {
            for (let dx = 0; dx < 3; dx++) {
              const nh = terrain.height[x + dx + (z + dz) * 48] ?? 0;
              const c = (x + dx) | ((z + dz) << 6) | (nh << 12);
              if (nh !== h || lc.world().blocks.has(c)) {
                flat = false;
                break;
              }
            }
          }
          if (!flat) continue;
          const leftH = terrain.height[x - 1 + (z + 1) * 48] ?? 0;
          const rightH = terrain.height[x + 3 + (z + 1) * 48] ?? 0;
          const leftC = (x - 1) | ((z + 1) << 6) | (h << 12);
          const rightC = (x + 3) | ((z + 1) << 6) | (h << 12);
          if (
            leftH === h &&
            rightH === h &&
            !lc.world().blocks.has(leftC) &&
            !lc.world().blocks.has(rightC)
          ) {
            plazaX = x;
            plazaZ = z;
            plazaH = h;
          }
        }
      }
      if (plazaX < 0) return false;
      for (let dz = 0; dz < 3; dz++) {
        for (let dx = 0; dx < 3; dx++) {
          lc.edit?.({
            type: 'placeFloor',
            cell: (plazaX + dx) | ((plazaZ + dz) << 6) | (plazaH << 12),
            floor: 'plaza',
          });
        }
      }
      // Place 2 outer-edge stalls adjacent to the 3x3 plaza
      const stall1Ok = lc.edit?.({
        type: 'placeBlock',
        cell: (plazaX - 1) | ((plazaZ + 1) << 6) | (plazaH << 12),
        kind: 'stall',
        color: 0,
        from: null,
      });
      const stall2Ok = lc.edit?.({
        type: 'placeBlock',
        cell: (plazaX + 3) | ((plazaZ + 1) << 6) | (plazaH << 12),
        kind: 'stall',
        color: 0,
        from: null,
      });
      if (!stall1Ok || !stall2Ok) return false;

      // Place tall stacked houses along open walkable columns to reach Tier 3 (26+ citizens) with no garden/fountain/tower
      let housesPlaced = 0;
      const resCols: number[] = [];
      for (let z = 8; z < 40 && housesPlaced < 18; z += 2) {
        for (let x = 8; x < 40 && housesPlaced < 18; x += 2) {
          if (x >= plazaX - 2 && x <= plazaX + 4 && z >= plazaZ - 2 && z <= plazaZ + 4) continue;
          const col = x + z * 48;
          const h = terrain.height[col] ?? 0;
          if (h < 1 || h >= 9) continue;
          const baseCell = x | (z << 6) | (h << 12);
          if (lc.world().blocks.has(baseCell)) continue;
          // Ensure at least one flat empty neighbor cell so front door is never shut-in
          const hasWalkableNeighbor = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(([dx, dz]) => {
            const nx = x + dx;
            const nz = z + dz;
            if (nx < 1 || nx >= 47 || nz < 1 || nz >= 47) return false;
            const nh = terrain.height[nx + nz * 48] ?? 0;
            return nh === h && !lc.world().blocks.has(nx | (nz << 6) | (nh << 12));
          });
          if (!hasWalkableNeighbor) continue;
          if (lc.edit?.({ type: 'placeBlock', cell: baseCell, kind: 'house', color: 0, from: null })) {
            lc.edit?.({
              type: 'placeBlock',
              cell: x | (z << 6) | ((h + 1) << 12),
              kind: 'house',
              color: 0,
              from: null,
            });
            lc.edit?.({
              type: 'placeBlock',
              cell: x | (z << 6) | ((h + 2) << 12),
              kind: 'house',
              color: 0,
              from: null,
            });
            housesPlaced++;
          }
        }
      }
      for (let z = 12; z < 36 && resCols.length < 4; z++) {
        for (let x = 12; x < 36 && resCols.length < 4; x++) {
          const col = x + z * 48;
          const h = terrain.height[col] ?? 0;
          if (h < 1 || h >= 10) continue;
          const c = x | (z << 6) | (h << 12);
          if (!lc.world().blocks.has(c) && !lc.world().floors.has(c)) resCols.push(col);
        }
      }
      w.__lcCharter!.paintZones(resCols, 'residential');
      return housesPlaced >= 10 && resCols.length >= 2;
    });
    expect(setupOk).toBe(true);

    // Wait for crowd & tier to reach Tier 3 (26+ citizens) and assert morale capped at 70 & blockResidentialGrowth
    await page.waitForFunction(() => {
      const t = (window as unknown as CharterWindow).__lcCharter?.getTierStatus();
      return (t?.tier ?? 1) >= 3;
    });
    // First-time Tier 2/3 promotion opens the pause-state Lord's Blessing modal; defer via Esc so dawn simulation runs
    await page.waitForSelector('[data-ui="charter-blessings-modal"]', { state: 'visible' });
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-ui="charter-blessings-modal"]', { state: 'hidden' });
    await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      c.loadLedger({ ...c.getState(), materials: 120, florins: 100, provisions: 100, prosperity: 95 });
    });

    const tierSnapshot = await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      return {
        tier: c.getTierStatus(),
        prosperity: c.getState().prosperity,
        monuments: c.getMonuments(),
      };
    });
    expect(tierSnapshot.tier.tier).toBeGreaterThanOrEqual(3);
    expect(tierSnapshot.tier.moraleCap).toBeLessThanOrEqual(70);
    expect(tierSnapshot.tier.blockResidentialGrowth).toBe(true);
    expect(tierSnapshot.prosperity).toBeLessThanOrEqual(70);
    expect(tierSnapshot.monuments.market.active).toBe(true);
    expect(tierSnapshot.monuments.market.multiplier).toBeGreaterThan(1);

    // Count houses before dawn; advance to Day 2 dawn and verify Tier 3 unmet blocks residential zone growth
    const housesBeforeDawn = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      let n = 0;
      for (const b of w.__lc!.world().blocks.values()) if (b.kind === 'house') n++;
      return n;
    });
    await page.evaluate(() => {
      const w = window as unknown as {
        __lc?: { signals?: { hold(m: string): void; advance(dt: number): number } };
      };
      w.__lc!.signals!.hold('day');
      w.__lc!.signals!.advance(0.05);
    });
    await page.waitForTimeout(60);
    await page.evaluate(() => {
      const w = window as unknown as {
        __lc?: { signals?: { hold(m: string): void; advance(dt: number): number } };
      };
      w.__lc!.signals!.hold('dawn');
      w.__lc!.signals!.advance(0.05);
    });
    await page.waitForFunction(
      () => ((window as unknown as CharterWindow).__lcCharter?.getState().day ?? 1) >= 2,
    );
    const housesAfterDawn = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      let n = 0;
      for (const b of w.__lc!.world().blocks.values()) if (b.kind === 'house') n++;
      return n;
    });
    expect(housesAfterDawn).toBe(housesBeforeDawn);

    // Open Old-Town Upgrades tab inside Lord's Affairs drawer, check monument multiplier text, upgrade Workshop Lv.0->1, Esc closes, reload persists
    await page.click('[data-charter-affairs="true"]');
    await page.click('[data-charter-affairs-tab="upgrades"]');
    await page.waitForSelector('[data-ui="charter-upgrades-card"]', { state: 'visible' });
    const marketText = await page.textContent('[data-charter-monument="market"]');
    expect(marketText).toContain(String(tierSnapshot.monuments.market.multiplier));

    await page.click('[data-charter-upgrade="workshop"]');
    await page.waitForFunction(
      () => (window as unknown as CharterWindow).__lcCharter?.getState().upgrades.workshop === 1,
    );
    expect(
      await page.evaluate(
        () => (window as unknown as CharterWindow).__lcCharter!.getUpgradesStatus().totalDailyUpkeep,
      ),
    ).toBe(3);

    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-ui="charter-upgrades-card"]', { state: 'hidden' });

    await page.reload();
    await page.waitForFunction(() => {
      const w = window as unknown as CharterWindow;
      return w.__lc !== undefined && w.__lc.ui !== null && w.__lcCharter !== undefined;
    });
    // Unclaimed Tier 2/3 blessing offer persists across reload and reopens modal; Esc defers it before menu switch
    await page.waitForSelector('[data-ui="charter-blessings-modal"]', { state: 'visible' });
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-ui="charter-blessings-modal"]', { state: 'hidden' });
    const afterReload = await page.evaluate(
      () => (window as unknown as CharterWindow).__lcCharter!.getState(),
    );
    expect(afterReload.upgrades.workshop).toBe(1);

    // Switch to Sandbox -> upgrades UI & tier badge hidden completely
    await page.click('[data-ui="menu-button"]');
    await page.click('[data-menu="charter-mode"]');
    await page.waitForSelector('[data-ui="charter-top"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="charter-upgrades-card"]', { state: 'hidden' });
    expect(errors).toEqual([]);
  });

  test('sea landing warning arrow, early war-bell (+50% bounty), 3D tower/artillery kills & floating loot popups, and sandbox silence', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    // Sea landing warning marker & wave badge visible in Charter mode with pointer-events: none
    await page.waitForSelector('[data-charter-wave="true"]', { state: 'visible' });
    await page.waitForSelector('[data-ui="charter-raid-warning"]', { state: 'visible' });
    const fxPointer = await page.evaluate(
      () => getComputedStyle(document.querySelector('[data-ui="charter-raid-fx"]')!).pointerEvents,
    );
    expect(fxPointer).toBe('none');

    // Top up resources & build coastal houses + watchtowers + lighthouse near shore so towers cover landing
    const built = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      const lc = w.__lc!;
      const c = w.__lcCharter!;
      c.loadLedger({ ...c.getState(), materials: 150, florins: 150 });
      const terrain = lc.terrain();
      const blocks = lc.world().blocks;
      let houses = 0;
      let towers = 0;
      let lights = 0;
      for (let z = 6; z < 42; z += 2) {
        for (let x = 6; x < 42; x += 2) {
          const h = terrain.height[x + z * 48] ?? 0;
          if (h < 1 || h > 3) continue;
          const cell = x | (z << 6) | (h << 12);
          if (blocks.has(cell)) continue;
          // Prefer coastal columns near water
          const nearSea = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
            [2, 0],
            [-2, 0],
            [0, 2],
            [0, -2],
          ].some(([dx, dz]) => {
            const nx = x + dx;
            const nz = z + dz;
            return nx >= 0 && nx < 48 && nz >= 0 && nz < 48 && (terrain.height[nx + nz * 48] ?? 0) === 0;
          });
          if (!nearSea) continue;
          if (lights < 1) {
            if (lc.edit?.({ type: 'placeBlock', cell, kind: 'lighthouse', color: 0, from: null })) lights++;
          } else if (towers < 6) {
            if (lc.edit?.({ type: 'placeBlock', cell, kind: 'tower', color: 0, from: null })) towers++;
          } else if (houses < 5) {
            if (lc.edit?.({ type: 'placeBlock', cell, kind: 'house', color: 0, from: null })) houses++;
          }
        }
      }
      return houses >= 3 && towers >= 3 && lights >= 1;
    });
    expect(built).toBe(true);

    // Upgrade Heavy Artillery Lv.1 so watchtowers also launch heavy cannonballs
    await page.click('[data-charter-affairs="true"]');
    await page.click('[data-charter-affairs-tab="upgrades"]');
    await page.waitForSelector('[data-ui="charter-upgrades-card"]', { state: 'visible' });
    await page.click('[data-charter-upgrade="artillery"]');
    await page.waitForFunction(
      () => (window as unknown as CharterWindow).__lcCharter?.getState().upgrades.artillery === 1,
    );
    await page.keyboard.press('Escape');

    // Wait until predicted landing & dressing make the early war-bell clickable
    await page.waitForFunction(
      () => (window as unknown as CharterWindow).__lcCharter?.getDefenseStatus().canRingBell === true,
    );

    // Speed up to 4x and record any floating loot popups via MutationObserver
    await page.click('[data-charter-speed="4"]');
    await page.evaluate(() => {
      const fx = document.querySelector('[data-ui="charter-raid-fx"]');
      const win = window as unknown as { __lootSeen?: string[] };
      win.__lootSeen = [];
      if (fx) {
        const obs = new MutationObserver((muts) => {
          for (const m of muts) {
            for (const n of m.addedNodes) {
              if (n instanceof HTMLElement && n.hasAttribute('data-raid-loot')) {
                win.__lootSeen!.push(n.textContent ?? '');
              }
            }
          }
        });
        obs.observe(fx, { childList: true });
      }
    });

    const florinsBeforeBell = await page.evaluate(
      () => (window as unknown as CharterWindow).__lcCharter!.getState().florins,
    );

    // Click Ring Bell (+50%) -> Wave 1 starts immediately with earlyBonusActive = true
    await page.click('[data-charter-ring-bell="true"]');
    await page.waitForFunction(() => {
      const d = (window as unknown as CharterWindow).__lcCharter?.getDefenseStatus();
      return Boolean(d?.raidActive && d.earlyBonusActive && d.wave === 1);
    });
    await page.waitForSelector('[data-ui="charter-raid-alert"]', { state: 'visible' });
    expect(await page.textContent('[data-ui="charter-raid-alert"]')).toContain('50%');

    // Wait for coastal watchtowers & artillery to hit & defeat raiders/vessels and credit +50% loot
    await page.waitForFunction(
      () => {
        const d = (window as unknown as CharterWindow).__lcCharter?.getDefenseStatus();
        return ((d?.killsTotal ?? 0) + (d?.sunkTotal ?? 0)) >= 1;
      },
      null,
      { timeout: 60_000 },
    );

    const combatSnap = await page.evaluate(() => {
      const w = window as unknown as CharterWindow & { __lootSeen?: string[] };
      return {
        florins: w.__lcCharter!.getState().florins,
        defense: w.__lcCharter!.getDefenseStatus(),
        lootSeen: w.__lootSeen ?? [],
      };
    });
    expect(combatSnap.florins).toBeGreaterThan(florinsBeforeBell);
    expect(combatSnap.lootSeen.length).toBeGreaterThanOrEqual(1);

    // Switch back to Sandbox -> warning arrow & raid FX hide cleanly with zero errors
    await page.click('[data-ui="menu-button"]');
    await page.click('[data-menu="charter-mode"]');
    await page.waitForSelector('[data-ui="charter-top"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="charter-raid-fx"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="charter-raid-warning"]', { state: 'hidden' });
    expect(errors).toEqual([]);
  });

  test("Lord's Blessings pause-state 3-choice modal on tier promotion & wave clear, Esc priority, top relic bar, reload persistence, and sandbox silence", async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    // Grant timber & build coastal 3-storey houses (13+ residents -> Tier 2 promotion + >=3 coastal buildings for Wave 1)
    const builtHouses = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      const lc = w.__lc!;
      const c = w.__lcCharter!;
      c.loadLedger({ ...c.getState(), materials: 200, florins: 150 });
      const terrain = lc.terrain();
      const blocks = lc.world().blocks;
      let placed = 0;
      const isNearSea = (x: number, z: number): boolean =>
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [2, 0],
          [-2, 0],
          [0, 2],
          [0, -2],
        ].some(([dx, dz]) => {
          const nx = x + dx;
          const nz = z + dz;
          return nx >= 0 && nx < 48 && nz >= 0 && nz < 48 && (terrain.height[nx + nz * 48] ?? 0) === 0;
        });
      for (const [maxH, requireCoast] of [
        [1, true],
        [3, true],
        [3, false],
        [8, false],
      ] as const) {
        for (let z = 4; z < 44 && placed < 9; z += 2) {
          for (let x = 4; x < 44 && placed < 9; x += 2) {
            const h = terrain.height[x + z * 48] ?? 0;
            if (h < 1 || h > maxH) continue;
            if (requireCoast && !isNearSea(x, z)) continue;
            const base = x | (z << 6) | (h << 12);
            if (blocks.has(base)) continue;
            const hasNeighbor = [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ].some(([dx, dz]) => {
              const nx = x + dx;
              const nz = z + dz;
              if (nx < 1 || nx >= 47 || nz < 1 || nz >= 47) return false;
              const nh = terrain.height[nx + nz * 48] ?? 0;
              return nh === h && !blocks.has(nx | (nz << 6) | (nh << 12));
            });
            if (!hasNeighbor) continue;
            if (lc.edit?.({ type: 'placeBlock', cell: base, kind: 'house', color: 0, from: null })) {
              lc.edit?.({
                type: 'placeBlock',
                cell: x | (z << 6) | ((h + 1) << 12),
                kind: 'house',
                color: 0,
                from: null,
              });
              lc.edit?.({
                type: 'placeBlock',
                cell: x | (z << 6) | ((h + 2) << 12),
                kind: 'house',
                color: 0,
                from: null,
              });
              placed++;
            }
          }
        }
      }
      return placed >= 7;
    });
    expect(builtHouses).toBe(true);

    // Tier 2 promotion triggers pause-state 3-choice Lord's Blessing modal
    await page.waitForSelector('[data-ui="charter-blessings-modal"]', { state: 'visible' });
    const cardIds = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-charter-blessing-pick]')).map((el) =>
        el.getAttribute('data-charter-blessing-pick'),
      ),
    );
    expect(cardIds).toHaveLength(3);
    expect(new Set(cardIds).size).toBe(3);

    // Simulation clock stays paused while blessing modal is open
    const t0 = await page.evaluate(
      () => (window as unknown as { __lc?: { signals?: { time: { seconds: number } } } }).__lc!.signals!.time.seconds,
    );
    await page.waitForTimeout(160);
    const t1 = await page.evaluate(
      () => (window as unknown as { __lc?: { signals?: { time: { seconds: number } } } }).__lc!.signals!.time.seconds,
    );
    expect(t1).toBe(t0);

    // Esc closes the blessing modal first and reveals the todo badge on Lord's Affairs entry
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-ui="charter-blessings-modal"]', { state: 'hidden' });
    await page.waitForSelector('[data-charter-affairs-badge="true"]', { state: 'visible' });

    // Opening Lord's Affairs -> Relics tab and clicking pending blessing pill reopens the modal
    await page.click('[data-charter-affairs="true"]');
    await page.click('[data-charter-affairs-tab="blessings"]');
    await page.waitForSelector('[data-charter-blessing-pending="true"]', { state: 'visible' });
    await page.click('[data-charter-blessing-pending="true"]');
    await page.waitForSelector('[data-ui="charter-blessings-modal"]', { state: 'visible' });

    // Pick first blessing card -> modal hides, relic appears in Lord's Affairs Relics tab
    const firstPick = cardIds[0]!;
    await page.click(`[data-charter-blessing-pick="${firstPick}"]`);
    await page.waitForSelector('[data-ui="charter-blessings-modal"]', { state: 'hidden' });
    await page.click('[data-charter-affairs="true"]');
    await page.click('[data-charter-affairs-tab="blessings"]');
    await page.waitForSelector(`[data-charter-relic="${firstPick}"]`, { state: 'visible' });
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-ui="charter-affairs-drawer"]', { state: 'hidden' });

    // Reload page and confirm owned relic & triggered Tier 2 record persist
    await page.reload();
    await page.waitForFunction(() => {
      const w = window as unknown as CharterWindow;
      return w.__lc !== undefined && w.__lc.ui !== null && w.__lcCharter !== undefined;
    });
    await page.click('[data-charter-affairs="true"]');
    await page.click('[data-charter-affairs-tab="blessings"]');
    await page.waitForSelector(`[data-charter-relic="${firstPick}"]`, { state: 'visible' });
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-ui="charter-affairs-drawer"]', { state: 'hidden' });
    const afterReload = await page.evaluate(
      () => (window as unknown as CharterWindow).__lcCharter!.getBlessingsStatus!(),
    );
    expect(afterReload.owned).toEqual([firstPick]);
    expect(afterReload.triggeredTiers).toContain(2);

    // Summon Wave 1 via Ring Bell and finish Wave 1 -> triggers 2nd 3-choice blessing offer (excluding firstPick)
    await page.waitForFunction(
      () => (window as unknown as CharterWindow).__lcCharter?.getDefenseStatus().canRingBell === true,
    );
    await page.click('[data-charter-ring-bell="true"]');
    await page.waitForFunction(
      () => (window as unknown as CharterWindow).__lcCharter?.getDefenseStatus().raidActive === true,
    );
    await page.evaluate(() => {
      const w = window as unknown as CharterWindow & {
        __lc?: { raids?: { current: { beat: string } | null } };
      };
      if (w.__lc?.raids?.current) {
        w.__lc.raids.current.beat = 'done';
        w.__lc.raids.current = null;
      }
    });

    await page.waitForSelector('[data-ui="charter-blessings-modal"]', { state: 'visible' });
    const waveCardIds = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-charter-blessing-pick]')).map((el) =>
        el.getAttribute('data-charter-blessing-pick'),
      ),
    );
    expect(waveCardIds).toHaveLength(3);
    expect(waveCardIds).not.toContain(firstPick);

    const secondPick = waveCardIds[0]!;
    await page.click(`[data-charter-blessing-pick="${secondPick}"]`);
    await page.waitForSelector('[data-ui="charter-blessings-modal"]', { state: 'hidden' });
    await page.click('[data-charter-affairs="true"]');
    await page.click('[data-charter-affairs-tab="blessings"]');
    await page.waitForSelector(`[data-charter-relic="${secondPick}"]`, { state: 'visible' });
    await page.keyboard.press('Escape');

    const loopState = await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      return {
        blessings: c.getBlessingsStatus!(),
        defense: c.getDefenseStatus(),
      };
    });
    expect(loopState.blessings.owned).toEqual([firstPick, secondPick]);
    expect(loopState.defense.clearedWaves).toBe(1);
    expect(loopState.defense.nextWave).toBe(2);

    // Verify 1280x800 top bar with relic badges does not overlap corner buttons or right scroll
    const hudOverlap = await page.evaluate(() => {
      const top = document.querySelector('[data-ui="charter-top"]')?.getBoundingClientRect();
      const left = document.querySelector('.lc-corner-left')?.getBoundingClientRect();
      const right = document.querySelector('.lc-corner-right')?.getBoundingClientRect();
      const scroll = document.querySelector('[data-ui="charter-scroll"]')?.getBoundingClientRect();
      if (!top || !left || !right) return true;
      const hitScroll =
        scroll &&
        scroll.width > 0 &&
        top.right > scroll.left &&
        top.bottom > scroll.top;
      return top.left < left.right || top.right > right.left || Boolean(hitScroll);
    });
    expect(hudOverlap).toBe(false);

    // Switch to Sandbox -> top relic bar and blessings UI hide cleanly
    await page.click('[data-ui="menu-button"]');
    await page.click('[data-menu="charter-mode"]');
    await page.waitForSelector('[data-ui="charter-top"]', { state: 'hidden' });
    await page.waitForSelector('[data-ui="charter-blessings-modal"]', { state: 'hidden' });
    expect(errors).toEqual([]);
  });

  test('infinite fog Sea Chart opens via HUD button or KeyM, reveals outer rings, yields Esc before camera recentre, persists on reload, and hides in Sandbox', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    await page.waitForSelector('[data-charter-island="true"]', { state: 'visible' });

    // Move camera away from home pose to verify Esc closes Sea Chart first without recentring
    const shiftedYaw = await page.evaluate(() => {
      const v = (window as unknown as CharterWindow).__lc!.view!;
      const cam = v.getCamera();
      const nextYaw = cam.yaw + 35;
      v.setCamera({ ...cam, yaw: nextYaw });
      return nextYaw;
    });

    // Press KeyM -> opens parchment Sea Chart modal
    await page.keyboard.press('m');
    await page.waitForSelector('[data-ui="charter-sea-chart-modal"]', { state: 'visible' });
    await page.waitForSelector('[data-sea-node="ring-0-0"][data-sea-explored="true"]', { state: 'visible' });
    await page.waitForSelector('[data-sea-node="ring-1-0"][data-sea-explored="false"]', { state: 'visible' });

    // Press Esc -> closes Sea Chart modal first without triggering camera recentre
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-ui="charter-sea-chart-modal"]', { state: 'hidden' });
    const camAfterEsc = await page.evaluate(() => {
      const lc = (window as unknown as CharterWindow).__lc!;
      return {
        yaw: lc.view!.getCamera().yaw,
        recentring: lc.ui!.debug?.().recentring ?? false,
      };
    });
    expect(camAfterEsc.recentring).toBe(false);
    expect(camAfterEsc.yaw).toBeCloseTo(shiftedYaw, 4);

    // Click [Sea Chart] button inside Lord's Affairs drawer -> opens modal again
    await page.click('[data-charter-affairs="true"]');
    await page.waitForSelector('[data-charter-sea-chart="true"]', { state: 'visible' });
    await page.click('[data-charter-sea-chart="true"]');
    await page.waitForSelector('[data-ui="charter-sea-chart-modal"]', { state: 'visible' });

    const before = await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      return {
        provisions: c.getState().provisions,
        florins: c.getState().florins,
        maxRing: c.getSeaChart!().maxGeneratedRing,
      };
    });
    expect(before.maxRing).toBe(1);

    // Select & explore Ring 1 node -> deducts food/florins, lifts fog, dynamically expands Ring 2
    await page.click('[data-sea-node="ring-1-0"]');
    await page.click('[data-sea-explore="ring-1-0"]');
    await page.waitForSelector('[data-sea-node="ring-1-0"][data-sea-explored="true"]', { state: 'visible' });
    await page.waitForSelector('[data-sea-ring="2"]', { state: 'visible' });

    // Explore Ring 2 node -> dynamically expands Ring 3
    await page.click('[data-sea-node="ring-2-0"]');
    await page.click('[data-sea-explore="ring-2-0"]');
    await page.waitForSelector('[data-sea-node="ring-2-0"][data-sea-explored="true"]', { state: 'visible' });
    await page.waitForSelector('[data-sea-ring="3"]', { state: 'visible' });

    const afterExplore = await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      return {
        provisions: c.getState().provisions,
        florins: c.getState().florins,
        chart: c.getSeaChart!(),
      };
    });
    expect(afterExplore.provisions).toBeLessThan(before.provisions);
    expect(afterExplore.florins).toBeLessThan(before.florins);
    expect(afterExplore.chart.maxGeneratedRing).toBe(3);
    expect(afterExplore.chart.exploredIds).toContain('ring-1-0');
    expect(afterExplore.chart.exploredIds).toContain('ring-2-0');

    // Reload page -> verify explored Sea Chart nodes & deducted resources persist cleanly
    await page.reload();
    await page.waitForFunction(() => {
      const w = window as unknown as CharterWindow;
      return w.__lc !== undefined && w.__lc.ui !== null && w.__lcCharter !== undefined;
    });
    await page.keyboard.press('m');
    await page.waitForSelector('[data-ui="charter-sea-chart-modal"]', { state: 'visible' });
    await page.waitForSelector('[data-sea-node="ring-1-0"][data-sea-explored="true"]', { state: 'visible' });
    await page.waitForSelector('[data-sea-node="ring-2-0"][data-sea-explored="true"]', { state: 'visible' });
    await page.waitForSelector('[data-sea-ring="3"]', { state: 'visible' });

    const afterReload = await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      return {
        provisions: c.getState().provisions,
        florins: c.getState().florins,
        chart: c.getSeaChart!(),
      };
    });
    expect(afterReload.provisions).toBe(afterExplore.provisions);
    expect(afterReload.florins).toBe(afterExplore.florins);
    expect(afterReload.chart.maxGeneratedRing).toBe(3);
    expect(afterReload.chart.exploredIds).toEqual(afterExplore.chart.exploredIds);

    // Esc closes modal before switching to Sandbox
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-ui="charter-sea-chart-modal"]', { state: 'hidden' });

    // Switch to Sandbox -> Sea Chart button hidden & KeyM stays silent
    await page.click('[data-ui="menu-button"]');
    await page.click('[data-menu="charter-mode"]');
    await page.waitForSelector('[data-ui="charter-top"]', { state: 'hidden' });
    await page.keyboard.press('m');
    expect(await page.locator('[data-ui="charter-sea-chart-modal"]').isVisible()).toBe(false);
    expect(errors).toEqual([]);
  });

  test('Step 20 multi-island colonization, pirate lair raid, city-state conquer/ally, cross-island net aggregation, reload & return without loss', async () => {
    const { page, errors } = await openCharterPage('/?mode=charter&season=spring');

    await page.waitForSelector('[data-charter-island="true"]', { state: 'visible' });
    expect(await page.getAttribute('[data-charter-island="true"]', 'data-charter-island-id')).toBe(
      'ring-0-0',
    );

    // Build a Keep, Watchtowers, Lighthouse, 3x3 Plaza + 4 Stalls on Mother Island & upgrade Artillery Lv.3
    const motherBuilt = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      const lc = w.__lc!;
      const c = w.__lcCharter!;
      const terrain = lc.terrain();

      // 1. Find a flat 3x3 plaza patch with 2+ flat edge cells for stalls (Grand Market)
      let px = -1;
      let pz = -1;
      let ph = 1;
      const stallCells: number[] = [];
      for (let z = 6; z < 40 && px < 0; z++) {
        for (let x = 6; x < 40 && px < 0; x++) {
          const h = terrain.height[x + z * 48] ?? 0;
          if (h < 1 || h >= 10) continue;
          let flat = true;
          for (let dz = 0; dz < 3 && flat; dz++) {
            for (let dx = 0; dx < 3; dx++) {
              const nh = terrain.height[x + dx + (z + dz) * 48] ?? 0;
              const cell = (x + dx) | ((z + dz) << 6) | (nh << 12);
              if (nh !== h || lc.world().blocks.has(cell)) {
                flat = false;
                break;
              }
            }
          }
          if (!flat) continue;
          const adj: number[] = [];
          for (const [sx, sz] of [
            [x - 1, z + 1],
            [x + 3, z + 1],
            [x + 1, z - 1],
            [x + 1, z + 3],
          ]) {
            const ah = terrain.height[sx + sz * 48] ?? 0;
            const ac = sx | (sz << 6) | (h << 12);
            if (ah === h && !lc.world().blocks.has(ac)) adj.push(ac);
          }
          if (adj.length >= 2) {
            px = x;
            pz = z;
            ph = h;
            stallCells.push(...adj);
          }
        }
      }
      if (px < 0) return null;

      for (let dz = 0; dz < 3; dz++) {
        for (let dx = 0; dx < 3; dx++) {
          lc.edit?.({
            type: 'placeFloor',
            cell: (px + dx) | ((pz + dz) << 6) | (ph << 12),
            floor: 'plaza',
          });
        }
      }
      for (const sc of stallCells) {
        lc.edit?.({ type: 'placeBlock', cell: sc, kind: 'stall', color: 0, from: null });
      }

      // 2. Find a separate flat 2x2 patch for a 2x2x3 marble Keep
      let kx = -1;
      let kz = -1;
      let kh = 1;
      for (let z = 6; z < 40 && kx < 0; z++) {
        for (let x = 6; x < 40 && kx < 0; x++) {
          const h = terrain.height[x + z * 48] ?? 0;
          if (h < 1 || h >= 10) continue;
          let flat = true;
          for (let dz = 0; dz < 2 && flat; dz++) {
            for (let dx = 0; dx < 2; dx++) {
              const nh = terrain.height[x + dx + (z + dz) * 48] ?? 0;
              const cell = (x + dx) | ((z + dz) << 6) | (nh << 12);
              if (nh !== h || lc.world().blocks.has(cell) || lc.world().floors.has(cell)) {
                flat = false;
                break;
              }
            }
          }
          if (flat) {
            kx = x;
            kz = z;
            kh = h;
          }
        }
      }
      if (kx < 0) return null;
      for (let y = kh; y < kh + 3; y++) {
        for (let dz = 0; dz < 2; dz++) {
          for (let dx = 0; dx < 2; dx++) {
            lc.edit?.({
              type: 'placeBlock',
              cell: (kx + dx) | ((kz + dz) << 6) | (y << 12),
              kind: 'marble',
              color: 0,
              from: null,
            });
          }
        }
      }

      // 3. Find 3 open land cells for 2 watchtowers + 1 lighthouse
      const towerCells: number[] = [];
      for (let z = 6; z < 42 && towerCells.length < 3; z++) {
        for (let x = 6; x < 42 && towerCells.length < 3; x++) {
          const h = terrain.height[x + z * 48] ?? 0;
          if (h < 1 || h >= 10) continue;
          const cell = x | (z << 6) | (h << 12);
          if (!lc.world().blocks.has(cell) && !lc.world().floors.has(cell)) {
            towerCells.push(cell);
          }
        }
      }
      if (towerCells.length < 3) return null;
      lc.edit?.({ type: 'placeBlock', cell: towerCells[0]!, kind: 'tower', color: 0, from: null });
      lc.edit?.({ type: 'placeBlock', cell: towerCells[1]!, kind: 'tower', color: 0, from: null });
      lc.edit?.({ type: 'placeBlock', cell: towerCells[2]!, kind: 'lighthouse', color: 0, from: null });

      // 4. Add a fountain + 18 3-tall walkable house columns to reach Citizen Tier 3+ (+10+ Diplomacy)
      let placedFountain = false;
      let housesPlaced = 0;
      for (let z = 6; z < 42 && (housesPlaced < 18 || !placedFountain); z += 2) {
        for (let x = 6; x < 42 && (housesPlaced < 18 || !placedFountain); x += 2) {
          const h = terrain.height[x + z * 48] ?? 0;
          if (h < 1 || h >= 9) continue;
          const base = x | (z << 6) | (h << 12);
          if (lc.world().blocks.has(base) || lc.world().floors.has(base)) continue;
          if (!placedFountain) {
            if (lc.edit?.({ type: 'placeBlock', cell: base, kind: 'fountain', color: 0, from: null })) {
              placedFountain = true;
            }
            continue;
          }
          const hasNeighbor = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(([dx, dz]) => {
            const nx = x + dx;
            const nz = z + dz;
            if (nx < 1 || nx >= 47 || nz < 1 || nz >= 47) return false;
            const nh = terrain.height[nx + nz * 48] ?? 0;
            return nh === h && !lc.world().blocks.has(nx | (nz << 6) | (nh << 12));
          });
          if (!hasNeighbor) continue;
          if (lc.edit?.({ type: 'placeBlock', cell: base, kind: 'house', color: 0, from: null })) {
            lc.edit?.({ type: 'placeBlock', cell: x | (z << 6) | ((h + 1) << 12), kind: 'house', color: 0, from: null });
            lc.edit?.({ type: 'placeBlock', cell: x | (z << 6) | ((h + 2) << 12), kind: 'house', color: 0, from: null });
            housesPlaced++;
          }
        }
      }

      c.loadLedger({
        ...c.getState(),
        provisions: 200,
        materials: 200,
        florins: 300,
        upgrades: { district: 1, workshop: 1, artillery: 3 },
      });
      return {
        motherSeed: lc.world().seed,
        motherBlocks: lc.world().blocks.size,
      };
    });
    expect(motherBuilt).not.toBeNull();

    // Wait for Citizen Tier 3+ while claiming any pause-state Lord's Blessing modal
    await page.waitForFunction(() => {
      const c = (window as unknown as CharterWindow).__lcCharter;
      const modal = document.querySelector('[data-ui="charter-blessings-modal"]');
      if (modal && !modal.hasAttribute('hidden')) {
        const pick = modal.querySelector('[data-charter-blessing-pick]') as HTMLButtonElement | null;
        if (pick) pick.click();
      }
      return (c?.getTierStatus().tier ?? 1) >= 3;
    });
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(80);
      if (!(await page.isVisible('[data-ui="charter-blessings-modal"]'))) break;
      await page.locator('[data-charter-blessing-pick]').first().click();
    }
    await page.waitForSelector('[data-ui="charter-blessings-modal"]', { state: 'hidden' });

    // Open Sea Chart via M and explore all Ring 1 nodes + Ring 2 nodes
    await page.keyboard.press('m');
    await page.waitForSelector('[data-ui="charter-sea-chart-modal"]', { state: 'visible' });

    const targets = await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      const r1 = c.getSeaChart!().nodes.filter((n) => n.ring === 1).map((n) => n.id);
      return r1;
    });
    for (const id of targets) {
      await page.click(`[data-sea-node="${id}"]`);
      await page.click(`[data-sea-explore="${id}"]`);
      await page.waitForSelector(`[data-sea-node="${id}"][data-sea-explored="true"]`, { state: 'visible' });
    }
    const ring2Ids = await page.evaluate(() =>
      (window as unknown as CharterWindow).__lcCharter!
        .getSeaChart!()
        .nodes.filter((n) => n.ring === 2)
        .map((n) => n.id),
    );
    for (const id of ring2Ids) {
      await page.evaluate(() => {
        const c = (window as unknown as CharterWindow).__lcCharter!;
        c.loadLedger({ ...c.getState(), provisions: 60, florins: 300 });
      });
      await page.click(`[data-sea-node="${id}"]`);
      await page.click(`[data-sea-explore="${id}"]`);
      await page.waitForSelector(`[data-sea-node="${id}"][data-sea-explored="true"]`, { state: 'visible' });
    }

    // Grant resources & verify Fleet Power & Diplomacy badges are visible
    await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      c.loadLedger({ ...c.getState(), provisions: 200, materials: 200, florins: 300 });
    });
    const nodeRoles = await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      const nodes = c.getSeaChart!().nodes.filter((n) => n.explored);
      const cityStates = nodes.filter((n) => n.kind === 'city_state').sort((a, b) => a.ring - b.ring);
      return {
        pirateId: nodes.find((n) => n.kind === 'pirate_lair')!.id,
        cityIds: cityStates.map((n) => n.id),
        fertileId: nodes.find((n) => n.kind === 'fertile_island')!.id,
        power: c.getEmpirePower!(),
      };
    });
    expect(nodeRoles.power.fleetPower).toBeGreaterThanOrEqual(55);
    expect(nodeRoles.power.diplomacy).toBeGreaterThanOrEqual(25);
    expect(nodeRoles.cityIds.length).toBeGreaterThanOrEqual(2);

    // 1. Raid Pirate Lair via UI
    await page.click(`[data-sea-node="${nodeRoles.pirateId}"]`);
    await page.click(`[data-sea-raid-lair="${nodeRoles.pirateId}"]`);
    await page.waitForSelector(`[data-sea-node="${nodeRoles.pirateId}"][data-sea-status="pirate_cleared"]`);

    // 2. Ally with City-State 1 & Conquer City-State 2 via UI
    await page.click(`[data-sea-node="${nodeRoles.cityIds[0]}"]`);
    await page.click(`[data-sea-ally="${nodeRoles.cityIds[0]}"]`);
    await page.waitForSelector(`[data-sea-node="${nodeRoles.cityIds[0]}"][data-sea-status="allied"]`);

    await page.click(`[data-sea-node="${nodeRoles.cityIds[1]}"]`);
    await page.click(`[data-sea-conquer="${nodeRoles.cityIds[1]}"]`);
    await page.waitForSelector(`[data-sea-node="${nodeRoles.cityIds[1]}"][data-sea-status="vassal"]`);

    // 3. Found Colony on Fertile Island & switch into the 48x48 colony island
    await page.click(`[data-sea-node="${nodeRoles.fertileId}"]`);
    await page.click(`[data-sea-colonize="${nodeRoles.fertileId}"]`);
    await page.waitForSelector(`[data-sea-island-switch="${nodeRoles.fertileId}"]`, { state: 'visible' });
    await page.click(`[data-sea-island-switch="${nodeRoles.fertileId}"]`);
    await page.waitForSelector('[data-ui="charter-sea-chart-modal"]', { state: 'hidden' });

    // Verify switched to Colony 2 & HUD island badge updated
    await page.waitForFunction(
      (fid) =>
        (window as unknown as CharterWindow).__lcCharter?.getEmpireState?.().activeIslandId === fid,
      nodeRoles.fertileId,
    );
    expect(await page.getAttribute('[data-charter-island="true"]', 'data-charter-island-id')).toBe(
      nodeRoles.fertileId,
    );
    expect(await page.textContent('[data-charter-island="true"]')).toContain('2');

    // Guardrail A: reload IMMEDIATELY while on unbuilt Colony 2 (worth === false) -> must restore Colony 2 & Mother snapshot cleanly!
    await page.evaluate(() => {
      (window as unknown as CharterWindow).__lc?.autosave?.flush();
    });
    await page.reload();
    await page.waitForFunction(() => {
      const w = window as unknown as CharterWindow;
      return w.__lc !== undefined && w.__lc.ui !== null && w.__lcCharter !== undefined;
    });
    const afterUnbuiltReload = await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      return {
        empire: c.getEmpireState!(),
        power: c.getEmpirePower!(),
      };
    });
    expect(afterUnbuiltReload.empire.activeIslandId).toBe(nodeRoles.fertileId);
    expect(afterUnbuiltReload.empire.nodeStates[nodeRoles.pirateId]).toBe('pirate_cleared');
    expect(afterUnbuiltReload.empire.nodeStates[nodeRoles.cityIds[0]!]).toBe('allied');
    expect(afterUnbuiltReload.empire.nodeStates[nodeRoles.cityIds[1]!]).toBe('vassal');
    expect(afterUnbuiltReload.power.fleetPower).toBe(nodeRoles.power.fleetPower);

    // Build 4 gardens on Colony 2 -> Colony 2 foodNet becomes >= +2 and adds to Empire Net
    const colonyBuilt = await page.evaluate(() => {
      const lc = (window as unknown as CharterWindow).__lc!;
      const terrain = lc.terrain();
      let gardens = 0;
      for (let z = 12; z < 36 && gardens < 4; z++) {
        for (let x = 12; x < 36 && gardens < 4; x++) {
          const h = terrain.height[x + z * 48] ?? 0;
          if (h < 1 || h >= 10) continue;
          const cell = x | (z << 6) | (h << 12);
          if (lc.edit?.({ type: 'placeFloor', cell, floor: 'garden' })) gardens++;
        }
      }
      return gardens;
    });
    expect(colonyBuilt).toBe(4);

    // Open Sea Chart -> verify Empire Total Net and sail back to Mother Harbor
    expect(
      await page.evaluate(
        () => (window as unknown as { __lcCharter?: { getOutcome?(): string } }).__lcCharter?.getOutcome?.(),
      ),
    ).toBe('playing');
    await page.keyboard.press('m');
    await page.waitForSelector('[data-ui="charter-sea-chart-modal"]', { state: 'visible' });
    const empireSnap = await page.evaluate(() => {
      const c = (window as unknown as CharterWindow).__lcCharter!;
      return {
        summary: c.getEmpireSummary!(),
        totalText: document.querySelector('[data-sea-empire-total="true"]')?.textContent ?? '',
      };
    });
    expect(empireSnap.summary.islandCount).toBe(2);
    expect(empireSnap.summary.islands.find((i) => i.nodeId === nodeRoles.fertileId)?.dailyNet.foodNet).toBeGreaterThanOrEqual(2);
    expect(empireSnap.totalText.length).toBeGreaterThan(0);

    await page.click('[data-sea-island-switch="ring-0-0"]');
    await page.waitForSelector('[data-ui="charter-sea-chart-modal"]', { state: 'hidden' });

    const backHome = await page.evaluate(() => {
      const w = window as unknown as CharterWindow;
      return {
        activeIslandId: w.__lcCharter!.getEmpireState!().activeIslandId,
        seed: w.__lc!.world().seed,
        blocks: w.__lc!.world().blocks.size,
      };
    });
    expect(backHome.activeIslandId).toBe('ring-0-0');
    expect(backHome.seed).toBe(motherBuilt!.motherSeed);
    expect(backHome.blocks).toBe(motherBuilt!.motherBlocks);

    // Verify 1280x800 HUD top bar with multi-island badge does not overlap corners or right scroll
    const hudOverlap = await page.evaluate(() => {
      const top = document.querySelector('[data-ui="charter-top"]')?.getBoundingClientRect();
      const left = document.querySelector('.lc-corner-left')?.getBoundingClientRect();
      const right = document.querySelector('.lc-corner-right')?.getBoundingClientRect();
      const scroll = document.querySelector('[data-ui="charter-scroll"]')?.getBoundingClientRect();
      if (!top || !left || !right) return true;
      const hitScroll =
        scroll && scroll.width > 0 && top.right > scroll.left && top.bottom > scroll.top;
      return top.left < left.right || top.right > right.left || Boolean(hitScroll);
    });
    expect(hudOverlap).toBe(false);

    // Switch to Sandbox -> island pill & Sea Chart hide cleanly
    await page.click('[data-ui="menu-button"]');
    await page.click('[data-menu="charter-mode"]');
    await page.waitForSelector('[data-ui="charter-top"]', { state: 'hidden' });
    expect(errors).toEqual([]);
  });
});

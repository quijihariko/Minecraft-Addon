import {
  world,
  system,
  ItemStack,
  BlockPermutation
} from "@minecraft/server";

const NETHERITE_BOW_ID = "cat:netherite_bow";

const GOLD_KEY_ID = "cat:gold_key";
const DIAMOND_KEY_ID = "cat:diamond_key";
const NANKIN_ID = "cat:nankin";

const LOCKED_DOORS_PROPERTY = "cat:locked_doors";

let poweredShot = false;
let poweredArrowId = null;


// ========================================
// 共通：ドア関係
// ========================================

// 鉄扉以外の普通のドアかどうか
function isLockableDoor(block) {

  if (!block) {
    return false;
  }

  // 「○○_door」だけを対象にする
  if (!block.typeId.endsWith("_door")) {
    return false;
  }

  // 鉄扉は金の鍵専用
  if (block.typeId === "minecraft:iron_door") {
    return false;
  }

  return true;
}


// ドアの下半分の座標を取得
function getLowerDoorLocation(block) {

  const location = block.location;

  const isUpper = block.permutation.getState("upper_block_bit");

  if (isUpper) {
    return {
      x: location.x,
      y: location.y - 1,
      z: location.z
    };
  }

  return {
    x: location.x,
    y: location.y,
    z: location.z
  };
}


// ドアを識別するための文字列を作る
function getDoorKey(block) {

  const lower = getLowerDoorLocation(block);

  return (
    block.dimension.id +
    "|" +
    lower.x +
    "," +
    lower.y +
    "," +
    lower.z
  );
}


// 保存済みの施錠ドア一覧を読み込む
function getLockedDoors() {

  const raw = world.getDynamicProperty(LOCKED_DOORS_PROPERTY);

  if (typeof raw !== "string") {
    return [];
  }

  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}


// 施錠ドア一覧を保存する
function saveLockedDoors(doors) {

  world.setDynamicProperty(
    LOCKED_DOORS_PROPERTY,
    JSON.stringify(doors)
  );

}


// 施錠されているか
function isDoorLocked(block) {

  const key = getDoorKey(block);
  const lockedDoors = getLockedDoors();

  return lockedDoors.includes(key);
}


// ドアを施錠
function lockDoor(block) {

  const key = getDoorKey(block);
  const lockedDoors = getLockedDoors();

  if (!lockedDoors.includes(key)) {
    lockedDoors.push(key);
    saveLockedDoors(lockedDoors);
  }

}


// ドアを解錠
function unlockDoor(block) {

  const key = getDoorKey(block);
  const lockedDoors = getLockedDoors();

  const newDoors = lockedDoors.filter(
    doorKey => doorKey !== key
  );

  saveLockedDoors(newDoors);
}


// ドア上下を同じ開閉状態にする
function setDoorOpen(block, open) {

  const dimension = block.dimension;
  const lowerLocation = getLowerDoorLocation(block);

  const upperLocation = {
    x: lowerLocation.x,
    y: lowerLocation.y + 1,
    z: lowerLocation.z
  };

  const lowerBlock = dimension.getBlock(lowerLocation);
  const upperBlock = dimension.getBlock(upperLocation);

  if (lowerBlock && lowerBlock.typeId.endsWith("_door")) {

    lowerBlock.setPermutation(
      lowerBlock.permutation.withState("open_bit", open)
    );

  }

  if (upperBlock && upperBlock.typeId.endsWith("_door")) {

    upperBlock.setPermutation(
      upperBlock.permutation.withState("open_bit", open)
    );

  }

}


// ========================================
// ネザライトボウ
// ========================================

// ネザライトボウ使用
world.afterEvents.itemUse.subscribe((event) => {

  if (event.itemStack.typeId === NETHERITE_BOW_ID) {
    poweredShot = true;
  }

});


// 矢が出た瞬間にIDを記録
world.afterEvents.entitySpawn.subscribe((event) => {

  const entity = event.entity;

  if (entity.typeId !== "minecraft:arrow") {
    return;
  }

  if (poweredShot) {
    poweredArrowId = entity.id;
    poweredShot = false;
  }

});


// 命中時に追加ダメージ
world.afterEvents.entityHurt.subscribe((event) => {

  const projectile = event.damageSource.damagingProjectile;

  if (!projectile) {
    return;
  }

  if (projectile.typeId !== "minecraft:arrow") {
    return;
  }

  if (projectile.id === poweredArrowId) {
    event.hurtEntity.applyDamage(50);
    poweredArrowId = null;
  }

});


// ========================================
// ドア操作
// ========================================

world.beforeEvents.playerInteractWithBlock.subscribe((event) => {

  // 長押しによる連続発火を防ぐ
  if (!event.isFirstEvent) {
    return;
  }

  const block = event.block;
  const item = event.itemStack;

// ----------------------------------------
// バール
// 深層岩系・鉱物ブロックをタップで一発破壊
// ----------------------------------------

if (
  item &&
  item.typeId === CROWBAR_ID
) {

  const blockId = block.typeId;

  // 強化された深層岩
  if (blockId === "minecraft:reinforced_deepslate") {

    event.cancel = true;

    const dimension = block.dimension;
    const location = block.location;

    system.run(() => {

      const target = dimension.getBlock(location);

      if (
        target &&
        target.typeId === "minecraft:reinforced_deepslate"
      ) {
        target.setType("minecraft:air");
      }

    });

    return;
  }

  const dropId = CROWBAR_DROPS[blockId];

  // バール対象ブロックだった場合
  if (dropId) {

    event.cancel = true;

    const dimension = block.dimension;
    const location = block.location;

    system.run(() => {

      const target = dimension.getBlock(location);

      if (!target) {
        return;
      }

      if (target.typeId !== blockId) {
        return;
      }

      // ブロックを消す
      target.setType("minecraft:air");

      // 1個ドロップ
      dimension.spawnItem(
        new ItemStack(dropId, 1),
        {
          x: location.x + 0.5,
          y: location.y + 0.5,
          z: location.z + 0.5
        }
      );

    });

    return;
  }

}
// ----------------------------------------
// 金の鍵
// 鉄扉を開閉
// ----------------------------------------

  if (
    block.typeId === "minecraft:iron_door" &&
    item &&
    item.typeId === GOLD_KEY_ID
  ) {

    event.cancel = true;

    const dimension = block.dimension;
    const location = block.location;

    system.run(() => {

      const touchedBlock = dimension.getBlock(location);

      if (!touchedBlock) {
        return;
      }

      if (touchedBlock.typeId !== "minecraft:iron_door") {
        return;
      }

      const isOpen =
        touchedBlock.permutation.getState("open_bit");

      setDoorOpen(touchedBlock, !isOpen);

    });

    return;
  }


// ----------------------------------------
// 以下は鉄扉以外のドアのみ
// ----------------------------------------

  if (!isLockableDoor(block)) {
    return;
  }


// ----------------------------------------
// 南京錠
// ドアを閉じて施錠
// ----------------------------------------

  if (item && item.typeId === NANKIN_ID) {

    event.cancel = true;

    const dimension = block.dimension;
    const location = block.location;

    system.run(() => {

      const touchedBlock = dimension.getBlock(location);

      if (!touchedBlock) {
        return;
      }

      if (!isLockableDoor(touchedBlock)) {
        return;
      }

      // ドアを閉める
      setDoorOpen(touchedBlock, false);

      // 施錠状態として保存
      lockDoor(touchedBlock);

    });

    return;
  }


// ----------------------------------------
// 水色の鍵
// 施錠解除 ＋ ドアを開ける
// ----------------------------------------

  if (
    item &&
    item.typeId === DIAMOND_KEY_ID &&
    isDoorLocked(block)
  ) {

    event.cancel = true;

    const dimension = block.dimension;
    const location = block.location;

    system.run(() => {

      const touchedBlock = dimension.getBlock(location);

      if (!touchedBlock) {
        return;
      }

      if (!isDoorLocked(touchedBlock)) {
        return;
      }

      // 解錠
      unlockDoor(touchedBlock);

      // そのまま開く
      setDoorOpen(touchedBlock, true);

    });

    return;
  }


// ----------------------------------------
// 施錠中のドア
// 鍵なしでは操作させない
// ----------------------------------------

  if (isDoorLocked(block)) {

    event.cancel = true;

  }

});


// ========================================
// クリスタルソード
// 手に持っている間、暗視を付与
// ========================================

system.runInterval(() => {

  for (const player of world.getAllPlayers()) {

    const equippable = player.getComponent("minecraft:equippable");

    if (!equippable) {
      continue;
    }

    const mainhand = equippable.getEquipment("Mainhand");

    if (
      mainhand &&
      mainhand.typeId === "cat:crystal_sword"
    ) {

      // 30秒の暗視を付与
      // 0.5秒ごとに更新するので、残り時間が短くならない
      player.addEffect("night_vision", 600, {
        amplifier: 0,
        showParticles: false
      });

    } else {

      player.removeEffect("night_vision");

    }

  }

}, 10);

// ========================================
// バール
// 深層岩系 ＋ 鉱物ブロックを一発破壊
// ========================================

const CROWBAR_ID = "cat:crowbar";

const CROWBAR_DROPS = {

  // ----- 深層岩系 -----
  "minecraft:deepslate": "minecraft:cobbled_deepslate",
  "minecraft:cobbled_deepslate": "minecraft:cobbled_deepslate",
  "minecraft:polished_deepslate": "minecraft:polished_deepslate",
  "minecraft:deepslate_bricks": "minecraft:deepslate_bricks",
  "minecraft:cracked_deepslate_bricks": "minecraft:cracked_deepslate_bricks",
  "minecraft:deepslate_tiles": "minecraft:deepslate_tiles",
  "minecraft:cracked_deepslate_tiles": "minecraft:cracked_deepslate_tiles",
  "minecraft:chiseled_deepslate": "minecraft:chiseled_deepslate",

  // ----- 鉱物ブロック -----
  "minecraft:coal_block": "minecraft:coal_block",
  "minecraft:iron_block": "minecraft:iron_block",
  "minecraft:copper_block": "minecraft:copper_block",
  "minecraft:gold_block": "minecraft:gold_block",
  "minecraft:redstone_block": "minecraft:redstone_block",
  "minecraft:lapis_block": "minecraft:lapis_block",
  "minecraft:emerald_block": "minecraft:emerald_block",
  "minecraft:diamond_block": "minecraft:diamond_block",
  "minecraft:netherite_block": "minecraft:netherite_block",

  // ----- 原石ブロック -----
  "minecraft:raw_iron_block": "minecraft:raw_iron_block",
  "minecraft:raw_copper_block": "minecraft:raw_copper_block",
  "minecraft:raw_gold_block": "minecraft:raw_gold_block"
};

// ========================================
// ちょうちょソード
// 疑似飛行：ジャンプで上昇、スニークで下降
// ========================================

const BUTTERFLY_SWORD_ID = "cat:butterfly_sword";

system.runInterval(() => {

  for (const player of world.getAllPlayers()) {

    const equippable = player.getComponent("minecraft:equippable");

    if (!equippable) {
      continue;
    }

    const mainhand = equippable.getEquipment("Mainhand");

    // ちょうちょソードを持っていなければ何もしない
    if (
      !mainhand ||
      mainhand.typeId !== BUTTERFLY_SWORD_ID
    ) {
      continue;
    }

    // 現在の移動速度
    const velocity = player.getVelocity();

    let targetY = 0;

    // ジャンプ中 → 上昇
    if (player.isJumping) {
      targetY = 0.16;
    }

    // スニーク中 → 下降
    else if (player.isSneaking) {
      targetY = -0.12;
    }

    // 何もしていない → 高さ維持
    else {
      targetY = 0;
    }

    // 今の上下速度との差だけ補正
    // 横方向の移動速度はそのまま残す
    player.applyImpulse({
      x: 0,
      y: targetY - velocity.y,
      z: 0
    });

    // 持っている間は低速落下も付与
    // 落下ダメージ対策
    player.addEffect("slow_falling", 40, {
      amplifier: 0,
      showParticles: false
    });

  }

}, 1);

// ========================================
// ブラッキーのしっぽ
// 手に持っている間、透明な光源が追従
// ========================================

const BLACKY_TAIL_ID = "cat:blacky_tail";
const BLACKY_LIGHT_ID = "minecraft:light_block_15";

const blackyLightPositions = new Map();

system.runInterval(() => {

  for (const player of world.getAllPlayers()) {

    const equippable = player.getComponent("minecraft:equippable");

    if (!equippable) {
      continue;
    }

    const mainhand = equippable.getEquipment("Mainhand");
    const playerId = player.id;

    const oldLight = blackyLightPositions.get(playerId);

    // ------------------------------------
    // ブラッキーのしっぽを持っている
    // ------------------------------------
    if (
      mainhand &&
      mainhand.typeId === BLACKY_TAIL_ID
    ) {

      const dimension = player.dimension;

      const location = {
        x: Math.floor(player.location.x),
        y: Math.floor(player.location.y + 1),
        z: Math.floor(player.location.z)
      };

      // 移動したら古い光源を消す
      if (
        oldLight &&
        (
          oldLight.x !== location.x ||
          oldLight.y !== location.y ||
          oldLight.z !== location.z ||
          oldLight.dimensionId !== dimension.id
        )
      ) {

        const oldDimension =
          world.getDimension(oldLight.dimensionId);

        const oldBlock = oldDimension.getBlock({
          x: oldLight.x,
          y: oldLight.y,
          z: oldLight.z
        });

        if (
          oldBlock &&
          oldBlock.typeId === BLACKY_LIGHT_ID
        ) {
          oldBlock.setType("minecraft:air");
        }

      }

      const block = dimension.getBlock(location);

      if (!block) {
        continue;
      }

      // 空気なら光源設置
      if (block.typeId === "minecraft:air") {

        block.setPermutation(
          BlockPermutation.resolve(BLACKY_LIGHT_ID)
        );

        blackyLightPositions.set(playerId, {
          x: location.x,
          y: location.y,
          z: location.z,
          dimensionId: dimension.id
        });

      }

    }

    // ------------------------------------
    // 持ち替えた
    // ------------------------------------
    else {

      if (!oldLight) {
        continue;
      }

      const dimension =
        world.getDimension(oldLight.dimensionId);

      const block = dimension.getBlock({
        x: oldLight.x,
        y: oldLight.y,
        z: oldLight.z
      });

      if (
        block &&
        block.typeId === BLACKY_LIGHT_ID
      ) {
        block.setType("minecraft:air");
      }

      blackyLightPositions.delete(playerId);

    }

  }

}, 2);
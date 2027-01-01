using MementoMori.Api.Extensions;
using MementoMori.Ortega.Common.Utils;
using MementoMori.Ortega.Share.Calculators;
using MementoMori.Ortega.Share.Data;
using MementoMori.Ortega.Share.Data.Character;
using MementoMori.Ortega.Share.Data.DtoInfo;
using MementoMori.Ortega.Share.Data.Item;
using MementoMori.Ortega.Share.Extensions;
using MementoMori.Ortega.Share.Master.Data;
using MementoMori.Ortega.Share.Utils;
using static MementoMori.Api.Autopilot.AutopilotExtensions;

namespace MementoMori.Api.Autopilot;

public record TeamPlanItem(ItemType ItemType, long ItemId, string Name, long Required, long Owned, bool Enough);

public record TeamPlanMember(
    string Guid,
    long CharacterId,
    string Name,
    string? Tier,
    CharacterRarityFlags RarityFlags,
    long Level,
    long CurrentPower,
    long PlannedPower,
    int EquipmentChanges,
    int AddedSpheres);

public record TeamPlanEquipmentChange(
    string CharacterGuid,
    long CharacterId,
    string CharacterName,
    EquipmentSlotType SlotType,
    string? CurrentEquipmentGuid,
    long CurrentEquipmentId,
    string? CurrentEquipmentName,
    string? NewEquipmentGuid,
    long NewEquipmentId,
    string NewEquipmentName,
    bool IsInherit,
    long Gain);

public record TeamPlanSphereChange(
    string EquipmentGuid,
    long CharacterId,
    string CharacterName,
    long EquipmentId,
    string EquipmentName,
    long SphereId1,
    long SphereId2,
    long SphereId3,
    long SphereId4,
    List<string> AddedSpheres);

public record TeamPlanUpgrade(
    string Kind,
    string CharacterName,
    string TargetName,
    string Description,
    List<TeamPlanItem> Items,
    bool Affordable);

public record TeamPlan(
    List<TeamPlanMember> Team,
    List<TeamPlanEquipmentChange> EquipmentChanges,
    List<TeamPlanSphereChange> SphereChanges,
    List<TeamPlanUpgrade> Upgrades,
    long CurrentPower,
    long PlannedPower,
    long PowerDelta,
    List<string> Notes);

/// <summary>
/// 只读的智能配队规划: 基于当前 UserSyncData + Master 计算 5 人队、零消耗换装/符石调整以及强化建议。
/// 不修改任何数据、不调用写接口; 实际执行由前端确认后调用 apply 接口完成 (只做换装/符石/保存队伍)。
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class TeamPlannerService
{
    private const int MaxReinforceSteps = 60;

    private readonly TierListService _tiers;

    private sealed record Candidate(EquipmentMB Mb, UserEquipmentDtoInfo? SourceDto, bool FromStack);

    public static ElementType? GetRequiredElement(DeckUseContentType deckUseContentType) => deckUseContentType switch
    {
        DeckUseContentType.BlueTower => ElementType.Blue,
        DeckUseContentType.RedTower => ElementType.Red,
        DeckUseContentType.GreenTower => ElementType.Green,
        DeckUseContentType.YellowTower => ElementType.Yellow,
        _ => null
    };

    public static LockEquipmentDeckType GetLockEquipmentDeckType(DeckUseContentType deckUseContentType, UserSyncData data) => deckUseContentType switch
    {
        DeckUseContentType.BattleLeagueOffense or DeckUseContentType.BattleLeagueDefense
            or DeckUseContentType.LegendLeagueOffense or DeckUseContentType.LegendLeagueDefense => LockEquipmentDeckType.League,
        DeckUseContentType.BlueTower => LockEquipmentDeckType.ElementTowerBlue,
        DeckUseContentType.RedTower => LockEquipmentDeckType.ElementTowerRed,
        DeckUseContentType.GreenTower => LockEquipmentDeckType.ElementTowerGreen,
        DeckUseContentType.YellowTower => LockEquipmentDeckType.ElementTowerYellow,
        DeckUseContentType.GuildBattle or DeckUseContentType.GrandBattle => LockEquipmentDeckType.GuildBattle,
        DeckUseContentType.FriendBattleOffense when data.UserFriendBattleOptionDtoInfo?.IsUsedLockEquipmentInOffenseParty == true => LockEquipmentDeckType.League,
        DeckUseContentType.FriendBattleDefense when data.UserFriendBattleOptionDtoInfo?.IsUsedLockEquipmentInDefenseParty == true => LockEquipmentDeckType.League,
        _ => LockEquipmentDeckType.None
    };

    private static bool IsLockActive(UserSyncData data, LockEquipmentDeckType lockType) =>
        lockType != LockEquipmentDeckType.None
        && data.LockedEquipmentCharacterGuidListMap?.TryGetValue(lockType, out var guids) == true
        && guids is { Count: > 0 };

    public TeamPlan BuildPlan(UserSyncData data, DeckUseContentType deckUseContentType = DeckUseContentType.None)
    {
        var notes = new List<string>();
        if (data?.UserCharacterDtoInfos == null || data.UserStatusDtoInfo == null)
        {
            return new TeamPlan(new(), new(), new(), new(), 0, 0, 0, notes);
        }

        var requiredElement = GetRequiredElement(deckUseContentType);
        var team = _tiers.GetRecommendedTeam(data, requiredElement);
        if (team.Count == 0)
        {
            notes.Add("没有可用角色");
            return new TeamPlan(new(), new(), new(), new(), 0, 0, 0, notes);
        }

        if (team.Count < 5)
        {
            notes.Add(requiredElement != null
                ? $"该玩法只允许{ElementName(requiredElement.Value)}属性角色，当前推荐队伍只有 {team.Count} 人"
                : $"当前推荐队伍只有 {team.Count} 人");
        }

        var lockType = GetLockEquipmentDeckType(deckUseContentType, data);
        var lockedSnapshotActive = IsLockActive(data, lockType);
        if (lockedSnapshotActive)
            notes.Add("该玩法已启用装备锁定，战斗按锁定快照计算；换装/强化需先在游戏内更新装备锁定后才会生效");

        var teamGuids = team.Select(c => c.Guid).ToHashSet();
        var rank = data.UserStatusDtoInfo.Rank;
        var charParamInfo = data.UserCharacterCollectionDtoInfos()
            .CalcCharacterParameterInfo(data.EmberCollectionSyncData?.ReceivedRewardIdList);
        var charInfos = team.Select(c => data.GetUserCharacterInfoByUserCharacterDtoInfo(c)).ToList();
        var charMbs = team.Select(c => CharacterTable.GetById(c.CharacterId)).ToList();
        var elementBonus = BattleParameterExtension.CalcElementParameterBonus(charMbs, team.Count);

        long PowerAt(int index, List<UserEquipmentDtoInfo> equips)
        {
            var (baseParameter, battleParameter) =
                charInfos[index].CalcCharacterBattleParameter(equips, charParamInfo, rank);
            var mb = charMbs[index];
            if (mb != null && elementBonus.TryGetValue(mb.ElementType, out var bonusList) && bonusList.Count > 0)
            {
                BattleParameterExtension.GetParameterBonusResult(battleParameter, bonusList, charInfos[index].Level);
            }

            return BattlePowerCalculator.CalculateBattlePower(battleParameter, baseParameter);
        }

        // 当前装备 (实体) 与规划后的装备; 启用装备锁定时直接用锁定快照
        List<UserEquipmentDtoInfo> EffectiveEquip(string characterGuid) =>
            lockedSnapshotActive
                ? data.GetUserEquipmentDtoInfosByCharacterGuid(characterGuid, lockType).Select(CloneEquipment).ToList()
                : data.UserEquipmentDtoInfos.Where(e => e.CharacterGuid == characterGuid).Select(CloneEquipment).ToList();

        var currentEquip = team.ToDictionary(c => c.Guid, c => EffectiveEquip(c.Guid));
        var plannedEquip = team.ToDictionary(c => c.Guid, c => EffectiveEquip(c.Guid));

        var currentPower = Enumerable.Range(0, team.Count).Sum(i => PowerAt(i, currentEquip[team[i].Guid]));

        // 可用的背包装备: 未穿戴的实例 + 叠在道具栏里的未强化装备
        var freeDtos = data.UserEquipmentDtoInfos
            .Where(e => string.IsNullOrEmpty(e.CharacterGuid) && !IsSynchroLocked(e))
            .Select(CloneEquipment)
            .Where(e => EquipmentTable.GetById(e.EquipmentId) != null)
            .ToList();
        var usedFreeGuids = new HashSet<string>();
        var stackCounts = data.UserItemDtoInfo
            .Where(d => d.ItemType == ItemType.Equipment && d.ItemCount > 0)
            .GroupBy(d => d.ItemId)
            .ToDictionary(g => g.Key, g => g.Sum(x => x.ItemCount));

        var changes = new List<TeamPlanEquipmentChange>();
        var changedCharSlots = new HashSet<(string Guid, EquipmentSlotType Slot)>();

        if (!lockedSnapshotActive)
        foreach (var slot in EnumUtil.GetValueList<EquipmentSlotType>())
        {
            while (true)
            {
                (int Index, Candidate Candidate, long Gain, long NewPower)? best = null;

                for (var i = 0; i < team.Count; i++)
                {
                    var character = team[i];
                    if (changedCharSlots.Contains((character.Guid, slot))) continue;
                    var mb = charMbs[i];
                    if (mb == null) continue;

                    var current = plannedEquip[character.Guid]
                        .FirstOrDefault(e => EquipmentTable.GetById(e.EquipmentId)?.SlotType == slot);
                    // 武器同步中的武具不参与自动换装
                    if (current != null && IsSynchroLocked(current)) continue;

                    var level = data.GetEffectiveLevel(character);
                    var job = mb.JobFlags;
                    var basePower = PowerAt(i, plannedEquip[character.Guid]);

                    bool Fits(EquipmentMB candidateMb) =>
                        candidateMb.SlotType == slot
                        && (candidateMb.EquippedJobFlags & job) != 0
                        && candidateMb.EquipmentLv <= level;

                    foreach (var dto in freeDtos)
                    {
                        if (usedFreeGuids.Contains(dto.Guid)) continue;
                        var dtoMb = EquipmentTable.GetById(dto.EquipmentId);
                        if (dtoMb == null || !Fits(dtoMb)) continue;

                        var simulated = CloneEquipment(dto);
                        simulated.CharacterGuid = character.Guid;
                        InheritFrom(simulated, current);
                        var next = ReplaceSlot(plannedEquip[character.Guid], slot, simulated);
                        var power = PowerAt(i, next);
                        var gain = power - basePower;
                        if (gain > 0 && (best == null || gain > best.Value.Gain))
                        {
                            best = (i, new Candidate(dtoMb, dto, false), gain, power);
                        }
                    }

                    foreach (var (itemId, count) in stackCounts)
                    {
                        if (count <= 0) continue;
                        var itemMb = EquipmentTable.GetById(itemId);
                        if (itemMb == null || !Fits(itemMb)) continue;

                        var simulated = new UserEquipmentDtoInfo
                        {
                            Guid = string.Empty,
                            CharacterGuid = character.Guid,
                            EquipmentId = itemId
                        };
                        InheritFrom(simulated, current);
                        var next = ReplaceSlot(plannedEquip[character.Guid], slot, simulated);
                        var power = PowerAt(i, next);
                        var gain = power - basePower;
                        if (gain > 0 && (best == null || gain > best.Value.Gain))
                        {
                            best = (i, new Candidate(itemMb, null, true), gain, power);
                        }
                    }
                }

                if (best == null) break;

                var bestValue = best.Value;
                var characterIndex = bestValue.Index;
                var characterInfo = team[characterIndex];
                var slotCurrent = plannedEquip[characterInfo.Guid]
                    .FirstOrDefault(e => EquipmentTable.GetById(e.EquipmentId)?.SlotType == slot);
                var candidate = bestValue.Candidate;
                var candidateMb = candidate.Mb;

                UserEquipmentDtoInfo plannedItem;
                string? newGuid;
                if (candidate.FromStack)
                {
                    plannedItem = new UserEquipmentDtoInfo
                    {
                        Guid = string.Empty,
                        CharacterGuid = characterInfo.Guid,
                        EquipmentId = candidateMb.Id
                    };
                    stackCounts[candidateMb.Id] = stackCounts.GetValueOrDefault(candidateMb.Id) - 1;
                    newGuid = null;
                }
                else
                {
                    plannedItem = CloneEquipment(candidate.SourceDto!);
                    plannedItem.CharacterGuid = characterInfo.Guid;
                    usedFreeGuids.Add(plannedItem.Guid);
                    newGuid = plannedItem.Guid;
                }

                var isInherit = InheritFrom(plannedItem, slotCurrent);
                plannedEquip[characterInfo.Guid] = ReplaceSlot(plannedEquip[characterInfo.Guid], slot, plannedItem);
                changedCharSlots.Add((characterInfo.Guid, slot));

                changes.Add(new TeamPlanEquipmentChange(
                    characterInfo.Guid,
                    characterInfo.CharacterId,
                    CharName(characterInfo.CharacterId),
                    slot,
                    slotCurrent?.Guid,
                    slotCurrent?.EquipmentId ?? 0,
                    slotCurrent == null ? null : EquipName(slotCurrent.EquipmentId),
                    newGuid,
                    candidateMb.Id,
                    EquipName(candidateMb.Id),
                    isInherit,
                    bestValue.Gain));
            }
        }

        // 符石: 只往已解锁的空孔里塞，不动已有符石
        var spheresRemaining = data.UserItemDtoInfo
            .Where(d => d.ItemType == ItemType.Sphere && d.ItemCount > 0)
            .GroupBy(d => d.ItemId)
            .ToDictionary(g => g.Key, g => g.Sum(x => x.ItemCount));
        var sphereChanges = new List<TeamPlanSphereChange>();
        var memberSphereCounts = team.ToDictionary(c => c.Guid, _ => 0);

        if (!lockedSnapshotActive)
        foreach (var character in team)
        {
            foreach (var equipment in plannedEquip[character.Guid].OrderBy(e =>
                         (int) (EquipmentTable.GetById(e.EquipmentId)?.SlotType ?? 0)))
            {
                if (string.IsNullOrEmpty(equipment.Guid)) continue; // 道具栏叠放的装备还没实例化, 先不镶嵌
                var mb = EquipmentTable.GetById(equipment.EquipmentId);
                if (mb == null || equipment.SphereUnlockedCount <= 0) continue;

                var sphereIds = equipment.GetSphereIds();
                var usedCategories = sphereIds
                    .Where(id => id > 0)
                    .Select(id => SphereTable.GetById(id)?.CategoryId ?? 0)
                    .Where(id => id > 0)
                    .ToHashSet();
                var attackSlot = mb.SlotType is EquipmentSlotType.Weapon or EquipmentSlotType.Sub or EquipmentSlotType.Gauntlet;
                var addedNames = new List<string>();

                for (var i = 0; i < Math.Min(equipment.SphereUnlockedCount, 4); i++)
                {
                    if (sphereIds[i] > 0) continue;
                    var bestSphere = spheresRemaining
                        .Where(kv => kv.Value > 0)
                        .Select(kv => (Id: kv.Key, Mb: SphereTable.GetById(kv.Key)))
                        .Where(x => x.Mb != null
                                    && x.Mb.IsAttackType == attackSlot
                                    && !usedCategories.Contains(x.Mb.CategoryId))
                        .OrderByDescending(x => x.Mb!.Lv)
                        .ThenBy(x => x.Id)
                        .Select(x => (long?) x.Id)
                        .FirstOrDefault();
                    if (bestSphere == null) break;

                    sphereIds[i] = bestSphere.Value;
                    spheresRemaining[bestSphere.Value]--;
                    var sphereMb = SphereTable.GetById(bestSphere.Value)!;
                    usedCategories.Add(sphereMb.CategoryId);
                    addedNames.Add(TextResourceTable.Get(sphereMb.NameKey));
                }

                if (addedNames.Count == 0) continue;

                equipment.SphereId1 = sphereIds[0];
                equipment.SphereId2 = sphereIds[1];
                equipment.SphereId3 = sphereIds[2];
                equipment.SphereId4 = sphereIds[3];
                memberSphereCounts[character.Guid] += addedNames.Count;
                sphereChanges.Add(new TeamPlanSphereChange(
                    equipment.Guid,
                    character.CharacterId,
                    CharName(character.CharacterId),
                    equipment.EquipmentId,
                    EquipName(equipment.EquipmentId),
                    sphereIds[0], sphereIds[1], sphereIds[2], sphereIds[3],
                    addedNames));
            }
        }

        var plannedPower = Enumerable.Range(0, team.Count).Sum(i => PowerAt(i, plannedEquip[team[i].Guid]));

        // 升级建议 (只算预算, 不执行): 强化 + 开第一个符石孔; 装备锁定生效时不计算
        var upgrades = lockedSnapshotActive
            ? new List<TeamPlanUpgrade>()
            : BuildUpgradeSuggestions(data, team, plannedEquip, spheresRemaining);

        var currentMembers = team.Select((c, i) => new TeamPlanMember(
            c.Guid,
            c.CharacterId,
            CharName(c.CharacterId),
            _tiers.GetTier(c.CharacterId),
            c.RarityFlags,
            data.GetEffectiveLevel(c),
            PowerAt(i, currentEquip[c.Guid]),
            PowerAt(i, plannedEquip[c.Guid]),
            changes.Count(x => x.CharacterGuid == c.Guid),
            memberSphereCounts.GetValueOrDefault(c.Guid))).ToList();

        var lockedGuids = data.LockedUserEquipmentDtoInfoListMap?.Values
            .Where(list => list != null)
            .SelectMany(list => list!)
            .Where(e => !string.IsNullOrEmpty(e.Guid))
            .Select(e => e.Guid)
            .ToHashSet() ?? new HashSet<string>();
        var touchedLocked = changes
            .Select(c => c.NewEquipmentGuid)
            .Where(guid => !string.IsNullOrEmpty(guid) && lockedGuids.Contains(guid!))
            .Distinct()
            .Count();
        if (touchedLocked > 0)
            notes.Add($"有 {touchedLocked} 件准备换上的装备同时被装备固定快照引用；换装不会影响已经锁定的快照");

        return new TeamPlan(
            currentMembers,
            changes,
            sphereChanges,
            upgrades,
            currentPower,
            plannedPower,
            plannedPower - currentPower,
            notes);
    }

    private List<TeamPlanUpgrade> BuildUpgradeSuggestions(
        UserSyncData data,
        List<UserCharacterDtoInfo> team,
        Dictionary<string, List<UserEquipmentDtoInfo>> plannedEquip,
        Dictionary<long, long> spheresRemaining)
    {
        var upgrades = new List<TeamPlanUpgrade>();
        var teamGuids = team.Select(c => c.Guid).ToHashSet();
        var ownerByEquipmentGuid = new Dictionary<string, string>();
        foreach (var (characterGuid, equips) in plannedEquip)
        {
            if (!teamGuids.Contains(characterGuid)) continue;
            var member = team.FirstOrDefault(c => c.Guid == characterGuid);
            var characterName = member == null ? string.Empty : CharName(member.CharacterId);
            foreach (var eq in equips)
            {
                if (!string.IsNullOrEmpty(eq.Guid))
                    ownerByEquipmentGuid[eq.Guid] = characterName;
            }
        }
        string OwnerName(string equipmentGuid) =>
            ownerByEquipmentGuid.TryGetValue(equipmentGuid, out var name) ? name : string.Empty;

        var remaining = new Dictionary<(ItemType, long), long>();
        foreach (var item in data.UserItemDtoInfo)
        {
            var key = (item.ItemType, item.ItemId);
            remaining[key] = remaining.GetValueOrDefault(key) + item.ItemCount;
        }

        long Owned(ItemType type, long id, bool fromOriginal = true)
        {
            if (fromOriginal)
                return data.UserItemDtoInfo.Where(d => d.ItemType == type && d.ItemId == id).Sum(d => d.ItemCount);
            return remaining.GetValueOrDefault((type, id));
        }

        bool CanAfford(IEnumerable<UserItem> cost) =>
            cost.All(i => i.ItemCount <= 0 || remaining.GetValueOrDefault((i.ItemType, i.ItemId)) >= i.ItemCount);

        void Spend(IEnumerable<UserItem> cost)
        {
            foreach (var item in cost)
            {
                if (item.ItemCount <= 0) continue;
                remaining[(item.ItemType, item.ItemId)] =
                    remaining.GetValueOrDefault((item.ItemType, item.ItemId)) - item.ItemCount;
            }
        }

        // 1) 强化: 和 AutoReinforceTeamHandler 一样, 每次挑强化等级最低的一件 +1
        var equipmentList = plannedEquip
            .Where(kv => teamGuids.Contains(kv.Key))
            .SelectMany(kv => kv.Value)
            .Where(e => !string.IsNullOrEmpty(e.Guid) && !IsSynchroLocked(e))
            .Select(CloneEquipment)
            .ToList();
        var startLevels = equipmentList.ToDictionary(e => e.Guid, e => e.ReinforcementLv);
        var spentByGuid = new Dictionary<string, List<UserItem>>();
        var blockedTargets = new List<(string Target, List<UserItem> Cost)>();

        for (var step = 0; step < MaxReinforceSteps; step++)
        {
            var next = equipmentList
                .Where(e =>
                {
                    var mb = EquipmentTable.GetById(e.EquipmentId);
                    return mb != null && mb.EquipmentLv > e.ReinforcementLv;
                })
                .MinBy(e => e.ReinforcementLv);
            if (next == null) break;

            var nextMb = EquipmentTable.GetById(next.EquipmentId)!;
            var material = EquipmentReinforcementMaterialTable.GetArray()
                .FirstOrDefault(d => d.ReinforcementLevel == next.ReinforcementLv + 1);
            if (material == null) break;
            var cost = (nextMb.SlotType == EquipmentSlotType.Weapon
                ? material.WeaponRequiredItemList
                : material.OthersRequiredItemList).ToList();
            if (!CanAfford(cost))
            {
                if (blockedTargets.All(x => x.Target != next.Guid))
                    blockedTargets.Add((next.Guid, cost));
                break;
            }

            Spend(cost);
            next.ReinforcementLv++;
            if (!spentByGuid.TryGetValue(next.Guid, out var list))
                spentByGuid[next.Guid] = list = new List<UserItem>();
            foreach (var item in cost)
            {
                var existing = list.FirstOrDefault(x => x.ItemType == item.ItemType && x.ItemId == item.ItemId);
                if (existing == null) list.Add(new UserItem {ItemType = item.ItemType, ItemId = item.ItemId, ItemCount = item.ItemCount});
                else existing.ItemCount += item.ItemCount;
            }
        }

        foreach (var equipment in equipmentList)
        {
            if (!spentByGuid.TryGetValue(equipment.Guid, out var spent)) continue;
            var from = startLevels[equipment.Guid];
            var to = equipment.ReinforcementLv;
            var items = spent.Select(i => new TeamPlanItem(
                i.ItemType, i.ItemId, ItemUtil.GetItemName(i.ItemType, i.ItemId),
                i.ItemCount, Owned(i.ItemType, i.ItemId), Owned(i.ItemType, i.ItemId) >= i.ItemCount)).ToList();
            upgrades.Add(new TeamPlanUpgrade(
                "Reinforce",
                OwnerName(equipment.Guid),
                EquipName(equipment.EquipmentId),
                $"强化 +{from} → +{to}",
                items,
                true));
        }

        foreach (var (targetGuid, cost) in blockedTargets)
        {
            var equipment = equipmentList.FirstOrDefault(e => e.Guid == targetGuid);
            if (equipment == null) continue;
            var items = cost.Select(i => new TeamPlanItem(
                i.ItemType, i.ItemId, ItemUtil.GetItemName(i.ItemType, i.ItemId),
                i.ItemCount, remaining.GetValueOrDefault((i.ItemType, i.ItemId)),
                remaining.GetValueOrDefault((i.ItemType, i.ItemId)) >= i.ItemCount)).ToList();
            upgrades.Add(new TeamPlanUpgrade(
                "MissingMaterials",
                OwnerName(equipment.Guid),
                EquipName(equipment.EquipmentId),
                $"下一级强化 (+{equipment.ReinforcementLv + 1}) 材料不足",
                items,
                false));
        }

        // 2) 符石孔: 只有存在可镶嵌符石时才建议开第一个孔, 并明确标出将镶嵌的符石
        var goldKey = (ItemType.Gold, 1L);
        foreach (var equipment in equipmentList.Where(e => e.SphereUnlockedCount == 0))
        {
            var mb = EquipmentTable.GetById(equipment.EquipmentId);
            if (mb == null || mb.GoldRequiredToOpeningFirstSphereSlot <= 0) continue;

            var attackSlot = mb.SlotType is EquipmentSlotType.Weapon or EquipmentSlotType.Sub or EquipmentSlotType.Gauntlet;
            var bestSphere = spheresRemaining
                .Where(kv => kv.Value > 0)
                .Select(kv => (Id: kv.Key, Mb: SphereTable.GetById(kv.Key)))
                .Where(x => x.Mb != null && x.Mb.IsAttackType == attackSlot)
                .OrderByDescending(x => x.Mb!.Lv)
                .ThenBy(x => x.Id)
                .FirstOrDefault();
            if (bestSphere.Mb == null) continue;

            var sphereId = bestSphere.Id;
            var sphereMb = bestSphere.Mb!;
            var sphereOwned = Owned(ItemType.Sphere, sphereId);
            if (sphereOwned <= 0) continue;
            spheresRemaining[sphereId]--;

            var sphereName = TextResourceTable.Get(sphereMb.NameKey);
            var cost = mb.GoldRequiredToOpeningFirstSphereSlot;
            var canAfford = remaining.GetValueOrDefault(goldKey) >= cost;
            if (canAfford) remaining[goldKey] = remaining.GetValueOrDefault(goldKey) - cost;

            upgrades.Add(new TeamPlanUpgrade(
                "UnlockSphereSlot",
                OwnerName(equipment.Guid),
                EquipName(equipment.EquipmentId),
                $"解锁第 1 个符石孔（铜货 {cost:N0}）→ 镶嵌 {sphereName}（Lv{sphereMb.Lv}）",
                new List<TeamPlanItem>
                {
                    new(ItemType.Gold, 1, ItemUtil.GetItemName(ItemType.Gold, 1), cost, Owned(ItemType.Gold, 1),
                        canAfford),
                    new(ItemType.Sphere, sphereId, sphereName, 1, sphereOwned, sphereOwned >= 1)
                },
                canAfford));
        }

        return upgrades;
    }

    private static List<UserEquipmentDtoInfo> ReplaceSlot(
        List<UserEquipmentDtoInfo> equips,
        EquipmentSlotType slot,
        UserEquipmentDtoInfo replacement)
    {
        var next = equips
            .Where(e => EquipmentTable.GetById(e.EquipmentId)?.SlotType != slot)
            .ToList();
        next.Add(replacement);
        return next;
    }

    private static string ElementName(ElementType element) => TextResourceTable.Get($"[ElementType{element}]");

    private static UserEquipmentDtoInfo CloneEquipment(UserEquipmentDtoInfo source) => new(source);

    /// <summary>换装继承: 新装备没强化过时继承旧装备的强化/神装/符石 (对应官方 IsInherit + 全选继承项)</summary>
    private static bool InheritFrom(UserEquipmentDtoInfo target, UserEquipmentDtoInfo? source)
    {
        if (source == null || target.ReinforcementLv != 0) return false;
        target.ReinforcementLv = source.ReinforcementLv;
        target.LegendSacredTreasureLv = source.LegendSacredTreasureLv;
        target.LegendSacredTreasureExp = source.LegendSacredTreasureExp;
        target.MatchlessSacredTreasureLv = source.MatchlessSacredTreasureLv;
        target.MatchlessSacredTreasureExp = source.MatchlessSacredTreasureExp;
        target.SphereUnlockedCount = source.SphereUnlockedCount;
        target.SphereId1 = source.SphereId1;
        target.SphereId2 = source.SphereId2;
        target.SphereId3 = source.SphereId3;
        target.SphereId4 = source.SphereId4;
        return true;
    }

    private static bool IsSynchroLocked(UserEquipmentDtoInfo equipment) =>
        equipment.SetBaseSynchroGroupId > 0 || equipment.BeforeSynchroEquipmentId > 0;
}

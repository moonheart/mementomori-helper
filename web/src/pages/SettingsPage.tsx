import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { PageHeader } from '@/components/layout/PageHeader';
import { User, Settings, Swords, Users, ShoppingBag, Loader2, Copy, ClipboardPaste, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { create } from 'zustand';
import { AccountPickerDialog } from '@/components/settings/AccountPickerDialog';
import { useAccountStore } from '@/store/accountStore';
import { settingsApi } from '@/api/settings-service';
import { useToast } from '@/hooks/use-toast';
import { useTranslation } from '@/hooks/useTranslation';

// 导入生成的配置类型
import { AutoJobModel } from '@/api/generated/autoJobModel';
import { PvpOption } from '@/api/generated/pvpOption';
import { DungeonBattleConfig } from '@/api/generated/dungeonBattleConfig';
import { FriendManageOption } from '@/api/generated/friendManageOption';
import { LocalRaidConfig } from '@/api/generated/localRaidConfig';
import { BountyQuestOption } from '@/api/generated/bountyQuestOption';
import { BountyQuestAutoConfig } from '@/api/generated/bountyQuestAutoConfig';
import { ShopConfig } from '@/api/generated/shopConfig';
import { GachaConfigModel } from '@/api/generated/gachaConfigModel';
import { ItemsConfig } from '@/api/generated/itemsConfig';
import { GuildTowerOption } from '@/api/generated/guildTowerOption';

// 导入子模块组件
import { AutomationSection } from '@/components/settings/AutomationSection';
import { BattleSection } from '@/components/settings/BattleSection';
import { SocialSection } from '@/components/settings/SocialSection';
import { ResourceSection } from '@/components/settings/ResourceSection';
import { MiscSection } from '@/components/settings/MiscSection';

/** 复制下来的整套设置 (只在内存里, 换页面也还在, 刷新就没了) */
type SettingsClip = { fromId: number; fromName: string; values: Record<string, object> };
const useSettingsClipboard = create<{ clip: SettingsClip | null; setClip: (clip: SettingsClip) => void }>((set) => ({
    clip: null,
    setClip: (clip) => set({ clip }),
}));

export function SettingsPage() {
    const { currentAccountId, accounts } = useAccountStore();
    const { toast } = useToast();
    const { t } = useTranslation();
    const [searchParams, setSearchParams] = useSearchParams();
    const validTabs = ['automation', 'battle', 'resources', 'social', 'account'];
    const rawTab = searchParams.get('tab');
    const activeTab = rawTab && validTabs.includes(rawTab) ? rawTab : 'automation';
    const [loading, setLoading] = useState(false);
    // 显示/编辑的账户 (默认是当前账户, 但不会切换全局账户) + 同时编辑的其他账户
    const [viewId, setViewId] = useState<number | null>(currentAccountId);
    const [alsoIds, setAlsoIds] = useState<number[]>([]);
    useEffect(() => { setViewId(currentAccountId); setAlsoIds([]); }, [currentAccountId]);
    const accountName = (id: number) => accounts.find(a => a.userId === id)?.name || t('SETTINGS_ACCOUNT_FALLBACK', [id]);
    const [picker, setPicker] = useState<'also' | 'paste' | null>(null);
    const { clip, setClip } = useSettingsClipboard();

    // 各模块配置状态
    const [autoJob, setAutoJob] = useState<AutoJobModel>(() => ({ ...new AutoJobModel() }));
    const [battleLeague, setBattleLeague] = useState<PvpOption>(() => ({ ...new PvpOption() }));
    const [legendLeague, setLegendLeague] = useState<PvpOption>(() => ({ ...new PvpOption() }));
    const [dungeonBattle, setDungeonBattle] = useState<DungeonBattleConfig>(() => ({ ...new DungeonBattleConfig() }));
    const [friendManage, setFriendManage] = useState<FriendManageOption>(() => ({ ...new FriendManageOption() }));
    const [localRaid, setLocalRaid] = useState<LocalRaidConfig>(() => ({ ...new LocalRaidConfig() }));
    const [bountyQuest, setBountyQuest] = useState<BountyQuestOption>(() => ({ ...new BountyQuestOption() }));
    const [bountyQuestAuto, setBountyQuestAuto] = useState<BountyQuestAutoConfig>(() => ({ ...new BountyQuestAutoConfig() }));
    const [shop, setShop] = useState<ShopConfig>(() => ({ ...new ShopConfig() }));
    const [gacha, setGacha] = useState<GachaConfigModel>(() => ({ ...new GachaConfigModel() }));
    const [items, setItems] = useState<ItemsConfig>(() => ({ ...new ItemsConfig() }));
    const [guildTower, setGuildTower] = useState<GuildTowerOption>(() => ({ ...new GuildTowerOption() }));

    // 加载配置数据
    // 切换查看的账户时, 慢回来的旧账户数据不能盖掉新账户的 (不然改一下就把旧账户的设置存到新账户)
    const loadSeq = useRef(0);
    const loadSettings = useCallback(async (userId: number) => {
        const seq = ++loadSeq.current;
        setLoading(true);
        try {
            const [
                autoJobData,
                battleLeagueData,
                legendLeagueData,
                dungeonBattleData,
                friendManageData,
                localRaidData,
                bountyQuestData,
                bountyQuestAutoData,
                shopData,
                gachaData,
                itemsData,
                guildTowerData
            ] = await Promise.all([
                settingsApi.getSetting<AutoJobModel>(userId, 'autojob'),
                settingsApi.getSetting<PvpOption>(userId, 'battleleague'),
                settingsApi.getSetting<PvpOption>(userId, 'legendleague'),
                settingsApi.getSetting<DungeonBattleConfig>(userId, 'dungeonbattle'),
                settingsApi.getSetting<FriendManageOption>(userId, 'friendmanage'),
                settingsApi.getSetting<LocalRaidConfig>(userId, 'localraid'),
                settingsApi.getSetting<BountyQuestOption>(userId, 'bountyquest'),
                settingsApi.getSetting<BountyQuestAutoConfig>(userId, 'bountyquestauto'),
                settingsApi.getSetting<ShopConfig>(userId, 'shop'),
                settingsApi.getSetting<GachaConfigModel>(userId, 'gachaconfig'),
                settingsApi.getSetting<ItemsConfig>(userId, 'items'),
                settingsApi.getSetting<GuildTowerOption>(userId, 'guildtower')
            ]);
            if (seq !== loadSeq.current) return;

            if (autoJobData) setAutoJob(autoJobData);
            if (battleLeagueData) setBattleLeague(battleLeagueData);
            if (legendLeagueData) setLegendLeague(legendLeagueData);
            if (dungeonBattleData) setDungeonBattle(dungeonBattleData);
            if (friendManageData) setFriendManage(friendManageData);
            if (localRaidData) setLocalRaid(localRaidData);
            if (bountyQuestData) setBountyQuest(bountyQuestData);
            if (bountyQuestAutoData) setBountyQuestAuto(bountyQuestAutoData);
            if (shopData) setShop(shopData);
            if (gachaData) setGacha(gachaData);
            if (itemsData) setItems(itemsData);
            if (guildTowerData) setGuildTower(guildTowerData);

        } catch (error) {
            console.error('Failed to load settings:', error);
            toast({
                variant: 'destructive',
                title: t('SETTINGS_LOAD_FAILED_TITLE'),
                description: t('SETTINGS_LOAD_FAILED_DESC')
            });
        } finally {
            if (seq === loadSeq.current) setLoading(false);
        }
    }, [t, toast]);

    useEffect(() => {
        if (viewId) {
            loadSettings(viewId);
        }
    }, [viewId, loadSettings]);

    const values: Record<string, object> = {
        autojob: autoJob, battleleague: battleLeague, legendleague: legendLeague, dungeonbattle: dungeonBattle,
        friendmanage: friendManage, localraid: localRaid, bountyquest: bountyQuest, bountyquestauto: bountyQuestAuto,
        shop, gachaconfig: gacha, items, guildtower: guildTower
    };
    // 保存时要和改之前的值比较 (setState 之后这次渲染还没更新, 所以存一份)
    const valuesRef = useRef(values);
    valuesRef.current = values;

    // 保存配置处理: 显示的账户整项保存; 同时编辑的账户只覆盖这次改动的字段, 其他字段保留它们自己的
    const alsoChain = useRef<Promise<unknown>>(Promise.resolve());
    const handleSave = async (key: string, value: unknown, fields?: string[]) => {
        if (!viewId) return;
        const prev = valuesRef.current[key] as Record<string, unknown> | undefined;
        try {
            await settingsApi.saveSetting(viewId, key, value);
            const next = value as Record<string, unknown>;
            // 粘贴时传入粘贴的字段 (全部写过去); 普通编辑时只写改了的字段
            const changed = fields ?? Object.keys(next).filter(f => JSON.stringify(next[f]) !== JSON.stringify(prev?.[f]));
            if (changed.length > 0 && alsoIds.length > 0) {
                // 一个接一个: 两次快速修改并行 "读-合并-写" 的话, 后写的会把前一次改的字段覆盖回去
                const run = alsoChain.current.then(() => Promise.all(alsoIds.map(async (id) => {
                    const current = await settingsApi.getSetting<Record<string, unknown>>(id, key);
                    const patch = Object.fromEntries(changed.map(f => [f, next[f]]));
                    await settingsApi.saveSetting(id, key, { ...current, ...patch });
                })));
                alsoChain.current = run.catch(() => undefined);
                await run;
            }
            toast({
                title: t('SETTINGS_SAVE_SUCCESS_TITLE'),
                description: t('SETTINGS_SAVE_SUCCESS_DESC', [key]),
            });
        } catch (error) {
            console.error(`Failed to save setting ${key}:`, error);
            toast({
                variant: 'destructive',
                title: t('SETTINGS_SAVE_FAILED_TITLE'),
                description: t('SETTINGS_SAVE_FAILED_DESC', [key])
            });
        }
    };

    const copyAll = () => {
        if (!viewId) return;
        setClip({ fromId: viewId, fromName: accountName(viewId), values: structuredClone(valuesRef.current) });
        toast({ title: t('SETTINGS_CLIP_COPIED', [accountName(viewId)]) });
    };

    // 粘贴 = 整套设置覆盖过去 (今日悬赏刷新次数由后端保留)
    const pasteTo = async (ids: number[]) => {
        if (!clip) return;
        try {
            await Promise.all(ids.flatMap(id => Object.entries(clip.values).map(([key, value]) => settingsApi.saveSetting(id, key, value))));
            toast({ title: t('SETTINGS_CLIP_PASTED', [ids.length]) });
            if (viewId && ids.includes(viewId)) loadSettings(viewId);
        } catch (error) {
            console.error('Failed to paste settings:', error);
            toast({ variant: 'destructive', title: t('SETTINGS_CLIP_PASTE_FAILED') });
        }
    };

    if (!currentAccountId || !viewId) {
        return (
            <div className="flex h-[450px] items-center justify-center">
                <Card className="w-[420px]">
                    <CardHeader className="text-center">
                        <CardTitle>{t('SETTINGS_NO_ACCOUNT_TITLE')}</CardTitle>
                        <CardDescription>{t('SETTINGS_NO_ACCOUNT_DESC')}</CardDescription>
                    </CardHeader>
                </Card>
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-[1400px] space-y-4 pb-12">
            <PageHeader title={t('[MenuSettingButton]')} />
            <div className="flex flex-wrap items-center justify-end gap-2">
                {loading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
                <span className="text-sm text-muted-foreground">{t('SETTINGS_CONFIGURING_ACCOUNT')}:</span>
                <Select value={String(viewId)} onValueChange={(v) => { const id = Number(v); setViewId(id); setAlsoIds(ids => ids.filter(x => x !== id)); }}>
                    <SelectTrigger className="h-9 w-auto min-w-[140px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        {accounts.map(a => <SelectItem key={a.userId} value={String(a.userId)}>{accountName(a.userId)}</SelectItem>)}
                    </SelectContent>
                </Select>
                {accounts.length > 1 && (
                    <Button variant="outline" size="sm" className="h-9" onClick={() => setPicker('also')}>
                        <UsersRound className="mr-2 h-4 w-4" />
                        {alsoIds.length ? t('SETTINGS_ALSO_EDIT_COUNT', [alsoIds.length]) : t('SETTINGS_ALSO_EDIT')}
                    </Button>
                )}
                <Button variant="outline" size="sm" className="h-9" onClick={copyAll} disabled={loading}>
                    <Copy className="mr-2 h-4 w-4" />
                    {t('SETTINGS_CLIP_COPY')}
                </Button>
                <Button variant="outline" size="sm" className="h-9" disabled={!clip || accounts.length < 2}
                    title={clip ? t('SETTINGS_CLIP_FROM', [clip.fromName]) : undefined} onClick={() => setPicker('paste')}>
                    <ClipboardPaste className="mr-2 h-4 w-4" />
                    {t('SETTINGS_CLIP_PASTE')}
                </Button>
            </div>
            {alsoIds.length > 0 && (
                <p className="rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
                    {t('SETTINGS_MULTI_EDIT_NOTICE', [alsoIds.map(accountName).join(', ')])}
                </p>
            )}

            <p className="rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                {t('SETTINGS_DEFAULT_OVERRIDE_NOTICE')}
            </p>

            <Tabs
                value={activeTab}
                onValueChange={(v) => setSearchParams(v === 'automation' ? {} : { tab: v }, { replace: true })}
                className="w-full"
            >
                <TabsList className="flex h-auto w-full max-w-3xl flex-wrap justify-start sm:grid sm:grid-cols-5">
                    <TabsTrigger value="automation">
                        <Settings className="mr-2 h-4 w-4" />
                        {t('SETTINGS_TAB_AUTOMATION')}
                    </TabsTrigger>
                    <TabsTrigger value="battle">
                        <Swords className="mr-2 h-4 w-4" />
                        {t('SETTINGS_TAB_BATTLE')}
                    </TabsTrigger>
                    <TabsTrigger value="resources">
                        <ShoppingBag className="mr-2 h-4 w-4" />
                        {t('SETTINGS_TAB_RESOURCES')}
                    </TabsTrigger>
                    <TabsTrigger value="social">
                        <Users className="mr-2 h-4 w-4" />
                        {t('SETTINGS_TAB_SOCIAL')}
                    </TabsTrigger>
                    <TabsTrigger value="account">
                        <User className="mr-2 h-4 w-4" />
                        {t('SETTINGS_TAB_ACCOUNT')}
                    </TabsTrigger>
                </TabsList>

                <div className="mt-6">
                    <TabsContent value="automation">
                        <AutomationSection 
                            accountId={viewId}
                            config={autoJob} 
                            onChange={(cfg) => { setAutoJob(cfg); handleSave('autojob', cfg); }}
                            onResetCron={(key) => {
                                const defaultModel = new AutoJobModel();
                                const newCfg = { ...autoJob, [key]: defaultModel[key as keyof AutoJobModel] };
                                setAutoJob(newCfg as AutoJobModel);
                                handleSave('autojob', newCfg);
                            }}
                        />
                    </TabsContent>

                    <TabsContent value="battle">
                        <BattleSection 
                            battleLeague={battleLeague}
                            legendLeague={legendLeague}
                            dungeonBattle={dungeonBattle}
                            onUpdatePvp={(key, cfg) => {
                                if (key === 'battleLeague') {
                                    setBattleLeague(cfg);
                                    handleSave('battleleague', cfg);
                                } else {
                                    setLegendLeague(cfg);
                                    handleSave('legendleague', cfg);
                                }
                            }}
                            onUpdateDungeon={(cfg) => {
                                setDungeonBattle(cfg);
                                handleSave('dungeonbattle', cfg);
                            }}
                        />
                    </TabsContent>

                    <TabsContent value="resources">
                        <ResourceSection 
                            accountId={viewId}
                            shop={shop}
                            gacha={gacha}
                            items={items}
                            onUpdateShop={(cfg) => { setShop(cfg); handleSave('shop', cfg); }}
                            onUpdateGacha={(cfg) => { setGacha(cfg); handleSave('gachaconfig', cfg); }}
                            onUpdateItems={(cfg) => { setItems(cfg); handleSave('items', cfg); }}
                        />
                    </TabsContent>

                    <TabsContent value="social">
                        <SocialSection
                            friendManage={friendManage}
                            localRaid={localRaid}
                            bountyQuest={bountyQuest}
                            bountyQuestAuto={bountyQuestAuto}
                            onUpdateFriends={(cfg) => { setFriendManage(cfg); handleSave('friendmanage', cfg); }}
                            onUpdateLocalRaid={(cfg) => { setLocalRaid(cfg); handleSave('localraid', cfg); }}
                            onUpdateBounty={(cfg) => {
                                setBountyQuest(cfg.option);
                                handleSave('bountyquest', cfg.option);
                                setBountyQuestAuto(cfg.auto);
                                handleSave('bountyquestauto', cfg.auto);
                            }}
                        />
                    </TabsContent>

                    <TabsContent value="account">
                        <MiscSection
                            guildTower={guildTower}
                            onUpdateGuildTower={(cfg) => { setGuildTower(cfg); handleSave('guildtower', cfg); }}
                        />
                    </TabsContent>
                </div>
            </Tabs>

            <AccountPickerDialog
                open={picker === 'also'}
                onOpenChange={(o) => !o && setPicker(null)}
                title={t('SETTINGS_ALSO_EDIT')}
                description={t('SETTINGS_ALSO_EDIT_DESC', [accountName(viewId)])}
                confirmLabel={t('SETTINGS_PICK_OK')}
                accounts={accounts.filter(a => a.userId !== viewId).map(a => ({ userId: a.userId, name: accountName(a.userId) }))}
                initial={alsoIds}
                allowEmpty
                onConfirm={setAlsoIds}
            />
            <AccountPickerDialog
                open={picker === 'paste'}
                onOpenChange={(o) => !o && setPicker(null)}
                title={t('SETTINGS_CLIP_PASTE')}
                description={t('SETTINGS_CLIP_PASTE_DESC', [clip?.fromName ?? ''])}
                confirmLabel={t('SETTINGS_CLIP_PASTE')}
                accounts={accounts.filter(a => a.userId !== clip?.fromId).map(a => ({ userId: a.userId, name: accountName(a.userId) }))}
                initial={[]}
                onConfirm={pasteTo}
            />
        </div>
    );
}

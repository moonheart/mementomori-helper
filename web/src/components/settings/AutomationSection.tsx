import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Separator } from '@/components/ui/separator';
import { RefreshCw, HelpCircle, Play, Loader2 } from 'lucide-react';
import { CronPicker } from './CronPicker';
import { AutoJobModel } from '@/api/generated/autoJobModel';
import { useLocalizationStore } from '@/store/localization-store';
import { useAccountStore } from '@/store/accountStore';
import { jobsApi } from '@/api/jobs-service';
import { useToast } from '@/hooks/use-toast';

interface AutomationSectionProps {
    /** 设置页正在显示的账户 (可能不是当前账户) */
    accountId?: number;
    config: AutoJobModel;
    onChange: (config: AutoJobModel) => void;
    onResetCron: (key: keyof AutoJobModel) => void;
}


// 简单开关配置（没有 Cron）
const simpleSwitches = [
    { key: 'disableAll', labelKey: 'AUTO_SIMPLE_DISABLE_ALL' },
    { key: 'autoDungeonBattle', labelKey: 'AUTO_SIMPLE_DUNGEON' },
    { key: 'autoUseItems', labelKey: 'AUTO_SIMPLE_USE_ITEMS' },
    { key: 'autoFreeGacha', labelKey: 'AUTO_SIMPLE_FREE_GACHA' },
    { key: 'autoRankUpCharacter', labelKey: 'AUTO_SIMPLE_RANK_UP_CHARACTER' },
] as const;

// 带 Cron 的配置项
const cronItems = [
    { switchKey: 'autoPvp', cronKey: 'pvpJobCron', labelKey: 'AUTO_CRON_PVP' },
    { switchKey: 'autoLegendLeague', cronKey: 'legendLeagueJobCron', labelKey: 'AUTO_CRON_LEGEND_LEAGUE' },
    { switchKey: 'autoLocalRaid', cronKey: 'autoLocalRaidJobCron', labelKey: 'AUTO_CRON_LOCAL_RAID' },
    { switchKey: 'autoBuyShopItem', cronKey: 'autoBuyShopItemJobCron', labelKey: 'AUTO_CRON_BUY_SHOP_ITEM' },
    { switchKey: 'autoChangeGachaRelic', cronKey: 'autoChangeGachaRelicJobCron', labelKey: 'AUTO_CRON_CHANGE_GACHA_RELIC' },
    { switchKey: 'autoDrawGachaRelic', cronKey: 'autoDrawGachaRelicJobCron', labelKey: 'AUTO_CRON_DRAW_GACHA_RELIC' },
    { switchKey: 'autoOpenGuildRaid', cronKey: 'guildRaidBossReleaseCron', labelKey: 'AUTO_CRON_OPEN_GUILD_RAID' },
] as const;

// Not scheduled; only run from the button (the old version's quick actions)
const manualActions = ['BountyQuestRemake', 'LegendInheritance', 'MatchlessInheritance', 'UseFriendCode'];

// 独立的 Cron 配置（没有对应的开关）
const standaloneCrons = [
    { key: 'dailyJobCron', labelKey: 'AUTO_STANDALONE_DAILY' },
    { key: 'hourlyJobCron', labelKey: 'AUTO_STANDALONE_HOURLY' },
] as const;

export function AutomationSection({ accountId, config, onChange, onResetCron }: AutomationSectionProps) {
    const { t } = useLocalizationStore();
    const currentAccountId = useAccountStore().currentAccountId;
    const runAccountId = accountId ?? currentAccountId;
    const { toast } = useToast();
    const [running, setRunning] = useState<string | null>(null);

    const runNow = async (actionKey: string) => {
        if (!runAccountId || running) return;
        setRunning(actionKey);
        try {
            await jobsApi.runAction(runAccountId, actionKey);
            toast({ title: t('AUTO_RUN_NOW_DONE', [t(`ACTION_${actionKey}`)]) });
        } catch (error) {
            console.error('Run action failed:', error);
            toast({ variant: 'destructive', title: t('AUTOMATION_TRIGGER_FAILED'), description: t('AUTOMATION_TRIGGER_FAILED_DESC') });
        } finally {
            setRunning(null);
        }
    };

    const runButton = (actionKey: string) => (
        <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" title={t('AUTO_RUN_NOW')}
            disabled={!runAccountId || running !== null} onClick={() => runNow(actionKey)}>
            {running === actionKey ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
        </Button>
    );

    const handleSwitchChange = (key: keyof AutoJobModel, checked: boolean) => {
        onChange({ ...config, [key]: checked });
    };

    const handleCronChange = (key: keyof AutoJobModel, value: string) => {
        onChange({ ...config, [key]: value });
    };

    const handleActionToggle = (listKey: 'disabledDailyActions' | 'disabledHourlyActions', actionKey: string, enabled: boolean) => {
        const currentList = config[listKey] || [];
        let newList: string[];

        if (enabled) {
            newList = currentList.filter((k) => k !== actionKey);
        } else {
            newList = [...currentList, actionKey];
        }

        onChange({ ...config, [listKey]: newList });
    };

    // One switch for both jobs, so the raid team can be changed without the bot fighting first
    const guildRaidOn = !config.disabledDailyActions?.includes('GuildRaidBattle') && !config.disabledHourlyActions?.includes('GuildRaidBattle');
    const toggleGuildRaid = (on: boolean) => {
        const set = (list?: string[]) => [...(list ?? []).filter((k) => k !== 'GuildRaidBattle'), ...(on ? [] : ['GuildRaidBattle'])];
        onChange({ ...config, disabledDailyActions: set(config.disabledDailyActions), disabledHourlyActions: set(config.disabledHourlyActions) });
    };

    const renderActionList = (listKey: 'disabledDailyActions' | 'disabledHourlyActions') => {
        const disabledList = config[listKey] || [];
        const isDaily = listKey === 'disabledDailyActions';
        const defaultActions = isDaily
            ? ['DailyLoginBonus', 'VipDailyGift', 'MonthlyBoost', 'AutoBattleReward', 'FriendPointTransfer', 'PresentReceive', 'EquipmentReinforcement', 'BossQuickBattle', 'InfiniteTower', 'BossHighSpeedBattle', 'GvgReward', 'GuildCheckin', 'GuildRaidBattle', 'GuildTower', 'FriendManage', 'AchievementReward', 'BountyQuestReward', 'BountyQuestDispatch', 'DungeonBattle', 'MissionReward', 'AutoUseItems', 'FreeGacha', 'CharacterRankUp',
                // Freebies: claim-only rewards (character memories can be kept as a diamond reserve by turning it off)
                'CharacterStoryReward', 'FriendMissionReward', 'PanelBingoReward', 'PopularityVoteReward', 'RentalRaidShareReward', 'EquipmentSynchroMission']
            : ['DailyLoginBonus', 'BountyQuestDispatch', 'PresentReceive', 'AutoBattleReward', 'GuildRaidBattle', 'GuildTower', 'GvgReward', 'FriendPointTransfer', 'BountyQuestReward', 'MissionReward', 'FreeGacha', 'AutoUseItems', 'BookSortAuto'];

        return (
            <div className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                    {defaultActions.map((actionKey) => (
                        <div key={actionKey} className="flex items-center justify-between space-x-2 rounded-lg border p-2">
                            <Label htmlFor={`${listKey}-${actionKey}`} className="min-w-0 flex-1">
                                <span className="text-sm [overflow-wrap:anywhere]">{t(`ACTION_${actionKey}`)}</span>
                            </Label>
                            <div className="flex items-center gap-1">
                                {runButton(actionKey)}
                                <Switch
                                    id={`${listKey}-${actionKey}`}
                                    checked={!disabledList.includes(actionKey)}
                                    onCheckedChange={(checked) => handleActionToggle(listKey, actionKey, checked)}
                                />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );
    };

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                    <div>
                        <CardTitle>{t('AUTO_CONFIG_TITLE')}</CardTitle>
                        <CardDescription>{t('AUTO_CONFIG_DESC')}</CardDescription>
                    </div>
                    <Button variant="ghost" size="sm" asChild>
                        <a href="https://www.freeformatter.com/cron-expression-generator-quartz.html" target="_blank" rel="noreferrer">
                            <HelpCircle className="mr-2 h-4 w-4" />
                            {t('AUTO_CRON_HELP')}
                        </a>
                    </Button>
                </CardHeader>
                <CardContent className="space-y-6">
                    <div className="space-y-4">
                        <h4 className="text-sm font-semibold text-muted-foreground">{t('AUTO_BASIC_SWITCHES')}</h4>
                        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                            {simpleSwitches.map(({ key, labelKey }) => (
                                <div key={key} className="flex items-center justify-between space-x-2 rounded-lg border p-2">
                                    <Label htmlFor={key} className="min-w-0 flex-1">
                                        <span className="[overflow-wrap:anywhere]">{t(labelKey)}</span>
                                    </Label>
                                    <Switch
                                        id={key}
                                        checked={config[key] as boolean}
                                        onCheckedChange={(checked) => handleSwitchChange(key, checked)}
                                    />
                                </div>
                            ))}
                            <div className="flex items-center justify-between space-x-2 rounded-lg border p-2">
                                <Label htmlFor="guildRaidBattle">{t('ACTION_GuildRaidBattle')}</Label>
                                <Switch id="guildRaidBattle" checked={guildRaidOn} onCheckedChange={toggleGuildRaid} />
                            </div>
                        </div>
                    </div>

                    <Separator />

                    <div className="space-y-4">
                        <h4 className="text-sm font-semibold text-muted-foreground">{t('AUTO_CRON_TASKS')}</h4>
                        <div className="grid gap-4 sm:grid-cols-1 lg:grid-cols-2">
                            {cronItems.map(({ switchKey, cronKey, labelKey }) => (
                                <div key={switchKey} className="space-y-2 rounded-lg border p-3">
                                    <div className="flex items-center justify-between">
                                        <Label htmlFor={switchKey} className="font-medium">{t(labelKey)}</Label>
                                        <Switch
                                            id={switchKey}
                                            checked={config[switchKey] as boolean}
                                            onCheckedChange={(checked) => handleSwitchChange(switchKey, checked)}
                                        />
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <div className="flex-1">
                                            <CronPicker value={config[cronKey] as string} onChange={(v) => handleCronChange(cronKey, v)} />
                                        </div>
                                        <Button
                                            variant="outline"
                                            size="icon"
                                            onClick={() => onResetCron(cronKey)}
                                            title={t('AUTO_RESET_DEFAULT')}
                                        >
                                            <RefreshCw className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    <Separator />

                    <div className="space-y-4">
                        <h4 className="text-sm font-semibold text-muted-foreground">{t('AUTO_OTHER_SCHEDULES')}</h4>
                        <div className="grid gap-x-6 gap-y-4 lg:grid-cols-2">
                            {standaloneCrons.map(({ key, labelKey }) => (
                                <div key={key} className="space-y-2">
                                    <Label htmlFor={key} className="text-xs">{t(labelKey)}</Label>
                                    <div className="flex items-start gap-2">
                                        <div className="flex-1">
                                            <CronPicker value={config[key] as string} onChange={(v) => handleCronChange(key, v)} />
                                        </div>
                                        <Button
                                            variant="outline"
                                            size="icon"
                                            onClick={() => onResetCron(key)}
                                            title={t('AUTO_RESET_DEFAULT')}
                                        >
                                            <RefreshCw className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                    <div>
                        <CardTitle>{t('AUTO_TASK_ACTIONS_TITLE')}</CardTitle>
                        <CardDescription>{t('AUTO_TASK_ACTIONS_DESC')}</CardDescription>
                    </div>
                </CardHeader>
                <CardContent>
                    <Tabs defaultValue="daily" className="w-full">
                        <TabsList className="grid w-full grid-cols-3">
                            <TabsTrigger value="daily">{t('AUTO_DAILY_ACTIONS_TITLE')}</TabsTrigger>
                            <TabsTrigger value="hourly">{t('AUTO_HOURLY_ACTIONS_TITLE')}</TabsTrigger>
                            <TabsTrigger value="manual">{t('AUTO_MANUAL_ACTIONS_TITLE')}</TabsTrigger>
                        </TabsList>
                        <div className="mt-4">
                            <TabsContent value="daily" className="space-y-4">
                                {renderActionList('disabledDailyActions')}
                            </TabsContent>
                            <TabsContent value="hourly" className="space-y-4">
                                {renderActionList('disabledHourlyActions')}
                            </TabsContent>
                            <TabsContent value="manual" className="space-y-4">
                                <p className="text-sm text-muted-foreground">{t('AUTO_MANUAL_ACTIONS_DESC')}</p>
                                <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                                    {manualActions.map((actionKey) => (
                                        <div key={actionKey} className="flex items-center justify-between space-x-2 rounded-lg border p-2">
                                            <span className="min-w-0 text-sm [overflow-wrap:anywhere]">{t(`ACTION_${actionKey}`)}</span>
                                            {runButton(actionKey)}
                                        </div>
                                    ))}
                                </div>
                            </TabsContent>
                        </div>
                    </Tabs>
                </CardContent>
            </Card>
        </div>
    );
}

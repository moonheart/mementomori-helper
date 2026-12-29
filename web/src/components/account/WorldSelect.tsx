import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useTranslation } from '@/hooks/useTranslation';
import { accountApi, type WorldInfo } from '@/api/account-service';

/**
 * 同一个账号在多个世界各有一个角色: 选 bot 用哪一个 (切换后会重新登录, 之后也一直留在这个世界),
 * 或者让另一个世界的角色作为单独账户同时跑. 单独跑的账户 (pinned) 固定在自己的世界
 */
export function WorldSelect({ userId, currentWorldId, pinned, onSwitched }: { userId: number; currentWorldId?: number | null; pinned?: boolean; onSwitched: () => void }) {
    const { t } = useTranslation();
    const { toast } = useToast();
    const [worlds, setWorlds] = useState<WorldInfo[] | null>(null);
    const [busy, setBusy] = useState(false);

    // 打开下拉时才去拉列表 (要请求一次登录服务器)
    const load = async (open: boolean) => {
        if (!open || worlds) return;
        try {
            setWorlds(await accountApi.getWorlds(userId));
        } catch (e) {
            toast({ title: t('WORLD_LOAD_FAILED'), description: String(e), variant: 'destructive' });
        }
    };

    const change = async (value: string) => {
        // "also:6031" = 这个世界也同时跑
        const also = value.startsWith('also:');
        const worldId = Number(also ? value.slice(5) : value);
        if (worldId === currentWorldId) return;
        setBusy(true);
        try {
            // LoginAsync 出错时也是 200 + success=false
            const result = also ? await accountApi.addWorldAccount(userId, worldId) : await accountApi.switchWorld(userId, worldId);
            if (result.success) {
                toast({ title: t(also ? 'WORLD_ADDED_SEPARATE' : 'WORLD_SWITCHED', [worldId]) });
            } else {
                toast({ title: t('WORLD_SWITCH_FAILED'), description: result.message, variant: 'destructive' });
            }
            setWorlds(null);
            onSwitched();
        } catch (e) {
            toast({ title: t('WORLD_SWITCH_FAILED'), description: String(e), variant: 'destructive' });
        } finally {
            setBusy(false);
        }
    };

    const label = (w: WorldInfo) => `${t('[TitleWarningListWorld]')} ${w.worldId} · ${w.name} · Rank ${w.playerRank}`;

    if (pinned) {
        return <span className="rounded border px-2 py-1 text-xs" title={t('WORLD_PINNED')}>{t('[TitleWarningListWorld]')} {currentWorldId}</span>;
    }
    // 已经单独在跑的世界不能再切过去 / 再加一次
    const others = worlds?.filter(w => w.worldId !== currentWorldId && !w.separate) ?? [];

    return (
        <Select value={currentWorldId ? String(currentWorldId) : undefined} onValueChange={change} onOpenChange={load} disabled={busy}>
            <SelectTrigger className="h-8 w-auto min-w-40 gap-2 text-xs" aria-label={t('WORLD_SELECT')}>
                {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                <SelectValue placeholder={t('WORLD_SELECT')}>
                    {currentWorldId ? `${t('[TitleWarningListWorld]')} ${currentWorldId}` : undefined}
                </SelectValue>
            </SelectTrigger>
            <SelectContent>
                {worlds === null ? (
                    <div className="flex justify-center p-3"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></div>
                ) : (
                    <>
                        <SelectGroup>
                            <SelectLabel className="text-xs">{t('WORLD_SWITCH_TO')}</SelectLabel>
                            {worlds.map((w) => (
                                <SelectItem key={w.worldId} value={String(w.worldId)} disabled={w.separate}>
                                    {label(w)}{w.separate ? ` (${t('WORLD_RUNNING_SEPARATE')})` : ''}
                                </SelectItem>
                            ))}
                        </SelectGroup>
                        {others.length > 0 && (
                            <>
                                <SelectSeparator />
                                <SelectGroup>
                                    <SelectLabel className="text-xs">{t('WORLD_ALSO_RUN')}</SelectLabel>
                                    {others.map((w) => <SelectItem key={`also:${w.worldId}`} value={`also:${w.worldId}`}>+ {label(w)}</SelectItem>)}
                                </SelectGroup>
                            </>
                        )}
                    </>
                )}
            </SelectContent>
        </Select>
    );
}

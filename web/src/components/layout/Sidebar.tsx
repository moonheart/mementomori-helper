import { useEffect } from 'react';
import { X, Home, Users, Package, Boxes, ListTodo, ShoppingCart, Swords, Shield, MapPin, Settings, Sparkles, Mountain, Ghost, Bot, ScrollText, Rocket, Crown, BookOpen, ArrowRightLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Link, useLocation } from 'react-router-dom';
import { useLocalizationStore } from '@/store/localization-store';
import { useAccountStore } from '@/store/accountStore';

type NavItem = { titleKey: string; href: string; icon: React.ElementType };
type NavGroup = { id: string; labelKey: string; items: NavItem[] };

/** 按玩家任务分组的导航：总览 / 自动托管 / 养成 / 冒险 / 商店与社交 / 系统 */
export const NAV_GROUPS: NavGroup[] = [
    {
        id: 'overview',
        labelKey: 'NAV_GROUP_OVERVIEW',
        items: [
            { titleKey: 'NAV_TODAY', href: '/dashboard', icon: Home },
        ],
    },
    {
        id: 'automation',
        labelKey: 'NAV_GROUP_AUTOMATION',
        items: [
            { titleKey: 'SIDEBAR_AUTOMATION', href: '/automation', icon: Bot },
            { titleKey: 'SIDEBAR_AUTOPILOT', href: '/autopilot', icon: Rocket },
            { titleKey: 'SIDEBAR_TEAM_TIERS', href: '/team-tiers', icon: Crown },
        ],
    },
    {
        id: 'growth',
        labelKey: 'NAV_GROUP_GROWTH',
        items: [
            { titleKey: '[CommonFooterCharacterButtonLabel]', href: '/characters', icon: Users },
            { titleKey: '[DialogCommonFormationTitleCommon]', href: '/teams', icon: Users },
            { titleKey: '[ItemBoxTabEquipment]', href: '/equipment', icon: Package },
            { titleKey: '[CommonFooterItemBoxButtonLabel]', href: '/items', icon: Boxes },
        ],
    },
    {
        id: 'adventure',
        labelKey: 'NAV_GROUP_ADVENTURE',
        items: [
            { titleKey: 'NAV_BATTLE', href: '/battle', icon: Swords },
            { titleKey: '[CommonHeaderTowerBattleLabel]', href: '/tower', icon: MapPin },
            { titleKey: '[CommonHeaderBountyQuestLabel]', href: '/fountain', icon: Sparkles },
            { titleKey: '[CommonHeaderDungeonBattleLabel]', href: '/cave', icon: Mountain },
            { titleKey: '[CommonHeaderLocalRaidLabel]', href: '/temple', icon: Ghost },
            { titleKey: '[LockEquipmentDeckTypeLeague]', href: '/pvp', icon: Shield },
            { titleKey: '[MyPageMenuButtonMissionLabel]', href: '/missions', icon: ListTodo },
        ],
    },
    {
        id: 'social',
        labelKey: 'NAV_GROUP_SOCIAL',
        items: [
            { titleKey: '[CommonHeaderExchangeLabel]', href: '/shop', icon: ShoppingCart },
            { titleKey: '[CommonFooterGachaButtonLabel]', href: '/gacha', icon: Sparkles },
            { titleKey: '[CommonFooterGuildButtonLabel]', href: '/guild', icon: Users },
            { titleKey: '[CommonHeaderFriendLabel]', href: '/friends', icon: Users },
        ],
    },
    {
        id: 'system',
        labelKey: 'NAV_GROUP_SYSTEM',
        items: [
            { titleKey: 'SIDEBAR_PICTURE_BOOK', href: '/picture-book', icon: BookOpen },
            { titleKey: '[LocalRaidBattleHistoryDialogTitle]', href: '/battle-logs', icon: ScrollText },
            { titleKey: '[MenuSettingButton]', href: '/settings', icon: Settings },
        ],
    },
];

/** 桌面: 固定在左边的布面书脊; 手机 (<md): 点菜单按钮滑出, 点链接/背景/Esc 关闭 */
export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
    const { t } = useLocalizationStore();
    const location = useLocation();
    const accounts = useAccountStore((state) => state.accounts);
    const currentAccountId = useAccountStore((state) => state.currentAccountId);
    const currentAccount = accounts.find((a) => a.userId === currentAccountId);

    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    const isActive = (href: string) =>
        location.pathname === href || (href !== '/dashboard' && location.pathname.startsWith(href + '/'));

    return (
        <>
            {open && (
                <div
                    className="fixed inset-0 z-40 bg-[#070d10]/60 md:hidden"
                    onClick={onClose}
                    aria-hidden="true"
                />
            )}
            <aside
                id="app-sidebar"
                aria-label={t('NAV_GROUP_OVERVIEW')}
                className={cn(
                    'cloth-spine fixed inset-y-0 left-0 z-50 flex h-full w-[242px] shrink-0 flex-col border-r border-sidebar-border text-sidebar-foreground transition-transform duration-200 ease-out md:static md:translate-x-0',
                    open ? 'translate-x-0' : '-translate-x-full'
                )}
            >
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-[10px] w-px bg-gold/30" />

                {/* Bookcloth title */}
                <div className="flex items-center justify-between border-b border-gold/30 px-5 pb-3.5 pt-5">
                    <div className="min-w-0">
                        <p className="font-display text-[20px] font-semibold leading-none tracking-[0.03em] text-[#d9b25e]">
                            MementoMori
                        </p>
                        <p className="mt-1.5 text-[10px] font-medium tracking-[0.3em] text-sidebar-foreground/55">
                            GAME HELPER
                        </p>
                    </div>
                    <button
                        type="button"
                        className="rounded-[3px] p-1.5 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground md:hidden"
                        onClick={onClose}
                        aria-label="Close menu"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Chapter groups */}
                <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
                    {NAV_GROUPS.map((group, groupIndex) => (
                        <div key={group.id} className={groupIndex > 0 ? 'mt-0.5 border-t border-gold/15 pt-0.5' : ''}>
                            <p className="px-2 pb-0.5 pt-2 text-[10px] font-medium tracking-[0.22em] text-sidebar-foreground/50">
                                {t(group.labelKey)}
                            </p>
                            <ul className="space-y-0.5">
                                {group.items.map((item) => {
                                    const Icon = item.icon;
                                    const active = isActive(item.href);
                                    return (
                                        <li key={item.href}>
                                            <Link
                                                to={item.href}
                                                onClick={onClose}
                                                aria-current={active ? 'page' : undefined}
                                                className={cn(
                                                    'relative flex items-center gap-2.5 rounded-[3px] px-2 py-[3px] text-[13px] leading-[1.5] transition-colors',
                                                    active
                                                        ? 'bg-[#f2e8d2] pr-7 font-semibold text-[#143038] shadow-sm after:absolute after:bottom-[4px] after:right-2 after:top-[4px] after:w-[7px] after:bg-ribbon after:[clip-path:polygon(0_0,100%_0,100%_100%,50%_72%,0_100%)]'
                                                        : 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                                                )}
                                            >
                                                <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-ribbon' : 'text-gold/70')} />
                                                <span className="truncate">{t(item.titleKey)}</span>
                                            </Link>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    ))}
                </nav>

                {/* Account bookplate */}
                <div className="border-t border-gold/30 px-4 py-3">
                    <Link
                        to="/accounts"
                        onClick={onClose}
                        className="group flex items-center gap-2.5 rounded-[3px] px-1.5 py-1 text-sidebar-foreground hover:bg-sidebar-accent"
                    >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-gold/50 bg-white/5 font-display text-sm text-gold">
                            {(currentAccount?.name || '?').slice(0, 1).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block truncate font-display text-[13px] font-semibold text-sidebar-foreground">
                                {currentAccount?.name || t('HEADER_MY_ACCOUNT')}
                            </span>
                            <span className="mt-0.5 block truncate text-[11px] text-sidebar-foreground/55">
                                {accounts.length > 1
                                    ? `${t('[TitleWarningListWorld]')} ${currentAccount?.currentWorldId ?? '-'} · ${t('NAV_SWITCH_ACCOUNT')}`
                                    : t('NAV_SWITCH_ACCOUNT')}
                            </span>
                        </span>
                        <ArrowRightLeft className="h-3.5 w-3.5 shrink-0 text-gold/70 group-hover:text-gold" />
                    </Link>
                </div>
            </aside>
        </>
    );
}

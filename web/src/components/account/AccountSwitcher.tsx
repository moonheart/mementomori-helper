import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
    ArrowRightLeft,
    Check,
    ChevronDown,
    Loader2,
    LogIn,
    LogOut,
    RefreshCw,
    Search,
    Settings,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { accountApi } from '@/api/account-service';
import { useAccountStore } from '@/store/accountStore';
import { useLocalizationStore } from '@/store/localization-store';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type { AccountDto } from '@/api/generated/accountDto';

type AccountFilter = 'all' | 'online' | 'offline';

/**
 * 顶栏账号切换器: 针对几十个账号做了搜索/筛选/滚动/当前账号置顶，
 * 每个账号自带 登录·重新登录 / 退出登录 操作。
 */
export function AccountSwitcher({ displayName }: { displayName?: string }) {
    const navigate = useNavigate();
    const location = useLocation();
    const { t } = useLocalizationStore();
    const { toast } = useToast();
    const accounts = useAccountStore((state) => state.accounts);
    const currentAccountId = useAccountStore((state) => state.currentAccountId);
    const setAccounts = useAccountStore((state) => state.setAccounts);
    const setCurrentAccount = useAccountStore((state) => state.setCurrentAccount);
    const setUserSyncData = useAccountStore((state) => state.setUserSyncData);

    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<AccountFilter>('all');
    const [busy, setBusy] = useState<{ userId: number; action: 'login' | 'logout' } | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const searchRef = useRef<HTMLInputElement>(null);

    const currentAccount = accounts.find((account) => account.userId === currentAccountId);
    const onlineCount = accounts.filter((account) => account.isLoggedIn).length;

    const refreshAccounts = async () => {
        try {
            const data = await accountApi.getAccounts();
            setAccounts(data);
        } catch (error) {
            console.error('Failed to refresh accounts:', error);
        }
    };

    useEffect(() => {
        if (!open) return;
        void refreshAccounts();
        const timer = window.setTimeout(() => searchRef.current?.focus(), 0);
        const onPointerDown = (event: PointerEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);

    const filteredAccounts = useMemo(() => {
        const keyword = query.trim().toLowerCase();
        const list = accounts.filter((account) => {
            if (filter === 'online' && !account.isLoggedIn) return false;
            if (filter === 'offline' && account.isLoggedIn) return false;
            if (!keyword) return true;
            return `${account.name} ${account.currentWorldId ?? ''} ${account.userId}`.toLowerCase().includes(keyword);
        });
        return [...list].sort((a, b) => {
            const aCurrent = a.userId === currentAccountId;
            const bCurrent = b.userId === currentAccountId;
            if (aCurrent !== bCurrent) return aCurrent ? -1 : 1;
            if (a.isLoggedIn !== b.isLoggedIn) return a.isLoggedIn ? -1 : 1;
            return a.name.localeCompare(b.name);
        });
    }, [accounts, query, filter, currentAccountId]);

    const switchTo = (account: AccountDto) => {
        if (account.userId !== currentAccountId) {
            setCurrentAccount(account.userId);
        }
        setOpen(false);
        if (location.pathname !== '/dashboard') navigate('/dashboard');
    };

    const handleLogin = async (account: AccountDto, switchAfter: boolean) => {
        if (busy) return;
        setBusy({ userId: account.userId, action: 'login' });
        try {
            const result = await accountApi.login({ userId: account.userId, clientKey: account.clientKey });
            if (result.success) {
                toast({ title: t('ACCOUNT_LOGIN_SUCCESS'), description: result.message });
                await refreshAccounts();
                if (switchAfter) switchTo(account);
            } else {
                toast({ title: t('ACCOUNT_LOGIN_FAILED'), description: result.message, variant: 'destructive' });
            }
        } catch (error) {
            console.error('Failed to login account:', error);
            toast({ title: t('ACCOUNT_ERROR'), description: t('ACCOUNT_LOGIN_FAILED'), variant: 'destructive' });
        } finally {
            setBusy(null);
        }
    };

    const handleLogout = async (account: AccountDto) => {
        if (busy) return;
        setBusy({ userId: account.userId, action: 'logout' });
        try {
            const result = await accountApi.logout(account.userId);
            if (result.success) {
                setUserSyncData(account.userId, null);
                await refreshAccounts();
                toast({ title: t('ACCOUNT_LOGOUT_SUCCESS') });
                if (account.userId === currentAccountId) {
                    setCurrentAccount(null);
                    setOpen(false);
                    navigate('/accounts');
                }
            } else {
                toast({ title: t('ACCOUNT_LOGOUT_FAILED'), description: result.message, variant: 'destructive' });
            }
        } catch (error) {
            console.error('Failed to logout account:', error);
            toast({ title: t('ACCOUNT_ERROR'), description: t('ACCOUNT_LOGOUT_FAILED'), variant: 'destructive' });
        } finally {
            setBusy(null);
        }
    };

    const go = (path: string) => {
        setOpen(false);
        setQuery('');
        navigate(path);
    };

    const filters: { value: AccountFilter; label: string }[] = [
        { value: 'all', label: t('ACCOUNT_FILTER_ALL') },
        { value: 'online', label: t('ACCOUNT_FILTER_ONLINE') },
        { value: 'offline', label: t('ACCOUNT_FILTER_OFFLINE') },
    ];

    return (
        <div ref={containerRef} className="relative">
            <Button
                variant="ghost"
                className="max-w-[160px] gap-2 px-2"
                onClick={() => setOpen((value) => !value)}
                aria-haspopup="listbox"
                aria-expanded={open}
            >
                <span className="hidden truncate sm:inline">
                    {displayName || currentAccount?.name || '-'}
                </span>
                <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', open && 'rotate-180')} />
            </Button>

            {open && (
                <div className="absolute right-0 top-full z-[70] mt-2 w-[min(26rem,calc(100vw-1rem))] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-lg">
                    <div className="space-y-2 border-b p-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold">{t('HEADER_MY_ACCOUNT')}</span>
                            <span className="text-[11px] text-muted-foreground">
                                {t('ACCOUNT_COUNT_FORMAT', [accounts.length, onlineCount])}
                            </span>
                        </div>
                        <div className="relative">
                            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
                            <Input
                                ref={searchRef}
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                                placeholder={t('ACCOUNT_SEARCH_PLACEHOLDER')}
                                aria-label={t('ACCOUNT_SEARCH_PLACEHOLDER')}
                                className="h-8 bg-background pl-8 text-sm"
                            />
                        </div>
                        <div className="flex items-center gap-1">
                            {filters.map((item) => (
                                <button
                                    key={item.value}
                                    type="button"
                                    aria-pressed={filter === item.value}
                                    onClick={() => setFilter(item.value)}
                                    className={cn(
                                        'rounded-full border px-2.5 py-0.5 text-xs transition-colors',
                                        filter === item.value
                                            ? 'border-primary bg-primary text-primary-foreground'
                                            : 'border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                                    )}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="max-h-[min(58vh,420px)] overflow-y-auto p-1" role="listbox" aria-label={t('HEADER_MY_ACCOUNT')}>
                        {filteredAccounts.length === 0 ? (
                            <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                                {accounts.length === 0 ? t('ACCOUNT_NO_ACCOUNTS') : t('ACCOUNT_NO_MATCH')}
                            </p>
                        ) : (
                            filteredAccounts.map((account) => {
                                const active = account.userId === currentAccountId;
                                const loginBusy = busy?.userId === account.userId && busy.action === 'login';
                                const logoutBusy = busy?.userId === account.userId && busy.action === 'logout';
                                return (
                                    <div
                                        key={account.userId}
                                        role="option"
                                        aria-selected={active}
                                        className={cn(
                                            'flex items-center gap-1 rounded-sm pr-1 transition-colors',
                                            active ? 'bg-accent' : 'hover:bg-accent/60'
                                        )}
                                    >
                                        <button
                                            type="button"
                                            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-sm px-2 py-1.5 text-left disabled:opacity-60"
                                            disabled={!!busy}
                                            onClick={() => {
                                                if (account.isLoggedIn) switchTo(account);
                                                else void handleLogin(account, true);
                                            }}
                                        >
                                            <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-secondary font-display text-xs text-primary">
                                                {(account.name || '?').slice(0, 1).toUpperCase()}
                                                <span
                                                    className={cn(
                                                        'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-popover',
                                                        account.isLoggedIn ? 'bg-emerald-500' : 'bg-muted-foreground/40'
                                                    )}
                                                />
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-sm font-medium">{account.name}</span>
                                                <span className="block truncate text-[11px] text-muted-foreground">
                                                    {t('[TitleWarningListWorld]')} {account.currentWorldId ?? '-'}
                                                    {' · '}
                                                    <span className={account.isLoggedIn ? 'text-emerald-600 dark:text-emerald-400' : undefined}>
                                                        {account.isLoggedIn ? t('[Online]') : t('ACCOUNT_OFFLINE')}
                                                    </span>
                                                </span>
                                            </span>
                                            {active && <Check className="h-4 w-4 shrink-0 text-primary" />}
                                        </button>

                                        <div className="flex shrink-0 items-center gap-0.5">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7"
                                                disabled={!!busy}
                                                title={account.isLoggedIn ? t('ACCOUNT_RELOGIN') : t('ACCOUNT_LOGIN')}
                                                aria-label={account.isLoggedIn ? t('ACCOUNT_RELOGIN') : t('ACCOUNT_LOGIN')}
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    void handleLogin(account, false);
                                                }}
                                            >
                                                {loginBusy ? (
                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                ) : account.isLoggedIn ? (
                                                    <RefreshCw className="h-3.5 w-3.5" />
                                                ) : (
                                                    <LogIn className="h-3.5 w-3.5" />
                                                )}
                                            </Button>
                                            {account.isLoggedIn && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                                    disabled={!!busy}
                                                    title={t('HEADER_LOG_OUT')}
                                                    aria-label={t('HEADER_LOG_OUT')}
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        void handleLogout(account);
                                                    }}
                                                >
                                                    {logoutBusy ? (
                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                    ) : (
                                                        <LogOut className="h-3.5 w-3.5" />
                                                    )}
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    <div className="space-y-0.5 border-t p-1">
                        <button
                            type="button"
                            onClick={() => go('/accounts')}
                            className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                        >
                            <ArrowRightLeft className="h-4 w-4" />
                            {t('HEADER_ACCOUNT_MANAGEMENT')}
                        </button>
                        <button
                            type="button"
                            onClick={() => go('/settings')}
                            className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                        >
                            <Settings className="h-4 w-4" />
                            {t('HEADER_SETTINGS')}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

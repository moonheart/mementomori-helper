import { AccountManagement } from '@/components/account/AccountManagement';
import { LanguageMenu, ThemeToggle } from '@/components/layout/AppControls';

export function AccountsPage() {
    return (
        <div className="paper-ground flex min-h-screen flex-col">
            <header className="cloth-spine border-b border-sidebar-border text-sidebar-foreground">
                <div className="mx-auto flex h-16 w-full max-w-4xl items-center justify-between px-4">
                    <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-[4px] bg-[#8f2d3a] font-display text-lg font-bold text-[#fff7e8] shadow-sm">
                            助
                        </span>
                        <div>
                            <p className="font-display text-lg font-semibold leading-none tracking-[0.03em] text-[#d9b25e]">
                                MementoMori
                            </p>
                            <p className="mt-1.5 text-[10px] font-medium tracking-[0.3em] text-sidebar-foreground/55">
                                GAME HELPER
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-1 rounded-[3px] border border-gold/35 bg-card p-0.5 text-foreground">
                        <LanguageMenu />
                        <ThemeToggle />
                    </div>
                </div>
            </header>
            <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
                <AccountManagement />
            </main>
        </div>
    );
}

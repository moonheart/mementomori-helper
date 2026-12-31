import { useState } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { Outlet, Navigate } from 'react-router-dom';
import { useAccountStore } from '@/store/accountStore';
import { GlobalLogConsole } from '@/components/GlobalLogConsole';
import { useLocalizationStore } from '@/store/localization-store';

export function MainLayout() {
    const currentAccountId = useAccountStore((state) => state.currentAccountId);
    const [navOpen, setNavOpen] = useState(false); // 手机上侧边栏是抽屉
    const { t } = useLocalizationStore();

    if (!currentAccountId) {
        return <Navigate to="/accounts" replace />;
    }

    return (
        <div className="flex h-screen overflow-hidden bg-background">
            <a
                href="#main-content"
                className="sr-only z-[60] rounded-[3px] bg-primary px-3 py-2 text-sm text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
            >
                {t('NAV_SKIP_TO_CONTENT')}
            </a>
            <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                <Header onMenu={() => setNavOpen(true)} />
                <main id="main-content" className="paper-ground flex-1 overflow-y-auto p-4 md:px-7 md:py-6">
                    <Outlet />
                </main>
            </div>
            <GlobalLogConsole />
        </div>
    );
}

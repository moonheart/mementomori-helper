import type { ReactNode } from 'react';

/**
 * 统一的页头：衬线大标题 + 可选摘要（dl）+ 右侧操作区。
 * 用页面级 h1 替代把标题塞进卡片里的旧写法。
 */
export function PageHeader({
    title,
    description,
    meta,
    actions,
}: {
    title: ReactNode;
    description?: ReactNode;
    meta?: ReactNode;
    actions?: ReactNode;
}) {
    return (
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-border pb-3.5">
            <div className="flex min-w-0 flex-wrap items-end gap-x-6 gap-y-2">
                <div className="min-w-0">
                    <h1 className="font-display text-[28px] font-bold leading-tight tracking-[0.01em] text-foreground md:text-[32px]">
                        {title}
                    </h1>
                    {description && (
                        <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">{description}</p>
                    )}
                </div>
                {meta && <dl className="flex flex-wrap items-center gap-x-5 gap-y-1.5">{meta}</dl>}
            </div>
            {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
    );
}

/** 页头账簿里的一项：小标签 + 衬线数字 */
export function PageStat({ label, value }: { label: ReactNode; value: ReactNode }) {
    return (
        <div className="flex items-baseline gap-1.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-display text-lg font-semibold tabular-nums text-foreground">{value}</dd>
        </div>
    );
}

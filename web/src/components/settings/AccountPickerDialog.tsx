import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useTranslation } from '@/hooks/useTranslation';

interface AccountPickerDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description: string;
    confirmLabel: string;
    accounts: { userId: number; name: string }[];
    /** 打开时预先勾上的账户 */
    initial: number[];
    /** 允许一个都不选 (同时编辑可以清空; 粘贴至少要一个) */
    allowEmpty?: boolean;
    onConfirm: (ids: number[]) => void;
}

/** 勾选账户的弹窗: 同时编辑 / 粘贴设置共用 */
export function AccountPickerDialog({ open, onOpenChange, title, description, ...body }: AccountPickerDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
                {/* 关闭时 DialogContent 会卸载, 所以每次打开勾选都从 initial 重新开始 */}
                <PickerBody {...body} close={() => onOpenChange(false)} />
            </DialogContent>
        </Dialog>
    );
}

type PickerBodyProps = Pick<AccountPickerDialogProps, 'confirmLabel' | 'accounts' | 'initial' | 'allowEmpty' | 'onConfirm'> & { close: () => void };

function PickerBody({ confirmLabel, accounts, initial, allowEmpty, onConfirm, close }: PickerBodyProps) {
    const { t } = useTranslation();
    const [picked, setPicked] = useState<number[]>(initial);
    const allPicked = accounts.length > 0 && picked.length === accounts.length;
    const toggle = (id: number, on: boolean) => setPicked(ids => on ? [...ids, id] : ids.filter(x => x !== id));

    return (
        <>
                <label className="flex items-center gap-3 border-b pb-2 text-sm font-medium">
                    <Checkbox checked={allPicked} onCheckedChange={(on) => setPicked(on ? accounts.map(a => a.userId) : [])} />
                    {t('SETTINGS_PICK_ALL')}
                </label>
                <div className="max-h-72 space-y-1 overflow-y-auto">
                    {accounts.map(a => (
                        <label key={a.userId} className="flex cursor-pointer items-center gap-3 rounded-md px-1 py-1.5 text-sm hover:bg-accent">
                            <Checkbox checked={picked.includes(a.userId)} onCheckedChange={(on) => toggle(a.userId, on === true)} />
                            <span className="min-w-0 flex-1 truncate">{a.name}</span>
                            <span className="font-mono text-xs text-muted-foreground">{a.userId}</span>
                        </label>
                    ))}
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={close}>{t('SETTINGS_PICK_CANCEL')}</Button>
                    <Button disabled={!allowEmpty && picked.length === 0} onClick={() => { onConfirm(picked); close(); }}>
                        {confirmLabel}
                    </Button>
                </DialogFooter>
        </>
    );
}

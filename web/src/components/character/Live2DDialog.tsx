import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Live2DViewer } from '@/components/character/Live2DViewer';

export interface Live2DDialogProps {
    characterId: number | null;
    title?: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function Live2DDialog({ characterId, title, open, onOpenChange }: Live2DDialogProps) {
    return (
        <Dialog open={open && characterId !== null} onOpenChange={onOpenChange}>
            <DialogContent className="flex h-[90vh] w-[94vw] max-w-[1400px] sm:max-w-[1400px] flex-col gap-0 overflow-hidden border-stone-200/80 bg-[#faf7f2] p-0">
                <div className="flex shrink-0 items-center justify-between border-b border-stone-200/80 bg-white/80 backdrop-blur px-4 py-2.5 pr-12">
                    <DialogTitle className="text-sm font-medium text-stone-800">
                        {title ? `${title} · Live2D` : 'Live2D'}
                    </DialogTitle>
                </div>
                <div className="min-h-0 flex-1">
                    {open && characterId !== null && (
                        <Live2DViewer
                            characterId={characterId}
                            className="h-full w-full rounded-none border-0"
                        />
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}

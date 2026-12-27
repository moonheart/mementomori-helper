import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BookOpen, Users, Swords, Globe, Image as ImageIcon } from 'lucide-react';
import { useLocalizationStore } from '@/store/localization-store';
import { CharacterBookTab } from '@/components/pictureBook/CharacterBookTab';
import { EquipmentBookTab } from '@/components/pictureBook/EquipmentBookTab';
import { StateBookTab } from '@/components/pictureBook/StateBookTab';
import { PanelBookTab } from '@/components/pictureBook/PanelBookTab';

export function PictureBookPage() {
    const { t } = useLocalizationStore();
    const [activeTab, setActiveTab] = useState<'character' | 'equipment' | 'state' | 'panel'>('character');

    return (
        <div className="space-y-5">
            <div className="flex items-center gap-2.5">
                <BookOpen className="h-6 w-6 text-primary" />
                <h1 className="text-2xl font-bold">{t('PB_TITLE')}</h1>
            </div>

            <Tabs
                value={activeTab}
                onValueChange={(v) => setActiveTab(v as 'character' | 'equipment' | 'state' | 'panel')}
                className="space-y-4"
            >
                <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 h-auto">
                    <TabsTrigger value="character" className="gap-1.5 py-2">
                        <Users className="h-4 w-4" />
                        {t('PB_TAB_CHARACTER')}
                    </TabsTrigger>
                    <TabsTrigger value="equipment" className="gap-1.5 py-2">
                        <Swords className="h-4 w-4" />
                        {t('PB_TAB_EQUIPMENT')}
                    </TabsTrigger>
                    <TabsTrigger value="state" className="gap-1.5 py-2">
                        <Globe className="h-4 w-4" />
                        {t('PB_TAB_STATE')}
                    </TabsTrigger>
                    <TabsTrigger value="panel" className="gap-1.5 py-2">
                        <ImageIcon className="h-4 w-4" />
                        {t('PB_TAB_PANEL')}
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="character">
                    <CharacterBookTab />
                </TabsContent>
                <TabsContent value="equipment">
                    <EquipmentBookTab />
                </TabsContent>
                <TabsContent value="state">
                    <StateBookTab />
                </TabsContent>
                <TabsContent value="panel">
                    <PanelBookTab />
                </TabsContent>
            </Tabs>
        </div>
    );
}

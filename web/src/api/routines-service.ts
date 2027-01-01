import apiClient from './axios-client';
import type { AutopilotStepOptions } from './autopilot-service';
import type { LocalRaidConfig } from './generated/localRaidConfig';
import type { PvpOption } from './generated/pvpOption';

export type RoutineCategory = 'routine' | 'growth' | 'timed' | 'custom';

export interface RoutineActionOverrides {
    localRaid?: LocalRaidConfig | null;
    arenaPvp?: PvpOption | null;
    legendLeague?: PvpOption | null;
}

export interface AutomationRoutine {
    id: string;
    name: string;
    nameKey?: string | null;
    category: RoutineCategory | string;
    enabled: boolean;
    cron: string;
    steps: string[];
    repeatAfterClimb: string[];
    recordSnapshot: boolean;
    stepOptions: AutopilotStepOptions;
    actionOverrides?: RoutineActionOverrides | null;
    templateId?: string | null;
}

export interface AutomationRoutineSet {
    version: number;
    routines: AutomationRoutine[];
}

export interface RoutineActionCatalogItem {
    key: string;
    category: 'growth' | 'daily' | 'timed' | 'manual' | string;
    hasOptions: boolean;
    repeatable: boolean;
    risky: boolean;
    supportsOverride?: boolean;
    settingsTab?: string | null;
}

export interface RoutineTemplateInfo {
    id: string;
    category: RoutineCategory | string;
    risk: 'safe' | 'balanced' | 'risky' | string;
    nameKey: string;
    descriptionKey: string;
    defaultCron: string;
    steps: string[];
    repeatAfterClimb: string[];
    recordSnapshot: boolean;
    stepOptions?: AutopilotStepOptions | null;
}

export const routinesApi = {
    getCatalog: async () => (await apiClient.get<RoutineActionCatalogItem[]>('/api/routines/catalog')).data,
    getTemplates: async () => (await apiClient.get<RoutineTemplateInfo[]>('/api/routines/templates')).data,
    getRoutines: async (userId: number) =>
        (await apiClient.get<AutomationRoutineSet>(`/api/routines/${userId}`)).data,
    saveRoutines: async (userId: number, set: AutomationRoutineSet) =>
        (await apiClient.put<AutomationRoutineSet>(`/api/routines/${userId}`, set)).data,
    addFromTemplate: async (userId: number, templateId: string) =>
        (await apiClient.post<AutomationRoutine>(`/api/routines/${userId}/from-template/${encodeURIComponent(templateId)}`)).data,
    runRoutine: async (userId: number, routineId: string, step?: string, force = false) => {
        await apiClient.post(`/api/routines/${userId}/${encodeURIComponent(routineId)}/run`, null, {
            params: {
                ...(step ? { step } : {}),
                ...(force ? { force: true } : {}),
            },
        });
    },
    stopRoutines: async (userId: number) =>
        (await apiClient.post<{ stopped: boolean }>(`/api/routines/${userId}/stop`)).data,
};

import apiClient from './axios-client';
import type { DeckUseContentType } from '@/api/generated/deckUseContentType';

export interface TeamPresetDto {
    id: number;
    deckUseContentType: DeckUseContentType;
    name: string;
    userCharacterGuids: string[];
    useLockEquipmentInFriendBattle: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface TeamPresetCreateInput {
    deckUseContentType: DeckUseContentType;
    name: string;
    userCharacterGuids: string[];
    useLockEquipmentInFriendBattle: boolean;
}

export interface TeamPresetUpdateInput {
    name: string;
    userCharacterGuids: string[];
    useLockEquipmentInFriendBattle: boolean;
}

export const teamPresetApi = {
    list: async (): Promise<TeamPresetDto[]> =>
        (await apiClient.get<TeamPresetDto[]>('/api/team-presets')).data,

    create: async (input: TeamPresetCreateInput): Promise<TeamPresetDto> =>
        (await apiClient.post<TeamPresetDto>('/api/team-presets', input)).data,

    update: async (id: number, input: TeamPresetUpdateInput): Promise<TeamPresetDto> =>
        (await apiClient.put<TeamPresetDto>(`/api/team-presets/${id}`, input)).data,

    delete: async (id: number): Promise<void> => {
        await apiClient.delete(`/api/team-presets/${id}`);
    },
};

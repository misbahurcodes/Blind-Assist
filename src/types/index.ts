export type DirectionZone = 'left' | 'ahead' | 'right';

export type ClosenessEstimate = 'very-close' | 'nearby' | 'further-away';

export type ProximityLevel = 'far' | 'medium' | 'close' | 'danger';

export type SpeechPriority = 'danger' | 'close' | 'medium' | 'normal';

export type AgeGroup = 'child' | 'teenager' | 'young-adult' | 'middle-aged' | 'senior';

export interface AgeGroupEstimate {
  group: AgeGroup;
  label: string; // Display label: "Child", "Teenager", etc.
  spokenPhrase: string; // Natural voice phrase: "a child", "an elderly person", etc.
  approxYears: number; // Rounded model estimate (never claimed as exact)
  estimatedAt: number;
}

export type DetectionSource = 'local' | 'enhanced';

export interface RawDetection {
  bbox: [number, number, number, number]; // [x, y, width, height] in pixels
  class: string;
  score: number;
  source?: DetectionSource;
}

export interface EnrichedDetection {
  id: string;
  label: string;
  spokenName: string;
  score: number; // 0..1
  confidencePercent: number;
  bbox: [number, number, number, number];
  direction: DirectionZone;
  closeness: ClosenessEstimate;
  closenessPhrase: string;
  proximityLevel: ProximityLevel;
  proximityPhrase: string;
  isHazard: boolean;
  isApproaching: boolean;
  areaRatio: number; // 0..1
  priorityScore: number;
  description: string;
  ageEstimate?: AgeGroupEstimate;
  source?: DetectionSource;
}

export type DetectionMode = 'accurate' | 'fast';

export type ThemePreference = 'obsidian' | 'high-contrast';

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  created_at: string;
}

export interface UserActivity {
  id: string;
  user_id: string;
  activity_type: string;
  description: string;
  created_at: string;
}

export interface UserSettings {
  id?: string;
  user_id?: string;
  voice_enabled: boolean;
  speech_speed: number;
  speech_volume: number;
  preferred_language: string;
  preferred_voice_uri?: string;
  age_estimation_enabled?: boolean;
  theme_preference: ThemePreference;
  created_at?: string;
  updated_at?: string;
}

export type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'permission-denied'
  | 'unavailable'
  | 'error';

export type ModelStatus = 'idle' | 'loading' | 'ready' | 'error';

export type AssistanceStatus = 'idle' | 'initializing' | 'active' | 'stopping' | 'error';

export type AssistantMode = 'off' | 'wake-listening' | 'conversation' | 'thinking' | 'speaking' | 'error';

export type CompanionRole = 'user' | 'assistant';

export interface ConversationMessage {
  id: string;
  role: CompanionRole;
  text: string;
  timestamp: number;
}

export type CompanionCommandType =
  | 'wake'
  | 'sleep'
  | 'describe'
  | 'repeat'
  | 'louder'
  | 'slower'
  | 'stop'
  | 'help'
  | 'sign-in'
  | 'guest'
  | 'open-assistance'
  | 'sign-out';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  voice_enabled: true,
  speech_speed: 0.95,
  speech_volume: 1.0,
  preferred_language: 'en-US',
  preferred_voice_uri: '',
  age_estimation_enabled: true,
  theme_preference: 'obsidian',
};


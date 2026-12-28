export interface ProgressPhoto {
    photoId: number;
    date: number; // Unix timestamp
    poseId: number;
    angleId: number;
    angle: string; // resolved from PROGRESS_ANGLE via ANGLE_ID
    extension: string;
    yLandmark1: number;
    yLandmark2: number;
    xLandmark: number;
}

export interface Pose {
    poseId: number;
    poseName: string;
    croppingPercent: number;
    aspectRatio: number;
    verticalOffset: number; // percent of the Y-landmark gap; positive moves the crop down
    horizontalOffset: number; // percent of the Y-landmark gap; positive moves the crop right
    verticalSize: number;
    horizontalSize: number;
    yLandmark1Label: string;
    yLandmark2Label: string;
    xLandmarkLabel: string;
    angles: PoseAngle[]; // enabled angles, sorted by order
}

export interface Angle {
    angleId: number;
    angle: string;
}

export interface PoseAngle extends Angle {
    order: number;
}

export interface WindowSettings {
    width?: number;
    height?: number;
    x_pos?: number;
    y_pos?: number;
}

export interface ProgressPhotoSettings {
    size?: number;
    crop?: number;
    aspect?: number;
    default_pose?: string | number;
    view_mode?: 'date-rows' | 'angle-rows';
}

export interface WithingsOAuthSettings {
    client_id?: string;
    client_secret?: string;
    api_endpoint?: string;
}

export type WithingsOAuthSettingKey = keyof WithingsOAuthSettings;

export interface WithingsTokenSettings {
    user_id?: string;
    access_token?: string;
    refresh_token?: string;
    expires_at?: number;
}

export interface WithingsSettings {
    oauth?: WithingsOAuthSettings;
    token?: WithingsTokenSettings;
    lastUpdate?: number;
}

export interface CronometerCredentialSettings {
    username?: string;
    password?: string;
}

export interface CronometerSessionSettings {
    user_id?: string;
    cookies?: string;
    /** Unix timestamp in seconds. */
    authenticated_at?: number;
}

export interface CronometerSettings {
    credentials?: CronometerCredentialSettings;
    session?: CronometerSessionSettings;
    /** Unix timestamp in seconds when the last successful import was triggered. */
    import_time?: number;
    /** Legacy import timestamp, retained for compatibility with existing settings. */
    export_time?: number;
}

export interface BiometricsSettings {
    showTitles?: boolean;
    chartHeight?: number;
    idealBmiUpperBound?: number;
    idealBmiLowerBound?: number;
    height?: number;
    /** Unix timestamp in seconds. */
    dateOfBirth?: number;
    /** Sex assigned at birth. */
    sex?: 'M' | 'F';
}

export interface Settings {
    window?: WindowSettings;
    progress_photo?: ProgressPhotoSettings;
    withings?: WithingsSettings;
    cronometer?: CronometerSettings;
    biometrics?: BiometricsSettings;
}

export type SettingsSection = keyof Settings;

export type BiometricDataKind = 'weight' | 'nutrition' | 'sleep' | 'bloodPressure' | 'heartRate' | 'measurements';

export type MeasurementKey = 'LEFT_CALF' | 'RIGHT_CALF' | 'LEFT_THIGH' | 'RIGHT_THIGH' | 'HIP' |
    'WAIST' | 'ABDOMEN' | 'CHEST' | 'SHOULDER' | 'RIGHT_UPPER_ARM' | 'LEFT_UPPER_ARM' |
    'RIGHT_FOREARM' | 'LEFT_FOREARM' | 'NECK';
export type BiometricMeasurement = {DATE: number} & Record<MeasurementKey, number | null>;

export interface BiometricWeight {
    weight: number;
    date: number; // Unix timestamp (seconds)
}

export interface BiometricBloodPressure {
    date: number;
    systolic: number;
    diastolic: number;
}

export interface BiometricHeartRate {
    date: number;
    rate: number;
    source: number;
}

export interface BiometricNutrition {
    /** Calendar date represented as midnight UTC, in Unix seconds. */
    date: number;
    energy: number | null;
    protein: number | null;
    fat: number | null;
    carbs: number | null;
}

export interface BiometricSleep {
    /** Start and end as Unix timestamps in seconds. */
    start: number;
    end: number;
    type: number;
}

export interface EffortType {
    key: number;
    text: string; // e.g. 'Bulk', 'Cut', 'Maintain'
}

export interface BiometricEffort {
    effortId: number;
    startDate: number; // Unix timestamp (seconds); the effort lasts until the next effort's start date
    typeKey: number; // EFFORT_TYPE key
    description: string;
}

export type EffortUpdate = Partial<Pick<BiometricEffort, 'startDate' | 'typeKey' | 'description'>>;

export type LandmarkKey = 'yLandmark1' | 'yLandmark2' | 'xLandmark';

export interface WithingsStatus {
    configured: boolean;
    listening: boolean;
    connected: boolean;
    userId?: string;
}

export interface WithingsImportSelection {
    weight: boolean;
    bloodPressure: boolean;
    sleep: boolean;
    heartRate?: boolean;
}

export interface WithingsFetchResult {
    success: boolean;
    saved?: number; // weight rows written to biometric_weight
    bloodPressureSaved?: number;
    sleepSaved?: number; // sleep stages received from Withings
    heartRateSaved?: number;
    missingHeartRateModel?: string;
    error?: string;
}

export type CronometerExportType = 'daily_nutrition' | 'servings' | 'exercises' | 'biometrics' | 'notes';

export interface CronometerStatus {
    configured: boolean;
    connected: boolean;
    userId?: string;
    authenticatedAt?: number;
}

export interface CronometerAuthResult {
    success: boolean;
    reason?: 'credentials' | 'session' | 'upstream';
    error?: string;
}

export interface CronometerExportResult {
    success: boolean;
    columns?: string[];
    rows?: string[][];
    reason?: string; // CronometerExportFailure or authentication failure reason
    error?: string;
}

export interface CronometerImportResult {
    success: boolean;
    saved?: number;
    error?: string;
}

export interface IElectronAPI {
    getProgressPhotos: () => Promise<ProgressPhoto[]>;
    getProgressPoses: () => Promise<Pose[]>;
    getProgressAngles: () => Promise<Angle[]>;
    setPoseAngleEnabled: (poseId: number, angleId: number, enabled: boolean) => Promise<boolean>;
    updatePhotoLandmark: (photoId: number, landmark: LandmarkKey, value: number) => Promise<boolean>;
    updatePhotoAngle: (photoId: number, angleId: number) => Promise<boolean>;
    deleteProgressPhoto: (photoId: number) => Promise<boolean>;
    saveProgressPhotos: (photos: NewProgressPhoto[]) => Promise<{success: boolean, error?: string}>;
    getBiometricWeight: () => Promise<BiometricWeight[]>;
    getBiometricMeasurements: () => Promise<BiometricMeasurement[]>;
    saveBiometricMeasurement: (measurement: BiometricMeasurement) => Promise<boolean>;
    getBiometricBloodPressure: () => Promise<BiometricBloodPressure[]>;
    getBiometricHeartRate: () => Promise<BiometricHeartRate[]>;
    getBiometricNutrition: () => Promise<BiometricNutrition[]>;
    getBiometricSleep: () => Promise<BiometricSleep[]>;
    onBiometricDataChanged: (callback: (kind: BiometricDataKind) => void) => () => void;
    getBiometricEfforts: () => Promise<BiometricEffort[]>;
    getEffortTypes: () => Promise<EffortType[]>;
    createBiometricEffort: (startDate: number, typeKey: number, description: string) => Promise<BiometricEffort | null>;
    updateBiometricEffort: (effortId: number, update: EffortUpdate) => Promise<boolean>;
    getSettings: () => Promise<Settings>;
    updateSetting: <S extends SettingsSection, K extends keyof NonNullable<Settings[S]>>(section: S, key: K, value: NonNullable<Settings[S]>[K]) => Promise<boolean>;
    updatePoseSettings: (poseId: number, settings: Partial<Pose>) => Promise<boolean>;
    withingsAuthorize: () => Promise<boolean>;
    syncWithingsOnStartup: () => Promise<WithingsFetchResult>;
    getWithingsStatus: () => Promise<WithingsStatus>;
    fetchWithingsWeight: (startDate: number, selection: WithingsImportSelection) => Promise<WithingsFetchResult>;
    createHeartRateSource: (brand: string, model: string, priority: number) => Promise<boolean>;
    saveCronometerCredentials: (username: string, password: string) => Promise<{success: boolean; error?: string}>;
    importCronometerNutrition: (startDate: string) => Promise<CronometerImportResult>;
}

export interface NewProgressPhoto {
    date: number;
    poseId: number;
    angleId: number;
    extension: string;
    yLandmark1: number;
    yLandmark2: number;
    xLandmark: number;
    data: Uint8Array;
}

declare global {
    interface Window {
        api: IElectronAPI;
        applyDynamicCrop: (img: HTMLImageElement) => void;
    }
}

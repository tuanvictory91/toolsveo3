export interface VisualLockdownProtocol {
  rendering_engine_hint: string;
  character_model_adherence: 'strict_replication_required';
  style_consistency_mandate: 'enforced_frame_to_frame';
  color_grading_lut_hint: string;
  lighting_model: string;
}

export interface CharacterEnforcementDetail {
  character_id: string;
  description: string;
  action: string;
}

export interface ObjectEnforcementDetail {
  object_name: string;
  description?: string; 
  action?: string;
}

export interface VeoPromptDetails {
  '0_Scene_Number': number;
  '1_Duration_Seconds': number;
  '1.5_Visual_DNA_Anchor'?: string; 
  '2_Style_Reference': string;
  '3_Character_Enforcement': CharacterEnforcementDetail[];
  '3.5_Object_Enforcement'?: ObjectEnforcementDetail[];
  '4_Main_Action': string;
  '5_Setting_Description': string;
  '6_Camera_Shot_Type': string;
  '7_Camera_Movement': string;
  '8_Lighting': string;
  '9_Color_Palette': string;
  '10_Audio_VO': {
    audio_style: 'with-vo' | 'with-sfx-no-vo' | 'music-only';
    Music_Description: string;
    SFX_Description: string;
    Voice_Over_Text: string;
  };
  '11_Scene_Linkage': {
      previous_scene_id: string;
      description: string;
  };
  '12_Veo_Specific_Instructions'?: string;
  '13_Visual_Lockdown_Protocol'?: VisualLockdownProtocol;
}


export interface ScenePrompt {
  Scene_ID: string;
  Scene_Title: string;
  Veo_Prompt_Details: VeoPromptDetails;
  previewImage?: { base64: string; mimeType: string; };
  videoUri?: string;
  videoBlobUrl?: string;
  videoGenerationStatus?: 'idle' | 'generating' | 'done' | 'error';
}

// New detailed Character Bible structure based on user template
export interface CharacterBlueprint {
  character_id: string;
  visual_dna_anchor?: string; // New field for the visual identity vector
  basic_info: {
    full_name: string;
    nickname: string;
    role: string;
    age: number | string;
    occupation: string;
  };
  physical_attributes: {
    height_cm: number | string;
    weight_kg: number | string;
    body_type: string;
    posture: string;
  };
  facial_features: {
    face_shape: string;
    skin_tone: string;
    skin_details: string;
    eyes: {
      color: string;
      shape: string;
    };
    nose: string;
    lips: string;
    distinguishing_marks: string[];
    // Removed eyebrows and added more flexible fields
    mouth?: string;
    ears?: string;
  };
  hair: {
    color: string;
    style: string;
    thickness: string;
    texture: string;
  };
  voice_gestures: {
    voice: string;
    characteristic_gestures: string[];
  };
  fashion_style: {
    work: string[];
    casual: string[];
    accessories: string[];
  };
}


export interface KeyObjectBlueprint {
  Object_Name: string;
  Detailed_Description: string;
  visual_dna_anchor?: string; // NEW: Visual anchor for object consistency
}

export interface SettingBlueprint {
  Setting_Name: string;
  Detailed_Description: string;
}

export interface ProductionBible {
  Character_Blueprints: CharacterBlueprint[];
  Key_Object_Blueprints: KeyObjectBlueprint[];
  Setting_Blueprints: SettingBlueprint[];
  Style_Guide: string;
  Audio_Direction: string;
  Relationships: { [key: string]: string };
  consistency_protocol?: {
    checkpoints: number[];
    auto_correction: string;
    drift_detection: string;
  };
}

export interface FullJsonResponse extends ProductionBible {
  Video_Title: string;
  Video_Duration: string;
  Total_Scenes_Requested: number;
  Production_Language: string;
  AspectRatio: string;
  Model: string;
  Scene_Prompts: ScenePrompt[];
}

export interface CharacterInput {
  id: string;
  image: {
    base64: string; 
    mimeType: string;
  } | null;
  anchorImage: { // NEW: To store the master reference image
    base64: string;
    mimeType: string;
  } | null;
  bible: CharacterBlueprint;
}

export interface KeyObjectInput {
  id: string;
  name: string;
  description: string;
  image: { // NEW: To store user-uploaded reference image
    base64: string;
    mimeType: string;
  } | null;
  anchorImage: { // NEW: To store the master anchor image
    base64: string;
    mimeType: string;
  } | null;
  bible: KeyObjectBlueprint; // NEW: Using the full blueprint
}

export interface SettingInput {
    id: string;
    name: string;
    description: string;
}


export interface DraftBible {
  characters: CharacterInput[];
  keyObjects: KeyObjectInput[];
  settings: SettingInput[];
  styleGuide: string;
  audioDirection: string;
  relationships: { [key:string]: string };
  consistency_protocol: {
      checkpoints: string; // Using string for easy editing
      auto_correction: string;
      drift_detection: string;
  };
}
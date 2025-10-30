import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { refineScenePrompt, regenerateScene, generateProductionBible, generateAudioDirection, runQualityControlPass, optimizeRelationships, storyEditorPass, generateBibleFromScript, generateAllScenesFromScript, validateScriptAdherence, generateSceneBatch, GenerationProfile, generateNarrativeOutline, generateScenePreviewImage, generateCharacterAnchorImage, analyzeScriptForCharacters, finalPolishPass, generateInitialOutline, generateSequentialSceneBatch, updateObjectBible, generateObjectAnchorImage, generateVideoFromPrompt, generateVisualDnaForCharacter, enrichCharacterBible } from './services/geminiService';
import { FullJsonResponse, VeoPromptDetails, ScenePrompt, CharacterInput, KeyObjectInput, ProductionBible, DraftBible, SettingInput, CharacterBlueprint, KeyObjectBlueprint } from './types';
import LoadingSpinner from './components/icons/LoadingSpinner';
import IdeationStep from './components/IdeationStep';
import ReviewStep from './components/ReviewStep';
import ResultStep from './components/ResultStep';


export const languageOptions = [
  'Tiếng Việt',
  'Tiếng Anh',
  'Tiếng Trung (Giản thể)',
  'Tiếng Trung (Phồn thể)',
  'Tiếng Nhật',
  'Tiếng Hàn',
  'Tiếng Pháp',
  'Tiếng Đức',
  'Tiếng Ý',
  'Tiếng Tây Ban Nha',
  'Tiếng Bồ Đào Nha',
  'Tiếng Nga',
  'Tiếng Ả Rập',
  'Tiếng Hindi',
  'Tiếng Indonesia',
  'Tiếng Thái',
  'Tiếng Hà Lan',
  'Tiếng Thổ Nhĩ Kỳ',
  'Tiếng Ba Lan',
  'Tiếng Thụy Điển',
  'Tiếng Na Uy',
  'Tiếng Đan Mạch',
  'Tiếng Phần Lan',
  'Tiếng Hy Lạp',
  'Tiếng Séc',
  'Tiếng Hungary',
  'Tiếng Romania',
  'Tiếng Ukraina',
  'Tiếng Mã Lai',
  'Tiếng Do Thái',
  'Tiếng Ba Tư',
];

export const modelOptions = [
    'Veo 3.1 - Fast',
    'Veo 3.1 - High Quality'
];

export const editingProfiles = [
  'Animation',
  'Drama / Action',
  'Comedy',
  'Sci-Fi',
  'Adventure',
  'Emotional',
];

export const characterStyleOptions = [
  'Mặc định (Điện ảnh)',
  'Hoạt hình 3D',
  'Hoạt hình 2D',
  'Anime/Manga',
  'Người thật (Live Action)',
  'Đất sét (Claymation)',
  'Tranh vẽ (Painterly)',
];

export const creativityLevels: { [key: number]: string } = {
  1: 'Bám sát Kịch bản',
  2: 'Cân bằng',
  3: 'Sáng tạo Cao'
};

export const AVERAGE_SECONDS_PER_SCENE = 8;
export const BATCH_SIZE = 5; // Unified batch size
export const QUALITY_BATCH_SIZE = 5;

export type GenerationStep = 'ideation' | 'review' | 'result';
export type GenerationMode = 'creative' | 'conversion';

export type PreviewGenerationStatus = { [sceneId: string]: 'pending' | 'generating' | 'done' | 'error' };

/**
 * A robust JSON parser that attempts to clean up malformed JSON strings from the AI.
 * It can handle markdown code blocks, trailing commas, and extract JSON from surrounding text.
 * NEW: Includes a final recovery step for malformed arrays.
 * @param jsonString The potentially malformed JSON string.
 * @returns The parsed JavaScript object or array.
 * @throws A more user-friendly error if parsing fails even after cleanup attempts.
 */
export const safeJsonParse = (jsonString: string): any => {
    try {
        // First, try to fix a common error where the AI forgets a comma between strings in an array.
        // e.g., ["item1" "item2"] -> ["item1", "item2"]
        const fixedString = jsonString.replace(/"\s*"/g, '","');
        return JSON.parse(fixedString);
    } catch (e) {
        console.warn("Initial JSON.parse with comma fix failed. Attempting to clean and re-parse.", { error: e, string: jsonString });
        
        let cleanedString = jsonString.trim();
        const markdownMatch = cleanedString.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
        if (markdownMatch && markdownMatch[1]) {
            cleanedString = markdownMatch[1].trim();
        }
        
        const cleanedForCommas = cleanedString.replace(/,\s*([}\]])/g, '$1');

        try {
            return JSON.parse(cleanedForCommas);
        } catch (e2) {
            console.warn("Cleaning trailing commas failed. Trying aggressive comma insertion and final extraction.", e2);
            
            try {
                // This handles cases where the AI returns multiple JSON objects back-to-back without a container array. e.g., { "a": 1 } { "b": 2 }
                let commaFixedString = cleanedForCommas.replace(/}\s*{/g, '},{');
                if (commaFixedString.startsWith('{') && commaFixedString.endsWith('}') && commaFixedString.includes('},{')) {
                    commaFixedString = `[${commaFixedString}]`;
                }
                return JSON.parse(commaFixedString);
            } catch (e3) {
                console.warn("Aggressive comma fixing failed. Trying brute-force extraction.", e3);
            
                const firstBrace = jsonString.indexOf('{');
                const firstBracket = jsonString.indexOf('[');
                let start = -1;

                if (firstBrace === -1 && firstBracket === -1) {
                    throw new Error(`Phản hồi của AI không chứa đối tượng hoặc mảng JSON hợp lệ. Lỗi gốc: ${(e as Error).message}`);
                }
                
                if (firstBrace !== -1 && (firstBrace < firstBracket || firstBracket === -1)) {
                    start = firstBrace;
                } else {
                    start = firstBracket;
                }

                const lastBrace = jsonString.lastIndexOf('}');
                const lastBracket = jsonString.lastIndexOf(']');
                let end = -1;

                if (start === firstBrace) end = lastBrace;
                else end = lastBracket;

                if (start !== -1 && end !== -1 && end > start) {
                    let potentialJson = jsonString.substring(start, end + 1);
                    potentialJson = potentialJson.replace(/,\s*([}\]])/g, '$1').replace(/}\s*{/g, '},{');
                    try {
                        return JSON.parse(potentialJson);
                    } catch (subError) {
                        console.error("Failed to parse extracted JSON substring after standard cleaning. Attempting final recovery.", { extractedSubstring: potentialJson, error: subError });
                        
                        // Final recovery attempt for malformed arrays like `[ {..}, {..} {..} ]`
                        if (potentialJson.trim().startsWith('[')) {
                             // This handles cases where the AI forgets a comma between strings in an array.
                            const fixedArrayString = potentialJson.replace(/"\s*"/g, '","');
                            try {
                                return JSON.parse(fixedArrayString);
                            } catch (finalError) {
                                throw new Error(`Phản hồi của AI chứa JSON không hợp lệ không thể tự động sửa. Lỗi gốc: ${(finalError as Error).message}`);
                            }
                        }
                        throw new Error(`Phản hồi của AI chứa JSON không hợp lệ không thể tự động sửa. Lỗi gốc: ${(subError as Error).message}`);
                    }
                }
            }
        }
        throw new Error(`Phản hồi của AI chứa JSON không hợp lệ không thể tự động sửa. Lỗi gốc: ${(e as Error).message}`);
    }
}

const formatReport = (report: any): string => {
    if (typeof report === 'string') {
        return report;
    }
    if (typeof report === 'object' && report !== null) {
        // Pretty-print the object so it's readable in the UI
        return JSON.stringify(report, null, 2);
    }
    // Fallback for any other unexpected types
    return String(report);
};


const ErrorDisplay: React.FC<{ message: string; onDismiss: () => void }> = ({ message, onDismiss }) => (
  <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
    <div className="bg-red-900/80 border border-red-600 rounded-lg p-6 max-w-lg w-full backdrop-blur-sm shadow-2xl">
      <h3 className="text-xl font-bold text-red-300 mb-3 flex items-center gap-2">
        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.21 3.03-1.742 3.03H4.42c-1.532 0-2.492-1.696-1.742-3.03l5.58-9.92zM10 13a1 1 0 110-2 1 1 0 010 2zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
        </svg>
        Đã xảy ra lỗi
      </h3>
      <p className="text-red-300 mb-4 whitespace-pre-wrap bg-gray-900/50 p-3 rounded-md font-mono text-sm">{message}</p>
      <button
        onClick={onDismiss}
        className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-md transition-colors"
      >
        Đã hiểu
      </button>
    </div>
  </div>
);

const QCReportDisplay: React.FC<{ message: string; onDismiss: () => void }> = ({ message, onDismiss }) => (
    <div className="fixed bottom-5 right-5 bg-indigo-900/80 border border-indigo-600 rounded-lg p-4 max-w-sm w-full backdrop-blur-sm shadow-2xl z-40 animate-fade-in-up">
      <p className="text-indigo-200 whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: message.replace(/\n/g, '<br />') }} />
      <button onClick={onDismiss} className="absolute -top-2 -right-2 p-1 bg-indigo-700 hover:bg-indigo-600 rounded-full text-indigo-200 hover:text-white transition-colors" title="Đóng">
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
        </svg>
      </button>
    </div>
);

const OutlineDisplay: React.FC<{ outline: string; isLoading: boolean; onDismiss: () => void }> = ({ outline, isLoading, onDismiss }) => (
  <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
    <div className="bg-gray-800 border border-gray-600 rounded-lg p-6 max-w-2xl w-full backdrop-blur-sm shadow-2xl relative">
      <h3 className="text-xl font-bold text-gray-200 mb-4">Dàn ý Cốt truyện</h3>
      <div className="max-h-[70vh] overflow-y-auto pr-4">
        {isLoading ? (
          <div className="flex items-center justify-center h-48">
            <LoadingSpinner className="w-12 h-12 text-indigo-400" />
          </div>
        ) : (
          <div className="prose prose-invert text-gray-300" dangerouslySetInnerHTML={{ __html: outline.replace(/\n/g, '<br />').replace(/# (.*?)(<br \/>|$)/g, '<h2>$1</h2>').replace(/## (.*?)(<br \/>|$)/g, '<h3>$1</h3>') }} />
        )}
      </div>
       <button onClick={onDismiss} className="absolute top-4 right-4 p-1 bg-gray-700 hover:bg-gray-600 rounded-full text-gray-300 hover:text-white transition-colors" title="Đóng">
        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
        </svg>
      </button>
    </div>
  </div>
);

const App: React.FC = () => {
  const [idea, setIdea] = useState<string>('');
  const [duration, setDuration] = useState<string>('1:20');
  const [numScenes, setNumScenes] = useState<number>(10);
  const [language, setLanguage] = useState<string>('Tiếng Việt');
  const [aspectRatio, setAspectRatio] = useState<string>('16:9');
  const [model, setModel] = useState<string>(modelOptions[0]);
  const [voiceOverOption, setVoiceOverOption] = useState<string>('with-vo');
  const [editingProfile, setEditingProfile] = useState<string>(editingProfiles[0]);
  const [characterStyle, setCharacterStyle] = useState<string>(characterStyleOptions[0]);
  const [generationMode, setGenerationMode] = useState<GenerationMode>('creative');
  const [creativityLevel, setCreativityLevel] = useState<number>(2);
  const [isAutoLockEnabled, setIsAutoLockEnabled] = useState<boolean>(true);
  const [isCharacterAutoCreationEnabled, setIsCharacterAutoCreationEnabled] = useState<boolean>(false);
  const [videoResolution, setVideoResolution] = useState<'720p' | '1080p'>('720p');
  
  const [result, setResult] = useState<FullJsonResponse | null>(null);
  const [sceneJsonStrings, setSceneJsonStrings] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadingMessage, setLoadingMessage] = useState<string>('');
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [generationStep, setGenerationStep] = useState<GenerationStep>('ideation');
  const [draftBible, setDraftBible] = useState<DraftBible | null>(null);
  const [finalCharacters, setFinalCharacters] = useState<CharacterInput[]>([]);
  const [finalObjects, setFinalObjects] = useState<KeyObjectInput[]>([]);
  const [qcReport, setQcReport] = useState<string | null>(null);
  const [narrativeOutline, setNarrativeOutline] = useState<string>('');
  const [isOutlineLoading, setIsOutlineLoading] = useState<boolean>(false);
  const [isOutlineVisible, setIsOutlineVisible] = useState<boolean>(false);
  const [missingCharacters, setMissingCharacters] = useState<string[]>([]);
  const [expandedCharId, setExpandedCharId] = useState<string | null>(null);

  // State for character processing
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [processingMessage, setProcessingMessage] = useState<string>('');

  // State for Visual Lock feature
  const [isGeneratingPreviews, setIsGeneratingPreviews] = useState<boolean>(false);
  const [previewGenerationStatus, setPreviewGenerationStatus] = useState<PreviewGenerationStatus>({});
  const [isVisualLockModalOpen, setIsVisualLockModalOpen] = useState<boolean>(false);
  const [generatingAnchorId, setGeneratingAnchorId] = useState<string | null>(null);

  // VEO Integration State
  const [isVeoConnected, setIsVeoConnected] = useState(false);


  const generationController = useRef<AbortController | null>(null);
  const logsEndRef = useRef<HTMLDivElement | null>(null);

  const addLog = (message: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogs(prev => [...prev, `[${timestamp}] ${message}`]);
  };

  useEffect(() => {
    if (isLoading) {
      logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, isLoading]);

  useEffect(() => {
    const checkApiKey = async () => {
      // @ts-ignore
      if (window.aistudio && typeof window.aistudio.hasSelectedApiKey === 'function') {
        // @ts-ignore
        const hasKey = await window.aistudio.hasSelectedApiKey();
        setIsVeoConnected(hasKey);
      }
    };
    checkApiKey();
  }, []);
  
  useEffect(() => {
    if (generationMode === 'creative') {
        const totalSeconds = numScenes * AVERAGE_SECONDS_PER_SCENE;
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        const formattedDuration = `${minutes}:${seconds.toString().padStart(2, '0')}`;
        setDuration(formattedDuration);
    }
  }, [numScenes, generationMode]);

  const handleNumScenesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newNumScenes = Math.max(1, parseInt(e.target.value) || 1);
    setNumScenes(newNumScenes);
  };
  
const getEmptyCharacterBible = (id: string): CharacterBlueprint => ({
    character_id: id,
    visual_dna_anchor: '',
    basic_info: { full_name: '', nickname: '', role: 'main', age: '', occupation: '' },
    physical_attributes: { height_cm: '', weight_kg: '', body_type: '', posture: '' },
    facial_features: {
        face_shape: '', skin_tone: '', skin_details: '',
        eyes: { color: '', shape: '' },
        nose: '', lips: '', distinguishing_marks: [], mouth: '', ears: ''
    },
    hair: { color: '', style: '', thickness: '', texture: '' },
    voice_gestures: { voice: '', characteristic_gestures: [] },
    fashion_style: { work: [], casual: [], accessories: [] }
});

const validateAndCorrectSceneNumbers = (scenes: ScenePrompt[]): { correctedScenes: ScenePrompt[], corrections: number } => {
    let corrections = 0;
    const sortedScenes = [...scenes].sort((a, b) => {
        const numA = a.Veo_Prompt_Details?.['0_Scene_Number'] ?? Infinity;
        const numB = b.Veo_Prompt_Details?.['0_Scene_Number'] ?? Infinity;
        return numA - numB;
    });

    const correctedScenes = sortedScenes.map((scene, index) => {
        const expectedSceneNumber = index + 1;
        const actualSceneNumber = scene.Veo_Prompt_Details?.['0_Scene_Number'];

        if (actualSceneNumber !== expectedSceneNumber) {
            console.warn(`SCENE VALIDATION: Correcting scene number for "${scene.Scene_Title}". AI provided ${actualSceneNumber}, client expects ${expectedSceneNumber}.`);
            corrections++;
            
            const newDetails = {
                ...(scene.Veo_Prompt_Details as VeoPromptDetails),
                '0_Scene_Number': expectedSceneNumber
            };
            return { ...scene, Veo_Prompt_Details: newDetails };
        }
        return scene;
    });

    return { correctedScenes, corrections };
};

  // REFACTORED: Centralized, immutable state updater for the entire draft bible.
  const updateDraftBible = useCallback((updater: (draft: DraftBible) => void) => {
    setDraftBible(prev => {
        if (!prev) return null;
        // Deep clone for guaranteed immutability.
        const newDraft = JSON.parse(JSON.stringify(prev));
        updater(newDraft);
        return newDraft;
    });
  }, []);

    const handleImageSelect = async (id: string, file: File, type: 'character' | 'object') => {
        if (!file || !file.type.startsWith('image/')) return;
        try {
            const base64 = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.readAsDataURL(file);
                reader.onload = (e) => {
                    const result = (e.target?.result as string).split(',')[1];
                    if (result) resolve(result);
                    else reject(new Error("Không thể đọc tệp hình ảnh."));
                };
                reader.onerror = () => reject(new Error("Lỗi đọc tệp hình ảnh."));
            });
            const imageForUi = { base64, mimeType: file.type };

            if (type === 'character') {
                updateDraftBible(draft => {
                    const char = draft.characters.find(c => c.id === id);
                    if (char) char.image = imageForUi;
                });
                // Automatically enrich character on image upload
                await handleEnrichCharacter(id, imageForUi);
            } else {
                updateDraftBible(draft => {
                    const obj = draft.keyObjects.find(o => o.id === id);
                    if (obj) obj.image = imageForUi;
                });
                // Automatically enrich object on image upload
                await handleEnrichObject(id, imageForUi);
            }
        } catch (err) {
            console.error("Error reading file:", err);
            const errorMessage = err instanceof Error ? err.message : 'Unknown error reading file.';
            setError(`Lỗi xử lý ảnh: ${errorMessage}`);
        }
    };


    const handleEnrichCharacter = async (id: string, newImage?: { base64: string; mimeType: string }) => {
    setProcessingId(id);
    setError(null);
    
    const characterToUpdate = draftBible?.characters.find(c => c.id === id);
    if (!characterToUpdate) {
        setError(`Không thể tìm thấy nhân vật với ID: ${id}`);
        setProcessingId(null);
        return;
    }
    
    try {
      // Use the newly uploaded image if provided, otherwise fall back to the one in state.
      const imageForApi = newImage || characterToUpdate?.image || undefined;
      
      if (imageForApi) {
        // --- TWO-STEP PROCESS FOR IMAGES for perceived speed ---
        // 1. Fast Visual DNA Extraction
        setProcessingMessage("Đang trích xuất DNA Hình ảnh...");
        const visualDataString = await generateVisualDnaForCharacter(idea, characterToUpdate.bible.basic_info.full_name, imageForApi);
        const visualData = safeJsonParse(visualDataString);

        // Immediately update the UI with the visual information
        let bibleWithVisuals: CharacterBlueprint = characterToUpdate.bible;
        updateDraftBible(draft => {
            const char = draft.characters.find(c => c.id === id);
            if (char) {
                // Merge existing bible with new visual data, overwriting visual fields
                char.bible = {
                    ...char.bible,
                    ...visualData,
                    physical_attributes: { ...char.bible.physical_attributes, ...visualData.physical_attributes },
                    facial_features: { ...char.bible.facial_features, ...visualData.facial_features },
                    hair: { ...char.bible.hair, ...visualData.hair },
                    fashion_style: { ...char.bible.fashion_style, ...visualData.fashion_style },
                };
                bibleWithVisuals = char.bible; // Store for the next step
            }
        });

        // 2. Slower, text-based enrichment
        setProcessingMessage("Đang làm giàu chi tiết...");
        const finalBibleString = await enrichCharacterBible(idea, bibleWithVisuals, language);
        const finalBible: CharacterBlueprint = safeJsonParse(finalBibleString);

        updateDraftBible(draft => {
            const char = draft.characters.find(c => c.id === id);
            if (char) char.bible = finalBible;
        });

      } else {
        // --- SINGLE-STEP PROCESS FOR TEXT-ONLY ---
        setProcessingMessage("Đang làm giàu chi tiết văn bản...");
        const finalBibleString = await enrichCharacterBible(idea, characterToUpdate.bible, language);
        const finalBible: CharacterBlueprint = safeJsonParse(finalBibleString);

        updateDraftBible(draft => {
            const char = draft.characters.find(c => c.id === id);
            if (char) char.bible = finalBible;
        });
      }
    } catch (err) {
      console.error("Error during character enrichment:", err);
      const errorMessage = err instanceof Error ? err.message : 'Unknown error during character processing.';
      setError(`Lỗi xử lý nhân vật: ${errorMessage}`);
    } finally {
      setProcessingId(null);
      setProcessingMessage('');
    }
  };
    
  const handleEnrichObject = async (id: string, image: { base64: string; mimeType: string }) => {
    setProcessingId(id);
    setError(null);
    setProcessingMessage("Đang trích xuất DNA Vật thể...");
    
    const objectToUpdate = draftBible?.keyObjects.find(o => o.id === id);
    if (!objectToUpdate) {
        setError(`Không thể tìm thấy vật thể với ID: ${id}`);
        setProcessingId(null);
        return;
    }
    
    try {
      const finalBibleString = await updateObjectBible(
          idea, objectToUpdate.bible, image
      );
      const finalBible: KeyObjectBlueprint = safeJsonParse(finalBibleString);

      updateDraftBible(draft => {
          const obj = draft.keyObjects.find(o => o.id === id);
          if (obj) obj.bible = finalBible;
      });
    } catch (err) {
      console.error("Error during object enrichment:", err);
      const errorMessage = err instanceof Error ? err.message : 'Unknown error during object processing.';
      setError(`Lỗi xử lý vật thể: ${errorMessage}`);
    } finally {
      setProcessingId(null);
      setProcessingMessage('');
    }
  };

  const handleStopGeneration = () => {
    if (generationController.current) {
        generationController.current.abort();
        addLog('Yêu cầu dừng đã được gửi.');
    }
  };

  const handleGenerate = async () => {
    if (!idea.trim()) {
      setError('Vui lòng nhập ý tưởng hoặc kịch bản của bạn.');
      return;
    }

    generationController.current = new AbortController();
    setIsLoading(true);
    setLogs([]);
    const updateStatus = (msg: string) => {
        setLoadingMessage(msg);
        addLog(msg);
    };
    updateStatus('Bắt đầu quá trình tạo...');
    setError(null);
    setResult(null);
    setQcReport(null);
    setDraftBible(null);
    setMissingCharacters([]);

    try {
        let bibleString;
        if (generationMode === 'conversion') {
            updateStatus('Đang phân tích kịch bản và tạo Production Bible...');
            bibleString = await generateBibleFromScript(idea, language, editingProfile, characterStyle);
        } else {
            updateStatus('Đang phân tích ý tưởng và tạo Production Bible...');
            bibleString = await generateProductionBible(idea, language, editingProfile, creativityLevel, characterStyle);
        }
        if (generationController.current.signal.aborted) throw new Error("Generation cancelled by user.");
        addLog('Production Bible đã được tạo thành công.');

        const bible: ProductionBible = safeJsonParse(bibleString);

        if (Object.keys(bible).length === 0 || !bible.Character_Blueprints) {
            throw new Error("The AI returned an empty or invalid Production Bible. This can happen with very complex or restricted prompts. Please try simplifying your idea or adjusting the creativity settings.");
        }
        
        const draftBibleForReview: DraftBible = {
            characters: (bible.Character_Blueprints || []).map(cb => {
                const defaultBible = getEmptyCharacterBible(cb.character_id || `char_${Date.now()}`);
                const mergedBible: CharacterBlueprint = {
                    ...defaultBible,
                    ...cb,
                    basic_info: { ...defaultBible.basic_info, ...(cb.basic_info || {}) },
                    physical_attributes: { ...defaultBible.physical_attributes, ...(cb.physical_attributes || {}) },
                    facial_features: {
                        ...defaultBible.facial_features,
                        ...(cb.facial_features || {}),
                        eyes: { ...defaultBible.facial_features.eyes, ...(cb.facial_features?.eyes || {}) },
                    },
                    hair: { ...defaultBible.hair, ...(cb.hair || {}) },
                    voice_gestures: { ...defaultBible.voice_gestures, ...(cb.voice_gestures || {}) },
                    fashion_style: { ...defaultBible.fashion_style, ...(cb.fashion_style || {}) },
                };
            
                return {
                    id: mergedBible.character_id,
                    image: null,
                    anchorImage: null,
                    bible: mergedBible,
                };
            }),
            keyObjects: (bible.Key_Object_Blueprints || []).map((ko, i) => ({ 
                id: `ko_${Date.now()}_${i}`, 
                name: ko.Object_Name, 
                description: ko.Detailed_Description,
                image: null,
                anchorImage: null,
                bible: ko,
            })),
            settings: (bible.Setting_Blueprints || []).map((s, i) => ({ 
                id: `s_${Date.now()}_${i}`, 
                name: s.Setting_Name, 
                description: s.Detailed_Description 
            })),
            styleGuide: bible.Style_Guide || '',
            audioDirection: bible.Audio_Direction || '',
            relationships: bible.Relationships || {},
            consistency_protocol: {
                checkpoints: bible.consistency_protocol?.checkpoints?.join(', ') || '10, 25, 50, 75, 100, 150',
                auto_correction: bible.consistency_protocol?.auto_correction || 'ENABLED',
                drift_detection: bible.consistency_protocol?.drift_detection || 'SENSITIVE',
            }
        };
        
        if (isCharacterAutoCreationEnabled) {
            updateStatus('Bắt đầu quá trình tạo concept tự động...');
            const allItems = [
                ...draftBibleForReview.characters.map(c => ({ item: c, type: 'character' as const })),
                ...draftBibleForReview.keyObjects.map(o => ({ item: o, type: 'object' as const }))
            ];
        
            if (allItems.length > 0) {
                const CONCURRENCY_LIMIT = 5; 
                let completedCount = 0;
                const totalCount = allItems.length;
                updateStatus(`Đang xử lý song song ${totalCount} concept (nhân vật & vật thể)...`);
                
                const processItem = async (item: CharacterInput | KeyObjectInput, type: 'character' | 'object') => {
                    if (generationController.current!.signal.aborted) throw new Error("Generation cancelled by user.");
                    
                    const itemName = type === 'character' ? (item as CharacterInput).bible.basic_info.full_name : (item as KeyObjectInput).bible.Object_Name;
                    
                    try {
                        if (type === 'character') {
                            const charItem = item as CharacterInput;
                            updateStatus(`Đang tạo concept cho: ${itemName || charItem.id} (${completedCount + 1}/${totalCount})`);
                            const image = await generateCharacterAnchorImage(charItem, draftBibleForReview.styleGuide);
                            charItem.image = image;
                            charItem.anchorImage = image;

                            updateStatus(`Đang trích xuất DNA cho: ${itemName || charItem.id} (${completedCount + 1}/${totalCount})`);
                            const visualDataString = await generateVisualDnaForCharacter(idea, charItem.bible.basic_info.full_name, image);
                            const visualData = safeJsonParse(visualDataString);

                            const bibleWithVisuals: CharacterBlueprint = {
                                ...charItem.bible, ...visualData,
                                physical_attributes: { ...charItem.bible.physical_attributes, ...visualData.physical_attributes },
                                facial_features: { ...charItem.bible.facial_features, ...visualData.facial_features },
                                hair: { ...charItem.bible.hair, ...visualData.hair },
                                fashion_style: { ...charItem.bible.fashion_style, ...visualData.fashion_style },
                            };
                            charItem.bible = bibleWithVisuals;

                            updateStatus(`Đang làm giàu chi tiết cho: ${itemName || charItem.id} (${completedCount + 1}/${totalCount})`);
                            const finalBibleString = await enrichCharacterBible(idea, charItem.bible, language);
                            charItem.bible = safeJsonParse(finalBibleString) as CharacterBlueprint;

                        } else {
                            const objItem = item as KeyObjectInput;
                            updateStatus(`Đang tạo concept cho: ${itemName || objItem.id} (${completedCount + 1}/${totalCount})`);
                            const image = await generateObjectAnchorImage(objItem, draftBibleForReview.styleGuide);
                            objItem.image = image;
                            objItem.anchorImage = image;

                            updateStatus(`Đang trích xuất DNA cho: ${itemName || objItem.id} (${completedCount + 1}/${totalCount})`);
                            const updatedBibleString = await updateObjectBible(idea, objItem.bible, image);
                            objItem.bible = safeJsonParse(updatedBibleString) as KeyObjectBlueprint;
                        }
                    } catch (e) {
                        console.warn(`Image generation or DNA extraction failed for ${item.id}:`, e);
                        addLog(`LỖI: Không thể xử lý hoàn toàn ${item.id}. Lỗi quota có thể xảy ra. Thử lại sau.`);
                    } finally {
                        completedCount++;
                        updateStatus(`Hoàn thành ${completedCount}/${totalCount} concept.`);
                    }
                };

                const itemIterator = allItems[Symbol.iterator]();
                const worker = async (iterator: IterableIterator<typeof allItems[0]>) => {
                    for (const { item, type } of iterator) {
                        await processItem(item, type);
                    }
                };

                const workerPromises = Array(CONCURRENCY_LIMIT).fill(null).map(() => worker(itemIterator));
                await Promise.all(workerPromises);

                addLog('Tự động tạo concept và DNA hoàn tất.');
            }
        }

        setDraftBible(draftBibleForReview);
        if (draftBibleForReview.characters.length > 0) {
            setExpandedCharId(draftBibleForReview.characters[0].id);
        } else {
            setExpandedCharId(null);
        }
        setGenerationStep('review');
        addLog('Chuyển sang bước xem lại Production Bible.');

    } catch (e) {
      if (generationController.current?.signal.aborted) {
          addLog('Quá trình tạo đã bị người dùng hủy bỏ.');
      } else {
          console.error("Error generating production bible:", e);
          const errorMessage = e instanceof Error ? e.message : 'Lỗi không xác định.';
          setError(`Không thể tạo Production Bible: ${errorMessage}`);
          addLog(`LỖI: ${errorMessage}`);
      }
    } finally {
      setIsLoading(false);
      generationController.current = null;
    }
  };

  const handleConfirmBibleAndGenerate = async (bibleToUse?: DraftBible) => {
    const currentBible = bibleToUse || draftBible;
    if (!currentBible) return;

    // Use existing controller if in auto mode, or create a new one
    if (!generationController.current) {
        generationController.current = new AbortController();
    }
    
    setIsLoading(true);
    setError(null);
    let cumulativeReport = "";
    
    const updateStatus = (msg: string) => {
        setLoadingMessage(msg);
        addLog(msg);
    };

    updateStatus('Đang hoàn thiện Production Bible...');
    const finalBible: ProductionBible = {
        Character_Blueprints: currentBible.characters.map(c => c.bible),
        Key_Object_Blueprints: currentBible.keyObjects.map(o => o.bible),
        Setting_Blueprints: currentBible.settings.map(({id, name, description}) => ({ Setting_Name: name, Detailed_Description: description})),
        Style_Guide: currentBible.styleGuide,
        Audio_Direction: currentBible.audioDirection,
        Relationships: currentBible.relationships,
        consistency_protocol: {
            checkpoints: currentBible.consistency_protocol.checkpoints.split(',').map(s => parseInt(s.trim())).filter(n => !isNaN(n)),
            auto_correction: currentBible.consistency_protocol.auto_correction,
            drift_detection: currentBible.consistency_protocol.drift_detection,
        }
    };
    setFinalCharacters(currentBible.characters);
    setFinalObjects(currentBible.keyObjects);
    
    try {
        let scenes: ScenePrompt[] = [];
        const generationProfile: GenerationProfile = 'quality'; // Locked to high quality

        if (generationMode === 'conversion') {
            updateStatus('Đang chuyển đổi kịch bản của bạn thành các cảnh chi tiết...');
            const scenesString = await generateAllScenesFromScript(
                idea, finalBible, currentBible.characters, currentBible.keyObjects, language, voiceOverOption, generationProfile
            );
            scenes = safeJsonParse(scenesString);
        
        } else {
            // --- CREATIVE MODE (NOW ALWAYS PARALLEL & HIGH QUALITY) ---
            updateStatus(`Đang tạo dàn ý tổng thể cho ${numScenes} cảnh...`);
            const storyOutline = await generateInitialOutline(idea, finalBible, numScenes, editingProfile, creativityLevel);
            if (generationController.current.signal.aborted) throw new Error("Generation cancelled by user.");
            addLog('Dàn ý đã được tạo.');

            const outlineLines = storyOutline.split('\n').filter(line => line.startsWith('Scene'));
            const totalBatches = Math.ceil(numScenes / BATCH_SIZE);
            updateStatus(`Đang tạo kịch bản (Chế độ song song, ${totalBatches} lô)...`);
            const batchPromises: Promise<string>[] = [];
            for (let i = 0; i < numScenes; i += BATCH_SIZE) {
                const startScene = i + 1;
                const endScene = Math.min(i + BATCH_SIZE, numScenes);
                 if (generationController.current.signal.aborted) throw new Error("Generation cancelled by user.");

                updateStatus(`Đang tạo kịch bản... Cảnh ${startScene} đến ${endScene} / ${numScenes}`);
                const plotSoFar = outlineLines.slice(0, i).join('\n');
                batchPromises.push(generateSceneBatch(
                    idea, finalBible, currentBible.characters, currentBible.keyObjects, language, startScene, endScene, plotSoFar,
                    generationProfile, voiceOverOption, editingProfile, creativityLevel, characterStyle, isAutoLockEnabled
                ));
            }

            if (generationController.current.signal.aborted) throw new Error("Generation cancelled by user.");

            const batchStrings = await Promise.all(batchPromises);
            let combinedScenes: ScenePrompt[] = [];
            batchStrings.forEach(batchString => {
                const newBatch: ScenePrompt[] = safeJsonParse(batchString);
                combinedScenes.push(...newBatch);
            });
            scenes = combinedScenes;
            addLog(`Tạo thành công ${scenes.length} cảnh.`);
        }
        
        if (generationController.current.signal.aborted) throw new Error("Generation cancelled by user.");
        
        // --- AUTOMATED POST-GENERATION ENHANCEMENT (REFACTORED) ---
        updateStatus('Kiểm tra nhân vật phụ...');
        const missingCharsString = await analyzeScriptForCharacters(scenes, finalBible);
        const missing = safeJsonParse(missingCharsString);
        if (missing.length > 0) {
            setMissingCharacters(missing);
            setGenerationStep('review');
            setIsLoading(false);
            setLoadingMessage('');
            setError(null);
            addLog(`CẢNH BÁO: Phát hiện ${missing.length} nhân vật không xác định. Yêu cầu người dùng xác nhận.`);
            return;
        }
        
        updateStatus('Đang chạy bước đánh bóng cuối cùng (Story Editor & QC)...');
        const polishResultString = await finalPolishPass(finalBible, scenes, editingProfile, language, generationProfile);
        const polishResult = safeJsonParse(polishResultString);
        scenes = polishResult.corrected_scenes || scenes;
        if(polishResult.qc_report) {
            cumulativeReport += `\n\n**Báo cáo Đánh bóng Cuối cùng:**\n${formatReport(polishResult.qc_report)}`;
            addLog('Hoàn tất bước đánh bóng cuối cùng.');
        }
      
        // --- FINAL VALIDATION ---
        const { correctedScenes, corrections } = validateAndCorrectSceneNumbers(scenes);
        if (corrections > 0) {
            const correctionMsg = `System QC: Auto-corrected ${corrections} scene numbering errors from the AI.`;
            cumulativeReport += `\n\n**${correctionMsg}**`;
            addLog(correctionMsg);
        }
        
        // Initialize video generation status for each scene
        const scenesWithVideoStatus = correctedScenes.map(scene => ({
            ...scene,
            videoGenerationStatus: 'idle' as const,
        }));
        
        setQcReport(cumulativeReport.trim());

        const finalJson: FullJsonResponse = {
            Video_Title: `Generated Script for: ${idea.substring(0, 30)}...`,
            Video_Duration: duration, Total_Scenes_Requested: scenesWithVideoStatus.length,
            Production_Language: language, AspectRatio: aspectRatio, Model: model,
            Scene_Prompts: scenesWithVideoStatus, ...finalBible,
        };

        setResult(finalJson);
        setSceneJsonStrings(
            scenesWithVideoStatus.reduce((acc, scene) => {
                acc[scene.Scene_ID] = JSON.stringify(scene.Veo_Prompt_Details, null, 2);
                return acc;
            }, {} as Record<string, string>)
        );
        setGenerationStep('result');
        addLog('Hoàn tất! Hiển thị kết quả.');
    } catch (e) {
      if (generationController.current?.signal.aborted) {
        addLog('Quá trình tạo đã bị người dùng hủy bỏ.');
      } else {
        console.error("Error generating scenes:", e);
        const errorMessage = e instanceof Error ? e.message : 'Lỗi không xác định.';
        setError(`Không thể tạo kịch bản: ${errorMessage}`);
        addLog(`LỖI: ${errorMessage}`);
      }
    } finally {
      setIsLoading(false);
      setLoadingMessage('');
      generationController.current = null;
    }
  };

  const handleGenerateOutline = async () => {
    if (!draftBible) return;
    setIsOutlineVisible(true);
    setIsOutlineLoading(true);
    setError(null);
    try {
        const finalBible: ProductionBible = {
            Character_Blueprints: draftBible.characters.map(c => c.bible),
            Key_Object_Blueprints: draftBible.keyObjects.map(o => o.bible),
            Setting_Blueprints: draftBible.settings.map(({id, name, description}) => ({ Setting_Name: name, Detailed_Description: description})),
            Style_Guide: draftBible.styleGuide,
            Audio_Direction: draftBible.audioDirection,
            Relationships: draftBible.relationships,
        };
        const outline = await generateNarrativeOutline(idea, finalBible, language);
        setNarrativeOutline(outline);
    } catch (e) {
        const errorMessage = e instanceof Error ? e.message : 'Lỗi không xác định.';
        setError(`Không thể tạo dàn ý: ${errorMessage}`);
        setIsOutlineVisible(false);
    } finally {
        setIsOutlineLoading(false);
    }
  };

  const handleBackToIdeation = () => {
    setGenerationStep('ideation');
    setResult(null);
    setDraftBible(null);
    setQcReport(null);
  };
  
  const handleBackToReview = () => {
    setGenerationStep('review');
    setResult(null);
    setQcReport(null);
    setMissingCharacters([]);
  };
  
  const handleAddCharacter = useCallback(() => {
    const newId = `char_${Date.now()}`;
    updateDraftBible(draft => {
        const newChar: CharacterInput = { id: newId, image: null, anchorImage: null, bible: getEmptyCharacterBible(newId) };
        draft.characters.push(newChar);
    });
    setExpandedCharId(newId);
  }, [updateDraftBible]);
  
  const handleRemoveCharacter = (idToRemove: string) => {
    updateDraftBible(draft => {
        // 1. Remove the character from the main list
        draft.characters = draft.characters.filter((c: CharacterInput) => c.id !== idToRemove);

        // 2. Remove any relationships involving that character's ID
        const newRelationships: { [key: string]: string } = {};
        for (const key in draft.relationships) {
            if (!key.split(':').includes(idToRemove)) {
                newRelationships[key] = draft.relationships[key];
            }
        }
        draft.relationships = newRelationships;
    });
    // If the expanded character was the one deleted, collapse it.
    if (expandedCharId === idToRemove) {
        setExpandedCharId(null);
    }
  };

  const handleRefineScene = async (sceneId: string, currentJsonString: string) => {
    if (!result) return;
    try {
      const refinedDetailsString = await refineScenePrompt(currentJsonString, result, 'quality', isAutoLockEnabled);
      const refinedDetails: VeoPromptDetails = safeJsonParse(refinedDetailsString);
      
      setResult(prev => {
        if (!prev) return null;
        return {
          ...prev,
          Scene_Prompts: prev.Scene_Prompts.map(p =>
            p.Scene_ID === sceneId ? { ...p, Veo_Prompt_Details: refinedDetails } : p
          )
        };
      });
      setSceneJsonStrings(prev => ({ ...prev, [sceneId]: JSON.stringify(refinedDetails, null, 2) }));
    } catch (e) {
      console.error("Error refining scene:", e);
      setError("Không thể tinh chỉnh cảnh.");
    }
  };
  
  const handleRegenerateScene = async (sceneId: string, sceneNumber: number) => {
    if (!result) return;
    try {
        const newDetailsString = await regenerateScene(idea, result, finalCharacters, finalObjects, sceneNumber, language, voiceOverOption, isAutoLockEnabled);
        const newDetails: VeoPromptDetails = safeJsonParse(newDetailsString);

        setResult(prev => {
            if (!prev) return null;
            return {
                ...prev,
                Scene_Prompts: prev.Scene_Prompts.map(p =>
                    p.Scene_ID === sceneId ? { ...p, Veo_Prompt_Details: newDetails } : p
                )
            };
        });
        setSceneJsonStrings(prev => ({ ...prev, [sceneId]: JSON.stringify(newDetails, null, 2) }));

    } catch (e) {
        console.error("Error regenerating scene:", e);
        setError("Không thể tái tạo cảnh.");
    }
  };

  const handleDeleteScene = (sceneId: string) => {
      setResult(prev => {
          if (!prev) return null;
          const updatedPrompts = prev.Scene_Prompts.filter(p => p.Scene_ID !== sceneId);
          const { correctedScenes } = validateAndCorrectSceneNumbers(updatedPrompts);
          
          const newJsonStrings = { ...sceneJsonStrings };
          delete newJsonStrings[sceneId];
          correctedScenes.forEach(scene => {
             newJsonStrings[scene.Scene_ID] = JSON.stringify(scene.Veo_Prompt_Details, null, 2);
          });
          setSceneJsonStrings(newJsonStrings);

          return { ...prev, Scene_Prompts: correctedScenes };
      });
  };
  
  const handleExportJson = () => {
        if (!result) return;
        const jsonString = JSON.stringify(result, null, 2);
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `VEO3_Script_${Date.now()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleGenerateAnchorImage = async (id: string, type: 'character' | 'object') => {
        if (!result) return;
        setGeneratingAnchorId(id);
        setError(null);
        try {
            if (type === 'character') {
                const character = finalCharacters.find(c => c.id === id);
                if (!character) throw new Error("Character not found");
                const newAnchorImage = await generateCharacterAnchorImage(character, result.Style_Guide);
                setFinalCharacters(prev => prev.map(c => 
                    c.id === id ? { ...c, anchorImage: newAnchorImage } : c
                ));
            } else {
                const object = finalObjects.find(o => o.id === id);
                if (!object) throw new Error("Object not found");
                const newAnchorImage = await generateObjectAnchorImage(object, result.Style_Guide);
                setFinalObjects(prev => prev.map(o => 
                    o.id === id ? { ...o, anchorImage: newAnchorImage } : o
                ));
            }
        } catch(e) {
            console.error("Failed to generate anchor image", e);
            setError(`Không thể tạo ảnh neo ${type === 'character' ? 'nhân vật' : 'vật thể'}.`);
        } finally {
            setGeneratingAnchorId(null);
        }
    };

    const handleAnchorImageUpload = async (id: string, file: File, type: 'character' | 'object') => {
        if (!result || !file || !file.type.startsWith('image/')) return;
        setGeneratingAnchorId(id);
        setError(null);
        try {
            const base64 = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.readAsDataURL(file);
                reader.onload = (e) => {
                    const res = (e.target?.result as string).split(',')[1];
                    if (res) resolve(res);
                    else reject(new Error("Không thể đọc tệp hình ảnh."));
                };
                reader.onerror = (err) => reject(err);
            });
            const newAnchorImage = { base64, mimeType: file.type };
    
            if (type === 'character') {
                const character = finalCharacters.find(c => c.id === id);
                if (!character) throw new Error("Character not found");
    
                // Re-enrich bible to get new DNA based on the uploaded image
                const updatedBibleString = await enrichCharacterBible(idea, character.bible, language);
                const updatedBible: CharacterBlueprint = safeJsonParse(updatedBibleString);
    
                // Update state immutably
                setFinalCharacters(prev => prev.map(c => 
                    c.id === id ? { ...c, anchorImage: newAnchorImage } : c
                ));
    
                setResult(prev => {
                    if (!prev) return null;
                    const newBPs = prev.Character_Blueprints.map(cb =>
                        cb.character_id === id ? updatedBible : cb
                    );
                    return { ...prev, Character_Blueprints: newBPs };
                });
    
            } else { // type === 'object'
                const object = finalObjects.find(o => o.id === id);
                if (!object) throw new Error("Object not found");
                
                // Re-enrich bible to get new DNA based on the uploaded image
                const updatedBibleString = await updateObjectBible(idea, object.bible, newAnchorImage);
                const updatedBible: KeyObjectBlueprint = safeJsonParse(updatedBibleString);
    
                setFinalObjects(prev => prev.map(o => 
                    o.id === id ? { ...o, anchorImage: newAnchorImage } : o
                ));
    
                setResult(prev => {
                    if (!prev) return null;
                    const newBPs = prev.Key_Object_Blueprints.map(ob =>
                        ob.Object_Name === object.bible.Object_Name ? updatedBible : ob
                    );
                    return { ...prev, Key_Object_Blueprints: newBPs };
                });
            }
        } catch(e) {
            console.error("Failed to upload and sync anchor image", e);
            const errorMessage = e instanceof Error ? e.message : 'Unknown error.';
            setError(`Không thể tải lên và đồng bộ ảnh neo: ${errorMessage}`);
        } finally {
            setGeneratingAnchorId(null);
        }
    };

    const handleGeneratePreviews = async () => {
        if (!result) return;
        setIsVisualLockModalOpen(false);
        setIsGeneratingPreviews(true);
        setError(null);
        
        const scenesToProcess = result.Scene_Prompts;
        const initialStatus = scenesToProcess.reduce((acc, scene) => {
            acc[scene.Scene_ID] = 'pending';
            return acc;
        }, {} as PreviewGenerationStatus);
        setPreviewGenerationStatus(initialStatus);

        const CONCURRENCY_LIMIT = 4; // Process up to 4 images at once
        let anyErrors = false;
        const generatedImagesMap = new Map<string, { base64: string; mimeType: string; }>();

        // This function processes a single scene and updates its status.
        const processScene = async (scene: ScenePrompt) => {
            try {
                setPreviewGenerationStatus(prev => ({ ...prev, [scene.Scene_ID]: 'generating' }));
                
                const charactersInScene = scene.Veo_Prompt_Details['3_Character_Enforcement']?.map(c => c.character_id) || [];
                const characterAnchors = finalCharacters
                    .filter(fc => charactersInScene.includes(fc.id) && fc.anchorImage)
                    .map(fc => ({ 
                        charId: fc.id, 
                        charName: fc.bible.basic_info.full_name, 
                        image: fc.anchorImage!,
                        visualDna: fc.bible.visual_dna_anchor || ''
                    }));
                
                const objectsInScene = scene.Veo_Prompt_Details['3.5_Object_Enforcement']?.map(o => o.object_name) || [];
                const objectAnchors = finalObjects
                    .filter(fo => objectsInScene.includes(fo.bible.Object_Name) && fo.anchorImage)
                    .map(fo => ({
                        objName: fo.bible.Object_Name,
                        image: fo.anchorImage!,
                        visualDna: fo.bible.visual_dna_anchor || ''
                    }));

                const newImage = await generateScenePreviewImage(scene.Veo_Prompt_Details, characterAnchors, objectAnchors);
                generatedImagesMap.set(scene.Scene_ID, newImage);
                setPreviewGenerationStatus(prev => ({ ...prev, [scene.Scene_ID]: 'done' }));
            } catch (err) {
                console.error(`Failed to generate preview for scene ${scene.Scene_ID}`, err);
                anyErrors = true;
                setPreviewGenerationStatus(prev => ({ ...prev, [scene.Scene_ID]: 'error' }));
            }
        };

        const sceneIterator = scenesToProcess[Symbol.iterator]();
        
        // This is a "worker" that will keep taking scenes from the iterator until it's empty.
        const worker = async () => {
            for (const scene of sceneIterator) {
                await processScene(scene);
            }
        };

        // Start N workers. They will all pull from the same iterator, ensuring concurrency.
        const workers = Array(CONCURRENCY_LIMIT).fill(null).map(worker);
        await Promise.all(workers);
        
        // Once all workers are done, update the main result state.
        setResult(prevResult => {
            if (!prevResult) return null;
            const updatedPrompts = prevResult.Scene_Prompts.map(p => {
                if (generatedImagesMap.has(p.Scene_ID)) {
                    return { ...p, previewImage: generatedImagesMap.get(p.Scene_ID)! };
                }
                return p;
            });
            return { ...prevResult, Scene_Prompts: updatedPrompts };
        });

        if (anyErrors) {
            setError(`Không thể tạo ảnh xem trước cho một hoặc nhiều cảnh. Các cảnh không thành công đã được đánh dấu.`);
        }
        setIsGeneratingPreviews(false);
    };

    const handleRetryPreview = async (sceneId: string) => {
        if (!result) return;
        setError(null);

        const sceneToRetry = result.Scene_Prompts.find(s => s.Scene_ID === sceneId);
        if (!sceneToRetry) return;

        try {
            setPreviewGenerationStatus(prev => ({ ...prev, [sceneId]: 'generating' }));
            
            const charactersInScene = sceneToRetry.Veo_Prompt_Details['3_Character_Enforcement']?.map(c => c.character_id) || [];
            const characterAnchors = finalCharacters
                .filter(fc => charactersInScene.includes(fc.id) && fc.anchorImage)
                .map(fc => ({ 
                    charId: fc.id, 
                    charName: fc.bible.basic_info.full_name, 
                    image: fc.anchorImage!,
                    visualDna: fc.bible.visual_dna_anchor || ''
                }));
            
            const objectsInScene = sceneToRetry.Veo_Prompt_Details['3.5_Object_Enforcement']?.map(o => o.object_name) || [];
            const objectAnchors = finalObjects
                .filter(fo => objectsInScene.includes(fo.bible.Object_Name) && fo.anchorImage)
                .map(fo => ({
                    objName: fo.bible.Object_Name,
                    image: fo.anchorImage!,
                    visualDna: fo.bible.visual_dna_anchor || ''
                }));

            const newImage = await generateScenePreviewImage(sceneToRetry.Veo_Prompt_Details, characterAnchors, objectAnchors);

            setResult(prevResult => {
                if (!prevResult) return null;
                const updatedPrompts = prevResult.Scene_Prompts.map(p => 
                    p.Scene_ID === sceneId ? { ...p, previewImage: newImage } : p
                );
                return { ...prevResult, Scene_Prompts: updatedPrompts };
            });
            setPreviewGenerationStatus(prev => ({ ...prev, [sceneId]: 'done' }));

        } catch (err) {
            console.error(`Failed to retry preview for scene ${sceneId}`, err);
            setError(`Không thể thử lại ảnh xem trước cho cảnh ${sceneToRetry.Veo_Prompt_Details['0_Scene_Number']}.`);
            setPreviewGenerationStatus(prev => ({ ...prev, [sceneId]: 'error' }));
        }
    };
    
    const previewProgress = useMemo(() => {
        if (!isGeneratingPreviews || !result) return 0;
        const total = result.Scene_Prompts.length;
        if (total === 0) return 0;
        const doneCount = Object.values(previewGenerationStatus).filter(s => s === 'done' || s === 'error').length;
        return (doneCount / total) * 100;
    }, [isGeneratingPreviews, previewGenerationStatus, result]);

    const handleConnectVeo = async () => {
        // @ts-ignore
        if (window.aistudio && typeof window.aistudio.openSelectKey === 'function') {
            try {
                // @ts-ignore
                await window.aistudio.openSelectKey();
                // Optimistically set to true. The actual check happens in the API call.
                setIsVeoConnected(true); 
                addLog('Đã mở hộp thoại chọn API key. Vui lòng chọn key của bạn.');
            } catch (e) {
                console.error("Error opening API key selection:", e);
                setError("Không thể mở hộp thoại chọn API key.");
            }
        } else {
            setError("Chức năng kết nối Veo không khả dụng trong môi trường này.");
        }
    };

    const updateSceneVideoStatus = (sceneId: string, status: ScenePrompt['videoGenerationStatus'], data?: { videoUri?: string, videoBlobUrl?: string }) => {
        setResult(prev => {
            if (!prev) return null;
            return {
                ...prev,
                Scene_Prompts: prev.Scene_Prompts.map(s =>
                    s.Scene_ID === sceneId ? { ...s, videoGenerationStatus: status, ...data } : s
                )
            };
        });
    };
    
    const handleGenerateVideo = async (sceneId: string): Promise<boolean> => {
        if (!result) return false;
        const scene = result.Scene_Prompts.find(s => s.Scene_ID === sceneId);
        if (!scene) return false;
    
        updateSceneVideoStatus(sceneId, 'generating');
        setError(null);
    
        try {
            const promptText = sceneJsonStrings[sceneId] || JSON.stringify(scene.Veo_Prompt_Details);
            const videoUri = await generateVideoFromPrompt(promptText, aspectRatio, videoResolution, model, scene.previewImage);
            
            // Fetch the video blob
            const response = await fetch(`${videoUri}&key=${process.env.API_KEY}`);
            if (!response.ok) {
                throw new Error(`Không thể tải video từ URI. Status: ${response.status}`);
            }
            const blob = await response.blob();
            const videoBlobUrl = URL.createObjectURL(blob);
    
            updateSceneVideoStatus(sceneId, 'done', { videoUri, videoBlobUrl });
            return true;
        } catch (e: any) {
            console.error(`Error generating video for scene ${sceneId}:`, e);
            const errorMessage = e instanceof Error ? e.message : 'Lỗi không xác định.';
            setError(`Không thể tạo video cho Cảnh ${scene.Veo_Prompt_Details['0_Scene_Number']}: ${errorMessage}`);
            updateSceneVideoStatus(sceneId, 'error');
            if (errorMessage.includes("Lỗi Xác thực Veo")) {
                setIsVeoConnected(false); // Reset connection status on auth failure
            }
            return false;
        }
    };
    
    const handleGenerateAllVideos = async () => {
        if (!result) return;
        setError(null); // Clear previous global errors.
        
        const scenesToGenerate = result.Scene_Prompts.filter(s => s.videoGenerationStatus !== 'done');
        if (scenesToGenerate.length === 0) {
            setError("Tất cả các video đã được tạo.");
            return;
        }

        for (const [index, scene] of scenesToGenerate.entries()) {
            const success = await handleGenerateVideo(scene.Scene_ID);
            
            // If an error occurs, the error state is set within handleGenerateVideo.
            // We just need to stop the loop.
            if (!success) {
                addLog(`Đã dừng tạo video hàng loạt do có lỗi ở Cảnh ${scene.Veo_Prompt_Details['0_Scene_Number']}.`);
                break;
            }

            // Add a delay before starting the next video to avoid rate limiting, but not after the last one.
            if (index < scenesToGenerate.length - 1) {
                addLog('Tạm dừng 15 giây để tránh lỗi hạn ngạch Veo...');
                await new Promise(resolve => setTimeout(resolve, 15000));
            }
        }
    };

    const handleDownloadAllVideos = () => {
        if (!result) return;
        let downloadedCount = 0;
        result.Scene_Prompts.forEach((scene, index) => {
            if (scene.videoBlobUrl) {
                // Use a slight delay to prevent the browser from blocking multiple downloads
                setTimeout(() => {
                    const a = document.createElement('a');
                    a.href = scene.videoBlobUrl!;
                    a.download = `Scene_${String(scene.Veo_Prompt_Details['0_Scene_Number']).padStart(3, '0')}_${scene.Scene_Title.replace(/[\s/\\?%*:|"<>]/g, '_')}.mp4`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                }, index * 300); // 300ms delay between each download trigger
                downloadedCount++;
            }
        });
        if (downloadedCount > 0) {
            addLog(`Bắt đầu tải xuống ${downloadedCount} video đã tạo.`);
        } else {
             addLog(`Không có video nào để tải xuống.`);
        }
    };

  const renderWorkspaceContent = () => {
    if (isLoading) {
        return (
            <div className="flex flex-col h-full w-full max-w-4xl mx-auto">
                <div className="text-center py-8 flex-shrink-0">
                    <LoadingSpinner className="w-12 h-12 text-indigo-400 mx-auto" />
                    <h2 className="text-xl font-bold text-gray-200 mt-6">Đang xử lý...</h2>
                    <p className="text-gray-400 mt-2 whitespace-pre-wrap">{loadingMessage}</p>
                </div>
                
                <div className="bg-black/50 p-4 rounded-lg border border-gray-700 flex-grow overflow-y-auto mb-4 font-mono text-sm text-gray-400">
                    <div className="space-y-2">
                        {logs.map((log, index) => (
                            <p key={index} className="whitespace-pre-wrap">{log}</p>
                        ))}
                        <div ref={logsEndRef} />
                    </div>
                </div>
                
                {generationController.current && (
                    <div className="flex-shrink-0 pb-4">
                        <button 
                            onClick={() => {
                                generationController.current?.abort();
                                setIsLoading(false); // Immediately stop loading UI
                            }}
                            className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-lg transition-colors"
                        >
                            Hủy
                        </button>
                    </div>
                )}
            </div>
        );
    }
    
    switch(generationStep) {
        case 'ideation':
            return (
                 <div className="flex flex-col items-center justify-center h-full text-center px-4 text-gray-500">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-16 w-16 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002 2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                    <h2 className="text-xl font-semibold">Bắt đầu Sáng tạo</h2>
                    <p>Sử dụng bảng điều khiển bên trái để nhập ý tưởng của bạn và tạo kịch bản.</p>
                </div>
            );
        case 'review':
            return (
                <ReviewStep
                    draftBible={draftBible}
                    idea={idea}
                    language={language}
                    missingCharacters={missingCharacters}
                    processingId={processingId}
                    processingMessage={processingMessage}
                    handleGenerateOutline={handleGenerateOutline}
                    handleBackToIdeation={handleBackToIdeation}
                    handleConfirmBibleAndGenerate={handleConfirmBibleAndGenerate}
                    updateDraftBible={updateDraftBible}
                    handleImageSelect={handleImageSelect}
                    handleEnrichCharacter={handleEnrichCharacter}
                    expandedCharId={expandedCharId}
                    setExpandedCharId={setExpandedCharId}
                    handleAddCharacter={handleAddCharacter}
                    handleRemoveCharacter={handleRemoveCharacter}
                    setError={setError}
                />
            );
        case 'result':
            return (
                <ResultStep
                    result={result}
                    logs={logs}
                    sceneJsonStrings={sceneJsonStrings}
                    setSceneJsonStrings={setSceneJsonStrings}
                    isVisualLockModalOpen={isVisualLockModalOpen}
                    setIsVisualLockModalOpen={setIsVisualLockModalOpen}
                    finalCharacters={finalCharacters}
                    finalObjects={finalObjects}
                    generatingAnchorId={generatingAnchorId}
                    handleGenerateAnchorImage={handleGenerateAnchorImage}
                    handleAnchorImageUpload={handleAnchorImageUpload}
                    handleGeneratePreviews={handleGeneratePreviews}
                    isGeneratingPreviews={isGeneratingPreviews}
                    handleBackToReview={handleBackToReview}
                    handleExportJson={handleExportJson}
                    previewGenerationStatus={previewGenerationStatus}
                    handleRefineScene={handleRefineScene}
                    handleRegenerateScene={handleRegenerateScene}
                    handleDeleteScene={handleDeleteScene}
                    handleRetryPreview={handleRetryPreview}
                    isVeoConnected={isVeoConnected}
                    handleGenerateVideo={handleGenerateVideo}
                    handleGenerateAllVideos={handleGenerateAllVideos}
                    handleDownloadAllVideos={handleDownloadAllVideos}
                />
            );
        default:
            return null;
    }
  }

  return (
    <div className="min-h-screen bg-[#0d1117] text-gray-100 font-sans flex flex-col">
      {error && <ErrorDisplay message={error} onDismiss={() => setError(null)} />}
      {qcReport && <QCReportDisplay message={qcReport} onDismiss={() => setQcReport(null)} />}
      {isOutlineVisible && <OutlineDisplay outline={narrativeOutline} isLoading={isOutlineLoading} onDismiss={() => setIsOutlineVisible(false)} />}
      
      <header className="bg-[#161b22]/80 backdrop-blur-sm sticky top-0 z-30 shadow-lg shadow-indigo-900/10 border-b border-gray-800 flex-shrink-0">
        <div className="mx-auto px-4 sm:px-6 lg:px-8 py-3 flex justify-between items-center">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-indigo-500">
                VEO3 Pro Tools
            </h1>
            <p className="text-sm text-gray-400 mt-1">Công cụ AI tạo chuỗi Prompt JSON chuyên nghiệp cho Veo 3</p>
          </div>
           <div className="flex items-center gap-3">
              <div className={`flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full ${isVeoConnected ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300'}`}>
                <span className={`w-2 h-2 rounded-full ${isVeoConnected ? 'bg-green-400' : 'bg-red-400'}`}></span>
                {isVeoConnected ? 'Veo Connected' : 'Veo Disconnected'}
              </div>
              <button
                onClick={handleConnectVeo}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-lg transition-colors text-sm"
              >
                {isVeoConnected ? 'Đổi Key / Tài khoản' : 'Đăng nhập & Kết nối Veo'}
              </button>
          </div>
        </div>
         {isGeneratingPreviews && (
            <div className="w-full bg-gray-700 h-1">
                <div 
                    className="bg-gradient-to-r from-purple-500 to-indigo-500 h-1 transition-all duration-500 ease-out" 
                    style={{ width: `${previewProgress}%` }}
                ></div>
            </div>
        )}
      </header>

      <div className="flex flex-grow overflow-hidden">
        <aside className="w-[450px] flex-shrink-0 bg-[#161b22] border-r border-gray-800 overflow-y-auto">
             <IdeationStep
                idea={idea}
                setIdea={setIdea}
                numScenes={numScenes}
                handleNumScenesChange={handleNumScenesChange}
                duration={duration}
                language={language}
                setLanguage={setLanguage}
                generationMode={generationMode}
                setGenerationMode={setGenerationMode}
                aspectRatio={aspectRatio}
                setAspectRatio={setAspectRatio}
                model={model}
                setModel={setModel}
                voiceOverOption={voiceOverOption}
                setVoiceOverOption={setVoiceOverOption}
                editingProfile={editingProfile}
                setEditingProfile={setEditingProfile}
                characterStyle={characterStyle}
                setCharacterStyle={setCharacterStyle}
                creativityLevel={creativityLevel}
                setCreativityLevel={setCreativityLevel}
                isAutoLockEnabled={isAutoLockEnabled}
                setIsAutoLockEnabled={setIsAutoLockEnabled}
                isCharacterAutoCreationEnabled={isCharacterAutoCreationEnabled}
                setIsCharacterAutoCreationEnabled={setIsCharacterAutoCreationEnabled}
                isLoading={isLoading}
                handleGenerate={handleGenerate}
                handleStopGeneration={handleStopGeneration}
                videoResolution={videoResolution}
                setVideoResolution={setVideoResolution}
            />
        </aside>

        <main className="flex-grow overflow-y-auto p-4 sm:p-6 lg:p-8">
            {renderWorkspaceContent()}
        </main>
      </div>

    </div>
  );
};

export default App;